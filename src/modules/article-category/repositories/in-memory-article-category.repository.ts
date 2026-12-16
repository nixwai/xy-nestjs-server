import { Inject, Injectable } from '@nestjs/common';
import { DomainConflictError } from '#/common/errors/index.js';
import type { PageResult } from '#/common/types/index.js';
import { createPageResult } from '#/common/utils/index.js';
import { MemoryTransactionContext } from '#/shared/transactions/index.js';
import type {
  CategoryCreateInput,
  CategoryOption,
  CategoryQuery,
  CategoryRecord,
  CategoryUpdateInput
} from '../types/article-category.types.js';
import type { ArticleCategoryStore, ArticleCategoryTransactionRunner } from './article-category-repository.port.js';

type CategoryStateRecord = CategoryRecord & { deletedAt: Date | null };
interface CategoryState {
  categories: Map<string, CategoryStateRecord>;
  sequence: number;
}
const CATEGORY_STATE = Symbol('CATEGORY_STATE');
function toRecord({ deletedAt: _deletedAt, ...record }: CategoryStateRecord): CategoryRecord {
  return structuredClone(record);
}

/** 保存分类自身数据，写入使用共享事务快照。 */
@Injectable()
export class InMemoryArticleCategoryRepository implements ArticleCategoryStore, ArticleCategoryTransactionRunner {
  /** 注入与内容仓储共用的事务上下文。 */
  constructor(@Inject(MemoryTransactionContext) private readonly context: MemoryTransactionContext) {}

  private get state(): CategoryState {
    return this.context.getState(CATEGORY_STATE, () => ({ categories: new Map(), sequence: 0 }));
  }

  /** 在共享快照中执行原子写入，失败时回滚当前事务。 */
  run<T>(work: (store: ArticleCategoryStore) => Promise<T>): Promise<T> {
    return this.context.run(() => work(this));
  }

  /** 按名称、创建者和时间筛选有效分类，按顺序及主键分页。 */
  async list(query: CategoryQuery): Promise<PageResult<CategoryRecord>> {
    const matches = [...this.state.categories.values()].filter(item => this.matches(item, query));
    matches.sort((left, right) => left.sortOrder - right.sortOrder || Number(left.id) - Number(right.id));
    return createPageResult(
      matches.slice(query.skip, query.skip + query.pageSize).map(toRecord),
      matches.length,
      query
    );
  }

  /** 查询有效分类；事务中的读取使用当前共享快照。 */
  async findById(id: string, _lock = false): Promise<CategoryRecord | null> {
    const category = this.activeCategory(id);
    return category ? toRecord(category) : null;
  }

  /** 批量读取有效分类的 ID 和名称，忽略不存在和重复的 ID。 */
  async findByIds(ids: readonly string[]): Promise<CategoryOption[]> {
    return [...new Set(ids)].flatMap(id => {
      const category = this.activeCategory(id);
      return category ? [{ id: category.id, name: category.name }] : [];
    });
  }

  /** 创建名称不与其他有效分类重复的分类。 */
  create(input: CategoryCreateInput): Promise<CategoryRecord> {
    return this.context.run(async () => {
      this.assertNameAvailable(input.name);
      const now = new Date();
      const category = {
        ...structuredClone(input),
        id: String(++this.state.sequence),
        createdAt: now,
        updatedAt: now,
        deletedAt: null
      };
      this.state.categories.set(category.id, category);
      return toRecord(category);
    });
  }

  /** 更新有效分类名称和顺序，不恢复已删除分类。 */
  update(id: string, input: CategoryUpdateInput): Promise<void> {
    return this.context.run(async () => {
      const category = this.activeCategory(id);
      if (!category) return;
      this.assertNameAvailable(input.name, id);
      this.state.categories.set(id, {
        ...category,
        name: input.name,
        sortOrder: input.sortOrder,
        updatedAt: new Date()
      });
    });
  }

  /** 软删除分类并释放其名称，不修改其他资源。 */
  softDelete(id: string): Promise<void> {
    return this.context.run(async () => {
      const category = this.activeCategory(id);
      if (!category) return;
      const now = new Date();
      this.state.categories.set(id, { ...category, deletedAt: now, updatedAt: now });
    });
  }

  private activeCategory(id: string): CategoryStateRecord | null {
    const category = this.state.categories.get(id);
    return category?.deletedAt === null ? category : null;
  }
  /** 按二进制名称比较，忽略字符串末尾的 ASCII 空格。 */
  private assertNameAvailable(name: string, exceptId?: string): void {
    const key = name.replace(/ +$/, '');
    const exists = [...this.state.categories.values()].some(
      item => item.deletedAt === null && item.id !== exceptId && item.name.replace(/ +$/, '') === key
    );
    if (exists) throw new DomainConflictError('分类名称');
  }
  private matches(item: CategoryStateRecord, query: CategoryQuery): boolean {
    return (
      item.deletedAt === null &&
      (!query.name || item.name.toLowerCase().includes(query.name.toLowerCase())) &&
      (!query.createdByName || item.createdByName.toLowerCase().includes(query.createdByName.toLowerCase())) &&
      (!query.createdFrom || item.createdAt >= new Date(query.createdFrom)) &&
      (!query.createdTo || item.createdAt <= new Date(query.createdTo))
    );
  }
}
