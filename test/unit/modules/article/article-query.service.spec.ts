import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResourceUrlService } from '#/common/services/index.js';
import { createPageResult } from '#/common/utils/index.js';
import { ArticleCategoryService } from '#/modules/article-category/article-category.service.js';
import { ArticleQueryService } from '#/modules/article/article-query.service.js';
import { ArticleQueryDto, ArticleVersionQueryDto } from '#/modules/article/dto/article-query.dto.js';
import { ARTICLE_STORE } from '#/modules/article/repositories/article-repository.port.js';
import type { ArticleStore } from '#/modules/article/repositories/article-repository.port.js';
import type {
  ArticleRecord,
  ArticleVersionRecord,
  ArticleVersionSummary
} from '#/modules/article/types/article.types.js';

function article(changes: Partial<ArticleRecord> = {}): ArticleRecord {
  return {
    id: '31',
    title: '文章标题',
    coverUrl: '/images/cover.jpg',
    categoryId: '11',
    currentVersionId: '101',
    version: 2,
    isOnline: true,
    readCount: 0,
    createdBy: '2',
    createdByName: 'creator',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    publishedBy: '3',
    publishedByName: 'publisher',
    publishedAt: new Date('2026-12-04T00:00:00.000Z'),
    onlineChangedBy: '4',
    onlineChangedByName: 'operator',
    onlineChangedAt: new Date('2026-12-04T06:00:00.000Z'),
    ...changes
  };
}

function version(changes: Partial<ArticleVersionSummary> = {}): ArticleVersionSummary {
  return {
    id: '101',
    articleId: '31',
    version: 2,
    title: '历史标题',
    sourceVersionId: '100',
    status: 'published',
    submittedBy: '2',
    submittedByName: 'alice',
    submittedAt: new Date('2026-12-03T00:00:00.000Z'),
    publishedBy: '3',
    publishedByName: 'publisher',
    publishedAt: new Date('2026-12-04T00:00:00.000Z'),
    rejectedBy: null,
    rejectedByName: null,
    rejectedAt: null,
    rejectReason: null,
    ...changes
  };
}

function publishedVersion(changes: Partial<ArticleVersionRecord> = {}): ArticleVersionRecord {
  return {
    id: '101',
    articleId: '31',
    version: 2,
    title: '发布标题',
    summary: '摘要',
    categoryId: '11',
    coverUrl: '/images/cover.jpg',
    bodyHtml: '<p>发布正文</p><img src="/images/shared/body.png">',
    status: 'published',
    baseVersionId: '100',
    sourceVersionId: '100',
    submittedFromDraftId: '17',
    submittedBy: '2',
    submittedByName: 'alice',
    submittedAt: new Date('2026-12-03T00:00:00.000Z'),
    publishedBy: '3',
    publishedByName: 'publisher',
    publishedAt: new Date('2026-12-04T00:00:00.000Z'),
    rejectedBy: null,
    rejectedByName: null,
    rejectedAt: null,
    rejectReason: null,
    ...changes
  };
}

async function createService() {
  const store = {
    listArticles: vi
      .fn<ArticleStore['listArticles']>()
      .mockResolvedValue(createPageResult([], 0, new ArticleQueryDto())),
    findArticle: vi.fn<ArticleStore['findArticle']>().mockResolvedValue(article()),
    findVersion: vi.fn<ArticleStore['findVersion']>().mockResolvedValue(publishedVersion()),
    listVersions: vi
      .fn<ArticleStore['listVersions']>()
      .mockResolvedValue(createPageResult([], 0, new ArticleVersionQueryDto()))
  } satisfies Pick<ArticleStore, 'listArticles' | 'findArticle' | 'findVersion' | 'listVersions'>;
  const categories = {
    findById: vi.fn<ArticleCategoryService['findById']>().mockResolvedValue({ id: '11', name: '当前分类' }),
    findMany: vi.fn<ArticleCategoryService['findMany']>().mockResolvedValue([])
  } satisfies Pick<ArticleCategoryService, 'findById' | 'findMany'>;
  const module = await Test.createTestingModule({
    providers: [
      ArticleQueryService,
      { provide: ARTICLE_STORE, useValue: store },
      { provide: ArticleCategoryService, useValue: categories },
      { provide: ResourceUrlService, useValue: { toPublicUrl: () => 'https://new.test.local/media/images/' } }
    ]
  }).compile();
  return { service: module.get(ArticleQueryService), store, categories };
}

afterEach(() => vi.restoreAllMocks());

describe('ArticleQueryService 公开查询行为', () => {
  it('文章分页一次批量合并分类名，保留离线状态、缺失分类和分页元数据', async () => {
    const { service, store, categories } = await createService();
    const query = Object.freeze(
      Object.assign(new ArticleQueryDto(), { page: 2, pageSize: 4, publishedByName: 'publisher' })
    );
    const records = [
      article({ id: '31', categoryId: '11', isOnline: false }),
      article({ id: '32', categoryId: '22' }),
      article({ id: '33', categoryId: '11' }),
      article({ id: '34', categoryId: '99' })
    ];
    const page = createPageResult(records, 13, query);
    const before = structuredClone(page);
    store.listArticles.mockResolvedValue(page);
    categories.findMany.mockResolvedValue([
      { id: '22', name: '另一个分类' },
      { id: '11', name: '当前分类' }
    ]);

    const result = await service.list(query);

    expect(result).toEqual({
      ...page,
      items: records.map(record => ({
        ...record,
        coverUrl: 'https://new.test.local/media/images/cover.jpg',
        categoryName: record.categoryId === '11' ? '当前分类' : record.categoryId === '22' ? '另一个分类' : '分类已删除'
      }))
    });
    expect(store.listArticles).toHaveBeenCalledExactlyOnceWith(query);
    expect(categories.findMany).toHaveBeenCalledTimes(1);
    const [ids] = categories.findMany.mock.calls[0];
    expect(new Set(ids)).toEqual(new Set(['11', '22', '99']));
    expect(categories.findById).not.toHaveBeenCalled();
    expect(store.findVersion).not.toHaveBeenCalled();
    expect(page).toEqual(before);
  });

  it('空分页保持空结果和原分页信息，不转为逐条分类查询', async () => {
    const { service, store, categories } = await createService();
    const query = Object.assign(new ArticleQueryDto(), { page: 3, pageSize: 2 });
    const page = createPageResult([], 4, query);
    store.listArticles.mockResolvedValue(page);

    await expect(service.list(query)).resolves.toEqual(page);

    expect(categories.findById).not.toHaveBeenCalled();
    for (const [ids] of categories.findMany.mock.calls) expect(ids).toEqual([]);
  });

  it('文章查询失败原样透传，不继续请求分类服务', async () => {
    const { service, store, categories } = await createService();
    const failure = new Error('文章查询不可用');
    store.listArticles.mockRejectedValue(failure);

    await expect(service.list()).rejects.toBe(failure);

    expect(categories.findMany).not.toHaveBeenCalled();
  });

  it('分类批量查询失败不能伪装成已删除分类', async () => {
    const { service, store, categories } = await createService();
    store.listArticles.mockResolvedValue(createPageResult([article()], 1, new ArticleQueryDto()));
    const failure = new Error('分类查询不可用');
    categories.findMany.mockRejectedValue(failure);

    await expect(service.list()).rejects.toBe(failure);
  });

  it.each([null, article({ currentVersionId: null })])('detail 拒绝不存在或尚无正式版本的文章', async record => {
    const { service, store, categories } = await createService();
    store.findArticle.mockResolvedValue(record);
    const operation = service.detail('31');

    await expect(operation).rejects.toBeInstanceOf(NotFoundException);
    await expect(operation).rejects.toThrow('文章不存在');
    expect(store.findArticle).toHaveBeenCalledExactlyOnceWith('31');
    expect(categories.findById).not.toHaveBeenCalled();
  });

  it('detail 使用分类公开值补全名称，且保留已下架文章元数据', async () => {
    const { service, store, categories } = await createService();
    const record = Object.freeze(article({ isOnline: false }));
    store.findArticle.mockResolvedValue(record);

    await expect(service.detail('31')).resolves.toEqual({
      ...record,
      coverUrl: 'https://new.test.local/media/images/cover.jpg',
      categoryName: '当前分类'
    });

    expect(categories.findById).toHaveBeenCalledExactlyOnceWith('11');
    expect(record).toEqual(article({ isOnline: false }));
  });

  it('detail 对已删除分类保留文章并返回明确的显示名称', async () => {
    const { service, categories } = await createService();
    categories.findById.mockResolvedValue(null);

    await expect(service.detail('31')).resolves.toEqual({
      ...article(),
      coverUrl: 'https://new.test.local/media/images/cover.jpg',
      categoryName: '分类已删除'
    });
  });

  it.each(['31', '47'])('versions 将查询绑定文章 %s 并保留分页与版本概要', async articleId => {
    const { service, store } = await createService();
    const query = Object.freeze(Object.assign(new ArticleVersionQueryDto(), { articleId, page: 2, pageSize: 1 }));
    const page = createPageResult([version({ id: '100', articleId, version: 1, sourceVersionId: null })], 2, query);
    store.findArticle.mockResolvedValue(article({ id: articleId }));
    store.listVersions.mockResolvedValue(page);

    await expect(service.versions(query)).resolves.toEqual(page);

    expect(store.findArticle).toHaveBeenCalledExactlyOnceWith(articleId);
    expect(store.listVersions).toHaveBeenCalledExactlyOnceWith(articleId, query);
  });

  it.each([null, article({ currentVersionId: null })])(
    'versions 拒绝不存在或未发布的文章，不查询任意历史',
    async record => {
      const { service, store } = await createService();
      store.findArticle.mockResolvedValue(record);
      const query = Object.assign(new ArticleVersionQueryDto(), { articleId: '99' });
      const operation = service.versions(query);

      await expect(operation).rejects.toBeInstanceOf(NotFoundException);
      await expect(operation).rejects.toThrow('文章不存在');
      expect(store.findArticle).toHaveBeenCalledExactlyOnceWith('99');
      expect(store.listVersions).not.toHaveBeenCalled();
    }
  );

  it('versions 原样传播历史查询失败，不返回错误的空分页', async () => {
    const { service, store } = await createService();
    const failure = new Error('版本查询不可用');
    store.listVersions.mockRejectedValue(failure);
    const query = Object.assign(new ArticleVersionQueryDto(), { articleId: '31' });

    await expect(service.versions(query)).rejects.toBe(failure);
  });

  it('list 按真实时间拒绝逆序范围，不查询文章或分类', async () => {
    const { service, store, categories } = await createService();
    const query = Object.assign(new ArticleQueryDto(), {
      publishedFrom: '2026-12-04T00:00:00-03:00',
      publishedTo: '2026-12-04T02:00:00Z'
    });
    const operation = service.list(query);

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('开始时间不能晚于结束时间');
    expect(store.listArticles).not.toHaveBeenCalled();
    expect(categories.findMany).not.toHaveBeenCalled();
  });

  it.each([
    { publishedFrom: '2026-12-04T03:00:00+03:00', publishedTo: '2026-12-04T00:00:00Z' },
    { publishedFrom: '2026-12-04T00:00:00Z' },
    { publishedTo: '2026-12-04T00:00:00Z' }
  ])('list 接受同一时刻或单侧时间范围且保持原查询', async range => {
    const { service, store } = await createService();
    const query = Object.freeze(Object.assign(new ArticleQueryDto(), range));

    await expect(service.list(query)).resolves.toMatchObject({ items: [], total: 0 });

    expect(store.listArticles).toHaveBeenCalledExactlyOnceWith(query);
  });

  it('content 返回当前版本正文、实时分类名与上下架操作人', async () => {
    const { service, store, categories } = await createService();
    const record = Object.freeze(article({ isOnline: false }));
    store.findArticle.mockResolvedValue(record);

    await expect(service.content('31')).resolves.toMatchObject({
      articleId: '31',
      versionId: '101',
      version: 2,
      title: '发布标题',
      summary: '摘要',
      categoryId: '11',
      categoryName: '当前分类',
      coverUrl: 'https://new.test.local/media/images/cover.jpg',
      bodyHtml: '<p>发布正文</p><img src="https://new.test.local/media/images/shared/body.png">',
      sourceVersionId: '100',
      publishedBy: '3',
      publishedByName: 'publisher',
      publishedAt: new Date('2026-12-04T00:00:00.000Z'),
      isOnline: false,
      onlineChangedBy: '4',
      onlineChangedByName: 'operator',
      onlineChangedAt: new Date('2026-12-04T06:00:00.000Z')
    });

    expect(store.findVersion).toHaveBeenCalledExactlyOnceWith('31', '101');
    expect(categories.findById).toHaveBeenCalledExactlyOnceWith('11');
    expect(record).toEqual(article({ isOnline: false }));
  });

  it('content 使用历史快照的发布字段、分类和 OSS 地址，同时保留文章当前上下架状态', async () => {
    const { service, store, categories } = await createService();
    const record = Object.freeze(
      publishedVersion({
        id: '100',
        version: 1,
        categoryId: '12',
        coverUrl: '/images/old-cover.jpg',
        bodyHtml: '<p>历史正文</p><img src="/images/shared/old.png">',
        sourceVersionId: null,
        publishedBy: '2',
        publishedByName: 'first-publisher',
        publishedAt: new Date('2026-12-01T00:00:00.000Z')
      })
    );
    store.findArticle.mockResolvedValue(article({ isOnline: false }));
    store.findVersion.mockImplementation(async (articleId, versionId) =>
      articleId === record.articleId && versionId === record.id ? record : null
    );
    categories.findById.mockResolvedValue({ id: '12', name: '历史版本分类' });

    await expect(service.content('31', '100')).resolves.toMatchObject({
      articleId: '31',
      versionId: '100',
      version: 1,
      bodyHtml: '<p>历史正文</p><img src="https://new.test.local/media/images/shared/old.png">',
      categoryId: '12',
      categoryName: '历史版本分类',
      coverUrl: 'https://new.test.local/media/images/old-cover.jpg',
      sourceVersionId: null,
      publishedBy: '2',
      publishedByName: 'first-publisher',
      publishedAt: new Date('2026-12-01T00:00:00.000Z'),
      isOnline: false,
      onlineChangedByName: 'operator'
    });
    expect(store.findVersion).toHaveBeenCalledExactlyOnceWith('31', '100');
    expect(categories.findById).toHaveBeenCalledExactlyOnceWith('12');
  });

  it.each([null, article({ currentVersionId: null })])('content 拒绝不存在或尚无正式版本的文章', async record => {
    const { service, store, categories } = await createService();
    store.findArticle.mockResolvedValue(record);
    const operation = service.content('31');

    await expect(operation).rejects.toBeInstanceOf(NotFoundException);
    await expect(operation).rejects.toThrow('文章不存在');
    expect(store.findVersion).not.toHaveBeenCalled();
    expect(categories.findById).not.toHaveBeenCalled();
  });

  it('content 在当前版本缺失时报错，分类已删除时回落占位名称', async () => {
    const { service, store, categories } = await createService();
    store.findVersion.mockResolvedValue(null);

    await expect(service.content('31')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.content('31')).rejects.toThrow('文章版本不存在');

    store.findVersion.mockResolvedValue(publishedVersion());
    categories.findById.mockResolvedValue(null);

    await expect(service.content('31')).resolves.toMatchObject({
      categoryName: '分类已删除',
      bodyHtml: '<p>发布正文</p><img src="https://new.test.local/media/images/shared/body.png">'
    });
  });
});
