import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { DomainConflictError } from '#/common/errors/index.js';
import { ResourceUrlService } from '#/common/services/index.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ARTICLE_STORE, ARTICLE_TRANSACTION_RUNNER } from './repositories/article-repository.port.js';
import type { ArticleStore, ArticleTransactionRunner } from './repositories/article-repository.port.js';
import type { ArticleContent, ArticleDraftRecord, ArticleDraft, ArticleVersionRecord } from './types/article.types.js';
import type {
  ArticleDraftOpenDto,
  ArticleDraftResetDto,
  ArticleDraftRevisionDto,
  ArticleDraftSaveDto
} from './dto/article-request.dto.js';
import { ArticleDraftQueryDto } from './dto/article-query.dto.js';
import { ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';
import {
  hashArticleContent,
  normalizeArticleContent,
  toPublicArticleHtml,
  toPublicArticleImageUrl
} from './utils/article-content.util.js';
import { assertDraftRevision, assertNoPendingReview } from './utils/article-state.util.js';

/** 创建、恢复和保存仅编辑者本人可访问的文章草稿。 */
@Injectable()
export class ArticleDraftService {
  /** 注入草稿持久化、事务、资源地址和分类能力。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ARTICLE_TRANSACTION_RUNNER) private readonly transactions: ArticleTransactionRunner,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService
  ) {}

  /** 仅分页查询当前编辑者的个人草稿。 */
  async list(actorId: string, query: ArticleDraftQueryDto = new ArticleDraftQueryDto()) {
    const page = await this.store.listDrafts(actorId, query);
    const names = new Map(
      (await this.categories.findMany(page.items.flatMap(item => (item.categoryId ? [item.categoryId] : [])))).map(
        item => [item.id, item.name]
      )
    );
    return {
      ...page,
      items: page.items.map(item => ({
        ...item,
        categoryName: item.categoryId ? (names.get(item.categoryId) ?? null) : null
      }))
    };
  }

  /** 查询本人草稿，无法通过主键探测他人内容。 */
  async detail(actorId: string, id: string): Promise<ArticleDraft> {
    const draft = await this.getDraft(this.store, actorId, id);
    await this.assertArticleEditable(this.store, draft);
    return this.toPublic(draft);
  }

  /** 点击新增时复用本人空白新草稿，无可复用草稿才持久化一份空草稿，不建立正式文章壳。 */
  async create(actorId: string): Promise<ArticleDraft> {
    return this.transactions.run(async store => {
      const reusable = await store.findBlankNewDraft(actorId);
      if (reusable) return this.toPublic(reusable);
      return this.toPublic(await this.insertBlankDraft(store, actorId));
    });
  }

  /** 打开本人已有草稿且不覆盖内容；没有草稿时从有效来源版本创建。 */
  async open(actorId: string, input: ArticleDraftOpenDto): Promise<{ draft: ArticleDraft }> {
    return this.transactions.run(async store => {
      const article = await store.findArticle(input.articleId, true);
      if (!article) throw new NotFoundException('文章不存在');
      assertNoPendingReview(await store.hasPendingVersion(article.id));
      const existing = await store.findArticleDraft(article.id, actorId);
      if (existing) return { draft: await this.toPublic(existing) };
      if (!article.currentVersionId) throw new NotFoundException('文章不存在');
      const sourceId = input.sourceVersionId ?? article.currentVersionId;
      const source = await store.findVersion(article.id, sourceId);
      if (!source) throw new NotFoundException('文章版本不存在');
      const content = await this.fromVersion(source);
      const draft = await store.createDraft({
        ...content,
        contentSha1: hashArticleContent(content),
        ownerId: actorId,
        articleId: article.id,
        sourceVersionId: source.id,
        baseVersionId: article.currentVersionId,
        revision: 1
      });
      return { draft: await this.toPublic(draft) };
    });
  }

  /** 用指定版本恢复本人草稿，修订号匹配时即使来源未变也会覆盖内容并递增修订号。 */
  async reset(actorId: string, input: ArticleDraftResetDto): Promise<ArticleDraft> {
    return this.transactions.run(async store => {
      const draft = await this.getDraft(store, actorId, input.id, true);
      assertDraftRevision(draft, input.revision);
      await this.assertArticleEditable(store, draft);
      if (!draft.articleId) throw new BadRequestException('新文章草稿不能选择历史版本');
      const article = await store.findArticle(draft.articleId, true);
      if (!article?.currentVersionId) throw new NotFoundException('文章不存在');
      const source = await store.findVersion(article.id, input.sourceVersionId);
      if (!source) throw new NotFoundException('文章版本不存在');
      const content = await this.fromVersion(source);
      await store.updateDraft(draft.id, {
        ...content,
        contentSha1: hashArticleContent(content),
        sourceVersionId: source.id,
        baseVersionId: article.currentVersionId,
        revision: draft.revision + 1
      });
      return this.toPublic(await this.getDraft(store, actorId, draft.id));
    });
  }

  /** 保存指定草稿修订，内容未变化时原样返回当前修订，不会重新创建已发布或已删除的草稿。 */
  async save(actorId: string, input: ArticleDraftSaveDto): Promise<ArticleDraft> {
    const content = normalizeArticleContent(input, this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`));
    return this.transactions.run(async store => {
      const draft = await this.getDraft(store, actorId, input.id, true);
      assertDraftRevision(draft, input.revision);
      await this.assertArticleEditable(store, draft);
      if (content.categoryId && !(await this.categories.lockForReference(content.categoryId)))
        throw new BadRequestException('分类不存在或已删除，请重新选择');
      const contentSha1 = hashArticleContent(content);
      if (contentSha1 === draft.contentSha1) return this.toPublic(draft);
      await store.updateDraft(draft.id, {
        ...content,
        contentSha1,
        sourceVersionId: draft.sourceVersionId,
        baseVersionId: draft.baseVersionId,
        revision: draft.revision + 1
      });
      return this.toPublic(await this.getDraft(store, actorId, draft.id));
    });
  }

  /** 仅物理删除本人指定修订的草稿，不影响正式文章、历史版本或图片。 */
  async hardDelete(actorId: string, input: ArticleDraftRevisionDto): Promise<void> {
    await this.transactions.run(async store => {
      const draft = await this.getDraft(store, actorId, input.id, true);
      assertDraftRevision(draft, input.revision);
      await store.hardDeleteDraft(draft.id);
    });
  }

  /** 插入空白新草稿，唯一约束命中时复用并发写入的同一份草稿。 */
  private async insertBlankDraft(store: ArticleStore, actorId: string): Promise<ArticleDraftRecord> {
    const content: ArticleContent = { title: '', summary: '', categoryId: null, coverUrl: null, bodyHtml: '' };
    try {
      return await store.createDraft({
        ...content,
        contentSha1: hashArticleContent(content),
        ownerId: actorId,
        articleId: null,
        sourceVersionId: null,
        baseVersionId: null,
        revision: 1
      });
    } catch (error) {
      if (!(error instanceof DomainConflictError)) throw error;
      const existing = await store.findBlankNewDraft(actorId);
      if (!existing) throw error;
      return existing;
    }
  }

  private async assertArticleEditable(store: ArticleStore, draft: ArticleDraftRecord): Promise<void> {
    if (draft.articleId) assertNoPendingReview(await store.hasPendingVersion(draft.articleId));
  }

  private async getDraft(store: ArticleStore, actorId: string, id: string, lock = false) {
    const draft = await store.findDraft(id, actorId, lock);
    if (!draft) throw new NotFoundException('草稿不存在或已提交');
    return draft;
  }

  private async fromVersion(source: ArticleVersionRecord): Promise<ArticleContent> {
    const category = await this.categories.lockForReference(source.categoryId);
    return {
      title: source.title,
      summary: source.summary,
      bodyHtml: source.bodyHtml,
      coverUrl: source.coverUrl,
      categoryId: category?.id ?? null
    };
  }

  private async toPublic(draft: ArticleDraftRecord): Promise<ArticleDraft> {
    const category = draft.categoryId ? await this.categories.findById(draft.categoryId) : null;
    let rejectReason: string | null = null;
    if (draft.articleId && draft.sourceVersionId) {
      const source = await this.store.findVersion(draft.articleId, draft.sourceVersionId);
      if (source?.status === 'rejected') rejectReason = source.rejectReason;
    }
    const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
    return {
      id: draft.id,
      articleId: draft.articleId,
      sourceVersionId: draft.sourceVersionId,
      baseVersionId: draft.baseVersionId,
      revision: draft.revision,
      title: draft.title,
      summary: draft.summary,
      categoryId: draft.categoryId,
      categoryName: category?.name ?? null,
      coverUrl: draft.coverUrl && toPublicArticleImageUrl(draft.coverUrl, imagePrefix),
      bodyHtml: toPublicArticleHtml(draft.bodyHtml, imagePrefix),
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
      rejectReason
    };
  }
}
