import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { assertDateRange } from '#/common/utils/index.js';
import { AdminService } from '../admin/admin.service.js';
import {
  ARTICLE_CATEGORY_REFERENCES,
  ARTICLE_CATEGORY_STORE,
  ARTICLE_CATEGORY_TRANSACTION_RUNNER
} from './repositories/article-category-repository.port.js';
import type {
  ArticleCategoryStore,
  ArticleCategoryTransactionRunner
} from './repositories/article-category-repository.port.js';
import type { ArticleCategoryReferences, CategoryOption } from './types/article-category.types.js';
import { ArticleCategoryQueryDto } from './dto/article-category-query.dto.js';
import type { ArticleCategoryCreateDto, ArticleCategoryUpdateDto } from './dto/article-category-request.dto.js';

/** 管理分类名称、显示顺序与删除前的引用约束。 */
@Injectable()
export class ArticleCategoryService {
  /** 注入分类持久化、公共身份与引用查询。 */
  constructor(
    @Inject(ARTICLE_CATEGORY_STORE) private readonly store: ArticleCategoryStore,
    @Inject(ARTICLE_CATEGORY_TRANSACTION_RUNNER) private readonly transactions: ArticleCategoryTransactionRunner,
    @Inject(ARTICLE_CATEGORY_REFERENCES) private readonly references: ArticleCategoryReferences,
    @Inject(AdminService) private readonly admins: AdminService
  ) {}

  /** 分页查询所有运营共同维护的分类。 */
  list(query: ArticleCategoryQueryDto = new ArticleCategoryQueryDto()) {
    assertDateRange(query.createdFrom, query.createdTo);
    return this.store.list(query);
  }

  /** 返回文章表单可使用的分类选项。 */
  async options(query: ArticleCategoryQueryDto = new ArticleCategoryQueryDto()) {
    const page = await this.list(query);
    return { ...page, items: page.items.map(({ id, name }) => ({ id, name })) };
  }

  /** 查询未删除分类的公共值。 */
  async findById(id: string): Promise<CategoryOption | null> {
    const category = await this.store.findById(id);
    return category ? { id: category.id, name: category.name } : null;
  }

  /** 批量查询分类显示信息，避免调用方逐条访问持久化。 */
  findMany(ids: readonly string[]): Promise<CategoryOption[]> {
    return this.store.findByIds([...new Set(ids)]);
  }

  /** 在调用方业务事务中保护即将被引用的分类。 */
  async lockForReference(id: string): Promise<CategoryOption | null> {
    const category = await this.store.findById(id, true);
    return category ? { id: category.id, name: category.name } : null;
  }

  /** 创建分类并保留创建者账号快照。 */
  async create(actorId: string, input: ArticleCategoryCreateDto) {
    const name = this.normalizeName(input.name);
    const actor = await this.admins.findById(actorId);
    if (!actor) throw new NotFoundException('管理员不存在');
    const record = await this.transactions.run(store =>
      store.create({ name, sortOrder: input.sortOrder ?? 0, createdBy: actorId, createdByName: actor.username })
    );
    return record;
  }

  /** 更新显式提供的分类字段，未传值保留原数据。 */
  async update(input: ArticleCategoryUpdateDto) {
    return this.transactions.run(async store => {
      const current = await this.requireCategory(store, input.id);
      const name = input.name === undefined ? current.name : this.normalizeName(input.name);
      await store.update(input.id, { name, sortOrder: input.sortOrder ?? current.sortOrder });
      return this.requireCategory(store, input.id);
    });
  }

  /** 软删除无当前文章、草稿或待审核版本引用的分类，历史快照不受影响。 */
  async softDelete(id: string): Promise<void> {
    await this.transactions.run(async store => {
      await this.requireCategory(store, id);
      if (await this.references.hasReferences(id))
        throw new ConflictException('分类仍被文章、草稿或待审核版本引用，请先调整分类');
      await store.softDelete(id);
    });
  }

  private normalizeName(value: string): string {
    const name = value?.trim();
    if (!name || Array.from(name).length > 128) throw new BadRequestException('分类名称必须为1至128个字符');
    return name;
  }

  private async requireCategory(store: ArticleCategoryStore, id: string) {
    const category = await store.findById(id, true);
    if (!category) throw new NotFoundException('分类不存在或已删除');
    return category;
  }
}
