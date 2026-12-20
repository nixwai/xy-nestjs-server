import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainConflictError } from '#/common/errors/index.js';
import type { ResourceUrlService } from '#/common/services/resource-url.service.js';
import type { AdminService } from '#/modules/admin/admin.service.js';
import type { ArticleCategoryService } from '#/modules/article-category/article-category.service.js';
import { ArticleDraftService } from '#/modules/article/article-draft.service.js';
import { ArticleReviewService } from '#/modules/article/article-review.service.js';
import { ArticleStatusService } from '#/modules/article/article-status.service.js';
import type { ArticleStore, ArticleTransactionRunner } from '#/modules/article/repositories/article-repository.port.js';
import type { ArticleDraftRecord, ArticleRecord, ArticleVersionRecord } from '#/modules/article/types/article.types.js';
import { hashArticleContent, normalizeArticleContent } from '#/modules/article/utils/article-content.util.js';

const prefix = 'https://test.local/images/';
const now = new Date('2026-12-04T02:00:00.000Z');
const content = () => ({
  title: '标题',
  summary: '摘要',
  categoryId: '1',
  coverUrl: `${prefix}cover.jpg`,
  bodyHtml: `<p>正文</p><img src="${prefix}shared/body.jpg">`
});
const storedContent = () => ({
  ...content(),
  coverUrl: '/images/cover.jpg',
  bodyHtml: '<p>正文</p><img src="/images/shared/body.jpg">'
});
const makeDraft = (changes: Partial<ArticleDraftRecord> = {}): ArticleDraftRecord => ({
  ...storedContent(),
  id: '10',
  articleId: '1',
  ownerId: '2',
  sourceVersionId: '100',
  baseVersionId: '100',
  revision: 2,
  contentSha1: hashArticleContent(normalizeArticleContent(content(), prefix)),
  createdAt: now,
  updatedAt: now,
  ...changes
});
const makeArticle = (changes: Partial<ArticleRecord> = {}): ArticleRecord => ({
  id: '1',
  title: '标题',
  categoryId: '1',
  coverUrl: '/images/first.jpg',
  currentVersionId: '100',
  version: 1,
  isOnline: true,
  readCount: 0,
  createdBy: '2',
  createdByName: 'alice',
  createdAt: now,
  publishedBy: '2',
  publishedByName: 'alice',
  publishedAt: now,
  onlineChangedBy: '2',
  onlineChangedByName: 'alice',
  onlineChangedAt: now,
  ...changes
});
const makeShell = (changes: Partial<ArticleRecord> = {}): ArticleRecord =>
  makeArticle({
    currentVersionId: null,
    version: 0,
    isOnline: false,
    publishedBy: null,
    publishedByName: null,
    publishedAt: null,
    onlineChangedBy: null,
    onlineChangedByName: null,
    onlineChangedAt: null,
    ...changes
  });
const makeVersion = (changes: Partial<ArticleVersionRecord> = {}): ArticleVersionRecord => ({
  ...storedContent(),
  id: '101',
  articleId: '1',
  version: 2,
  status: 'pending',
  baseVersionId: '100',
  sourceVersionId: '100',
  submittedFromDraftId: '10',
  submittedBy: '2',
  submittedByName: 'alice',
  submittedAt: now,
  publishedBy: null,
  publishedByName: null,
  publishedAt: null,
  rejectedBy: null,
  rejectedByName: null,
  rejectedAt: null,
  rejectReason: null,
  ...changes
});
const blankDraft = (): ArticleDraftRecord =>
  makeDraft({ title: '', summary: '', categoryId: null, coverUrl: null, bodyHtml: '', revision: 1 });

function dependencies() {
  const mocks = {
    findDraft: vi.fn().mockResolvedValue(makeDraft()),
    findArticle: vi.fn().mockResolvedValue(makeArticle()),
    findVersion: vi.fn().mockResolvedValue(null),
    findVersionById: vi.fn().mockResolvedValue(makeVersion()),
    findVersionByDraft: vi.fn().mockResolvedValue(null),
    hasPendingVersion: vi.fn().mockResolvedValue(false),
    findNextVersionNumber: vi.fn().mockResolvedValue(2),
    createVersion: vi.fn().mockResolvedValue(makeVersion()),
    updateVersion: vi.fn().mockResolvedValue(undefined),
    updateArticle: vi.fn().mockResolvedValue(undefined),
    updateDraft: vi.fn().mockResolvedValue(undefined),
    hardDeleteDraft: vi.fn().mockResolvedValue(undefined),
    createArticle: vi.fn().mockResolvedValue(makeShell()),
    createDraft: vi.fn().mockResolvedValue(makeDraft()),
    findBlankNewDraft: vi.fn().mockResolvedValue(null)
  };
  const store = mocks as unknown as ArticleStore;
  const runner: ArticleTransactionRunner = { run: async work => work(store) };
  const adminMocks = { findById: vi.fn().mockResolvedValue({ id: '2', username: 'alice' }) };
  const admins = adminMocks as unknown as AdminService;
  const urls = { toPublicUrl: () => prefix } as unknown as ResourceUrlService;
  const categoryMocks = {
    findById: vi.fn().mockResolvedValue({ id: '1', name: '分类' }),
    lockForReference: vi.fn().mockResolvedValue({ id: '1', name: '分类' }),
    findMany: vi.fn().mockResolvedValue([{ id: '1', name: '分类' }])
  };
  const categories = categoryMocks as unknown as ArticleCategoryService;
  return { mocks, adminMocks, categoryMocks, store, runner, admins, urls, categories };
}

describe('文章草稿、审核和状态行为', () => {
  let deps: ReturnType<typeof dependencies>;
  beforeEach(() => {
    deps = dependencies();
  });

  it('草稿详情查询绑定当前操作者，并返回来源版本驳回原因', async () => {
    deps.mocks.findVersion.mockResolvedValue(makeVersion({ status: 'rejected', rejectReason: '请修改正文' }));
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    await expect(service.detail('2', '10')).resolves.toMatchObject({ rejectReason: '请修改正文' });
    expect(deps.mocks.findDraft).toHaveBeenCalledWith('10', '2', false);
  });

  it('草稿详情查询不能暴露他人草稿', async () => {
    deps.mocks.findDraft.mockResolvedValue(null);
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    await expect(service.detail('3', '10')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('草稿列表查询必须绑定当前操作者，不能暴露他人草稿', async () => {
    deps.mocks.findDraft.mockResolvedValue(null);
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    await expect(service.detail('3', '10')).rejects.toBeInstanceOf(NotFoundException);
    expect(deps.mocks.findDraft).toHaveBeenCalledWith('10', '3', false);
  });

  it('保存旧修订草稿返回独立冲突码，不能覆盖新修订', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    const failure = await service
      .save('2', { ...content(), id: '10', revision: 1 })
      .catch(error => error as ConflictException);
    expect(failure).toBeInstanceOf(ConflictException);
    if (!(failure instanceof ConflictException)) throw new Error('预期并发冲突');
    expect(failure.getResponse()).toMatchObject({ code: 40902 });
    expect(deps.mocks.updateDraft).not.toHaveBeenCalled();
  });

  it('文章存在待审核版本时阻止草稿打开和保存', async () => {
    deps.mocks.findArticle.mockResolvedValue(makeArticle({ currentVersionId: '100' }));
    deps.mocks.hasPendingVersion.mockResolvedValue(true);
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    const openFailure = await service.open('2', { articleId: '1' }).catch(error => error as ConflictException);
    expect(openFailure).toBeInstanceOf(ConflictException);
    if (openFailure instanceof ConflictException) expect(openFailure.getResponse()).toMatchObject({ code: 40903 });
    deps.mocks.findDraft.mockResolvedValue(makeDraft());
    const saveFailure = await service
      .save('2', { ...content(), id: '10', revision: 2 })
      .catch(error => error as ConflictException);
    expect(saveFailure).toBeInstanceOf(ConflictException);
    if (saveFailure instanceof ConflictException) expect(saveFailure.getResponse()).toMatchObject({ code: 40903 });
  });

  it('草稿保存保留来源和版本基准，修订递增并写回归一化内容', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    await service.save('2', { ...content(), title: '修改标题', id: '10', revision: 2 });
    expect(deps.mocks.updateDraft).toHaveBeenCalledWith(
      '10',
      expect.objectContaining({
        ...storedContent(),
        title: '修改标题',
        revision: 3,
        sourceVersionId: '100',
        baseVersionId: '100'
      })
    );
  });

  it('新增时复用本人空白草稿，唯一约束命中时回落到并发草稿', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    deps.mocks.findBlankNewDraft.mockResolvedValueOnce(blankDraft());
    await expect(service.create('2')).resolves.toMatchObject({ id: '10', revision: 1, title: '' });
    deps.mocks.findBlankNewDraft.mockResolvedValueOnce(null).mockResolvedValueOnce(blankDraft());
    deps.mocks.createDraft.mockRejectedValueOnce(new DomainConflictError('文章草稿'));
    await expect(service.create('2')).resolves.toMatchObject({ id: '10' });
  });

  it('提交新文章审核时创建未发布文章壳和待审核版本并消费草稿', async () => {
    deps.mocks.findDraft.mockResolvedValue(makeDraft({ articleId: null, baseVersionId: null }));
    deps.mocks.findNextVersionNumber.mockResolvedValue(1);
    deps.mocks.createArticle.mockResolvedValue(makeShell({ currentVersionId: null, version: 0 }));
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);

    await expect(service.submit('2', { id: '10', revision: 2, expectedCurrentVersionId: null })).resolves.toMatchObject(
      { articleId: '1', versionId: '101', version: 2, status: 'pending' }
    );

    expect(deps.mocks.createArticle).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        title: '标题',
        coverUrl: storedContent().coverUrl,
        currentVersionId: null,
        version: 0,
        isOnline: false,
        createdBy: '2',
        createdByName: 'alice',
        publishedBy: null,
        onlineChangedBy: null
      })
    );
    expect(deps.mocks.createVersion).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'pending', submittedFromDraftId: '10', submittedBy: '2', baseVersionId: null })
    );
    expect(deps.mocks.hardDeleteDraft).toHaveBeenCalledExactlyOnceWith('10');
  });

  it('提交已有文章审核时校验当前版本，冲突不消费草稿', async () => {
    deps.mocks.findArticle.mockResolvedValue(makeArticle({ currentVersionId: '103', version: 3 }));
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    const failure = await service
      .submit('2', { id: '10', revision: 2, expectedCurrentVersionId: '100' })
      .catch(error => error as ConflictException);
    expect(failure).toBeInstanceOf(ConflictException);
    if (failure instanceof ConflictException) expect(failure.getResponse()).toMatchObject({ code: 40901 });
    expect(deps.mocks.createVersion).not.toHaveBeenCalled();
    expect(deps.mocks.hardDeleteDraft).not.toHaveBeenCalled();
  });

  it('提交审核同时校验草稿基线版本，客户端传当前版本也不能绕过', async () => {
    deps.mocks.findDraft.mockResolvedValue(makeDraft({ baseVersionId: '100' }));
    deps.mocks.findArticle.mockResolvedValue(makeArticle({ currentVersionId: '103', version: 3 }));
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    const failure = await service
      .submit('2', { id: '10', revision: 2, expectedCurrentVersionId: '103' })
      .catch(error => error as ConflictException);
    if (!(failure instanceof ConflictException)) throw new Error('预期草稿基线冲突');
    expect(failure.getResponse()).toMatchObject({ code: 40901 });
    expect(deps.mocks.createVersion).not.toHaveBeenCalled();
    expect(deps.mocks.hardDeleteDraft).not.toHaveBeenCalled();
  });

  it('提交审核拒绝已有待审核版本', async () => {
    deps.mocks.findArticle.mockResolvedValue(makeArticle({ currentVersionId: '100' }));
    deps.mocks.hasPendingVersion.mockResolvedValue(true);
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    const failure = await service
      .submit('2', { id: '10', revision: 2, expectedCurrentVersionId: '100' })
      .catch(error => error as ConflictException);
    if (!(failure instanceof ConflictException)) throw new Error('预期待审核冲突');
    expect(failure.getResponse()).toMatchObject({ code: 40903 });
  });

  it('提交审核重试返回同一版本结果，不重复写版本', async () => {
    deps.mocks.findVersionByDraft.mockResolvedValue(makeVersion());
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    await expect(service.submit('2', { id: '10', revision: 2, expectedCurrentVersionId: '100' })).resolves.toEqual({
      articleId: '1',
      versionId: '101',
      version: 2,
      status: 'pending'
    });
    expect(deps.mocks.createVersion).not.toHaveBeenCalled();
  });

  it('审核发布更新版本、当前版本并上架，支持提交人自审', async () => {
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    await expect(service.publish('2', { versionId: '101', expectedCurrentVersionId: '100' })).resolves.toEqual({
      articleId: '1',
      versionId: '101',
      version: 2,
      isOnline: true,
      status: 'published'
    });
    expect(deps.mocks.updateVersion).toHaveBeenCalledWith(
      '101',
      expect.objectContaining({ status: 'published', publishedBy: '2', publishedByName: 'alice' })
    );
    expect(deps.mocks.updateArticle).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ currentVersionId: '101', version: 2, isOnline: true, title: '标题' })
    );
    expect(deps.mocks.createArticle).not.toHaveBeenCalled();
  });

  it('已发布当前版本重试幂等返回，不重复更新', async () => {
    deps.mocks.findVersionById.mockResolvedValue(
      makeVersion({ status: 'published', publishedBy: '2', publishedByName: 'alice', publishedAt: now })
    );
    deps.mocks.findArticle.mockResolvedValue(makeArticle({ currentVersionId: '101', version: 2 }));
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    await expect(service.publish('2', { versionId: '101', expectedCurrentVersionId: '100' })).resolves.toEqual({
      articleId: '1',
      versionId: '101',
      version: 2,
      isOnline: true,
      status: 'published'
    });
    expect(deps.mocks.updateVersion).not.toHaveBeenCalled();
    expect(deps.mocks.updateArticle).not.toHaveBeenCalled();
  });

  it('驳回待审核版本并自动恢复原提交人的可编辑草稿', async () => {
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    await expect(
      service.reject('2', { versionId: '101', expectedCurrentVersionId: '100', reason: '  请修改正文  ' })
    ).resolves.toEqual({ versionId: '101', status: 'rejected', draftId: '10' });
    expect(deps.mocks.updateVersion).toHaveBeenCalledWith(
      '101',
      expect.objectContaining({ status: 'rejected', rejectedBy: '2', rejectReason: '请修改正文' })
    );
    expect(deps.mocks.createDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: '2',
        articleId: '1',
        sourceVersionId: '101',
        baseVersionId: '100',
        revision: 1,
        ...storedContent()
      })
    );
  });

  it('已处理版本再次审核返回独立状态冲突码', async () => {
    deps.mocks.findVersionById.mockResolvedValue(makeVersion({ status: 'rejected' }));
    const service = new ArticleReviewService(deps.store, deps.runner, deps.admins, deps.categories);
    const failure = await service
      .reject('2', { versionId: '101', expectedCurrentVersionId: '100' })
      .catch(error => error as ConflictException);
    if (!(failure instanceof ConflictException)) throw new Error('预期审核状态冲突');
    expect(failure.getResponse()).toMatchObject({ code: 40904 });
  });

  it('上下架写入操作人快照，不生成版本也不改动当前版本', async () => {
    const service = new ArticleStatusService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);
    const result = await service.setStatus('2', { id: '1', isOnline: false });
    expect(deps.mocks.updateArticle).toHaveBeenCalledExactlyOnceWith(
      '1',
      expect.objectContaining({ isOnline: false, onlineChangedBy: '2', onlineChangedByName: 'alice' })
    );
    expect(deps.mocks.createVersion).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: '1', isOnline: false, onlineChangedBy: '2', categoryName: '分类' });
  });

  it('上下架拒绝不存在的管理员与尚无正式版本的文章', async () => {
    const service = new ArticleStatusService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);
    deps.adminMocks.findById.mockResolvedValue(null);
    await expect(service.setStatus('9', { id: '1', isOnline: false })).rejects.toThrow('管理员不存在');
    deps.adminMocks.findById.mockResolvedValue({ id: '2', username: 'alice' });
    deps.mocks.findArticle.mockResolvedValue(makeShell());
    await expect(service.setStatus('2', { id: '1', isOnline: false })).rejects.toBeInstanceOf(NotFoundException);
    expect(deps.mocks.updateArticle).not.toHaveBeenCalled();
  });
});
