import { Module } from '@nestjs/common';
import { ResourceUrlModule } from '#/common/services/index.js';
import { AdminModule } from '../admin/admin.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { ArticleCategoryModule } from '../article-category/article-category.module.js';
import { ArticleController } from './article.controller.js';
import { ArticlePublicController } from './article-public.controller.js';
import { ArticlePublicQueryService } from './article-public-query.service.js';
import { ArticleDraftController } from './article-draft.controller.js';
import { ArticleImageController } from './article-image.controller.js';
import { ArticleDraftService } from './article-draft.service.js';
import { ArticleQueryService } from './article-query.service.js';
import { ArticleReviewController } from './article-review.controller.js';
import { ArticleReviewQueryService } from './article-review-query.service.js';
import { ArticleReviewService } from './article-review.service.js';
import { ArticleStatusService } from './article-status.service.js';
import { ArticleImageService } from './article-image.service.js';

/** 提供公共文章分类、私有草稿、审核发布和文章图片能力。 */
@Module({
  imports: [AdminModule, UploadModule, ResourceUrlModule, ArticleCategoryModule],
  controllers: [
    ArticleController,
    ArticlePublicController,
    ArticleDraftController,
    ArticleImageController,
    ArticleReviewController
  ],
  providers: [
    ArticleDraftService,
    ArticleQueryService,
    ArticlePublicQueryService,
    ArticleReviewQueryService,
    ArticleReviewService,
    ArticleStatusService,
    ArticleImageService
  ]
})
export class ArticleModule {}
