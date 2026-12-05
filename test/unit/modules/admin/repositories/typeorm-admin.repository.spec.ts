import { describe, expect, it, vi } from 'vitest';
import { IsNull } from 'typeorm';
import type { Repository } from 'typeorm';
import { DomainConflictError, DomainNotFoundError } from '#/common/errors/index.js';
import { TypeOrmAdminRepository } from '#/modules/admin/repositories/typeorm-admin.repository.js';
import { AdminEntity } from '#/modules/admin/entities/admin.entity.js';
import type { AdminRoleAssignmentEntity } from '#/modules/admin/entities/admin-role-assignment.entity.js';
import type { AdminSessionEntity } from '#/modules/admin/entities/admin-session.entity.js';
import { AdminListQueryDto } from '#/modules/admin/dto/index.js';

const now = new Date('2026-12-04T10:00:00.000Z');
function entity() {
  return Object.assign(new AdminEntity(), {
    id: '9007199254740993',
    username: 'operator',
    passwordHash: 'hash',
    passwordSalt: 'salt',
    isActive: true,
    isRoot: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now
  });
}

function builder() {
  return {
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn().mockResolvedValue([[entity()], 3]),
    getMany: vi.fn().mockResolvedValue([])
  };
}

function fixture() {
  const query = builder();
  const admins = {
    findOne: vi.fn().mockResolvedValue(entity()),
    createQueryBuilder: vi.fn(() => query),
    create: vi.fn((input: Partial<AdminEntity>) => Object.assign(new AdminEntity(), input)),
    save: vi.fn(async (input: Partial<AdminEntity>) => Object.assign(entity(), input)),
    merge: vi.fn((current: AdminEntity, input: Partial<AdminEntity>) => Object.assign(current, input)),
    softRemove: vi.fn().mockResolvedValue(undefined),
    count: vi.fn().mockResolvedValue(2)
  };
  const relations = {
    find: vi.fn().mockResolvedValue([{ roleId: '12' }]),
    findOne: vi.fn().mockResolvedValue(null),
    createQueryBuilder: vi.fn(() => query),
    create: vi.fn((input: object) => ({ ...input })),
    save: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined)
  };
  const sessions = { update: vi.fn().mockResolvedValue(undefined) };
  const repository = new TypeOrmAdminRepository(
    admins as unknown as Repository<AdminEntity>,
    relations as unknown as Repository<AdminRoleAssignmentEntity>,
    sessions as unknown as Repository<AdminSessionEntity>
  );
  return { repository, admins, relations, sessions, query };
}

const input = { username: 'new-admin', passwordHash: 'hash', passwordSalt: 'salt' };

describe('管理员TypeORM适配器行为', () => {
  it('查询保持高位bigint字符串及日期布尔字段，资源不存在时返回null', async () => {
    const { repository, admins } = fixture();
    expect(await repository.findById('9007199254740993')).toEqual(entity());
    expect(await repository.findByUsername('operator')).toEqual(entity());
    expect(admins.findOne).toHaveBeenLastCalledWith({ where: { username: 'operator' } });
    admins.findOne.mockResolvedValue(null);
    expect(await repository.findById('missing')).toBeNull();
    expect(await repository.findByUsername('missing')).toBeNull();
  });

  it('分页所有筛选均绑定参数，显式false不会被省略', async () => {
    const { repository, query } = fixture();
    const search = Object.assign(new AdminListQueryDto(), {
      id: ' 9 ',
      username: " user' OR 1=1 -- ",
      isActive: false,
      isRoot: false,
      page: 2,
      pageSize: 1
    });
    const result = await repository.list(search);
    expect(query.andWhere.mock.calls).toEqual([
      ['admin.id LIKE :id', { id: '%9%' }],
      ['admin.username LIKE :username', { username: "%user' OR 1=1 --%" }],
      ['admin.isActive = :isActive', { isActive: false }],
      ['admin.isRoot = :isRoot', { isRoot: false }]
    ]);
    expect(query.skip).toHaveBeenCalledWith(1);
    expect(query.take).toHaveBeenCalledWith(1);
    expect(result).toMatchObject({
      page: 2,
      pageSize: 1,
      total: 3,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true
    });
  });

  it('默认空分页不会误报下一页或上一页，也不追加空筛选', async () => {
    const { repository, query } = fixture();
    query.getManyAndCount.mockResolvedValue([[], 0]);
    expect(await repository.list()).toMatchObject({
      items: [],
      total: 0,
      totalPages: 0,
      hasPreviousPage: false,
      hasNextPage: false
    });
    expect(query.andWhere).not.toHaveBeenCalled();
  });

  it('创建管理员缺省非root，显式root仍保留，输入对象不被改写', async () => {
    const { repository } = fixture();
    const original = { ...input };
    expect(await repository.create(input)).toMatchObject({
      username: input.username,
      isActive: true,
      isRoot: false,
      deletedAt: null
    });
    expect(await repository.create({ ...input, isRoot: true })).toMatchObject({ isRoot: true });
    expect(input).toEqual(original);
  });

  it('创建重复用户名转换为领域冲突，其他数据库失败保持原异常', async () => {
    const { repository, admins } = fixture();
    admins.save.mockRejectedValueOnce({ code: 'ER_DUP_ENTRY' });
    await expect(repository.create(input)).rejects.toBeInstanceOf(DomainConflictError);
    for (const failure of [new Error('offline'), 'storage failed', null]) {
      admins.save.mockRejectedValueOnce(failure);
      await expect(repository.create(input)).rejects.toBe(failure);
    }
  });

  it('更新仅合并已提供字段，保留false值和其他凭据', async () => {
    const { repository, admins } = fixture();
    const result = await repository.update('9007199254740993', { username: 'renamed', isActive: false });
    expect(result).toMatchObject({ username: 'renamed', isActive: false, passwordHash: 'hash', passwordSalt: 'salt' });
    expect(admins.merge).toHaveBeenCalledWith(expect.objectContaining({ id: '9007199254740993' }), {
      username: 'renamed',
      isActive: false
    });
  });

  it('更新重复用户名转换为冲突，未知错误不被吞掉', async () => {
    const { repository, admins } = fixture();
    admins.save.mockRejectedValueOnce({ code: 'ER_DUP_ENTRY' });
    await expect(repository.update('1', { username: 'duplicate' })).rejects.toBeInstanceOf(DomainConflictError);
    const failure = new Error('write failure');
    admins.save.mockRejectedValueOnce(failure);
    await expect(repository.update('1', { isActive: false })).rejects.toBe(failure);
  });

  it('不存在管理员不能更新、删除、列出或修改角色关系', async () => {
    const { repository, admins, relations } = fixture();
    admins.findOne.mockResolvedValue(null);
    for (const operation of [
      () => repository.update('missing', {}),
      () => repository.softDelete('missing'),
      () => repository.listRoleIds('missing'),
      () => repository.bindRole('missing', '2'),
      () => repository.unbindRole('missing', '2')
    ]) {
      await expect(operation()).rejects.toBeInstanceOf(DomainNotFoundError);
    }
    expect(relations.delete).not.toHaveBeenCalled();
  });

  it('软删除账户解除角色关系，并撤销尚未撤销的会话', async () => {
    const { repository, admins, relations, sessions } = fixture();
    await repository.softDelete('1');
    expect(admins.softRemove).toHaveBeenCalledWith(expect.objectContaining({ username: 'operator' }));
    expect(relations.delete).toHaveBeenCalledWith({ adminId: '1' });
    expect(sessions.update).toHaveBeenCalledWith(
      { adminId: '1', revokedAt: IsNull() },
      { revokedAt: expect.any(Date), lastUsedAt: expect.any(Date) }
    );
  });

  it('统计启用root账户，角色映射不依赖关系记录排序', async () => {
    const { repository, admins } = fixture();
    expect(await repository.countActiveRoots()).toBe(2);
    expect(admins.count).toHaveBeenCalledWith({ where: { isActive: true, isRoot: true } });
    expect(await repository.listRoleIds('1')).toEqual(['12']);
  });

  it('批量角色查询为空时不发SQL，有结果时保留无关系账户并忽略范围外关系', async () => {
    const { repository, query, relations } = fixture();
    expect(await repository.listRoleIdsByAdminIds([])).toEqual(new Map());
    expect(relations.createQueryBuilder).not.toHaveBeenCalled();
    query.getMany.mockResolvedValue([
      { adminId: '1', roleId: '12' },
      { adminId: '1', roleId: '13' },
      { adminId: '99', roleId: '14' }
    ]);
    expect(await repository.listRoleIdsByAdminIds(['1', '2'])).toEqual(
      new Map([
        ['1', ['12', '13']],
        ['2', []]
      ])
    );
    expect(query.where).toHaveBeenCalledWith('adminRole.adminId IN (:...adminIds)', { adminIds: ['1', '2'] });
  });

  it('绑定角色先检查重复，并转换数据库唯一键竞争', async () => {
    const { repository, relations } = fixture();
    await repository.bindRole('1', '12');
    expect(relations.save).toHaveBeenCalledWith({ adminId: '1', roleId: '12' });
    relations.findOne.mockResolvedValueOnce({ adminId: '1', roleId: '12' });
    await expect(repository.bindRole('1', '12')).rejects.toBeInstanceOf(DomainConflictError);
    relations.save.mockRejectedValueOnce({ code: 'ER_DUP_ENTRY' });
    await expect(repository.bindRole('1', '13')).rejects.toBeInstanceOf(DomainConflictError);
    const failure = new Error('write failure');
    relations.save.mockRejectedValueOnce(failure);
    await expect(repository.bindRole('1', '14')).rejects.toBe(failure);
  });

  it('解绑只删除指定关系，不删除账户和其他角色', async () => {
    const { repository, relations } = fixture();
    await repository.unbindRole('1', '12');
    expect(relations.delete).toHaveBeenCalledWith({ adminId: '1', roleId: '12' });
  });
});
