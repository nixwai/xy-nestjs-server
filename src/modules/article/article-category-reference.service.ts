import { Inject, Injectable } from '@nestjs/common';
import type { ArticleCategoryReferences } from '../article-category/types/article-category.types.js';
import { ARTICLE_STORE } from './repositories/article-repository.port.js';
import type { ArticleStore } from './repositories/article-repository.port.js';

/** 向分类领域公开当前文章与草稿的引用查询，不传播持久化实现。 */
@Injectable()
export class ArticleCategoryReferenceService implements ArticleCategoryReferences {
  /** 注入文章自身的持久化契约。 */
  constructor(@Inject(ARTICLE_STORE) private readonly articles: ArticleStore) {}

  /** 历史快照不阻止分类删除，文章、草稿和待审核版本仍保留引用。 */
  hasReferences(categoryId: string): Promise<boolean> {
    return this.articles.hasCategoryReferences(categoryId);
  }
}
