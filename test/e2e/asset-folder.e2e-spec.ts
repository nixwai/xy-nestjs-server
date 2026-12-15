import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import sharp from 'sharp';
import { IMAGE_UPLOAD_MAX_BYTES } from '#/config/config.constants.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN_REPOSITORY } from '#/modules/admin/repositories/admin-repository.port.js';
import type { AdminRepository } from '#/modules/admin/repositories/admin-repository.port.js';
import { PERMISSION_REPOSITORY } from '#/modules/permission/repositories/permission-repository.port.js';
import type { PermissionRepository } from '#/modules/permission/repositories/permission-repository.port.js';
import { ROLE_REPOSITORY } from '#/modules/role/repositories/role-repository.port.js';
import type { RoleRepository } from '#/modules/role/repositories/role-repository.port.js';
import { PermissionCode } from '#/modules/authorization/constants/index.js';
import { createE2eApplication } from './test-app.js';
import { allAssetPermissions, createTestPassword, grantPermissions, seedAdmin } from './fixtures.js';
import { encryptPassword } from './password.js';

describe('素材文件夹管理功能', () => {
  let app: INestApplication;
  let adminRepository: AdminRepository;
  let roleRepository: RoleRepository;
  let permissionRepository: PermissionRepository;
  let publicKey: string;
  let ownerToken: string;
  let limitedToken: string;
  let rootToken: string;
  let ownerPassword: string;
  let limitedPassword: string;
  let rootPassword: string;

  beforeEach(async () => {
    app = await createE2eApplication();
    adminRepository = app.get<AdminRepository>(ADMIN_REPOSITORY);
    roleRepository = app.get<RoleRepository>(ROLE_REPOSITORY);
    permissionRepository = app.get<PermissionRepository>(PERMISSION_REPOSITORY);
    publicKey = (await request(app.getHttpServer()).get('/api/auth/admin/public-key').expect(200)).body.data.publicKey;

    ownerPassword = createTestPassword('owner');
    limitedPassword = createTestPassword('limited');
    rootPassword = createTestPassword('root');
    await seedAdmin(adminRepository, 'asset-owner', ownerPassword);
    const limitedId = await seedAdmin(adminRepository, 'asset-limited', limitedPassword);
    await seedAdmin(adminRepository, 'asset-root', rootPassword, true);
    await grantPermissions(adminRepository, roleRepository, permissionRepository, '1', allAssetPermissions(), 'owner');
    await grantPermissions(
      adminRepository,
      roleRepository,
      permissionRepository,
      limitedId,
      [PermissionCode.ASSET_FOLDER_READ, PermissionCode.ASSET_FOLDER_CREATE],
      'limited'
    );

    ownerToken = await login('asset-owner', ownerPassword);
    limitedToken = await login('asset-limited', limitedPassword);
    rootToken = await login('asset-root', rootPassword);
  });

  afterEach(async () => {
    await app.close();
  });

  async function login(username: string, password: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/admin/login')
      .send({ username, password: encryptPassword(publicKey, password) })
      .expect(200);
    return response.body.data.accessToken as string;
  }

  it('创建和重命名文件夹后，树结构保留父子关系', async () => {
    const root = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '素材根目录' })
      .expect(200);
    const child = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '图片', parentId: root.body.data.id })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/asset/folder/update')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ id: child.body.data.id, name: '图片素材' })
      .expect(200);

    const tree = await request(app.getHttpServer())
      .get('/api/asset/folder/tree')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const owner = tree.body.data.owners.find(
      (item: { owner: { username: string } }) => item.owner.username === 'asset-owner'
    );
    expect(owner.children).toEqual([
      expect.objectContaining({
        id: root.body.data.id,
        name: '素材根目录',
        children: [expect.objectContaining({ id: child.body.data.id, name: '图片素材' })]
      })
    ]);
  });

  it('拒绝同级重名、删除非空目录和不存在资源', async () => {
    const root = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '重复目录' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '子目录', parentId: root.body.data.id })
      .expect(200);

    const duplicate = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '重复目录' })
      .expect(200);
    expect(duplicate.body).toMatchObject({ code: 40900, data: null });

    const notEmpty = await request(app.getHttpServer())
      .post('/api/asset/folder/soft-delete')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ id: root.body.data.id })
      .expect(200);
    expect(notEmpty.body).toMatchObject({ code: 40900, data: null });

    const missing = await request(app.getHttpServer())
      .post('/api/asset/folder/update')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ id: '999999', name: '不存在' })
      .expect(200);
    expect(missing.body).toMatchObject({ code: 40400, data: null });
  });

  it('缺少全局权限时只能读取本人树，不能查询全部树或更新他人目录', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${rootToken}`)
      .send({ name: '根管理员代建', ownerId: '1' })
      .expect(200);

    const allTree = await request(app.getHttpServer())
      .get('/api/asset/folder/tree/all')
      .set('Authorization', `Bearer ${limitedToken}`)
      .expect(200);
    expect(allTree.body).toMatchObject({ code: 40300, data: null });

    const update = await request(app.getHttpServer())
      .post('/api/asset/folder/update')
      .set('Authorization', `Bearer ${limitedToken}`)
      .send({ id: created.body.data.id, name: '越权修改' })
      .expect(200);
    expect(update.body).toMatchObject({ code: 40300, data: null });
  });

  it('严格校验拒绝空名称、未知字段和非法 ID', async () => {
    const blank = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '   ' })
      .expect(200);
    expect(blank.body).toMatchObject({ code: 40001, data: null });

    const unknown = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '合法', adminId: 'other-field' })
      .expect(200);
    expect(unknown.body).toMatchObject({ code: 40001, data: null });

    const invalidId = await request(app.getHttpServer())
      .post('/api/asset/folder/soft-delete')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ id: '' })
      .expect(200);
    expect(invalidId.body).toMatchObject({ code: 40001, data: null });
  });

  it('素材、通用单张和通用批量上传都支持 GIF，并共享相同的单张大小边界', async () => {
    const folder = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '上传大小与格式测试' })
      .expect(200);
    const gif = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } })
      .gif()
      .toBuffer();
    const padded = Buffer.alloc(IMAGE_UPLOAD_MAX_BYTES + 1);
    gif.copy(padded);
    const routes = [
      { path: '/api/upload/image', field: 'file' },
      { path: '/api/upload/batch-images', field: 'files' },
      { path: '/api/asset/image/upload', field: 'files', folderId: folder.body.data.id as string }
    ];
    for (const route of routes) {
      const send = (buffer: Buffer) => {
        const upload = request(app.getHttpServer()).post(route.path).set('Authorization', `Bearer ${ownerToken}`);
        if (route.folderId) upload.field('folderId', route.folderId);
        return upload.attach(route.field, buffer, { filename: 'large.gif', contentType: 'image/gif' }).expect(200);
      };
      const accepted = await send(padded.subarray(0, IMAGE_UPLOAD_MAX_BYTES));
      expect(accepted.body.code, `${route.path}: ${JSON.stringify(accepted.body)}`).toBe(0);
      expect(accepted.body.data.success?.[0] ?? accepted.body.data).toMatchObject({
        mimeType: 'image/gif',
        url: expect.stringMatching(/\.gif$/),
        width: 8,
        height: 8
      });
      const rejected = await send(padded);
      expect(rejected.body).toMatchObject({ code: 40001, message: '请求内容过大', data: null });
    }

    const part = padded.subarray(0, 22 * 1024 * 1024);
    const overBudget = await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', folder.body.data.id as string)
      .attach('files', part, 'first.gif')
      .attach('files', part, 'second.gif')
      .attach('files', part, 'third.gif')
      .expect(200);
    expect(overBudget.body).toMatchObject({
      code: 40001,
      message: '本次上传文件总大小不能超过 67108864 字节',
      data: null
    });
  });

  it('上传图片后仅返回当前文件夹直属素材，并支持分页查询', async () => {
    const parent = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '图片父目录' })
      .expect(200);
    const child = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '图片子目录', parentId: parent.body.data.id })
      .expect(200);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );

    const parentUpload = await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', parent.body.data.id)
      .attach('files', png, 'parent.png')
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', child.body.data.id)
      .attach('files', png, 'child.png')
      .expect(200);

    expect(parentUpload.body.data).toMatchObject({ totalCount: 1, successCount: 1 });
    expect(parentUpload.body.data.success[0]).toMatchObject({ url: expect.stringContaining('https://test.local/') });
    expect(parentUpload.body.data.success[0]).not.toHaveProperty('storageKey');

    const parentImages = await request(app.getHttpServer())
      .get('/api/asset/image/list')
      .query({ folderId: parent.body.data.id, page: 1, pageSize: 20 })
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(parentImages.body.data).toMatchObject({
      total: 1,
      items: [
        expect.objectContaining({ originalName: 'parent.png', url: expect.stringContaining('https://test.local/') })
      ]
    });
  });

  it('图片权限缺失时拒绝查询和上传', async () => {
    const folder = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '权限目录' })
      .expect(200);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );

    await request(app.getHttpServer())
      .get('/api/asset/image/list')
      .query({ folderId: folder.body.data.id })
      .set('Authorization', `Bearer ${limitedToken}`)
      .expect(200)
      .expect(response => expect(response.body).toMatchObject({ code: 40300, data: null }));
    await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${limitedToken}`)
      .field('folderId', folder.body.data.id)
      .attach('files', png, 'no-permission.png')
      .expect(200)
      .expect(response => expect(response.body).toMatchObject({ code: 40300, data: null }));
  });
  it('搜索命中子文件夹图片，直属列表查询保持不变', async () => {
    const parent = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '搜索父目录' })
      .expect(200);
    const child = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '搜索子目录', parentId: parent.body.data.id })
      .expect(200);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );

    await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', parent.body.data.id)
      .attach('files', png, 'shared-parent.png')
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', parent.body.data.id)
      .attach('files', png, 'banner.png')
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', child.body.data.id)
      .attach('files', png, 'shared-child.png')
      .expect(200);

    const searched = await request(app.getHttpServer())
      .get('/api/asset/image/search')
      .query({ keyword: 'shared', folderId: parent.body.data.id, page: 1, pageSize: 20 })
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(searched.body.data.total).toBe(2);
    expect(searched.body.data.items.map((item: { originalName: string }) => item.originalName).sort()).toEqual([
      'shared-child.png',
      'shared-parent.png'
    ]);
    expect(searched.body.data.items[0]).not.toHaveProperty('storageKey');

    const direct = await request(app.getHttpServer())
      .get('/api/asset/image/list')
      .query({ folderId: parent.body.data.id, page: 1, pageSize: 20 })
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(direct.body.data.total).toBe(2);
    expect(direct.body.data.items.map((item: { originalName: string }) => item.originalName).sort()).toEqual([
      'banner.png',
      'shared-parent.png'
    ]);
  });

  it('支持重命名、移动、复制链接所需的图片操作接口并软删除图片', async () => {
    const source = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '操作源目录' })
      .expect(200);
    const target = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '操作目标目录' })
      .expect(200);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    const uploaded = await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', source.body.data.id)
      .attach('files', png, 'operation.png')
      .expect(200);
    const image = uploaded.body.data.success[0];

    const renamed = await request(app.getHttpServer())
      .post('/api/asset/image/update')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ id: image.id, originalName: 'renamed.jpg' })
      .expect(200);
    expect(renamed.body.data.originalName).toBe('renamed.png');

    const moved = await request(app.getHttpServer())
      .post('/api/asset/image/move')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ id: image.id, folderId: target.body.data.id })
      .expect(200);
    expect(moved.body.data.folderId).toBe(target.body.data.id);

    await request(app.getHttpServer())
      .post('/api/asset/image/soft-delete')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ id: image.id })
      .expect(200);

    const list = await request(app.getHttpServer())
      .get('/api/asset/image/list')
      .query({ folderId: target.body.data.id, page: 1, pageSize: 20 })
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(list.body.data.items).toHaveLength(0);
  });

  it('未选择文件夹时按个人范围搜索全部素材', async () => {
    const folder = await request(app.getHttpServer())
      .post('/api/asset/folder/create')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: '范围目录' })
      .expect(200);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );
    await request(app.getHttpServer())
      .post('/api/asset/image/upload')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('folderId', folder.body.data.id)
      .attach('files', png, 'scoped-image.png')
      .expect(200);

    const personal = await request(app.getHttpServer())
      .get('/api/asset/image/search')
      .query({ keyword: 'scoped', page: 1, pageSize: 20, all: false })
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(personal.body.data.total).toBe(1);

    const missingKeyword = await request(app.getHttpServer())
      .get('/api/asset/image/search')
      .query({ page: 1, pageSize: 20 })
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(missingKeyword.body).toMatchObject({ code: 40001, data: null });

    await request(app.getHttpServer())
      .get('/api/asset/image/search')
      .query({ keyword: 'scoped' })
      .set('Authorization', `Bearer ${limitedToken}`)
      .expect(200)
      .expect(response => expect(response.body).toMatchObject({ code: 40300, data: null }));
  });
});
