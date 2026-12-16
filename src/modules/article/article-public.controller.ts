import {
  Catch,
  Controller,
  Get,
  Header,
  HttpStatus,
  Inject,
  NotFoundException,
  Query,
  Req,
  UseFilters
} from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import { ApiExtraModels, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiCommonResponses, ApiOkResponseData } from '#/common/decorators/index.js';
import { ApiErrorResponseDto, PageQueryDto } from '#/common/dto/index.js';
import { HttpCode } from '#/common/enums/index.js';
import type { ApiErrorResponse } from '#/common/types/index.js';
import { Public } from '../authorization/decorators/index.js';
import { ArticlePublicQueryService } from './article-public-query.service.js';
import { ArticleIdDto } from './dto/article-request.dto.js';
import { ArticlePublicDetailResponseDto, ArticlePublicPageResponseDto } from './dto/article-response.dto.js';

/** 对公开文章不可用的情况返回 HTTP 404 和统一错误体。 */
@Catch(NotFoundException)
class ArticlePublicNotFoundFilter implements ExceptionFilter<NotFoundException> {
  /** 写入不可缓存的文章不存在响应。 */
  catch(exception: NotFoundException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const payload: ApiErrorResponse = { code: HttpCode.NOT_FOUND, message: exception.message, data: null };
    response.setHeader('Cache-Control', 'no-store');
    response.status(HttpStatus.NOT_FOUND).json(payload);
  }
}

/** 为匿名读者提供已上架文章。 */
@ApiTags('公开文章')
@ApiCommonResponses()
@Public()
@Controller('article/public')
export class ArticlePublicController {
  /** 注入公开文章查询服务。 */
  constructor(@Inject(ArticlePublicQueryService) private readonly articles: ArticlePublicQueryService) {}

  /** 查询已上架文章的公开卡片。 */
  @Get('list')
  @Header('Cache-Control', 'no-store')
  @ApiExtraModels(PageQueryDto)
  @ApiOperation({ summary: '分页查询已上架文章' })
  @ApiOkResponseData(ArticlePublicPageResponseDto)
  list(@Query() query: PageQueryDto): Promise<ArticlePublicPageResponseDto> {
    return this.articles.list(query);
  }

  /** 查询已上架文章的当前正文并计入一次阅读。 */
  @Get('detail')
  @Header('Cache-Control', 'no-store')
  @UseFilters(ArticlePublicNotFoundFilter)
  @ApiExtraModels(ArticleIdDto)
  @ApiOperation({ summary: '查询已上架文章详情' })
  @ApiOkResponseData(ArticlePublicDetailResponseDto)
  @ApiNotFoundResponse({ type: ApiErrorResponseDto, description: '文章不存在或不可访问，code 为 40400。' })
  detail(@Query() query: ArticleIdDto, @Req() request: Request): Promise<ArticlePublicDetailResponseDto> {
    return this.articles.detail(query.id, request.method === 'GET');
  }
}
