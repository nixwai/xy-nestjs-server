import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ResourceUrlService } from '#/common/services/index.js';
import { assertDateRange } from '#/common/utils/index.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';
import { ArticleReviewQueryDto } from './dto/article-query.dto.js';
import type { ArticleReviewDetailResponseDto, ArticleReviewPageResponseDto } from './dto/article-response.dto.js';
import { ARTICLE_STORE } from './repositories/article-repository.port.js';
import type { ArticleStore } from './repositories/article-repository.port.js';
import { toPublicArticleHtml, toPublicArticleImageUrl } from './utils/article-content.util.js';

/** 查询待审核文章列表和预览内容。 */
@Injectable()
export class ArticleReviewQueryService {
  /** 注入文章持久化、分类和资源地址能力。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService
  ) {}

  /** 分页查询全部待审核版本。 */
  async list(query: ArticleReviewQueryDto = new ArticleReviewQueryDto()): Promise<ArticleReviewPageResponseDto> {
    assertDateRange(query.submittedFrom, query.submittedTo);
    const page = await this.store.listReviewVersions(query);
    const articles = await this.store.findArticlesByIds(page.items.map(item => item.articleId));
    const articleById = new Map(articles.map(item => [item.id, item]));
    const categories = await this.categories.findMany(page.items.map(item => item.categoryId));
    const categoryById = new Map(categories.map(item => [item.id, item.name]));
    const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
    return {
      ...page,
      items: page.items.map(item => {
        const article = articleById.get(item.articleId);
        return {
          versionId: item.id,
          articleId: item.articleId,
          version: item.version,
          title: item.title,
          coverUrl: toPublicArticleImageUrl(item.coverUrl, imagePrefix),
          categoryId: item.categoryId,
          categoryName: categoryById.get(item.categoryId) ?? '分类已删除',
          status: 'pending' as const,
          submittedBy: item.submittedBy,
          submittedByName: item.submittedByName,
          submittedAt: item.submittedAt,
          currentVersionId: article?.currentVersionId ?? null,
          currentVersion: article?.version ?? 0,
          isNewArticle: !article?.currentVersionId
        };
      })
    };
  }

  /** 读取指定审核版本及其文章当前状态。 */
  async detail(versionId: string): Promise<ArticleReviewDetailResponseDto> {
    const version = await this.store.findVersionById(versionId);
    if (!version) throw new NotFoundException('文章版本不存在');
    const article = await this.store.findArticle(version.articleId);
    if (!article) throw new NotFoundException('文章不存在');
    const category = await this.categories.findById(version.categoryId);
    const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
    return {
      articleId: version.articleId,
      versionId: version.id,
      version: version.version,
      status: version.status,
      title: version.title,
      summary: version.summary,
      categoryId: version.categoryId,
      categoryName: category?.name ?? '分类已删除',
      coverUrl: toPublicArticleImageUrl(version.coverUrl, imagePrefix),
      bodyHtml: toPublicArticleHtml(version.bodyHtml, imagePrefix),
      sourceVersionId: version.sourceVersionId,
      baseVersionId: version.baseVersionId,
      submittedBy: version.submittedBy,
      submittedByName: version.submittedByName,
      submittedAt: version.submittedAt,
      publishedBy: version.publishedBy,
      publishedByName: version.publishedByName,
      publishedAt: version.publishedAt,
      rejectedBy: version.rejectedBy,
      rejectedByName: version.rejectedByName,
      rejectedAt: version.rejectedAt,
      rejectReason: version.rejectReason,
      isOnline: article.isOnline,
      onlineChangedBy: article.onlineChangedBy,
      onlineChangedByName: article.onlineChangedByName,
      onlineChangedAt: article.onlineChangedAt,
      currentVersionId: article.currentVersionId,
      currentVersion: article.version,
      isNewArticle: !article.currentVersionId
    };
  }
}
