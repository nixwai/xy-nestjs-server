import { Module } from '@nestjs/common';
import { AdminModule } from '../admin/admin.module.js';
import { ArticleCategoryController } from './article-category.controller.js';
import { ArticleCategoryService } from './article-category.service.js';

/** 提供单级分类管理及分类引用检查的公开应用能力。 */
@Module({
  imports: [AdminModule],
  controllers: [ArticleCategoryController],
  providers: [ArticleCategoryService],
  exports: [ArticleCategoryService]
})
export class ArticleCategoryModule {}
