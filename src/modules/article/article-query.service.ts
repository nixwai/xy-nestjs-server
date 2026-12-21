import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ResourceUrlService } from '#/common/services/index.js';
import { assertDateRange } from '#/common/utils/index.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';
import { ArticleQueryDto } from './dto/article-query.dto.js';
import type { ArticleVersionQueryDto } from './dto/article-query.dto.js';
import { ARTICLE_STORE } from './repositories/article-repository.port.js';
import type { ArticleStore } from './repositories/article-repository.port.js';
import type { ArticlePublishedContent } from './types/article.types.js';
import { toPublicArticleHtml, toPublicArticleImageUrl, toPublicArticleSummary } from './utils/article-content.util.js';
import { requirePublishedArticle } from './utils/article-state.util.js';

/** 查询文章生命周期数据，并通过公开分类服务组装展示信息。 */
@Injectable()
export class ArticleQueryService {
  /** 注入文章数据访问、分类与图片地址生成能力。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService
  ) {}

  /** 分页查询公共文章，包含下架文章且不读取正文。 */
  async list(query: ArticleQueryDto = new ArticleQueryDto()) {
    assertDateRange(query.publishedFrom, query.publishedTo);
    const page = await this.store.listArticles(query);
    const names = new Map(
      (await this.categories.findMany(page.items.map(item => item.categoryId))).map(item => [item.id, item.name])
    );
    const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
    return {
      ...page,
      items: page.items.map(item =>
        toPublicArticleSummary(requirePublishedArticle(item), names.get(item.categoryId) ?? '分类已删除', imagePrefix)
      )
    };
  }

  /** 查询当前正式文章的公开元数据。 */
  async detail(id: string) {
    const article = await this.store.findArticle(id);
    if (!article?.currentVersionId) throw new NotFoundException('文章不存在');
    const category = await this.categories.findById(article.categoryId);
    const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
    return toPublicArticleSummary(requirePublishedArticle(article), category?.name ?? '分类已删除', imagePrefix);
  }

  /** 查询当前文章或指定版本的完整内容，下架和待审核版本同样返回。 */
  async content(id: string, versionId?: string): Promise<ArticlePublishedContent> {
    const article = await this.store.findArticle(id);
    if (!article) throw new NotFoundException('文章不存在');
    const targetVersionId = versionId ?? article.currentVersionId;
    if (!targetVersionId) throw new NotFoundException('文章不存在');
    const version = await this.store.findVersion(article.id, targetVersionId);
    if (!version) throw new NotFoundException('文章版本不存在');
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
      onlineChangedAt: article.onlineChangedAt
    };
  }

  /** 查询同篇文章的不可变历史版本概要。 */
  async versions(query: ArticleVersionQueryDto) {
    await this.detail(query.articleId);
    return this.store.listVersions(query.articleId, query);
  }
}
