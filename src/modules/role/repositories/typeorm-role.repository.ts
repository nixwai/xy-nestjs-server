import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { Repository } from 'typeorm';
import { DomainConflictError, DomainNotFoundError } from '#/common/errors/index.js';
import { RolePermissionAssignmentEntity } from '../entities/role-permission-assignment.entity.js';
import { AdminRoleAssignmentEntity } from '#/modules/admin/entities/admin-role-assignment.entity.js';
import { RoleEntity } from '../entities/role.entity.js';
import { RoleListQueryDto } from '../dto/index.js';
import type { PageResult } from '#/common/types/index.js';
import type { RoleCreateInput, RoleRecord, RoleUpdateInput } from '../types/role.types.js';
import type { RoleRepository } from './role-repository.port.js';
/** 使用 TypeORM 保存角色及其权限关系。 */
@Injectable()
export class TypeOrmRoleRepository implements RoleRepository {
  constructor(
    @InjectRepository(RoleEntity)
    private readonly roles: Repository<RoleEntity>,
    @InjectRepository(RolePermissionAssignmentEntity)
    private readonly rolePermissions: Repository<RolePermissionAssignmentEntity>,
    @InjectRepository(AdminRoleAssignmentEntity)
    private readonly adminRoles: Repository<AdminRoleAssignmentEntity>
  ) {}

  /** 按筛选条件分页查询未软删除角色，按创建时间和 ID 倒序返回。 */
  async list(query: RoleListQueryDto = new RoleListQueryDto()): Promise<PageResult<RoleRecord>> {
    const builder = this.roles
      .createQueryBuilder('role')
      .orderBy('role.createdAt', 'DESC')
      .addOrderBy('role.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize);
    const code = query.code?.trim();
    const name = query.name?.trim();
    if (code) builder.andWhere('role.code LIKE :code', { code: `%${code}%` });
    if (name) builder.andWhere('role.name LIKE :name', { name: `%${name}%` });
    if (query.isActive !== undefined) {
      builder.andWhere('role.isActive = :isActive', { isActive: query.isActive });
    }
    if (query.isSystem !== undefined) {
      builder.andWhere('role.isSystem = :isSystem', { isSystem: query.isSystem });
    }
    const [items, total] = await builder.getManyAndCount();
    const pageItems = await this.toRecords(items);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
    return {
      items: pageItems,
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && total > 0
    };
  }

  /** 按角色主键查询未软删除角色。 */
  async findById(id: string): Promise<RoleRecord | null> {
    const item = await this.roles.findOne({ where: { id } });
    return item ? (await this.toRecords([item]))[0] : null;
  }

  /** 按输入 ID 顺序批量查询未软删除角色，跳过不存在的记录。 */
  async findByIds(ids: string[]): Promise<RoleRecord[]> {
    if (!ids.length) {
      return [];
    }
    const items = await this.roles.createQueryBuilder('role').where('role.id IN (:...ids)', { ids }).getMany();
    const records = new Map((await this.toRecords(items)).map(item => [item.id, item]));
    return ids.flatMap(id => {
      const item = records.get(id);
      return item ? [item] : [];
    });
  }

  /** 按角色编码查询未软删除角色。 */
  async findByCode(code: string): Promise<RoleRecord | null> {
    const item = await this.roles.findOne({ where: { code } });
    return item ? (await this.toRecords([item]))[0] : null;
  }

  /** 创建角色；角色编码重复时抛出 DomainConflictError。 */
  async create(input: RoleCreateInput): Promise<RoleRecord> {
    try {
      const item = await this.roles.save(
        this.roles.create({
          ...input,
          description: input.description ?? null,
          isActive: true,
          isSystem: false,
          isProtected: false,
          deletedAt: null
        })
      );
      return this.toRecord(item);
    } catch (error: unknown) {
      if (this.isDuplicate(error)) {
        throw new DomainConflictError('角色编码');
      }
      throw error;
    }
  }

  /** 更新角色；角色不存在时抛出 DomainNotFoundError。 */
  async update(id: string, input: RoleUpdateInput): Promise<RoleRecord> {
    const item = await this.findEntityOrThrow(id);
    this.roles.merge(item, input);
    return this.toRecord(await this.roles.save(item));
  }

  /** 软删除角色，并移除其权限和管理员角色关系。 */
  async softDelete(id: string): Promise<void> {
    await this.roles.manager.transaction(async manager => {
      const roles = manager.getRepository(RoleEntity);
      const rolePermissions = manager.getRepository(RolePermissionAssignmentEntity);
      const adminRoles = manager.getRepository(AdminRoleAssignmentEntity);
      const item = await roles.findOne({ where: { id } });
      if (!item) {
        throw new DomainNotFoundError('角色');
      }
      await roles.softRemove(item);
      await rolePermissions.delete({ roleId: id });
      await adminRoles.delete({ roleId: id });
    });
  }

  /** 批量为角色绑定权限；角色不存在时抛出 DomainNotFoundError，权限关系重复时抛出 DomainConflictError。 */
  async bindPermissions(roleId: string, permissionIds: string[]): Promise<void> {
    await this.findEntityOrThrow(roleId);
    const uniquePermissionIds = [...new Set(permissionIds)];
    if (!uniquePermissionIds.length) return;

    const existingRelations = await this.rolePermissions.find({ where: { roleId } });
    const existing = new Set(existingRelations.map(item => String(item.permissionId)));
    if (uniquePermissionIds.some(permissionId => existing.has(permissionId))) {
      throw new DomainConflictError('角色权限关系');
    }

    try {
      await this.rolePermissions.save(
        uniquePermissionIds.map(permissionId => this.rolePermissions.create({ roleId, permissionId }))
      );
    } catch (error: unknown) {
      if (this.isDuplicate(error)) {
        throw new DomainConflictError('角色权限关系');
      }
      throw error;
    }
  }

  /** 批量解除角色权限绑定，不校验权限目录，忽略不存在的绑定。 */
  async unbindPermissions(roleId: string, permissionIds: string[]): Promise<void> {
    await this.findEntityOrThrow(roleId);
    const uniquePermissionIds = [...new Set(permissionIds)];
    if (!uniquePermissionIds.length) return;
    await this.rolePermissions.delete({ roleId, permissionId: In(uniquePermissionIds) });
  }

  /** 按 ID 获取角色实体，不存在时抛出 DomainNotFoundError。 */
  private async findEntityOrThrow(id: string): Promise<RoleEntity> {
    const item = await this.roles.findOne({ where: { id } });
    if (!item) {
      throw new DomainNotFoundError('角色');
    }
    return item;
  }

  /** 批量加载角色权限关系并转换为角色领域记录。 */
  private async toRecords(items: RoleEntity[]): Promise<RoleRecord[]> {
    if (!items.length) {
      return [];
    }
    const relations = await this.rolePermissions.find({
      where: items.map(({ id }) => ({ roleId: id }))
    });
    const permissionIds = new Map<string, string[]>();
    for (const relation of relations) {
      const current = permissionIds.get(String(relation.roleId)) ?? [];
      permissionIds.set(String(relation.roleId), [...current, String(relation.permissionId)]);
    }
    return items.map(item => this.toRecord(item, permissionIds.get(String(item.id)) ?? []));
  }

  /** 将 TypeORM 角色实体映射为领域记录。 */
  private toRecord(item: RoleEntity, permissionIds: string[] = []): RoleRecord {
    return {
      id: String(item.id),
      code: item.code,
      name: item.name,
      description: item.description,
      isActive: item.isActive,
      isSystem: item.isSystem,
      isProtected: item.isProtected,
      deletedAt: item.deletedAt,
      permissionIds: [...permissionIds]
    };
  }

  /** 判断异常是否为 MySQL 唯一键冲突。 */
  private isDuplicate(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
  }
}
