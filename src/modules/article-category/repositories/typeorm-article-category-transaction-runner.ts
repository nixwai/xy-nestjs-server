import { Inject, Injectable } from '@nestjs/common';
import { TypeOrmTransactionContext } from '#/shared/transactions/index.js';
import type { ArticleCategoryStore, ArticleCategoryTransactionRunner } from './article-category-repository.port.js';
import { TypeOrmArticleCategoryRepository } from './typeorm-article-category.repository.js';

/** 为分类写操作提供共享数据库事务。 */
@Injectable()
export class TypeOrmArticleCategoryTransactionRunner implements ArticleCategoryTransactionRunner {
  /** 注入与内容事务共用的数据库上下文。 */
  constructor(@Inject(TypeOrmTransactionContext) private readonly context: TypeOrmTransactionContext) {}

  /** 在当前事务中执行回调，未开启事务时使用 READ COMMITTED。 */
  run<T>(work: (store: ArticleCategoryStore) => Promise<T>): Promise<T> {
    return this.context.run(() => work(new TypeOrmArticleCategoryRepository(this.context)));
  }
}
