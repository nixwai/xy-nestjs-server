import type { PageResult } from '#/common/types/index.js';
import type {
  CategoryCreateInput,
  CategoryOption,
  CategoryQuery,
  CategoryRecord,
  CategoryUpdateInput
} from '../types/article-category.types.js';

/** 分类持久化访问令牌。 */
export const ARTICLE_CATEGORY_STORE = Symbol('ARTICLE_CATEGORY_STORE');
/** 分类原子操作执行令牌。 */
export const ARTICLE_CATEGORY_TRANSACTION_RUNNER = Symbol('ARTICLE_CATEGORY_TRANSACTION_RUNNER');
/** 分类删除时使用的外部引用查询令牌。 */
export const ARTICLE_CATEGORY_REFERENCES = Symbol('ARTICLE_CATEGORY_REFERENCES');

/** 仅维护文章分类自身的数据和生命周期。 */
export interface ArticleCategoryStore {
  /** 分页查询未删除分类。 */
  list(query: CategoryQuery): Promise<PageResult<CategoryRecord>>;
  /** 读取有效分类，可在当前事务中锁定。 */
  findById(id: string, lock?: boolean): Promise<CategoryRecord | null>;
  /** 批量读取分类的公开标识和名称。 */
  findByIds(ids: readonly string[]): Promise<CategoryOption[]>;
  /** 新增分类并保证有效名称唯一。 */
  create(input: CategoryCreateInput): Promise<CategoryRecord>;
  /** 修改有效分类的名称和排序。 */
  update(id: string, input: CategoryUpdateInput): Promise<void>;
  /** 软删除分类并释放有效名称。 */
  softDelete(id: string): Promise<void>;
}

/** 在共享事务上下文中维护分类不变量。 */
export interface ArticleCategoryTransactionRunner {
  /** 在共享事务中原子提交或回滚分类操作。 */
  run<T>(work: (store: ArticleCategoryStore) => Promise<T>): Promise<T>;
}
