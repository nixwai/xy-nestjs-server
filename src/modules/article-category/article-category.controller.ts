import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApiCommonResponses, ApiOkResponseData, ApiOkResponseEmpty } from '#/common/decorators/index.js';
import { CurrentAdmin } from '../auth/admin/decorators/index.js';
import type { AdminJwtPayload } from '../auth/admin/types/index.js';
import { AdminOnly, RequirePermission } from '../authorization/decorators/index.js';
import { PermissionCode } from '../authorization/constants/index.js';
import { ArticleCategoryService } from './article-category.service.js';
import { ArticleCategoryQueryDto } from './dto/article-category-query.dto.js';
import {
  ArticleCategoryCreateDto,
  ArticleCategoryUpdateDto,
  ArticleCategoryIdDto
} from './dto/article-category-request.dto.js';
import { ArticleCategoryPageResponseDto, ArticleCategoryResponseDto } from './dto/article-category-response.dto.js';

/** 公共单级文章分类管理接口。 */
@ApiTags('文章分类')
@ApiBearerAuth()
@ApiCommonResponses()
@AdminOnly()
@Controller('article/category')
export class ArticleCategoryController {
  /** 注入分类应用服务。 */
  constructor(@Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService) {}

  /** 分页查询公共分类。 */
  @Get('list')
  @RequirePermission(PermissionCode.ARTICLE_CATEGORY_READ)
  @ApiQuery({ type: ArticleCategoryQueryDto })
  @ApiOperation({ summary: '查询文章分类' })
  @ApiOkResponseData(ArticleCategoryPageResponseDto)
  list(@Query() query: ArticleCategoryQueryDto) {
    return this.categories.list(query);
  }

  /** 创建公共分类。 */
  @Post('create')
  @RequirePermission(PermissionCode.ARTICLE_CATEGORY_CREATE)
  @ApiOperation({ summary: '新增文章分类' })
  @ApiBody({ type: ArticleCategoryCreateDto })
  @ApiOkResponseData(ArticleCategoryResponseDto)
  create(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleCategoryCreateDto) {
    return this.categories.create(actor.sub, body);
  }

  /** 编辑公共分类。 */
  @Post('update')
  @RequirePermission(PermissionCode.ARTICLE_CATEGORY_UPDATE)
  @ApiOperation({ summary: '编辑文章分类' })
  @ApiBody({ type: ArticleCategoryUpdateDto })
  @ApiOkResponseData(ArticleCategoryResponseDto)
  update(@Body() body: ArticleCategoryUpdateDto) {
    return this.categories.update(body);
  }

  /** 删除没有当前引用的分类。 */
  @Post('soft-delete')
  @RequirePermission(PermissionCode.ARTICLE_CATEGORY_DELETE)
  @ApiOperation({ summary: '删除空文章分类' })
  @ApiBody({ type: ArticleCategoryIdDto })
  @ApiOkResponseEmpty()
  async softDelete(@Body() body: ArticleCategoryIdDto) {
    await this.categories.softDelete(body.id);
    return null;
  }
}
