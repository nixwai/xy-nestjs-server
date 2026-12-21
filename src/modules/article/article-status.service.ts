import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ResourceUrlService } from '#/common/services/index.js';
import { AdminService } from '../admin/admin.service.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';
import type { ArticleStatusDto } from './dto/article-request.dto.js';
import { ARTICLE_STORE, ARTICLE_TRANSACTION_RUNNER } from './repositories/article-repository.port.js';
import type { ArticleStore, ArticleTransactionRunner } from './repositories/article-repository.port.js';
import { toPublicArticleSummary } from './utils/article-content.util.js';
import { requirePublishedArticle } from './utils/article-state.util.js';

/** 管理已发布文章的上下架状态及操作人快照。 */
@Injectable()
export class ArticleStatusService {
  /** 注入文章事务、管理员、分类和资源地址能力。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ARTICLE_TRANSACTION_RUNNER) private readonly transactions: ArticleTransactionRunner,
    @Inject(AdminService) private readonly admins: AdminService,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService
  ) {}

  /** 只切换文章状态并记录造成该状态的操作人。 */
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
      return toPublicArticleSummary(
        requirePublishedArticle({ ...article, ...changes }),
        category?.name ?? '分类已删除',
        imagePrefix
      );
    });
  }
}
