import type { RoleListQueryDto } from '../dto/index.js';
import type { PageResult } from '#/common/types/index.js';
import type { RoleCreateInput, RoleRecord, RoleUpdateInput } from '../types/role.types.js';
/** 角色仓储注入令牌。 */
export const ROLE_REPOSITORY = Symbol('ROLE_REPOSITORY');
/** 角色持久化访问契约。 */
export interface RoleRepository {
  /** 按查询条件分页查询未软删除角色。 */
  list(query: RoleListQueryDto): Promise<PageResult<RoleRecord>>;
  /** 按角色主键查询未软删除角色。 */
  findById(id: string): Promise<RoleRecord | null>;
  /** 按角色主键批量查询未软删除角色。 */
  findByIds(ids: string[]): Promise<RoleRecord[]>;
  /** 按角色编码查询未软删除角色。 */
  findByCode(code: string): Promise<RoleRecord | null>;
  /** 创建角色；角色编码重复时抛出 DomainConflictError。 */
  create(input: RoleCreateInput): Promise<RoleRecord>;
  /** 更新角色；角色不存在时抛出 DomainNotFoundError。 */
  update(id: string, input: RoleUpdateInput): Promise<RoleRecord>;
  /** 软删除角色；角色不存在时抛出 DomainNotFoundError。 */
  softDelete(id: string): Promise<void>;
  /** 批量为角色绑定权限；角色不存在时抛出 DomainNotFoundError，权限关系重复时抛出 DomainConflictError。 */
  bindPermissions(roleId: string, permissionIds: string[]): Promise<void>;
  /** 批量解除角色权限绑定；忽略不存在的绑定。 */
  unbindPermissions(roleId: string, permissionIds: string[]): Promise<void>;
}
