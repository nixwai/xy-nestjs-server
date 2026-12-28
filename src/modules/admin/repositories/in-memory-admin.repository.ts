import { DomainConflictError, DomainNotFoundError } from '#/common/errors/index.js';
import { AdminListQueryDto } from '../dto/index.js';
import type { AdminRepository } from './admin-repository.port.js';
import type { PageResult } from '#/common/types/index.js';
import type { AdminCreateInput, AdminRecord, AdminUpdateInput } from '../types/admin.types.js';
/** 在单元测试中保存管理员账户和角色关系。 */
export class InMemoryAdminRepository implements AdminRepository {
  /** 以管理员 ID 为键保存的内存记录。 */
  private readonly admins = new Map<string, AdminRecord>();
  /** 以“管理员 ID:角色 ID”保存的角色关系。 */
  private readonly adminRoles = new Set<string>();
  /** 下一个可分配的内存记录标识。 */
  private nextId = 1;
  /** 按用户名查询未软删除的管理员。 */
  async findByUsername(username: string): Promise<AdminRecord | null> {
    return [...this.admins.values()].find(item => item.deletedAt === null && item.username === username) ?? null;
  }

  /** 按 ID 查询未软删除的管理员。 */
  async findById(id: string): Promise<AdminRecord | null> {
    const item = this.admins.get(id);
    return item && item.deletedAt === null ? { ...item } : null;
  }

  /** 按筛选条件和分页参数查询未软删除的管理员，按 ID 倒序返回。 */
  async list(query: AdminListQueryDto = new AdminListQueryDto()): Promise<PageResult<AdminRecord>> {
    const id = query.id?.trim().toLocaleLowerCase();
    const username = query.username?.trim().toLocaleLowerCase();
    const items = [...this.admins.values()]
      .filter(item => item.deletedAt === null)
      .filter(item => {
        if (id && !item.id.toLocaleLowerCase().includes(id)) return false;
        if (username && !item.username.toLocaleLowerCase().includes(username)) return false;
        if (query.isActive !== undefined && item.isActive !== query.isActive) return false;
        if (query.isRoot !== undefined && item.isRoot !== query.isRoot) return false;
        return true;
      })
      .sort((left, right) => Number(BigInt(right.id) - BigInt(left.id)));
    const total = items.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
    return {
      items: items.slice(query.skip, query.skip + query.pageSize).map(item => ({ ...item })),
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
    if (await this.findByUsername(input.username)) {
      throw new DomainConflictError('管理员用户名');
    }
    const now = new Date();
    const item: AdminRecord = {
      id: String(this.nextId++),
      username: input.username,
      passwordHash: input.passwordHash,
      passwordSalt: input.passwordSalt,
      isRoot: input.isRoot ?? false,
      isActive: true,
      deletedAt: null,
      createdAt: now,
      updatedAt: now
    };
    this.admins.set(item.id, item);
    return { ...item };
  }

  /** 更新未软删除管理员；用户名重复时抛出 DomainConflictError，不存在时抛出 DomainNotFoundError。 */
  async update(id: string, input: AdminUpdateInput): Promise<AdminRecord> {
    const item = await this.findByIdOrThrow(id);
    if (input.username && input.username !== item.username && (await this.findByUsername(input.username)))
      throw new DomainConflictError('管理员用户名');
    const updated = { ...item, ...input, updatedAt: new Date() };
    this.admins.set(id, updated);
    return { ...updated };
  }

  /** 软删除管理员并移除其角色关系。 */
  async softDelete(id: string): Promise<void> {
    const item = await this.findByIdOrThrow(id);
    const deletedAt = new Date();
    this.admins.set(id, {
      ...item,
      deletedAt,
      updatedAt: deletedAt
    });
    for (const relation of this.adminRoles) {
      if (relation.startsWith(`${id}:`)) {
        this.adminRoles.delete(relation);
      }
    }
  }

  /** 统计未软删除、启用且为根管理员的数量。 */
  async countActiveRoots(): Promise<number> {
    return [...this.admins.values()].filter(item => item.deletedAt === null && item.isActive && item.isRoot).length;
  }

  /** 查询管理员已绑定的角色 ID；管理员不存在时抛出 DomainNotFoundError。 */
  async listRoleIds(adminId: string): Promise<string[]> {
    await this.findByIdOrThrow(adminId);
    return [...this.adminRoles]
      .filter(item => item.startsWith(`${adminId}:`))
      .map(item => item.slice(adminId.length + 1));
  }

  /** 批量查询管理员角色 ID，并为每个输入 ID 返回一项，无角色时为空数组。 */
  async listRoleIdsByAdminIds(adminIds: string[]): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>(adminIds.map(id => [id, []]));
    for (const key of this.adminRoles) {
      const separator = key.indexOf(':');
      const adminId = key.slice(0, separator);
      const roleId = key.slice(separator + 1);
      const roleIds = result.get(adminId);
      if (roleIds) {
        result.set(adminId, [...roleIds, roleId]);
      }
    }
    return result;
  }

  /** 为管理员绑定角色；关系重复时抛出 DomainConflictError。 */
  async bindRole(adminId: string, roleId: string): Promise<void> {
    await this.findByIdOrThrow(adminId);
    const key = `${adminId}:${roleId}`;
    if (this.adminRoles.has(key)) {
      throw new DomainConflictError('管理员角色关系');
    }
    this.adminRoles.add(key);
  }

  /** 解除管理员角色绑定；绑定不存在时不做处理。 */
  async unbindRole(adminId: string, roleId: string): Promise<void> {
    await this.findByIdOrThrow(adminId);
    this.adminRoles.delete(`${adminId}:${roleId}`);
  }

  /** 按 ID 获取未软删除的管理员，不存在时抛出 DomainNotFoundError。 */
  private async findByIdOrThrow(id: string): Promise<AdminRecord> {
    const item = await this.findById(id);
    if (!item) {
      throw new DomainNotFoundError('管理员');
    }
    return item;
  }
}
