import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ResourceUrlService } from '#/common/services/index.js';
import { ArticlePublicQueryService } from '#/modules/article/article-public-query.service.js';
import type { ArticleStore } from '#/modules/article/repositories/article-repository.port.js';
import type { ArticleRecord, ArticleVersionRecord } from '#/modules/article/types/article.types.js';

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

function version(changes: Partial<ArticleVersionRecord> = {}): ArticleVersionRecord {
  return {
    id: '101',
    articleId: '31',
    version: 2,
    title: '当前标题',
    summary: '当前摘要',
    categoryId: '11',
    coverUrl: '/images/cover.jpg',
    bodyHtml: '<p>当前正文</p>',
    status: 'published',
    baseVersionId: '100',
    sourceVersionId: '100',
    submittedFromDraftId: '201',
    submittedBy: '2',
    submittedByName: 'creator',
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

function createService(readResult: Promise<boolean> | boolean = true) {
  const findArticle = vi.fn().mockResolvedValue(article());
  const findVersion = vi.fn().mockResolvedValue(version());
  const incrementReadCount = vi
    .fn()
    .mockReturnValue(typeof readResult === 'boolean' ? Promise.resolve(readResult) : readResult);
  const store = { findArticle, findVersion, incrementReadCount } as unknown as ArticleStore;
  const urls = { toPublicUrl: vi.fn().mockReturnValue('https://test.local/images/') } as unknown as ResourceUrlService;
  return { service: new ArticlePublicQueryService(store, urls), store, incrementReadCount };
}

describe('ArticlePublicQueryService.detail', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('正文查询成功后触发一次阅读统计并返回当前正文', async () => {
    const { service, incrementReadCount } = createService();

    await expect(service.detail('31')).resolves.toEqual({
      id: '31',
      title: '当前标题',
      summary: '当前摘要',
      bodyHtml: '<p>当前正文</p>'
    });
    expect(incrementReadCount).toHaveBeenCalledExactlyOnceWith('31');
  });

  it('阅读统计延迟时仍立即返回正文', async () => {
    let resolveRead!: (value: boolean) => void;
    const readPending = new Promise<boolean>(resolve => {
      resolveRead = resolve;
    });
    const { service, incrementReadCount } = createService(readPending);
    const responsePromise = service.detail('31');
    const timeoutMarker = Symbol('timeout');

    const response = await Promise.race([
      responsePromise,
      new Promise<typeof timeoutMarker>(resolve => setImmediate(() => resolve(timeoutMarker)))
    ]);

    expect(response).not.toBe(timeoutMarker);
    expect(response).toMatchObject({ id: '31', title: '当前标题', summary: '当前摘要', bodyHtml: '<p>当前正文</p>' });
    expect(incrementReadCount).toHaveBeenCalledExactlyOnceWith('31');
    resolveRead(true);
    await responsePromise;
  });

  it('阅读统计未更新时仍返回正文并记录告警', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { service } = createService(false);

    await expect(service.detail('31')).resolves.toMatchObject({ id: '31', bodyHtml: '<p>当前正文</p>' });
    await new Promise<void>(resolve => setImmediate(resolve));

    expect(warn).toHaveBeenCalledWith('文章阅读量未更新: 31');
  });

  it('阅读统计异常时仍返回正文并记录异常，且不产生未处理异步错误', async () => {
    const error = new Error('计数存储不可用');
    const loggerError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { service, incrementReadCount } = createService();
    incrementReadCount.mockRejectedValue(error);

    await expect(service.detail('31')).resolves.toMatchObject({ id: '31', bodyHtml: '<p>当前正文</p>' });
    await new Promise<void>(resolve => setImmediate(resolve));

    expect(loggerError).toHaveBeenCalledWith('文章阅读量统计失败: 31', error.stack);
  });
});
