import type {
  PermissionCreateInput,
  PermissionDefinitionPatch,
  PermissionRecord
} from '#/modules/authorization/types/permission.types.js';
/** 权限仓储注入令牌。 */
export const PERMISSION_REPOSITORY = Symbol('PERMISSION_REPOSITORY');
/** 权限持久化访问契约。 */
export interface PermissionRepository {
  /** 查询全部权限记录。 */
  list(): Promise<PermissionRecord[]>;
  /** 按权限主键查询权限记录。 */
  findById(id: string): Promise<PermissionRecord | null>;
  /** 按权限主键批量查询权限记录。 */
  findByIds(ids: string[]): Promise<PermissionRecord[]>;
  /** 按权限编码查询权限记录。 */
  findByCode(code: string): Promise<PermissionRecord | null>;
  /** 创建权限记录。 */
  create(input: PermissionCreateInput): Promise<PermissionRecord>;
  /** 更新权限定义字段；权限不存在时抛出 DomainNotFoundError。 */
  updateDefinition(id: string, patch: PermissionDefinitionPatch): Promise<PermissionRecord>;
  /** 设置权限启用状态；权限不存在时抛出 DomainNotFoundError。 */
  setActive(id: string, isActive: boolean): Promise<PermissionRecord>;
}
