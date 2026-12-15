import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { ResourceUrlService } from '#/common/services/index.js';
import { UploadService } from '../upload/upload.service.js';
import type { UploadImageFile } from '../upload/types/index.js';
import { ARTICLE_IMAGE_LIMIT, ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';

const ARTICLE_IMAGE_CATEGORY = 'article'

/** 上传文章独立图片，不建立素材目录或素材记录。 */
@Injectable()
export class ArticleImageService {
  /** 复用现有图片处理、对象存储与公开地址能力。 */
  constructor(
    @Inject(UploadService) private readonly uploads: UploadService,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService
  ) {}

  /** 校验实际图片格式后上传一张不超过5 MiB的JPG或PNG。 */
  async upload(file?: UploadImageFile) {
    if (!file?.buffer?.length) throw new BadRequestException('请选择要上传的图片');
    if (file.size > ARTICLE_IMAGE_LIMIT || file.buffer.length > ARTICLE_IMAGE_LIMIT)
      throw new BadRequestException('图片不能超过5 MiB');
    if (!['image/jpeg', 'image/png'].includes(file.mimetype)) throw new BadRequestException('仅支持 JPG、PNG 图片');
    try {
      const metadata = await sharp(file.buffer).metadata();
      if (!['jpeg', 'png'].includes(metadata.format ?? '')) throw new Error('unsupported image');
    } catch {
      throw new BadRequestException('请选择有效的 JPG、PNG 图片');
    }
    const image = await this.uploads.uploadImage(file, ARTICLE_IMAGE_CATEGORY, ARTICLE_IMAGE_PREFIX);
    const published = this.urls.toPublicResource(image);
    return { url: published.url, width: published.width, height: published.height };
  }
}
