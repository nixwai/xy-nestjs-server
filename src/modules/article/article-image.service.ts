import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ResourceUrlService } from '#/common/services/index.js';
import { UploadService } from '../upload/upload.service.js';
import type { UploadImageFile } from '../upload/types/index.js';
import { ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';

const ARTICLE_IMAGE_CATEGORY = 'article';

/** 上传文章独立图片，不建立素材目录或素材记录。 */
@Injectable()
export class ArticleImageService {
  /** 复用现有图片处理、对象存储与公开地址能力。 */
  constructor(
    @Inject(UploadService) private readonly uploads: UploadService,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService
  ) {}

  /** 上传正文或封面图片；封面只允许非 GIF 格式。 */
  async upload(file?: UploadImageFile, purpose: 'body' | 'cover' = 'body') {
    if (!file?.buffer?.length) throw new BadRequestException('请选择要上传的图片');
    const image = await this.uploads.uploadImage(file, ARTICLE_IMAGE_CATEGORY, ARTICLE_IMAGE_PREFIX, {
      allowGif: purpose === 'body'
    });
    const published = this.urls.toPublicResource(image);
    return { url: published.url, width: published.width, height: published.height };
  }
}
