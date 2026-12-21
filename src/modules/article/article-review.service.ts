import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { HttpCode } from '#/common/enums/index.js';
import { AdminService } from '../admin/admin.service.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ARTICLE_STORE, ARTICLE_TRANSACTION_RUNNER } from './repositories/article-repository.port.js';
import type { ArticleStore, ArticleTransactionRunner } from './repositories/article-repository.port.js';
import { ARTICLE_REJECT_REASON_LIMIT } from './constants/article.constant.js';
import type {
  ArticleReviewActionDto,
  ArticleReviewRejectDto,
  ArticleReviewSubmitDto
} from './dto/article-request.dto.js';
import type { ArticleContent, ArticleVersionRecord } from './types/article.types.js';
import { assertPublishableContent, hashArticleContent } from './utils/article-content.util.js';
import { assertArticleVersion, assertDraftRevision, assertNoPendingReview } from './utils/article-state.util.js';

/** 管理文章审核提交、发布与驳回流程。 */
@Injectable()
export class ArticleReviewService {
  /** 注入文章持久化、事务、管理员和分类能力。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ARTICLE_TRANSACTION_RUNNER) private readonly transactions: ArticleTransactionRunner,
    @Inject(AdminService) private readonly admins: AdminService,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService
  ) {}

  /** 将本人草稿提交为待审核版本，保留提交时的完整内容快照。 */
  async submit(actorId: string, input: ArticleReviewSubmitDto) {
    const previous = await this.store.findVersionByDraft(input.id, actorId);
    if (previous) return this.submissionResult(previous);
    const actor = await this.requireActor(actorId);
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
      const existing = draft.articleId ? await store.findArticle(draft.articleId, true) : null;
      if (draft.articleId && !existing) throw new NotFoundException('文章不存在');
      assertArticleVersion(existing?.currentVersionId ?? null, draft.baseVersionId);
      assertArticleVersion(existing?.currentVersionId ?? null, input.expectedCurrentVersionId);
      if (existing) assertNoPendingReview(await store.hasPendingVersion(existing.id));
      const content = this.toContent(draft.title, draft.summary, draft.categoryId, draft.coverUrl, draft.bodyHtml);
      assertPublishableContent(content);
      const category = await this.categories.lockForReference(content.categoryId);
      if (!category) throw new NotFoundException('分类不存在或已删除，请重新选择');
      const submittedAt = new Date();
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
          createdByName: actor.username,
          publishedBy: null,
          publishedByName: null,
          publishedAt: null,
          onlineChangedBy: null,
          onlineChangedByName: null,
          onlineChangedAt: null
        }));
      const created = await store.createVersion({
        ...content,
        articleId: article.id,
        version: await store.findNextVersionNumber(article.id),
        categoryId: category.id,
        coverUrl: content.coverUrl,
        status: 'pending',
        baseVersionId: article.currentVersionId,
        sourceVersionId: draft.sourceVersionId,
        submittedFromDraftId: draft.id,
        submittedBy: actorId,
        submittedByName: actor.username,
        submittedAt,
        publishedBy: null,
        publishedByName: null,
        publishedAt: null,
        rejectedBy: null,
        rejectedByName: null,
        rejectedAt: null,
        rejectReason: null
      });
      await store.hardDeleteDraft(draft.id);
      return created;
    });
    return this.submissionResult(version);
  }

  /** 将待审核版本发布为文章当前线上版本并立即上架。 */
  async publish(actorId: string, input: ArticleReviewActionDto) {
    const actor = await this.requireActor(actorId);
    return this.transactions.run(async store => {
      const version = await store.findVersionById(input.versionId, true);
      if (!version) throw new NotFoundException('文章版本不存在');
      if (version.status === 'published') {
        const article = await store.findArticle(version.articleId, true);
        if (article?.currentVersionId === version.id) return this.publishResult(version, article.isOnline);
        throw this.reviewStateConflict();
      }
      if (version.status !== 'pending') throw this.reviewStateConflict();
      const article = await store.findArticle(version.articleId, true);
      if (!article) throw new NotFoundException('文章不存在');
      assertArticleVersion(article.currentVersionId, version.baseVersionId);
      assertArticleVersion(article.currentVersionId, input.expectedCurrentVersionId);
      const category = await this.categories.lockForReference(version.categoryId);
      if (!category) throw new NotFoundException('分类不存在或已删除，请重新选择');
      const publishedAt = new Date();
      await store.updateVersion(version.id, {
        status: 'published',
        publishedBy: actorId,
        publishedByName: actor.username,
        publishedAt
      });
      await store.updateArticle(article.id, {
        title: version.title,
        categoryId: version.categoryId,
        coverUrl: version.coverUrl,
        currentVersionId: version.id,
        version: version.version,
        isOnline: true,
        publishedBy: actorId,
        publishedByName: actor.username,
        publishedAt,
        onlineChangedBy: actorId,
        onlineChangedByName: actor.username,
        onlineChangedAt: publishedAt
      });
      return this.publishResult(version);
    });
  }

  /** 驳回待审核版本，并自动为原提交人恢复一份可编辑草稿。 */
  async reject(actorId: string, input: ArticleReviewRejectDto) {
    const actor = await this.requireActor(actorId);
    const rejectReason = this.normalizeRejectReason(input.reason);
    return this.transactions.run(async store => {
      const version = await store.findVersionById(input.versionId, true);
      if (!version) throw new NotFoundException('文章版本不存在');
      if (version.status !== 'pending') throw this.reviewStateConflict();
      const article = await store.findArticle(version.articleId, true);
      if (!article) throw new NotFoundException('文章不存在');
      assertArticleVersion(article.currentVersionId, version.baseVersionId);
      assertArticleVersion(article.currentVersionId, input.expectedCurrentVersionId);
      const rejectedAt = new Date();
      await store.updateVersion(version.id, {
        status: 'rejected',
        rejectedBy: actorId,
        rejectedByName: actor.username,
        rejectedAt,
        rejectReason
      });
      const category = await this.categories.findById(version.categoryId);
      const content = this.toContent(
        version.title,
        version.summary,
        category?.id ?? null,
        version.coverUrl,
        version.bodyHtml
      );
      const draft = await store.createDraft({
        ...content,
        ownerId: version.submittedBy,
        articleId: article.id,
        sourceVersionId: version.id,
        baseVersionId: article.currentVersionId,
        revision: 1,
        contentSha1: hashArticleContent(content)
      });
      return { versionId: version.id, status: 'rejected' as const, draftId: draft.id };
    });
  }

  private toContent(
    title: string,
    summary: string,
    categoryId: string | null,
    coverUrl: string | null,
    bodyHtml: string
  ): ArticleContent {
    return { title, summary, categoryId, coverUrl, bodyHtml };
  }

  private async requireActor(actorId: string) {
    const actor = await this.admins.findById(actorId);
    if (!actor) throw new NotFoundException('管理员不存在');
    return actor;
  }

  private normalizeRejectReason(reason?: string | null): string | null {
    const value = typeof reason === 'string' ? reason.trim() : '';
    if (!value) return null;
    if (Array.from(value).length > ARTICLE_REJECT_REASON_LIMIT) {
      throw new BadRequestException(`驳回原因不能超过${ARTICLE_REJECT_REASON_LIMIT}个字符`);
    }
    return value;
  }

  private submissionResult(version: ArticleVersionRecord) {
    return { articleId: version.articleId, versionId: version.id, version: version.version, status: version.status };
  }

  private publishResult(version: ArticleVersionRecord, isOnline = true) {
    return {
      articleId: version.articleId,
      versionId: version.id,
      version: version.version,
      isOnline,
      status: 'published' as const
    };
  }

  private reviewStateConflict(): ConflictException {
    return new ConflictException({
      code: HttpCode.ARTICLE_REVIEW_STATE_CONFLICT,
      message: '该版本已完成审核，请刷新列表'
    });
  }
}
