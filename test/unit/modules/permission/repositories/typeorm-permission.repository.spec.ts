import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { DomainNotFoundError } from '#/common/errors/index.js';
import { PermissionEntity } from '#/modules/permission/entities/permission.entity.js';
import { TypeOrmPermissionRepository } from '#/modules/permission/repositories/typeorm-permission.repository.js';

function entity(id = '9007199254740993') {
  return Object.assign(new PermissionEntity(), {
    id,
    code: 'article.read',
    name: '查看文章',
    description: null,
    category: 'article',
    isAssignable: true,
    isProtected: false,
    isActive: true
  });
}

function fixture() {
  const query = { where: vi.fn().mockReturnThis(), getMany: vi.fn().mockResolvedValue([entity()]) };
  const storage = {
    find: vi.fn().mockResolvedValue([entity()]),
    findOne: vi.fn().mockResolvedValue(entity()),
    createQueryBuilder: vi.fn(() => query),
    create: vi.fn((input: Partial<PermissionEntity>) => Object.assign(new PermissionEntity(), input)),
    save: vi.fn(async (input: Partial<PermissionEntity>) => Object.assign(entity(), input)),
    merge: vi.fn((record: PermissionEntity, patch: Partial<PermissionEntity>) => Object.assign(record, patch))
  };
  return {
    storage,
    query,
    repository: new TypeOrmPermissionRepository(storage as unknown as Repository<PermissionEntity>)
  };
}

describe('权限目录TypeORM适配器', () => {
  it('列表保持类别编码排序，公开字段不泄露实体时间戳且bigint保持字符串', async () => {
    const { storage, repository } = fixture();
    expect(await repository.list()).toEqual([
      {
        id: '9007199254740993',
        code: 'article.read',
        name: '查看文章',
        description: null,
        category: 'article',
        isAssignable: true,
        isProtected: false,
        isActive: true
      }
    ]);
    expect(storage.find).toHaveBeenCalledWith({ order: { category: 'ASC', code: 'ASC', id: 'ASC' } });
  });

  it('按ID和业务码查询，缺失时返回null', async () => {
    const { repository, storage } = fixture();
    expect(await repository.findById('9007199254740993')).toMatchObject({ id: '9007199254740993' });
    expect(await repository.findByCode('article.read')).toMatchObject({ code: 'article.read' });
    expect(storage.findOne).toHaveBeenLastCalledWith({ where: { code: 'article.read' } });
    storage.findOne.mockResolvedValue(null);
    expect(await repository.findById('missing')).toBeNull();
    expect(await repository.findByCode('missing')).toBeNull();
  });

  it('批量查询跳过空输入，按请求ID顺序返回且忽略不存在记录', async () => {
    const { repository, storage, query } = fixture();
    expect(await repository.findByIds([])).toEqual([]);
    expect(storage.createQueryBuilder).not.toHaveBeenCalled();
    query.getMany.mockResolvedValue([entity('1'), entity('2')]);
    const ids = ['2', 'missing', '1'];
    expect((await repository.findByIds(ids)).map(record => record.id)).toEqual(['2', '1']);
    expect(query.where).toHaveBeenCalledWith('permission.id IN (:...ids)', { ids });
  });

  it('创建保留显式false以及空描述，不改写输入', async () => {
    const { repository } = fixture();
    const input = {
      code: 'article.publish',
      name: '发布文章',
      description: null,
      category: 'article',
      isAssignable: false,
      isProtected: false,
      isActive: false
    };
    const original = { ...input };
    expect(await repository.create(input)).toMatchObject(input);
    expect(input).toEqual(original);
  });

  it('对齐注册定义不改变人工维护的启用状态', async () => {
    const { repository, storage } = fixture();
    storage.findOne.mockResolvedValue(Object.assign(entity(), { isActive: false }));
    expect(await repository.updateDefinition('1', { name: '新名称', isAssignable: false })).toMatchObject({
      name: '新名称',
      isAssignable: false,
      isActive: false
    });
  });

  it('显式停用和启用按原布尔值落库，资源不存在时拒绝更新', async () => {
    const { repository, storage } = fixture();
    expect(await repository.setActive('1', false)).toMatchObject({ isActive: false });
    expect(await repository.setActive('1', true)).toMatchObject({ isActive: true });
    storage.findOne.mockResolvedValue(null);
    await expect(repository.setActive('missing', false)).rejects.toBeInstanceOf(DomainNotFoundError);
    await expect(repository.updateDefinition('missing', { name: '名称' })).rejects.toBeInstanceOf(DomainNotFoundError);
  });

  it('持久化失败透传原始异常，不返回伪成功', async () => {
    const { repository, storage } = fixture();
    const failure = new Error('database unavailable');
    storage.save.mockRejectedValue(failure);
    await expect(repository.setActive('1', false)).rejects.toBe(failure);
    await expect(repository.updateDefinition('1', { name: '名称' })).rejects.toBe(failure);
  });
});
