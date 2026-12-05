import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { assertDateRange } from '#/common/utils/index.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ARTICLE_STORE } from './repositories/article-repository.port.js';
import type { ArticleStore } from './repositories/article-repository.port.js';
import type { ArticlePublishedContent } from './types/article.types.js';
import { ArticleQueryDto } from './dto/article-query.dto.js';
import type { ArticleVersionQueryDto } from './dto/article-query.dto.js';

/** 查询文章生命周期数据，并通过公开分类服务组装展示信息。 */
@Injectable()
export class ArticleQueryService {
  /** 注入文章数据访问和分类公开能力。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService
  ) {}

  /** 分页查询公共文章，包含下架文章且不读取正文。 */
  async list(query: ArticleQueryDto = new ArticleQueryDto()) {
    assertDateRange(query.publishedFrom, query.publishedTo);
    const page = await this.store.listArticles(query);
    const names = new Map(
      (await this.categories.findMany(page.items.map(item => item.categoryId))).map(item => [item.id, item.name])
    );
    return {
      ...page,
      items: page.items.map(item => ({ ...item, categoryName: names.get(item.categoryId) ?? '分类已删除' }))
    };
  }

  /** 查询当前正式文章的公开元数据。 */
  async detail(id: string) {
    const article = await this.store.findArticle(id);
    if (!article?.currentVersionId) throw new NotFoundException('文章不存在');
    const category = await this.categories.findById(article.categoryId);
    return { ...article, categoryName: category?.name ?? '分类已删除' };
  }

  /** 查询当前发布版本的完整内容，下架文章同样返回。 */
  async content(id: string): Promise<ArticlePublishedContent> {
    const article = await this.store.findArticle(id);
    if (!article?.currentVersionId) throw new NotFoundException('文章不存在');
    const version = await this.store.findVersion(article.id, article.currentVersionId);
    if (!version) throw new NotFoundException('文章版本不存在');
    const category = await this.categories.findById(version.categoryId);
    return {
      articleId: version.articleId,
      versionId: version.id,
      version: version.version,
      title: version.title,
      summary: version.summary,
      categoryId: version.categoryId,
      categoryName: category?.name ?? '分类已删除',
      coverUrl: version.coverUrl,
      bodyHtml: version.bodyHtml,
      sourceVersionId: version.sourceVersionId,
      publishedBy: version.publishedBy,
      publishedByName: version.publishedByName,
      publishedAt: version.publishedAt,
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
