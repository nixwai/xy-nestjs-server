import { Inject, Injectable } from '@nestjs/common';
import { TypeOrmTransactionContext } from '#/shared/transactions/index.js';
import type { ArticleStore, ArticleTransactionRunner } from './article-repository.port.js';
import { TypeOrmArticleRepository } from './typeorm-article.repository.js';

/** 为文章写操作提供共享数据库事务。 */
@Injectable()
export class TypeOrmArticleTransactionRunner implements ArticleTransactionRunner {
  /** 注入当前异步事务使用的数据库上下文。 */
  constructor(@Inject(TypeOrmTransactionContext) private readonly context: TypeOrmTransactionContext) {}

  /** 在当前事务中执行回调，未开启事务时使用 READ COMMITTED。 */
  run<T>(work: (store: ArticleStore) => Promise<T>): Promise<T> {
    return this.context.run(() => work(new TypeOrmArticleRepository(this.context)));
  }
}
