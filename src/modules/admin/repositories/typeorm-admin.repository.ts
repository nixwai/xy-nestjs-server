import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull } from 'typeorm';
import type { Repository } from 'typeorm';
import { DomainConflictError, DomainNotFoundError } from '#/common/errors/index.js';
import { AdminEntity } from '../entities/admin.entity.js';
import { AdminRoleAssignmentEntity } from '../entities/admin-role-assignment.entity.js';
import { AdminSessionEntity } from '../entities/admin-session.entity.js';
import type { AdminRepository } from './admin-repository.port.js';
import { AdminListQueryDto } from '../dto/index.js';
import type { PageResult } from '#/common/types/index.js';
import type { AdminCreateInput, AdminRecord, AdminUpdateInput } from '../types/admin.types.js';
/** 使用 TypeORM 保存管理员账户和角色关系。 */
@Injectable()
export class TypeOrmAdminRepository implements AdminRepository {
  constructor(
    @InjectRepository(AdminEntity)
    private readonly admins: Repository<AdminEntity>,
    @InjectRepository(AdminRoleAssignmentEntity)
    private readonly adminRoles: Repository<AdminRoleAssignmentEntity>,
    @InjectRepository(AdminSessionEntity)
    private readonly adminSessions: Repository<AdminSessionEntity>
  ) {}

  /** 按用户名查询未软删除的管理员。 */
  async findByUsername(username: string): Promise<AdminRecord | null> {
    const item = await this.admins.findOne({
      where: { username }
    });
    return item ? this.toRecord(item) : null;
  }

  /** 按 ID 查询未软删除的管理员。 */
  async findById(id: string): Promise<AdminRecord | null> {
    const item = await this.admins.findOne({
      where: { id }
    });
    return item ? this.toRecord(item) : null;
  }

  /** 按筛选条件分页查询未软删除管理员，按创建时间和 ID 倒序返回。 */
  async list(query: AdminListQueryDto = new AdminListQueryDto()): Promise<PageResult<AdminRecord>> {
    const builder = this.admins
      .createQueryBuilder('admin')
      .orderBy('admin.createdAt', 'DESC')
      .addOrderBy('admin.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize);
    const id = query.id?.trim();
    const username = query.username?.trim();
    if (id) builder.andWhere('admin.id LIKE :id', { id: `%${id}%` });
    if (username) builder.andWhere('admin.username LIKE :username', { username: `%${username}%` });
    if (query.isActive !== undefined) {
      builder.andWhere('admin.isActive = :isActive', { isActive: query.isActive });
    }
    if (query.isRoot !== undefined) {
      builder.andWhere('admin.isRoot = :isRoot', { isRoot: query.isRoot });
    }
    const [items, total] = await builder.getManyAndCount();
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
    return {
      items: items.map(item => this.toRecord(item)),
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1 && total > 0
    };
  }

  /** 创建管理员；用户名重复时抛出 DomainConflictError。 */
  async create(input: AdminCreateInput): Promise<AdminRecord> {
    try {
      const item = await this.admins.save(
        this.admins.create({
          ...input,
          isActive: true,
          isRoot: input.isRoot ?? false,
          deletedAt: null
        })
      );
      return this.toRecord(item);
    } catch (error: unknown) {
      if (this.isDuplicate(error)) {
        throw new DomainConflictError('管理员用户名');
      }
      throw error;
    }
  }

  /** 更新管理员；用户名重复时抛出 DomainConflictError，目标不存在时抛出 DomainNotFoundError。 */
  async update(id: string, input: AdminUpdateInput): Promise<AdminRecord> {
    const item = await this.findEntityOrThrow(id);
    this.admins.merge(item, input);
    try {
      return this.toRecord(await this.admins.save(item));
    } catch (error: unknown) {
      if (this.isDuplicate(error)) {
        throw new DomainConflictError('管理员用户名');
      }
      throw error;
    }
  }

  /** 软删除管理员，并清理角色关系、撤销尚未撤销的会话。 */
  async softDelete(id: string): Promise<void> {
    const item = await this.findEntityOrThrow(id);
    const deletedAt = new Date();
    await this.admins.softRemove(item);
    await this.adminRoles.delete({ adminId: id });
    await this.adminSessions.update(
      { adminId: id, revokedAt: IsNull() },
      { revokedAt: deletedAt, lastUsedAt: deletedAt }
    );
  }

  /** 统计未软删除、启用且为根管理员的数量。 */
  async countActiveRoots(): Promise<number> {
    return this.admins.count({
      where: { isActive: true, isRoot: true }
    });
  }

  /** 查询管理员已绑定的角色 ID；管理员不存在时抛出 DomainNotFoundError。 */
  async listRoleIds(adminId: string): Promise<string[]> {
    await this.findEntityOrThrow(adminId);
    const items = await this.adminRoles.find({ where: { adminId } });
    return items.map(item => String(item.roleId));
  }

  /** 批量查询管理员角色 ID，并为每个输入 ID 返回一项，无角色时为空数组。 */
  async listRoleIdsByAdminIds(adminIds: string[]): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>(adminIds.map(id => [id, []]));
    if (!adminIds.length) {
      return result;
    }
    const items = await this.adminRoles
      .createQueryBuilder('adminRole')
      .where('adminRole.adminId IN (:...adminIds)', { adminIds })
      .getMany();
    for (const item of items) {
      const roleIds = result.get(String(item.adminId));
      if (roleIds) {
        result.set(String(item.adminId), [...roleIds, String(item.roleId)]);
      }
    }
    return result;
  }

  /** 为管理员绑定角色；关系重复时抛出 DomainConflictError。 */
  async bindRole(adminId: string, roleId: string): Promise<void> {
    await this.findEntityOrThrow(adminId);
    if (await this.adminRoles.findOne({ where: { adminId, roleId } })) {
      throw new DomainConflictError('管理员角色关系');
    }
    try {
      await this.adminRoles.save(this.adminRoles.create({ adminId, roleId }));
    } catch (error: unknown) {
      if (this.isDuplicate(error)) {
        throw new DomainConflictError('管理员角色关系');
      }
      throw error;
    }
  }

  /** 解除管理员角色绑定；绑定不存在时不做处理。 */
  async unbindRole(adminId: string, roleId: string): Promise<void> {
    await this.findEntityOrThrow(adminId);
    await this.adminRoles.delete({ adminId, roleId });
  }

  /** 按 ID 获取管理员实体，不存在时抛出 DomainNotFoundError。 */
  private async findEntityOrThrow(id: string): Promise<AdminEntity> {
    const item = await this.admins.findOne({
      where: { id }
    });
    if (!item) {
      throw new DomainNotFoundError('管理员');
    }
    return item;
  }

  /** 将 TypeORM 实体映射为管理员领域记录。 */
  private toRecord(item: AdminEntity): AdminRecord {
    return {
      id: String(item.id),
      username: item.username,
      passwordHash: item.passwordHash,
      passwordSalt: item.passwordSalt,
      isActive: item.isActive,
      isRoot: item.isRoot,
      deletedAt: item.deletedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    };
  }

  /** 判断异常是否为 MySQL 唯一键冲突。 */
  private isDuplicate(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
  }
}
