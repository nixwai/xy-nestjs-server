import type { AdminListQueryDto } from '../dto/index.js';
import type { PageResult } from '#/common/types/index.js';
import type { AdminCreateInput, AdminRecord, AdminUpdateInput } from '../types/admin.types.js';
/** 管理员仓储注入令牌。 */
export const ADMIN_REPOSITORY = Symbol('ADMIN_REPOSITORY');
/** 管理员持久化访问契约。 */
export interface AdminRepository {
  /** 按用户名查询未软删除的管理员。 */
  findByUsername(username: string): Promise<AdminRecord | null>;
  /** 按管理员主键查询未软删除的记录。 */
  findById(id: string): Promise<AdminRecord | null>;
  /** 按查询条件分页查询未软删除的管理员。 */
  list(query: AdminListQueryDto): Promise<PageResult<AdminRecord>>;
  /** 创建管理员；用户名重复时抛出 DomainConflictError。 */
  create(input: AdminCreateInput): Promise<AdminRecord>;
  /** 更新管理员；用户名重复时抛出 DomainConflictError，目标不存在时抛出 DomainNotFoundError。 */
  update(id: string, input: AdminUpdateInput): Promise<AdminRecord>;
  /** 软删除管理员；目标不存在时抛出 DomainNotFoundError。 */
  softDelete(id: string): Promise<void>;
  /** 统计未软删除、启用且为根管理员的数量。 */
  countActiveRoots(): Promise<number>;
  /** 查询管理员已绑定的角色 ID；管理员不存在时抛出 DomainNotFoundError。 */
  listRoleIds(adminId: string): Promise<string[]>;
  /** 批量查询管理员角色 ID，并为每个输入 ID 返回一项，无角色时为空数组。 */
  listRoleIdsByAdminIds(adminIds: string[]): Promise<Map<string, string[]>>;
  /** 为管理员绑定角色；重复绑定抛出 DomainConflictError。 */
  bindRole(adminId: string, roleId: string): Promise<void>;
  /** 解除管理员角色绑定；绑定不存在时保持幂等。 */
  unbindRole(adminId: string, roleId: string): Promise<void>;
}

/** 管理员创建事务协调契约。 */
export const ADMIN_TRANSACTION_RUNNER = Symbol('ADMIN_TRANSACTION_RUNNER');
/** 在管理员仓储作用域内执行事务。 */
export interface AdminTransactionRunner {
  /** 执行管理员写入回调并提供仓储实例。 */
  run<T>(work: (repository: AdminRepository) => Promise<T>): Promise<T>;
}
