import { DomainConflictError, DomainNotFoundError } from '#/common/errors/index.js';
import { RoleListQueryDto } from '../dto/index.js';
import type { PageResult } from '#/common/types/index.js';
import type { RoleCreateInput, RoleRecord, RoleUpdateInput } from '../types/role.types.js';
import type { RoleRepository } from './role-repository.port.js';
/** 在单元测试中保存角色及其权限关系。 */
export class InMemoryRoleRepository implements RoleRepository {
  /** 以角色主键为键保存的内存角色记录。 */
  private readonly roles = new Map<string, RoleRecord>();
  /** 记录创建时间。 */
  private readonly createdAt = new Map<string, number>();
  /** 下一个可分配的内存记录标识。 */
  private nextId = 1;
  /** 按筛选条件和分页参数查询未软删除角色，按 ID 倒序返回。 */
  async list(query: RoleListQueryDto = new RoleListQueryDto()): Promise<PageResult<RoleRecord>> {
    const code = query.code?.trim().toLocaleLowerCase();
    const name = query.name?.trim().toLocaleLowerCase();
    const items = [...this.roles.values()]
      .filter(item => item.deletedAt === null)
      .filter(item => {
        if (code && !item.code.toLocaleLowerCase().includes(code)) return false;
        if (name && !item.name.toLocaleLowerCase().includes(name)) return false;
        if (query.isActive !== undefined && item.isActive !== query.isActive) return false;
        if (query.isSystem !== undefined && item.isSystem !== query.isSystem) return false;
        return true;
      })
      .sort((left, right) => Number(BigInt(right.id) - BigInt(left.id)));
    const total = items.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.pageSize);
    return {
      items: items.slice(query.skip, query.skip + query.pageSize).map(item => this.copy(item)),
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
    const item = this.roles.get(id);
    return item && item.deletedAt === null ? this.copy(item) : null;
  }

  /** 按输入 ID 顺序批量查询未软删除角色。 */
  async findByIds(ids: string[]): Promise<RoleRecord[]> {
    const records = await Promise.all(ids.map(id => this.findById(id)));
    return records.filter((item): item is RoleRecord => item !== null);
  }

  /** 按角色编码查询未软删除角色。 */
  async findByCode(code: string): Promise<RoleRecord | null> {
    const item = [...this.roles.values()].find(role => role.deletedAt === null && role.code === code);
    return item ? this.copy(item) : null;
  }

  /** 创建角色；角色编码重复时抛出 DomainConflictError。 */
  async create(input: RoleCreateInput): Promise<RoleRecord> {
    if (await this.findByCode(input.code)) {
      throw new DomainConflictError('角色编码');
    }
    const item: RoleRecord = {
      id: String(this.nextId++),
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      isActive: true,
      isSystem: false,
      isProtected: false,
      deletedAt: null,
      permissionIds: []
    };
    this.roles.set(item.id, item);
    this.createdAt.set(item.id, Date.now());
    return this.copy(item);
  }

  /** 更新角色；角色不存在时抛出 DomainNotFoundError。 */
  async update(id: string, input: RoleUpdateInput): Promise<RoleRecord> {
    const item = await this.findByIdOrThrow(id);
    const updated = { ...item, ...input };
    this.roles.set(id, updated);
    return this.copy(updated);
  }

  /** 软删除角色；角色不存在时抛出 DomainNotFoundError。 */
  async softDelete(id: string): Promise<void> {
    const item = await this.findByIdOrThrow(id);
    this.roles.set(id, { ...item, deletedAt: new Date() });
  }

  /** 批量为角色绑定权限；权限关系重复时抛出 DomainConflictError。 */
  async bindPermissions(roleId: string, permissionIds: string[]): Promise<void> {
    const item = await this.findByIdOrThrow(roleId);
    const uniquePermissionIds = [...new Set(permissionIds)];
    const existing = new Set(item.permissionIds);
    if (uniquePermissionIds.some(permissionId => existing.has(permissionId))) {
      throw new DomainConflictError('角色权限关系');
    }
    this.roles.set(roleId, {
      ...item,
      permissionIds: [...item.permissionIds, ...uniquePermissionIds]
    });
  }

  /** 批量解除角色权限绑定，忽略不存在的绑定。 */
  async unbindPermissions(roleId: string, permissionIds: string[]): Promise<void> {
    const item = await this.findByIdOrThrow(roleId);
    const toRemove = new Set(permissionIds);
    this.roles.set(roleId, {
      ...item,
      permissionIds: item.permissionIds.filter(id => !toRemove.has(id))
    });
  }

  /** 按角色 ID 获取未软删除角色，不存在时抛出 DomainNotFoundError。 */
  private async findByIdOrThrow(id: string): Promise<RoleRecord> {
    const item = await this.findById(id);
    if (!item) {
      throw new DomainNotFoundError('角色');
    }
    return item;
  }

  /** 复制角色记录及权限 ID 数组，避免调用方修改内部状态。 */
  private copy(item: RoleRecord): RoleRecord {
    return { ...item, permissionIds: [...item.permissionIds] };
  }
}
