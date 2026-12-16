import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ResourceUrlService } from '#/common/services/index.js';
import { AdminService } from '../admin/admin.service.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ARTICLE_STORE, ARTICLE_TRANSACTION_RUNNER } from './repositories/article-repository.port.js';
import type { ArticleStore, ArticleTransactionRunner } from './repositories/article-repository.port.js';
import type { ArticleDraftRecord, ArticleVersionRecord } from './types/article.types.js';
import type { ArticlePublishDto, ArticleStatusDto } from './dto/article-request.dto.js';
import { ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';
import { assertPublishableContent, toPublicArticleSummary } from './utils/article-content.util.js';
import { assertArticleVersion, assertDraftRevision } from './utils/article-state.util.js';

/** 原子发布不可变文章版本并管理文章级上下架状态。 */
@Injectable()
export class ArticlePublicationService {
  /** 注入文章事务、发布者、分类与封面地址服务。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ARTICLE_TRANSACTION_RUNNER) private readonly transactions: ArticleTransactionRunner,
    @Inject(AdminService) private readonly admins: AdminService,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService
  ) {}

  /** 同一草稿的发布重试返回原结果，不会再次发布或更改上下架状态。 */
  async publish(actorId: string, input: ArticlePublishDto) {
    const previous = await this.store.findVersionByDraft(input.id, actorId);
    if (previous) return this.result(previous);
    const actor = await this.admins.findById(actorId);
    if (!actor) throw new NotFoundException('管理员不存在');
    const version = await this.transactions.run(async store => {
      const repeated = await store.findVersionByDraft(input.id, actorId);
      if (repeated) return repeated;
      const draft = await store.findDraft(input.id, actorId, true);
      if (!draft) {
        const completed = await store.findVersionByDraft(input.id, actorId);
        if (completed) return completed;
        throw new NotFoundException('草稿不存在或无权访问');
      }
      assertDraftRevision(draft, input.revision);
      return this.commit(store, actorId, actor.username, draft, input);
    });
    return this.result(version);
  }

  /** 只切换文章状态并记录造成该状态的操作人，不修改当前版本或生成历史记录。 */
  async setStatus(actorId: string, input: ArticleStatusDto) {
    const actor = await this.admins.findById(actorId);
    if (!actor) throw new NotFoundException('管理员不存在');
    return this.transactions.run(async store => {
      const article = await store.findArticle(input.id, true);
      if (!article?.currentVersionId) throw new NotFoundException('文章不存在');
      const changes = {
        isOnline: input.isOnline,
        onlineChangedBy: actorId,
        onlineChangedByName: actor.username,
        onlineChangedAt: new Date()
      };
      await store.updateArticle(article.id, changes);
      const category = await this.categories.findById(article.categoryId);
      const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
      return toPublicArticleSummary({ ...article, ...changes }, category?.name ?? '分类已删除', imagePrefix);
    });
  }

  private async commit(
    store: ArticleStore,
    actorId: string,
    actorName: string,
    draft: ArticleDraftRecord,
    input: ArticlePublishDto
  ) {
    const { title, summary, categoryId, coverUrl, bodyHtml } = draft;
    const content = { title, summary, categoryId, coverUrl, bodyHtml };
    assertPublishableContent(content);
    const existing = draft.articleId ? await store.findArticle(draft.articleId, true) : null;
    if (draft.articleId && !existing?.currentVersionId) throw new NotFoundException('文章不存在');
    assertArticleVersion(existing?.currentVersionId ?? null, input.expectedCurrentVersionId);
    const category = await this.categories.lockForReference(content.categoryId);
    if (!category) throw new NotFoundException('分类不存在或已删除，请重新选择');
    const publishedAt = new Date();
    const article =
      existing ??
      (await store.createArticle({
        title: content.title,
        categoryId: category.id,
        coverUrl: content.coverUrl,
        currentVersionId: null,
        version: 0,
        isOnline: false,
        createdBy: actorId,
        createdByName: actorName,
        publishedBy: actorId,
        publishedByName: actorName,
        publishedAt,
        onlineChangedBy: actorId,
        onlineChangedByName: actorName,
        onlineChangedAt: publishedAt
      }));
    const version = await store.createVersion({
      ...content,
      categoryName: category.name,
      articleId: article.id,
      version: article.version + 1,
      sourceVersionId: draft.sourceVersionId,
      publishedFromDraftId: draft.id,
      publishedBy: actorId,
      publishedByName: actorName,
      publishedAt
    });
    await this.activateVersion(store, version);
    await store.hardDeleteDraft(draft.id);
    return version;
  }

  private activateVersion(store: ArticleStore, version: ArticleVersionRecord): Promise<void> {
    return store.updateArticle(version.articleId, {
      title: version.title,
      categoryId: version.categoryId,
      coverUrl: version.coverUrl,
      currentVersionId: version.id,
      version: version.version,
      isOnline: true,
      publishedBy: version.publishedBy,
      publishedByName: version.publishedByName,
      publishedAt: version.publishedAt,
      onlineChangedBy: version.publishedBy,
      onlineChangedByName: version.publishedByName,
      onlineChangedAt: version.publishedAt
    });
  }

  private result(version: ArticleVersionRecord) {
    return { articleId: version.articleId, versionId: version.id, version: version.version };
  }
}
