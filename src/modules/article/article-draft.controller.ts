import { Body, Controller, Get, Inject, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ApiCommonResponses, ApiOkResponseData, ApiOkResponseEmpty } from '#/common/decorators/index.js';
import { CurrentAdmin } from '../auth/admin/decorators/index.js';
import type { AdminJwtPayload } from '../auth/admin/types/index.js';
import { AdminOnly, RequirePermission } from '../authorization/decorators/index.js';
import { PermissionCode } from '../authorization/constants/index.js';
import { ArticleDraftService } from './article-draft.service.js';
import { ArticleDraftQueryDto } from './dto/article-query.dto.js';
import {
  ArticleDraftCreateDto,
  ArticleDraftOpenDto,
  ArticleDraftResetDto,
  ArticleDraftRevisionDto,
  ArticleDraftSaveDto,
  ArticleIdDto
} from './dto/article-request.dto.js';
import {
  ArticleDraftOpenResponseDto,
  ArticleDraftPageResponseDto,
  ArticleDraftResponseDto
} from './dto/article-response.dto.js';

/** 本人私有文章草稿接口，不接受客户端传入拥有者。 */
@ApiTags('个人文章草稿')
@ApiBearerAuth()
@ApiCommonResponses()
@AdminOnly()
@Controller('article/draft')
export class ArticleDraftController {
  /** 注入草稿应用服务。 */
  constructor(@Inject(ArticleDraftService) private readonly drafts: ArticleDraftService) {}

  /** 查询本人的草稿概要。 */
  @Get('list')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleDraftQueryDto })
  @ApiOperation({ summary: '查询我的文章草稿' })
  @ApiOkResponseData(ArticleDraftPageResponseDto)
  list(@CurrentAdmin() actor: AdminJwtPayload, @Query() query: ArticleDraftQueryDto) {
    return this.drafts.list(actor.sub, query);
  }

  /** 查询本人的完整草稿。 */
  @Get('detail')
  @RequirePermission(PermissionCode.ARTICLE_READ)
  @ApiQuery({ type: ArticleIdDto })
  @ApiOperation({ summary: '读取本人文章草稿' })
  @ApiOkResponseData(ArticleDraftResponseDto)
  detail(@CurrentAdmin() actor: AdminJwtPayload, @Query() query: ArticleIdDto) {
    return this.drafts.detail(actor.sub, query.id);
  }

  /** 点击新增时创建空白草稿。 */
  @Post('create')
  @RequirePermission(PermissionCode.ARTICLE_EDIT)
  @ApiOperation({ summary: '创建空文章草稿' })
  @ApiBody({ type: ArticleDraftCreateDto })
  @ApiOkResponseData(ArticleDraftResponseDto)
  create(@CurrentAdmin() actor: AdminJwtPayload, @Body() _body: ArticleDraftCreateDto) {
    return this.drafts.create(actor.sub);
  }

  /** 打开本人已有草稿，或从来源版本创建草稿。 */
  @Post('open')
  @RequirePermission(PermissionCode.ARTICLE_EDIT)
  @ApiOperation({ summary: '打开文章编辑草稿' })
  @ApiBody({ type: ArticleDraftOpenDto })
  @ApiOkResponseData(ArticleDraftOpenResponseDto)
  open(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleDraftOpenDto) {
    return this.drafts.open(actor.sub, body);
  }

  /** 用指定版本替换本人草稿内容，支持恢复当前来源。 */
  @Post('reset')
  @RequirePermission(PermissionCode.ARTICLE_EDIT)
  @ApiOperation({ summary: '从指定版本重置草稿' })
  @ApiBody({ type: ArticleDraftResetDto })
  @ApiOkResponseData(ArticleDraftResponseDto)
  reset(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleDraftResetDto) {
    return this.drafts.reset(actor.sub, body);
  }

  /** 保存指定修订的本人草稿。 */
  @Post('save')
  @RequirePermission(PermissionCode.ARTICLE_EDIT)
  @ApiOperation({ summary: '保存文章草稿' })
  @ApiBody({ type: ArticleDraftSaveDto })
  @ApiOkResponseData(ArticleDraftResponseDto)
  save(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleDraftSaveDto) {
    return this.drafts.save(actor.sub, body);
  }

  /** 硬删除本人草稿。 */
  @Post('hard-delete')
  @RequirePermission(PermissionCode.ARTICLE_EDIT)
  @ApiOperation({ summary: '删除本人文章草稿' })
  @ApiBody({ type: ArticleDraftRevisionDto })
  @ApiOkResponseEmpty()
  async hardDelete(@CurrentAdmin() actor: AdminJwtPayload, @Body() body: ArticleDraftRevisionDto) {
    await this.drafts.hardDelete(actor.sub, body);
    return null;
  }
}
