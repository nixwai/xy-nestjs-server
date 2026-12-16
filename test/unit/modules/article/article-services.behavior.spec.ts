import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DomainConflictError } from '#/common/errors/index.js';
import type { AdminService } from '#/modules/admin/admin.service.js';
import type { ResourceUrlService } from '#/common/services/resource-url.service.js';
import type { ArticleStore, ArticleTransactionRunner } from '#/modules/article/repositories/article-repository.port.js';
import type { ArticleCategoryService } from '#/modules/article-category/article-category.service.js';
import { ArticleDraftService } from '#/modules/article/article-draft.service.js';
import { hashArticleContent, normalizeArticleContent } from '#/modules/article/utils/article-content.util.js';
import { ArticlePublicationService } from '#/modules/article/article-publication.service.js';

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
const makeDraft = () => ({
  ...storedContent(),
  id: '10',
  articleId: '1',
  ownerId: '2',
  sourceVersionId: '100',
  baseVersionId: '100',
  revision: 2,
  contentSha1: '0123456789abcdef0123456789abcdef01234567',
  createdAt: now,
  updatedAt: now
});
const makeArticle = () => ({
  id: '1',
  title: '标题',
  categoryId: '1',
  currentVersionId: '100',
  coverUrl: '/images/first.jpg',
  version: 1,
  isOnline: true,
  createdBy: '2',
  createdByName: 'alice',
  createdAt: now,
  publishedBy: '2',
  publishedByName: 'alice',
  publishedAt: now,
  onlineChangedBy: '2',
  onlineChangedByName: 'alice',
  onlineChangedAt: now
});
/** 计算当前内容经过归一化后的服务端指纹。 */
const savedFingerprint = () => hashArticleContent(normalizeArticleContent(content(), prefix));
const blankDraft = () => ({
  ...makeDraft(),
  title: '',
  summary: '',
  categoryId: null,
  coverUrl: null,
  bodyHtml: '',
  revision: 1
});
const makeVersion = () => ({
  ...storedContent(),
  categoryName: '分类',
  id: '101',
  articleId: '1',
  version: 2,
  sourceVersionId: '100',
  publishedFromDraftId: '10',
  publishedBy: '2',
  publishedByName: 'alice',
  publishedAt: now
});

function dependencies() {
  const mocks = {
    findDraft: vi.fn().mockResolvedValue(makeDraft()),
    findArticle: vi.fn().mockResolvedValue(makeArticle()),
    findVersionByDraft: vi.fn().mockResolvedValue(null),
    createVersion: vi.fn().mockResolvedValue(makeVersion()),
    updateArticle: vi.fn().mockResolvedValue(undefined),
    updateDraft: vi.fn().mockResolvedValue(undefined),
    hardDeleteDraft: vi.fn().mockResolvedValue(undefined),
    createArticle: vi.fn().mockResolvedValue(makeArticle()),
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

describe('文章草稿和发布行为', () => {
  let deps: ReturnType<typeof dependencies>;
  beforeEach(() => {
    deps = dependencies();
  });

  it('草稿详情查询必须绑定当前操作者，不能暴露他人草稿', async () => {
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

  it('保存前后保留草稿来源和线上版本基准，修订递增', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    await service.save('2', { ...content(), id: '10', revision: 2 });
    expect(deps.mocks.updateDraft).toHaveBeenCalledWith(
      '10',
      expect.objectContaining({ ...storedContent(), revision: 3, sourceVersionId: '100', baseVersionId: '100' })
    );
  });

  it('草稿详情使用当前资源域名返回封面与正文图片', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    await expect(service.detail('2', '10')).resolves.toMatchObject(content());
  });

  it('发布时当前版本变化返回版本冲突码并保留草稿', async () => {
    deps.mocks.findArticle.mockResolvedValue({ ...makeArticle(), currentVersionId: '103', version: 3 });
    const service = new ArticlePublicationService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);
    const failure = await service
      .publish('2', { id: '10', revision: 2, expectedCurrentVersionId: '100' })
      .catch(error => error as ConflictException);
    expect(failure).toBeInstanceOf(ConflictException);
    if (!(failure instanceof ConflictException)) throw new Error('预期并发冲突');
    expect(failure.getResponse()).toMatchObject({ code: 40901 });
    expect(deps.mocks.createVersion).not.toHaveBeenCalled();
    expect(deps.mocks.hardDeleteDraft).not.toHaveBeenCalled();
  });

  it('发布同步切换当前版本、上架并硬删除对应草稿', async () => {
    const service = new ArticlePublicationService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);
    await expect(service.publish('2', { id: '10', revision: 2, expectedCurrentVersionId: '100' })).resolves.toEqual({
      articleId: '1',
      versionId: '101',
      version: 2
    });
    expect(deps.mocks.updateArticle).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({
        currentVersionId: '101',
        coverUrl: storedContent().coverUrl,
        version: 2,
        isOnline: true,
        onlineChangedBy: '2',
        onlineChangedByName: 'alice'
      })
    );
    expect(deps.mocks.createVersion).toHaveBeenCalledWith(expect.objectContaining(storedContent()));
    expect(deps.mocks.hardDeleteDraft).toHaveBeenCalledWith('10');
  });

  it('已成功发布的草稿重试返回同一版本，不重复修改线上状态', async () => {
    deps.mocks.findVersionByDraft.mockResolvedValue(makeVersion());
    const service = new ArticlePublicationService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);
    await expect(service.publish('2', { id: '10', revision: 2, expectedCurrentVersionId: '100' })).resolves.toEqual({
      articleId: '1',
      versionId: '101',
      version: 2
    });
    expect(deps.mocks.createVersion).not.toHaveBeenCalled();
    expect(deps.mocks.updateArticle).not.toHaveBeenCalled();
  });

  it('新增时复用本人空白草稿，不再插入重复的空草稿', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    deps.mocks.findBlankNewDraft.mockResolvedValue(blankDraft());

    await expect(service.create('2')).resolves.toMatchObject({ id: '10', revision: 1, title: '' });

    expect(deps.mocks.findBlankNewDraft).toHaveBeenCalledExactlyOnceWith('2');
    expect(deps.mocks.createDraft).not.toHaveBeenCalled();
  });

  it('无可复用空白草稿时插入空草稿，唯一约束命中则回落为并发写入的草稿', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    deps.mocks.createDraft.mockRejectedValueOnce(new DomainConflictError('文章草稿'));
    deps.mocks.findBlankNewDraft.mockResolvedValueOnce(null).mockResolvedValueOnce(blankDraft());

    await expect(service.create('2')).resolves.toMatchObject({ id: '10' });

    expect(deps.mocks.createDraft).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        ownerId: '2',
        articleId: null,
        revision: 1,
        title: '',
        contentSha1: expect.stringMatching(/^[0-9a-f]{40}$/)
      })
    );
  });

  it('空白草稿冲突且重查不到时原样抛出冲突', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    const conflict = new DomainConflictError('文章草稿');
    deps.mocks.createDraft.mockRejectedValueOnce(conflict);

    await expect(service.create('2')).rejects.toBe(conflict);

    expect(deps.mocks.findBlankNewDraft).toHaveBeenCalledTimes(2);
  });

  it('重复保存相同内容保持修订号，不再写入草稿', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    await service.save('2', { ...content(), id: '10', revision: 2 });
    const [, update] = deps.mocks.updateDraft.mock.calls[0];
    deps.mocks.findDraft.mockResolvedValue({ ...makeDraft(), revision: 3, contentSha1: update.contentSha1 });

    await expect(service.save('2', { ...content(), id: '10', revision: 3 })).resolves.toMatchObject({ revision: 3 });

    expect(deps.mocks.updateDraft).toHaveBeenCalledTimes(1);
  });

  it('分类已删除时即使内容未变化也拒绝保存', async () => {
    const service = new ArticleDraftService(deps.store, deps.runner, deps.urls, deps.categories);
    deps.mocks.findDraft.mockResolvedValue({ ...makeDraft(), contentSha1: savedFingerprint() });
    deps.categoryMocks.lockForReference.mockResolvedValue(null);

    await expect(service.save('2', { ...content(), id: '10', revision: 2 })).rejects.toThrow(
      '分类不存在或已删除，请重新选择'
    );

    expect(deps.mocks.updateDraft).not.toHaveBeenCalled();
  });

  it('首次发布建档时写入创建者与上下架操作人快照', async () => {
    const service = new ArticlePublicationService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);
    deps.mocks.findDraft.mockResolvedValue({ ...makeDraft(), articleId: null });

    await expect(
      service.publish('2', { id: '10', revision: 2, expectedCurrentVersionId: null })
    ).resolves.toMatchObject({ version: 2 });

    expect(deps.mocks.createArticle).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        createdBy: '2',
        createdByName: 'alice',
        coverUrl: storedContent().coverUrl,
        onlineChangedBy: '2',
        onlineChangedByName: 'alice'
      })
    );
  });

  it('上下架写入操作人快照，不生成版本也不改动当前版本', async () => {
    const service = new ArticlePublicationService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);

    const result = await service.setStatus('2', { id: '1', isOnline: false });

    expect(deps.mocks.updateArticle).toHaveBeenCalledExactlyOnceWith(
      '1',
      expect.objectContaining({ isOnline: false, onlineChangedBy: '2', onlineChangedByName: 'alice' })
    );
    expect(deps.mocks.createVersion).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: '1', isOnline: false, onlineChangedBy: '2', categoryName: '分类' });
    expect(deps.mocks.updateArticle.mock.calls[0]?.[1]).not.toHaveProperty('coverUrl');
    expect(result.onlineChangedAt).toBeInstanceOf(Date);
  });

  it('上下架拒绝不存在的管理员与尚无正式版本的文章', async () => {
    const service = new ArticlePublicationService(deps.store, deps.runner, deps.admins, deps.categories, deps.urls);
    deps.adminMocks.findById.mockResolvedValue(null);

    await expect(service.setStatus('9', { id: '1', isOnline: false })).rejects.toThrow('管理员不存在');
    expect(deps.mocks.updateArticle).not.toHaveBeenCalled();

    deps.adminMocks.findById.mockResolvedValue({ id: '2', username: 'alice' });
    deps.mocks.findArticle.mockResolvedValue({ ...makeArticle(), currentVersionId: null });

    await expect(service.setStatus('2', { id: '1', isOnline: false })).rejects.toBeInstanceOf(NotFoundException);
    expect(deps.mocks.updateArticle).not.toHaveBeenCalled();
  });
});
