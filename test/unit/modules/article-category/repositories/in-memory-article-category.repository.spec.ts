import { describe, expect, it } from 'vitest';
import { PageQueryDto } from '#/common/dto/index.js';
import { DomainConflictError } from '#/common/errors/index.js';
import { InMemoryArticleCategoryRepository } from '#/modules/article-category/repositories/in-memory-article-category.repository.js';
import { InMemoryArticleRepository } from '#/modules/article/repositories/in-memory-article.repository.js';
import type { ArticleCreateInput, ArticleDraftCreateInput } from '#/modules/article/types/article.types.js';
import { MemoryTransactionContext } from '#/shared/transactions/index.js';

const categoryInput = { name: '展览', sortOrder: 0, createdBy: '11', createdByName: '创建者' };
function articleInput(categoryId: string): ArticleCreateInput {
  const publishedAt = new Date();
  return {
    title: '文章',
    categoryId,
    coverUrl: '/images/cover.jpg',
    currentVersionId: null,
    version: 0,
    isOnline: false,
    createdBy: '11',
    createdByName: '创建者',
    publishedBy: '11',
    publishedByName: '发布者',
    publishedAt,
    onlineChangedBy: '11',
    onlineChangedByName: '发布者',
    onlineChangedAt: publishedAt
  };
}
function draftInput(categoryId: string): ArticleDraftCreateInput {
  return {
    title: '草稿',
    summary: '',
    categoryId,
    coverUrl: null,
    bodyHtml: '',
    articleId: null,
    ownerId: '11',
    sourceVersionId: null,
    baseVersionId: null,
    revision: 1,
    contentSha1: '0123456789abcdef0123456789abcdef01234567'
  };
}
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}
function repositories() {
  const context = new MemoryTransactionContext();
  return {
    context,
    categories: new InMemoryArticleCategoryRepository(context),
    articles: new InMemoryArticleRepository(context)
  };
}

describe('分类内存仓储', () => {
  it('只约束有效分类名称，软删除释放名称且不存在的更新不重建记录', async () => {
    const { categories } = repositories();
    const removed = await categories.create(categoryInput);
    await expect(categories.create(categoryInput)).rejects.toThrow(new DomainConflictError('分类名称'));
    await expect(categories.create({ ...categoryInput, name: `${categoryInput.name} ` })).rejects.toThrow(
      new DomainConflictError('分类名称')
    );
    await categories.softDelete(removed.id);
    expect(await categories.findById(removed.id)).toBeNull();
    const active = await categories.create(categoryInput);
    await categories.update(removed.id, { name: '未恢复', sortOrder: 2 });
    await categories.update('999', { name: '不存在', sortOrder: 2 });
    await categories.softDelete('999');
    expect(await categories.findById(removed.id)).toBeNull();
    expect((await categories.list(new PageQueryDto())).items).toEqual([active]);
  });

  it('按字面子串、创建人及闭区间组合筛选，排序和分页保持稳定', async () => {
    const { categories } = repositories();
    await categories.create(categoryInput);
    const literal = await categories.create({ ...categoryInput, name: '展_%览', sortOrder: -1 });
    await expect(categories.update(literal.id, categoryInput)).rejects.toThrow(new DomainConflictError('分类名称'));
    const boundary = literal.createdAt.toISOString();
    expect(
      await categories.list(
        Object.assign(new PageQueryDto(), {
          name: '_%',
          createdByName: '创建',
          createdFrom: boundary,
          createdTo: boundary
        })
      )
    ).toMatchObject({ total: 1, items: [literal] });
    expect(await categories.list(Object.assign(new PageQueryDto(), { pageSize: 1 }))).toMatchObject({
      total: 2,
      items: [literal],
      hasNextPage: true
    });
    const upper = await categories.create({ ...categoryInput, name: 'News' });
    const lower = await categories.create({ ...categoryInput, name: 'news' });
    const page = await categories.list(Object.assign(new PageQueryDto(), { name: 'NEWS' }));
    expect(page.total).toBe(2);
    expect(page.items.map(item => item.id)).toEqual(expect.arrayContaining([upper.id, lower.id]));
  });

  it('批量查询只返回未删除分类的 ID 和名称，不扩散持久化字段', async () => {
    const { categories } = repositories();
    const active = await categories.create(categoryInput);
    const removed = await categories.create({ ...categoryInput, name: '历史' });
    await categories.softDelete(removed.id);
    expect(await categories.findByIds([])).toEqual([]);
    expect(await categories.findByIds([active.id, removed.id, '999', active.id])).toEqual([
      { id: active.id, name: active.name }
    ]);
    const record = await categories.findById(active.id);
    expect(record).toEqual(active);
    expect(record).not.toHaveProperty('deletedAt');
    if (!record) throw new Error('缺少分类');
    record.createdAt.setUTCFullYear(1970);
    const page = await categories.list(new PageQueryDto());
    const item = page.items.find(value => value.id === active.id);
    if (!item) throw new Error('缺少分类');
    item.updatedAt.setUTCFullYear(1970);
    expect(await categories.findById(active.id)).toEqual(active);
  });

  it('不同仓储实例共用上下文时，并发创建和改名仍遵守有效名称唯一性', async () => {
    const { context, categories } = repositories();
    const second = new InMemoryArticleCategoryRepository(context);
    const created = await Promise.allSettled([categories.create(categoryInput), second.create(categoryInput)]);
    expect(created.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(created).toContainEqual({ status: 'rejected', reason: new DomainConflictError('分类名称') });
    const other = await categories.create({ ...categoryInput, name: '其他' });
    await expect(second.update(other.id, categoryInput)).rejects.toThrow(new DomainConflictError('分类名称'));
    expect(await categories.findById(other.id)).toEqual(other);
  });
});

describe('分类与文章共享内存事务', () => {
  it('文章事务嵌套分类写入失败时，两个领域一起回滚且不泄漏可变时间', async () => {
    const { categories, articles } = repositories();
    const category = await categories.create(categoryInput);
    const draft = await articles.createDraft(draftInput(category.id));
    const failure = new Error('发布中止');
    await expect(
      articles.run(async store => {
        await categories.run(categoryStore => categoryStore.update(category.id, { name: '未提交', sortOrder: 8 }));
        const article = await store.createArticle(articleInput(category.id));
        await store.hardDeleteDraft(draft.id);
        expect(await categories.findById(category.id)).toMatchObject({ name: '未提交' });
        expect(await articles.findArticle(article.id)).toEqual(article);
        const current = await categories.findById(category.id);
        if (!current) throw new Error('缺少分类');
        current.createdAt.setUTCFullYear(1970);
        throw failure;
      })
    ).rejects.toBe(failure);
    expect(await categories.findById(category.id)).toEqual(category);
    expect(await articles.findArticle('1')).toBeNull();
    expect(await articles.findDraft(draft.id, draft.ownerId)).toEqual(draft);
    await expect(categories.create({ ...categoryInput, name: '未提交' })).resolves.toMatchObject({ name: '未提交' });
  });

  it('分类事务首次初始化文章资源后失败时，两种资源及 ID 序列均不提交', async () => {
    const { categories, articles } = repositories();
    const failure = new Error('取消');
    await expect(
      categories.run(async store => {
        const category = await store.create(categoryInput);
        await articles.run(articleStore => articleStore.createArticle(articleInput(category.id)));
        throw failure;
      })
    ).rejects.toBe(failure);
    expect((await categories.list(new PageQueryDto())).total).toBe(0);
    expect(await articles.findArticle('1')).toBeNull();
    expect(await categories.create(categoryInput)).toMatchObject({ id: '1' });
    expect(await articles.createArticle(articleInput('1'))).toMatchObject({ id: '1' });
  });

  it('事务外只读不会看到任一领域未提交记录，提交后两个领域同时可见', async () => {
    const { context, categories, articles } = repositories();
    const observer = new InMemoryArticleCategoryRepository(context);
    const category = await categories.create(categoryInput);
    const paused = deferred();
    const resume = deferred();
    const writer = articles.run(async store => {
      await categories.update(category.id, { name: '已发布分类', sortOrder: 3 });
      const article = await store.createArticle(articleInput(category.id));
      paused.resolve();
      await resume.promise;
      return article;
    });
    try {
      await paused.promise;
      expect(await observer.findById(category.id)).toEqual(category);
      expect(await articles.findArticle('1')).toBeNull();
      expect(await articles.hasCategoryReferences(category.id)).toBe(false);
    } finally {
      resume.resolve();
    }
    const article = await writer;
    expect(await observer.findById(category.id)).toMatchObject({ name: '已发布分类' });
    expect(await articles.findArticle(article.id)).toEqual(article);
    expect(await articles.hasCategoryReferences(category.id)).toBe(false);
  });

  it('分类删除事务等待文章写入提交后再判断引用，不删除已被引用的分类', async () => {
    const { categories, articles } = repositories();
    const category = await categories.create(categoryInput);
    const paused = deferred();
    const resume = deferred();
    const writer = articles.run(async store => {
      expect(await categories.findById(category.id, true)).not.toBeNull();
      await store.createDraft(draftInput(category.id));
      paused.resolve();
      await resume.promise;
    });
    const deletion = categories.run(async store => {
      expect(await store.findById(category.id, true)).not.toBeNull();
      if (await articles.hasCategoryReferences(category.id)) return false;
      await store.softDelete(category.id);
      return true;
    });
    try {
      await paused.promise;
      expect(await articles.hasCategoryReferences(category.id)).toBe(false);
    } finally {
      resume.resolve();
    }
    await writer;
    await expect(deletion).resolves.toBe(false);
    expect(await categories.findById(category.id)).not.toBeNull();
  });

  it('分类单次写入在文章事务之后排队，不覆盖任一领域的已提交状态', async () => {
    const { categories, articles } = repositories();
    const category = await categories.create(categoryInput);
    const paused = deferred();
    const resume = deferred();
    const writer = articles.run(async store => {
      await store.createDraft(draftInput(category.id));
      await categories.update(category.id, { name: '事务分类', sortOrder: 1 });
      paused.resolve();
      await resume.promise;
    });
    await paused.promise;
    const outside = categories.create({ ...categoryInput, name: '独立写入' });
    resume.resolve();
    await Promise.all([writer, outside]);
    expect((await categories.list(new PageQueryDto())).items.map(item => item.name)).toEqual(
      expect.arrayContaining(['事务分类', '独立写入'])
    );
    expect((await articles.listDrafts('11', new PageQueryDto())).total).toBe(1);
  });

  it('分类唯一冲突传播到文章事务并回滚先前的文章写入', async () => {
    const { categories, articles } = repositories();
    await categories.create(categoryInput);
    await expect(
      articles.run(async store => {
        await store.createArticle(articleInput('1'));
        await categories.create(categoryInput);
      })
    ).rejects.toThrow(new DomainConflictError('分类名称'));
    expect(await articles.findArticle('1')).toBeNull();
    expect((await categories.list(new PageQueryDto())).total).toBe(1);
  });
});
