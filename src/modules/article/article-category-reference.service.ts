import { Inject, Injectable } from '@nestjs/common';
import type { ArticleCategoryReferences } from '../article-category/types/article-category.types.js';
import { ARTICLE_STORE } from './repositories/article-repository.port.js';
import type { ArticleStore } from './repositories/article-repository.port.js';

/** 查询分类是否仍被当前文章、草稿或待审核版本引用。 */
@Injectable()
export class ArticleCategoryReferenceService implements ArticleCategoryReferences {
  constructor(@Inject(ARTICLE_STORE) private readonly articles: ArticleStore) {}

  /** 历史快照不阻止分类删除，文章、草稿和待审核版本仍保留引用。 */
  hasReferences(categoryId: string): Promise<boolean> {
    return this.articles.hasCategoryReferences(categoryId);
  }
}
