import { Body, Controller, Inject, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiCommonResponses, ApiOkResponseData } from '#/common/decorators/index.js';
import { AdminOnly, RequirePermission } from '../authorization/decorators/index.js';
import { PermissionCode } from '../authorization/constants/index.js';
import type { UploadImageFile } from '../upload/types/index.js';
import { ArticleImageService } from './article-image.service.js';
import { ArticleImageUploadDto } from './dto/article-request.dto.js';
import { ArticleImageResponseDto } from './dto/article-response.dto.js';
import { ARTICLE_IMAGE_LIMIT } from './constants/article.constant.js';

/** 无素材目录依赖的文章图片上传接口。 */
@ApiTags('文章图片')
@ApiBearerAuth()
@ApiCommonResponses()
@AdminOnly()
@Controller('article/image')
export class ArticleImageController {
  /** 注入文章图片处理服务。 */
  constructor(@Inject(ArticleImageService) private readonly images: ArticleImageService) {}

  /** 上传封面或正文图片，文件边界在读入内存前限制大小。 */
  @Post('upload')
  @RequirePermission(PermissionCode.ARTICLE_EDIT)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: ARTICLE_IMAGE_LIMIT, files: 1, fields: 0 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ArticleImageUploadDto })
  @ApiOperation({ summary: '上传文章图片' })
  @ApiOkResponseData(ArticleImageResponseDto)
  upload(@Body() _body: ArticleImageUploadDto, @UploadedFile() file?: UploadImageFile) {
    return this.images.upload(file);
  }
}
