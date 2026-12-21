import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiExtraModels, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApiCommonResponses, ApiOkResponseData } from '#/common/decorators/index.js';
import { CurrentAdmin } from '../auth/admin/decorators/index.js';
import type { AdminJwtPayload } from '../auth/admin/types/index.js';
import { AdminOnly, RequirePermission } from '../authorization/decorators/index.js';
import { PermissionCode } from '../authorization/constants/index.js';
import { ArticleQueryService } from './article-query.service.js';
import { ArticleCategoryService } from '../article-category/article-category.service.js';
import { ArticleCategoryQueryDto } from '../article-category/dto/article-category-query.dto.js';
import { ArticleCategoryOptionPageResponseDto } from '../article-category/dto/article-category-response.dto.js';
import { ArticleStatusService } from './article-status.service.js';
import { ArticleQueryDto, ArticleVersionQueryDto } from './dto/article-query.dto.js';
import { ArticleContentQueryDto, ArticleIdDto, ArticleStatusDto } from './dto/article-request.dto.js';
import {
  ArticleContentResponseDto,
  ArticlePageResponseDto,
  ArticleSummaryResponseDto,
  ArticleVersionPageResponseDto
} from './dto/article-response.dto.js';

/** 公共文章、历史版本与发布状态接口。 */
@ApiTags('文章管理')
@ApiBearerAuth()
@ApiCommonResponses()
@AdminOnly()
@Controller('article')
export class ArticleController {
  /** 注入查询、分类选项与状态能力。 */
  constructor(
    @Inject(ArticleQueryService) private readonly articles: ArticleQueryService,
    @Inject(ArticleCategoryService) private readonly categories: ArticleCategoryService,
    @Inject(ArticleStatusService) private readonly statuses: ArticleStatusService
  ) {}

  /** 查询公共文章列表。 */
  @Get('list')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleQueryDto })
  @ApiOperation({ summary: '查询公共文章' })
  @ApiOkResponseData(ArticlePageResponseDto)
  list(@Query() query: ArticleQueryDto) {
    return this.articles.list(query);
  }

  /** 查询当前正式文章元数据。 */
  @Get('detail')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleIdDto })
  @ApiOperation({ summary: '查询文章当前版本信息' })
  @ApiOkResponseData(ArticleSummaryResponseDto)
  detail(@Query() query: ArticleIdDto) {
    return this.articles.detail(query.id);
  }

  /** 查询当前或指定版本的完整正文。 */
  @Get('content')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiExtraModels(ArticleContentQueryDto)
  @ApiOperation({ summary: '查询文章当前或指定版本正文' })
  @ApiOkResponseData(ArticleContentResponseDto)
  content(@Query() query: ArticleContentQueryDto) {
    return this.articles.content(query.id, query.versionId);
  }

  /** 查询文章编辑可用的分类选项。 */
  @Get('category-options')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleCategoryQueryDto })
  @ApiOperation({ summary: '查询文章分类选项' })
  @ApiOkResponseData(ArticleCategoryOptionPageResponseDto)
  categoryOptions(@Query() query: ArticleCategoryQueryDto) {
    return this.categories.options(query);
  }

  /** 查询同一篇文章的所有版本概要。 */
  @Get('version/list')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleVersionQueryDto })
  @ApiOperation({ summary: '查询文章版本历史' })
  @ApiOkResponseData(ArticleVersionPageResponseDto)
  versions(@Query() query: ArticleVersionQueryDto) {
    return this.articles.versions(query);
  }

  /** 切换上下架并记录操作人，不创建新版本。 */
  @Post('status')
  @RequirePermission(PermissionCode.ARTICLE_STATUS)
  @ApiOperation({ summary: '文章上下架' })
  @ApiBody({ type: ArticleStatusDto })
  @ApiOkResponseData(ArticleSummaryResponseDto)
  status(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleStatusDto) {
    return this.statuses.setStatus(actor.sub, body);
  }
}
