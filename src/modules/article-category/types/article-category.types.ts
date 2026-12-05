import type { PageQueryDto } from '#/common/dto/index.js';

/** 当前有效的单级文章分类记录。 */
export interface CategoryRecord {
  /** 记录唯一主键。 */
  id: string;
  /** 分类显示名称。 */
  name: string;
  /** 显示排序值，小值优先。 */
  sortOrder: number;
  /** 创建者管理员主键。 */
  createdBy: string;
  /** 创建者账号快照。 */
  createdByName: string;
  /** 创建时间。 */
  createdAt: Date;
  /** 最后修改时间。 */
  updatedAt: Date;
}

/** 分类创建时的可持久化字段。 */
export type CategoryCreateInput = Omit<CategoryRecord, 'id' | 'createdAt' | 'updatedAt'>;

/** 分类名称与排序的修改内容。 */
export type CategoryUpdateInput = Pick<CategoryRecord, 'name' | 'sortOrder'>;

/** 按名称、创建人和时间查询分类。 */
export interface CategoryQuery extends PageQueryDto {
  /** 分类名称查询关键词。 */
  name?: string;
  /** 创建人账号查询关键词。 */
  createdByName?: string;
  /** 创建时间筛选起点。 */
  createdFrom?: string;
  /** 创建时间筛选终点。 */
  createdTo?: string;
}

/** 文章编辑和查询可使用的稳定分类值。 */
export type CategoryOption = Pick<CategoryRecord, 'id' | 'name'>;

/** 分类删除前查询其他领域维护的资源引用。 */
export interface ArticleCategoryReferences {
  /** 判断外部资源是否仍引用该分类。 */
  hasReferences(categoryId: string): Promise<boolean>;
}
