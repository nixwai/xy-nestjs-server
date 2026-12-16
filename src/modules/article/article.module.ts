import { Module } from '@nestjs/common';
import { ResourceUrlModule } from '#/common/services/index.js';
import { AdminModule } from '../admin/admin.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { ArticleController } from './article.controller.js';
import { ArticlePublicController } from './article-public.controller.js';
import { ArticlePublicQueryService } from './article-public-query.service.js';
import { ArticleCategoryModule } from '../article-category/article-category.module.js';
import { ArticleDraftController } from './article-draft.controller.js';
import { ArticleImageController } from './article-image.controller.js';
import { ArticleDraftService } from './article-draft.service.js';
import { ArticleQueryService } from './article-query.service.js';
import { ArticlePublicationService } from './article-publication.service.js';
import { ArticleImageService } from './article-image.service.js';

/** 提供公共文章分类、私有草稿、版本发布和文章图片能力。 */
@Module({
  imports: [AdminModule, UploadModule, ResourceUrlModule, ArticleCategoryModule],
  controllers: [ArticleController, ArticlePublicController, ArticleDraftController, ArticleImageController],
  providers: [
    ArticleDraftService,
    ArticleQueryService,
    ArticlePublicQueryService,
    ArticlePublicationService,
    ArticleImageService
  ]
})
export class ArticleModule {}
