import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApiCommonResponses, ApiOkResponseData } from '#/common/decorators/index.js';
import { CurrentAdmin } from '../auth/admin/decorators/index.js';
import type { AdminJwtPayload } from '../auth/admin/types/index.js';
import { AdminOnly, RequirePermission } from '../authorization/decorators/index.js';
import { PermissionCode } from '../authorization/constants/index.js';
import { ArticleReviewQueryService } from './article-review-query.service.js';
import { ArticleReviewService } from './article-review.service.js';
import { ArticleReviewDetailQueryDto, ArticleReviewQueryDto } from './dto/article-query.dto.js';
import { ArticleReviewActionDto, ArticleReviewRejectDto, ArticleReviewSubmitDto } from './dto/article-request.dto.js';
import {
  ArticleReviewDetailResponseDto,
  ArticleReviewPageResponseDto,
  ArticleReviewPublishResponseDto,
  ArticleReviewRejectResponseDto,
  ArticleReviewSubmitResponseDto
} from './dto/article-response.dto.js';

/** 文章提交审核、待审核查询及审核发布接口。 */
@ApiTags('文章审核')
@ApiBearerAuth()
@ApiCommonResponses()
@AdminOnly()
@Controller('article/review')
export class ArticleReviewController {
  /** 注入审核查询与审核操作能力。 */
  constructor(
    @Inject(ArticleReviewQueryService) private readonly queries: ArticleReviewQueryService,
    @Inject(ArticleReviewService) private readonly reviews: ArticleReviewService
  ) {}

  /** 将本人草稿提交审核。 */
  @Post('submit')
  @RequirePermission(PermissionCode.ARTICLE_EDIT)
  @ApiOperation({ summary: '提交文章审核' })
  @ApiBody({ type: ArticleReviewSubmitDto })
  @ApiOkResponseData(ArticleReviewSubmitResponseDto)
  submit(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleReviewSubmitDto) {
    return this.reviews.submit(actor.sub, body);
  }

  /** 分页查询全部待审核文章。 */
  @Get('list')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleReviewQueryDto })
  @ApiOperation({ summary: '查询待审核文章' })
  @ApiOkResponseData(ArticleReviewPageResponseDto)
  list(@Query() query: ArticleReviewQueryDto) {
    return this.queries.list(query);
  }

  /** 查询指定待审核版本的完整内容。 */
  @Get('detail')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleReviewDetailQueryDto })
  @ApiOperation({ summary: '查询待审核文章详情' })
  @ApiOkResponseData(ArticleReviewDetailResponseDto)
  detail(@Query() query: ArticleReviewDetailQueryDto) {
    return this.queries.detail(query.versionId);
  }

  /** 审核发布待审核版本并上架文章。 */
  @Post('publish')
  @RequirePermission(PermissionCode.ARTICLE_PUBLISH)
  @ApiOperation({ summary: '发布待审核文章' })
  @ApiBody({ type: ArticleReviewActionDto })
  @ApiOkResponseData(ArticleReviewPublishResponseDto)
  publish(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleReviewActionDto) {
    return this.reviews.publish(actor.sub, body);
  }

  /** 驳回待审核版本并恢复提交人草稿。 */
  @Post('reject')
  @RequirePermission(PermissionCode.ARTICLE_PUBLISH)
  @ApiOperation({ summary: '驳回待审核文章' })
  @ApiBody({ type: ArticleReviewRejectDto })
  @ApiOkResponseData(ArticleReviewRejectResponseDto)
  reject(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleReviewRejectDto) {
    return this.reviews.reject(actor.sub, body);
  }
}
