import { Inject, Injectable } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { DomainConflictError } from '#/common/errors/index.js';
import type { PageResult } from '#/common/types/index.js';
import { createPageResult, getMysqlDuplicateKey } from '#/common/utils/index.js';
import { TypeOrmTransactionContext } from '#/shared/transactions/index.js';
import { ArticleCategoryEntity } from '../entities/article-category.entity.js';
import type {
  CategoryCreateInput,
  CategoryOption,
  CategoryQuery,
  CategoryRecord,
  CategoryUpdateInput
} from '../types/article-category.types.js';
import type { ArticleCategoryStore } from './article-category-repository.port.js';

function toRecord({
  id,
  name,
  sortOrder,
  createdBy,
  createdByName,
  createdAt,
  updatedAt
}: ArticleCategoryEntity): CategoryRecord {
  return { id, name, sortOrder, createdBy, createdByName, createdAt, updatedAt };
}
function rethrowDuplicate(error: unknown): never {
  if (getMysqlDuplicateKey(error)) throw new DomainConflictError('分类名称');
  throw error;
}

/** 只维护分类数据，所有查询使用当前事务管理器。 */
@Injectable()
export class TypeOrmArticleCategoryRepository implements ArticleCategoryStore {
  /** 注入与内容仓储共用的事务上下文。 */
  constructor(@Inject(TypeOrmTransactionContext) private readonly context: TypeOrmTransactionContext) {}

  private get categories(): Repository<ArticleCategoryEntity> {
    return this.context.getRepository(ArticleCategoryEntity);
  }

  /** 按名称、创建者和时间筛选有效分类，按顺序及主键分页。 */
  async list(query: CategoryQuery): Promise<PageResult<CategoryRecord>> {
    const builder = this.categories.createQueryBuilder('category');
    for (const field of ['name', 'createdByName'] as const) {
      const value = query[field];
      if (value)
        builder.andWhere(`LOCATE(CAST(LOWER(:${field}) AS BINARY), CAST(LOWER(category.${field}) AS BINARY)) > 0`, {
          [field]: value
        });
    }
    if (query.createdFrom) builder.andWhere('category.createdAt >= :from', { from: new Date(query.createdFrom) });
    if (query.createdTo) builder.andWhere('category.createdAt <= :to', { to: new Date(query.createdTo) });
    const [items, total] = await builder
      .orderBy('category.sortOrder', 'ASC')
      .addOrderBy('category.id', 'ASC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return createPageResult(items.map(toRecord), total, query);
  }

  /** 查询有效分类，需要写锁时仅锁定该分类行。 */
  async findById(id: string, lock = false): Promise<CategoryRecord | null> {
    const builder = this.categories.createQueryBuilder('category').where('category.id = :id', { id });
    if (lock) builder.setLock('pessimistic_write');
    const category = await builder.getOne();
    return category ? toRecord(category) : null;
  }

  /** 批量读取有效分类的 ID 和名称，忽略不存在和重复的 ID。 */
  async findByIds(ids: readonly string[]): Promise<CategoryOption[]> {
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return [];
    const categories = await this.categories
      .createQueryBuilder('category')
      .select(['category.id', 'category.name'])
      .where('category.id IN (:...ids)', { ids: uniqueIds })
      .getMany();
    return categories.map(({ id, name }) => ({ id, name }));
  }

  /** 创建分类，将有效名称唯一键冲突转换为领域冲突。 */
  async create(input: CategoryCreateInput): Promise<CategoryRecord> {
    try {
      const { raw } = await this.categories.createQueryBuilder().insert().values(input).updateEntity(false).execute();
      const id: unknown = raw?.insertId;
      if (typeof id !== 'string' && typeof id !== 'number') throw new Error('分类记录插入未返回主键');
      return toRecord(await this.categories.findOneByOrFail({ id: String(id) }));
    } catch (error) {
      rethrowDuplicate(error);
    }
  }

  /** 修改有效分类名称和顺序，不恢复已删除分类。 */
  async update(id: string, input: CategoryUpdateInput): Promise<void> {
    try {
      await this.categories
        .createQueryBuilder()
        .update()
        .set({ name: input.name, sortOrder: input.sortOrder, updatedAt: () => 'CURRENT_TIMESTAMP(3)' })
        .where({ id })
        .andWhere('deleted_at IS NULL')
        .execute();
    } catch (error) {
      rethrowDuplicate(error);
    }
  }

  /** 只软删除分类自身，不修改其他资源。 */
  async softDelete(id: string): Promise<void> {
    await this.categories.createQueryBuilder().softDelete().where({ id }).andWhere('deleted_at IS NULL').execute();
  }
}
