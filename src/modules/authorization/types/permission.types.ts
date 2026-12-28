/** 权限目录中的权限记录。 */
export interface PermissionRecord {
  /** 权限主键。 */
  id: string;
  /** 权限编码。 */
  code: string;
  /** 权限名称。 */
  name: string;
  /** 权限描述。 */
  description: string | null;
  /** 权限分类。 */
  category: string;
  /** 权限是否允许分配给角色。 */
  isAssignable: boolean;
  /** 权限是否受系统保护。 */
  isProtected: boolean;
  /** 是否启用。 */
  isActive: boolean;
}

/** 权限注册表维护的权限定义，不包含数据库保存的启用状态。 */
export type RegisteredPermission = Omit<PermissionRecord, 'id' | 'isActive'>;
/** 权限定义字段更新输入，不包含权限编码。 */
export type PermissionDefinitionPatch = Partial<Omit<RegisteredPermission, 'code'>>;
/** 权限创建输入，包含完整权限定义。 */
export type PermissionCreateInput = Omit<PermissionRecord, 'id'>;
/** 按分类分组的权限目录。 */
export interface PermissionGroup {
  /** 权限分类标识。 */
  category: string;
  /** 权限分类展示名称。 */
  categoryName: string;
  /** 该分类下的权限记录。 */
  permissions: PermissionRecord[];
}
