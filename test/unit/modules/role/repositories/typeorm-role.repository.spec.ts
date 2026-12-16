import { In } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { DomainConflictError, DomainNotFoundError } from '#/common/errors/index.js';
import { AdminRoleAssignmentEntity } from '#/modules/admin/entities/admin-role-assignment.entity.js';
import { RoleListQueryDto } from '#/modules/role/dto/index.js';
import { RolePermissionAssignmentEntity } from '#/modules/role/entities/role-permission-assignment.entity.js';
import { RoleEntity } from '#/modules/role/entities/role.entity.js';
import { TypeOrmRoleRepository } from '#/modules/role/repositories/typeorm-role.repository.js';
import type { RoleRecord } from '#/modules/role/types/role.types.js';

const roleId = '9007199254740993';
const permissionId = '9007199254740995';

function roleEntity(id: string | number | bigint = roleId, overrides: Partial<RoleEntity> = {}): RoleEntity {
  return Object.assign(
    new RoleEntity(),
    {
      code: 'operator',
      name: '运营人员',
      description: '运营角色',
      isActive: true,
      isSystem: true,
      isProtected: true,
      deletedAt: null,
      createdAt: new Date('2026-12-04T00:00:00Z'),
      updatedAt: new Date('2026-12-04T01:00:00Z')
    },
    overrides,
    { id }
  );
}

function roleRecord(overrides: Partial<RoleRecord> = {}): RoleRecord {
  return {
    id: roleId,
    code: 'operator',
    name: '运营人员',
    description: '运营角色',
    isActive: true,
    isSystem: true,
    isProtected: true,
    deletedAt: null,
    permissionIds: [],
    ...overrides
  };
}

function permissionRelation(role: string | number | bigint, permission: string | number | bigint) {
  return Object.assign(new RolePermissionAssignmentEntity(), { roleId: role, permissionId: permission });
}

function queryBuilderDouble() {
  return {
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn<() => Promise<[RoleEntity[], number]>>().mockResolvedValue([[], 0]),
    getMany: vi.fn<() => Promise<RoleEntity[]>>().mockResolvedValue([])
  };
}

function transactionDouble() {
  const roles = {
    findOne: vi.fn<Repository<RoleEntity>['findOne']>().mockResolvedValue(roleEntity()),
    softRemove: vi.fn(async (item: RoleEntity) => item)
  };
  const rolePermissions = { delete: vi.fn().mockResolvedValue({ affected: 1, raw: [] }) };
  const adminRoles = { delete: vi.fn().mockResolvedValue({ affected: 1, raw: [] }) };
  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === RoleEntity) return roles;
      if (entity === RolePermissionAssignmentEntity) return rolePermissions;
      if (entity === AdminRoleAssignmentEntity) return adminRoles;
      throw new Error('未预期的事务仓储');
    })
  };
  const transaction = vi.fn(async (work: (manager: EntityManager) => Promise<void>) => {
    await work(manager as unknown as EntityManager);
  });
  return { roles, rolePermissions, adminRoles, manager, transaction };
}

function harness() {
  const builder = queryBuilderDouble();
  const tx = transactionDouble();
  const roles = {
    createQueryBuilder: vi.fn().mockReturnValue(builder),
    findOne: vi.fn<Repository<RoleEntity>['findOne']>().mockResolvedValue(roleEntity()),
    create: vi.fn((input: Partial<RoleEntity>) => roleEntity(roleId, input)),
    merge: vi.fn((item: RoleEntity, input: Partial<RoleEntity>) => Object.assign(item, input)),
    save: vi.fn(async (item: RoleEntity) => item),
    manager: { transaction: tx.transaction }
  };
  const rolePermissions = {
    find: vi.fn<Repository<RolePermissionAssignmentEntity>['find']>().mockResolvedValue([]),
    create: vi.fn((input: Partial<RolePermissionAssignmentEntity>) =>
      Object.assign(new RolePermissionAssignmentEntity(), input)
    ),
    save: vi.fn(async (items: RolePermissionAssignmentEntity[]) => items),
    delete: vi.fn<Repository<RolePermissionAssignmentEntity>['delete']>().mockResolvedValue({ affected: 1, raw: [] })
  };
  const adminRoles = { delete: vi.fn() };
  const repository = new TypeOrmRoleRepository(
    roles as unknown as Repository<RoleEntity>,
    rolePermissions as unknown as Repository<RolePermissionAssignmentEntity>,
    adminRoles as unknown as Repository<AdminRoleAssignmentEntity>
  );
  return { repository, roles, rolePermissions, adminRoles, builder, tx };
}

function duplicateError() {
  return Object.assign(new Error('数据库唯一键冲突'), { code: 'ER_DUP_ENTRY' });
}

async function expectDomainError(
  result: Promise<unknown>,
  error: DomainConflictError | DomainNotFoundError
): Promise<void> {
  await expect(result).rejects.toBeInstanceOf(error.constructor);
  await expect(result).rejects.toMatchObject({ code: error.code, message: error.message });
}

describe('TypeOrmRoleRepository', () => {
  describe('list', () => {
    it.each([false, true])('绑定全部筛选参数并保留布尔值 %s，返回分页和权限映射', async flag => {
      const { repository, roles, rolePermissions, builder } = harness();
      const query = Object.assign(new RoleListQueryDto(), {
        page: 2,
        pageSize: 2,
        code: "  op'_%  ",
        name: '  运营  ',
        isActive: flag,
        isSystem: flag
      });
      builder.getManyAndCount.mockResolvedValue([
        [roleEntity(9007199254740993n, { isActive: flag, isSystem: flag }), roleEntity('22', { code: 'viewer' })],
        5
      ]);
      rolePermissions.find.mockResolvedValue([
        permissionRelation(9007199254740993n, 9007199254740995n),
        permissionRelation(roleId, 7)
      ]);

      await expect(repository.list(query)).resolves.toEqual({
        items: [
          roleRecord({ isActive: flag, isSystem: flag, permissionIds: [permissionId, '7'] }),
          roleRecord({ id: '22', code: 'viewer' })
        ],
        total: 5,
        page: 2,
        pageSize: 2,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: true
      });
      expect(roles.createQueryBuilder).toHaveBeenCalledWith('role');
      expect(builder.orderBy).toHaveBeenCalledWith('role.createdAt', 'DESC');
      expect(builder.addOrderBy).toHaveBeenCalledWith('role.id', 'DESC');
      expect(builder.skip).toHaveBeenCalledWith(2);
      expect(builder.take).toHaveBeenCalledWith(2);
      expect(builder.andWhere.mock.calls).toEqual([
        ['role.code LIKE :code', { code: "%op'_%%" }],
        ['role.name LIKE :name', { name: '%运营%' }],
        ['role.isActive = :isActive', { isActive: flag }],
        ['role.isSystem = :isSystem', { isSystem: flag }]
      ]);
      expect(rolePermissions.find).toHaveBeenCalledWith({ where: [{ roleId: 9007199254740993n }, { roleId: '22' }] });
      expect(query).toMatchObject({ code: "  op'_%  ", name: '  运营  ', isActive: flag, isSystem: flag });
    });

    it('缺省查询保留零偏移，空结果不再查询权限关系', async () => {
      const { repository, builder, rolePermissions } = harness();

      await expect(repository.list()).resolves.toEqual({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false
      });
      expect(builder.skip).toHaveBeenCalledWith(0);
      expect(builder.take).toHaveBeenCalledWith(20);
      expect(builder.andWhere).not.toHaveBeenCalled();
      expect(rolePermissions.find).not.toHaveBeenCalled();
    });

    it('空白编码和名称不产生筛选条件', async () => {
      const { repository, builder } = harness();
      const query = Object.assign(new RoleListQueryDto(), { code: '  ', name: '\t' });

      await repository.list(query);

      expect(builder.andWhere).not.toHaveBeenCalled();
    });

    it.each([
      { page: 3, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
      { page: 1, total: 1, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
      { page: 3, total: 41, totalPages: 3, hasNextPage: false, hasPreviousPage: true },
      { page: 4, total: 41, totalPages: 3, hasNextPage: false, hasPreviousPage: true }
    ])('空页仍使用真实总数计算分页：page=$page total=$total', async pagination => {
      const { repository, builder, rolePermissions } = harness();
      const query = Object.assign(new RoleListQueryDto(), { page: pagination.page });
      builder.getManyAndCount.mockResolvedValue([[], pagination.total]);

      await expect(repository.list(query)).resolves.toEqual({ items: [], pageSize: 20, ...pagination });
      expect(rolePermissions.find).not.toHaveBeenCalled();
    });

    it('查询失败时透传原异常', async () => {
      const { repository, builder } = harness();
      const error = new Error('角色列表查询失败');
      builder.getManyAndCount.mockRejectedValue(error);

      await expect(repository.list()).rejects.toBe(error);
    });
  });

  describe('findById / findByCode', () => {
    it.each([
      { method: 'findById' as const, value: roleId, where: { id: roleId } },
      { method: 'findByCode' as const, value: 'operator', where: { code: 'operator' } }
    ])('$method 返回 bigint 标识和权限的完整领域记录', async ({ method, value, where }) => {
      const { repository, roles, rolePermissions } = harness();
      roles.findOne.mockResolvedValue(roleEntity(9007199254740993n));
      rolePermissions.find.mockResolvedValue([permissionRelation(9007199254740993n, 9007199254740995n)]);

      await expect(repository[method](value)).resolves.toEqual(roleRecord({ permissionIds: [permissionId] }));
      expect(roles.findOne).toHaveBeenCalledWith({ where });
      expect(rolePermissions.find).toHaveBeenCalledWith({ where: [{ roleId: 9007199254740993n }] });
    });

    it.each(['findById', 'findByCode'] as const)('%s 在记录不存在时返回 null 且不查询权限', async method => {
      const { repository, roles, rolePermissions } = harness();
      roles.findOne.mockResolvedValue(null);

      await expect(repository[method](roleId)).resolves.toBeNull();
      expect(rolePermissions.find).not.toHaveBeenCalled();
    });

    it.each([roleId, 9007199254740993n, 7])('无权限的角色将标识 %s 转成字符串并保留所有标志', async id => {
      const { repository, roles } = harness();
      roles.findOne.mockResolvedValue(roleEntity(id, { isActive: false, isSystem: false, isProtected: false }));

      await expect(repository.findById(String(id))).resolves.toEqual(
        roleRecord({ id: String(id), isActive: false, isSystem: false, isProtected: false })
      );
    });

    it.each(['findById', 'findByCode'] as const)('%s 透传角色查询失败', async method => {
      const { repository, roles } = harness();
      const error = new Error('角色读取失败');
      roles.findOne.mockRejectedValue(error);

      await expect(repository[method](roleId)).rejects.toBe(error);
    });

    it('权限关系查询失败时不返回残缺角色', async () => {
      const { repository, rolePermissions } = harness();
      const error = new Error('权限关系读取失败');
      rolePermissions.find.mockRejectedValue(error);

      await expect(repository.findById(roleId)).rejects.toBe(error);
    });

    it('返回的权限数组不与依赖数据或后续查询共享', async () => {
      const { repository, rolePermissions } = harness();
      const relation = permissionRelation(roleId, permissionId);
      rolePermissions.find.mockResolvedValue([relation]);
      const first = await repository.findById(roleId);
      expect(first).toEqual(roleRecord({ permissionIds: [permissionId] }));

      first?.permissionIds.push('other');

      await expect(repository.findById(roleId)).resolves.toEqual(roleRecord({ permissionIds: [permissionId] }));
      expect(relation.permissionId).toBe(permissionId);
    });
  });

  describe('findByIds', () => {
    it('空输入不访问持久化边界', async () => {
      const { repository, roles, rolePermissions } = harness();

      await expect(repository.findByIds([])).resolves.toEqual([]);
      expect(roles.createQueryBuilder).not.toHaveBeenCalled();
      expect(rolePermissions.find).not.toHaveBeenCalled();
    });

    it('绑定标识参数并按输入顺序返回记录，跳过缺失项且保留重复请求', async () => {
      const { repository, builder, rolePermissions } = harness();
      const ids = ['22', 'missing', roleId, '22'];
      builder.getMany.mockResolvedValue([roleEntity(), roleEntity('22', { code: 'viewer' })]);
      rolePermissions.find.mockResolvedValue([permissionRelation(roleId, permissionId)]);

      await expect(repository.findByIds(ids)).resolves.toEqual([
        roleRecord({ id: '22', code: 'viewer' }),
        roleRecord({ permissionIds: [permissionId] }),
        roleRecord({ id: '22', code: 'viewer' })
      ]);
      expect(builder.where).toHaveBeenCalledWith('role.id IN (:...ids)', { ids });
      expect(ids).toEqual(['22', 'missing', roleId, '22']);
    });

    it('全部标识不存在时返回空集合且不查询权限', async () => {
      const { repository, rolePermissions } = harness();

      await expect(repository.findByIds(['missing'])).resolves.toEqual([]);
      expect(rolePermissions.find).not.toHaveBeenCalled();
    });

    it('批量读取失败时透传原异常', async () => {
      const { repository, builder } = harness();
      const error = new Error('批量查询失败');
      builder.getMany.mockRejectedValue(error);

      await expect(repository.findByIds([roleId])).rejects.toBe(error);
    });
  });

  describe('create', () => {
    it('为新角色设置默认标志、空描述和空权限且不修改输入', async () => {
      const { repository, roles } = harness();
      const input = Object.freeze({ code: 'operator', name: '运营人员' });

      await expect(repository.create(input)).resolves.toEqual(
        roleRecord({ description: null, isSystem: false, isProtected: false })
      );
      expect(roles.create).toHaveBeenCalledWith({
        ...input,
        description: null,
        isActive: true,
        isSystem: false,
        isProtected: false,
        deletedAt: null
      });
      expect(roles.save).toHaveBeenCalledWith(expect.objectContaining({ id: roleId, ...input }));
      expect(input).toEqual({ code: 'operator', name: '运营人员' });
    });

    it.each(['', '自定义描述'])('保留显式描述 %j', async description => {
      const { repository } = harness();

      await expect(repository.create({ code: 'operator', name: '运营人员', description })).resolves.toEqual(
        roleRecord({ description, isSystem: false, isProtected: false })
      );
    });

    it('额外传入系统和保护标志也不能创建系统角色', async () => {
      const { repository, roles } = harness();
      const input = Object.freeze({ code: 'operator', name: '运营人员', isSystem: true, isProtected: true });

      await expect(repository.create(input)).resolves.toMatchObject({ isSystem: false, isProtected: false });
      expect(roles.create).toHaveBeenCalledWith(expect.objectContaining({ isSystem: false, isProtected: false }));
      expect(input).toMatchObject({ isSystem: true, isProtected: true });
    });

    it('将插入唯一键冲突转换为角色编码领域冲突', async () => {
      const { repository, roles } = harness();
      roles.save.mockRejectedValue(duplicateError());

      await expectDomainError(
        repository.create({ code: 'operator', name: '运营人员' }),
        new DomainConflictError('角色编码')
      );
    });

    it.each([new Error('写入失败'), { code: 'ER_LOCK_DEADLOCK' }, null, '连接断开'])(
      '透传非重复异常 %j',
      async error => {
        const { repository, roles } = harness();
        roles.save.mockRejectedValue(error);

        await expect(repository.create({ code: 'operator', name: '运营人员' })).rejects.toBe(error);
      }
    );
  });

  describe('update', () => {
    it('更新允许字段并保留 false、null 及未修改字段，输入保持不变', async () => {
      const { repository, roles } = harness();
      const input = Object.freeze({ name: '停用角色', description: null, isActive: false });

      await expect(repository.update(roleId, input)).resolves.toEqual(roleRecord(input));
      expect(roles.findOne).toHaveBeenCalledWith({ where: { id: roleId } });
      expect(roles.merge).toHaveBeenCalledWith(expect.objectContaining({ id: roleId, ...input }), input);
      expect(roles.save).toHaveBeenCalledWith(expect.objectContaining({ id: roleId, ...input }));
      expect(input).toEqual({ name: '停用角色', description: null, isActive: false });
    });

    it('不存在时抛出领域不存在异常且不写入', async () => {
      const { repository, roles } = harness();
      roles.findOne.mockResolvedValue(null);

      await expectDomainError(repository.update(roleId, { name: '修改名称' }), new DomainNotFoundError('角色'));
      expect(roles.merge).not.toHaveBeenCalled();
      expect(roles.save).not.toHaveBeenCalled();
    });

    it('保存失败时透传原异常', async () => {
      const { repository, roles } = harness();
      const error = new Error('角色更新失败');
      roles.save.mockRejectedValue(error);

      await expect(repository.update(roleId, { name: '修改名称' })).rejects.toBe(error);
    });
  });

  describe('softDelete', () => {
    it('在同一事务内软删除角色并清理权限、管理员关系', async () => {
      const { repository, roles, rolePermissions, adminRoles, tx } = harness();

      await expect(repository.softDelete(roleId)).resolves.toBeUndefined();
      expect(tx.transaction).toHaveBeenCalledOnce();
      expect(tx.manager.getRepository).toHaveBeenCalledWith(RoleEntity);
      expect(tx.manager.getRepository).toHaveBeenCalledWith(RolePermissionAssignmentEntity);
      expect(tx.manager.getRepository).toHaveBeenCalledWith(AdminRoleAssignmentEntity);
      expect(tx.roles.findOne).toHaveBeenCalledWith({ where: { id: roleId } });
      expect(tx.roles.softRemove).toHaveBeenCalledWith(expect.objectContaining({ id: roleId }));
      expect(tx.rolePermissions.delete).toHaveBeenCalledWith({ roleId });
      expect(tx.adminRoles.delete).toHaveBeenCalledWith({ roleId });
      expect(roles.findOne).not.toHaveBeenCalled();
      expect(rolePermissions.delete).not.toHaveBeenCalled();
      expect(adminRoles.delete).not.toHaveBeenCalled();
    });

    it('事务内角色不存在时抛出领域错误且不清理关系', async () => {
      const { repository, tx } = harness();
      tx.roles.findOne.mockResolvedValue(null);

      await expectDomainError(repository.softDelete(roleId), new DomainNotFoundError('角色'));
      expect(tx.roles.softRemove).not.toHaveBeenCalled();
      expect(tx.rolePermissions.delete).not.toHaveBeenCalled();
      expect(tx.adminRoles.delete).not.toHaveBeenCalled();
    });

    it('事务启动失败时不吞异常', async () => {
      const { repository, tx } = harness();
      const error = new Error('事务启动失败');
      tx.transaction.mockRejectedValue(error);

      await expect(repository.softDelete(roleId)).rejects.toBe(error);
      expect(tx.roles.findOne).not.toHaveBeenCalled();
    });

    it('软删除失败时不继续清理关系', async () => {
      const { repository, tx } = harness();
      const error = new Error('软删除失败');
      tx.roles.softRemove.mockRejectedValue(error);

      await expect(repository.softDelete(roleId)).rejects.toBe(error);
      expect(tx.rolePermissions.delete).not.toHaveBeenCalled();
      expect(tx.adminRoles.delete).not.toHaveBeenCalled();
    });

    it('权限关系清理失败时向事务传播异常且不继续清理管理员关系', async () => {
      const { repository, tx } = harness();
      const error = new Error('权限关系清理失败');
      tx.rolePermissions.delete.mockRejectedValue(error);

      await expect(repository.softDelete(roleId)).rejects.toBe(error);
      expect(tx.adminRoles.delete).not.toHaveBeenCalled();
    });

    it('管理员关系清理失败时向事务传播原异常', async () => {
      const { repository, tx } = harness();
      const error = new Error('管理员关系清理失败');
      tx.adminRoles.delete.mockRejectedValue(error);

      await expect(repository.softDelete(roleId)).rejects.toBe(error);
    });
  });

  describe('bindPermissions', () => {
    it('去重后仅保存当前角色的新权限关系，输入保持不变', async () => {
      const { repository, rolePermissions } = harness();
      const ids = [permissionId, '12', permissionId];
      rolePermissions.find.mockResolvedValue([permissionRelation(roleId, '11')]);

      await expect(repository.bindPermissions(roleId, ids)).resolves.toBeUndefined();
      expect(rolePermissions.find).toHaveBeenCalledWith({ where: { roleId } });
      expect(rolePermissions.create.mock.calls).toEqual([[{ roleId, permissionId }], [{ roleId, permissionId: '12' }]]);
      expect(rolePermissions.save).toHaveBeenCalledWith([
        expect.objectContaining({ roleId, permissionId }),
        expect.objectContaining({ roleId, permissionId: '12' })
      ]);
      expect(ids).toEqual([permissionId, '12', permissionId]);
    });

    it('权限已存在时整批拒绝，不重复写入也不部分绑定', async () => {
      const { repository, rolePermissions } = harness();
      rolePermissions.find.mockResolvedValue([permissionRelation(9007199254740993n, 9007199254740995n)]);

      await expectDomainError(
        repository.bindPermissions(roleId, ['new-permission', permissionId]),
        new DomainConflictError('角色权限关系')
      );
      expect(rolePermissions.create).not.toHaveBeenCalled();
      expect(rolePermissions.save).not.toHaveBeenCalled();
    });

    it('空权限列表仍校验角色但不读写关系', async () => {
      const { repository, roles, rolePermissions } = harness();

      await expect(repository.bindPermissions(roleId, [])).resolves.toBeUndefined();
      expect(roles.findOne).toHaveBeenCalledWith({ where: { id: roleId } });
      expect(rolePermissions.find).not.toHaveBeenCalled();
      expect(rolePermissions.save).not.toHaveBeenCalled();
    });

    it.each<{ ids: string[] }>([{ ids: [] }, { ids: [permissionId] }])('角色不存在时拒绝绑定 $ids', async ({ ids }) => {
      const { repository, roles, rolePermissions } = harness();
      roles.findOne.mockResolvedValue(null);

      await expectDomainError(repository.bindPermissions(roleId, ids), new DomainNotFoundError('角色'));
      expect(rolePermissions.find).not.toHaveBeenCalled();
      expect(rolePermissions.save).not.toHaveBeenCalled();
    });

    it('并发插入导致的唯一键冲突转换为关系领域冲突', async () => {
      const { repository, rolePermissions } = harness();
      rolePermissions.save.mockRejectedValue(duplicateError());

      await expectDomainError(
        repository.bindPermissions(roleId, [permissionId]),
        new DomainConflictError('角色权限关系')
      );
    });

    it('读取现有权限失败时不吞异常也不写入', async () => {
      const { repository, rolePermissions } = harness();
      const error = new Error('权限关系查询失败');
      rolePermissions.find.mockRejectedValue(error);

      await expect(repository.bindPermissions(roleId, [permissionId])).rejects.toBe(error);
      expect(rolePermissions.save).not.toHaveBeenCalled();
    });

    it('绑定保存失败时透传原异常', async () => {
      const { repository, rolePermissions } = harness();
      const error = new Error('绑定保存失败');
      rolePermissions.save.mockRejectedValue(error);

      await expect(repository.bindPermissions(roleId, [permissionId])).rejects.toBe(error);
    });
  });

  describe('unbindPermissions', () => {
    it('去重后按角色及权限集合解除绑定，不查询权限目录且不修改输入', async () => {
      const { repository, rolePermissions } = harness();
      const ids = [permissionId, '12', permissionId];

      await expect(repository.unbindPermissions(roleId, ids)).resolves.toBeUndefined();
      expect(rolePermissions.delete).toHaveBeenCalledWith({ roleId, permissionId: In([permissionId, '12']) });
      expect(rolePermissions.find).not.toHaveBeenCalled();
      expect(ids).toEqual([permissionId, '12', permissionId]);
    });

    it('空权限列表仍校验角色但不删除关系', async () => {
      const { repository, roles, rolePermissions } = harness();

      await expect(repository.unbindPermissions(roleId, [])).resolves.toBeUndefined();
      expect(roles.findOne).toHaveBeenCalledWith({ where: { id: roleId } });
      expect(rolePermissions.delete).not.toHaveBeenCalled();
    });

    it.each<{ ids: string[] }>([{ ids: [] }, { ids: [permissionId] }])('角色不存在时拒绝解绑 $ids', async ({ ids }) => {
      const { repository, roles, rolePermissions } = harness();
      roles.findOne.mockResolvedValue(null);

      await expectDomainError(repository.unbindPermissions(roleId, ids), new DomainNotFoundError('角色'));
      expect(rolePermissions.delete).not.toHaveBeenCalled();
    });

    it('解绑失败时透传原异常', async () => {
      const { repository, rolePermissions } = harness();
      const error = new Error('权限关系删除失败');
      rolePermissions.delete.mockRejectedValue(error);

      await expect(repository.unbindPermissions(roleId, [permissionId])).rejects.toBe(error);
    });
  });
});
