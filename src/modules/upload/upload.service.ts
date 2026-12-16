import { BadRequestException, Inject, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { CONFIG_KEYS } from '#/config/config.constants.js';
import type { ImageConfig } from '#/config/config.types.js';
import type { UploadImageFile } from './types/upload-image-file.type.js';
import type { ProcessedImage } from './types/processed-image.type.js';
import { OBJECT_STORAGE } from './types/upload-result.type.js';
import type { ObjectStorage, UploadImageResult } from './types/upload-result.type.js';
import {
  GIF_MAX_INPUT_PIXELS,
  IMAGE_FORMAT_MISMATCH,
  IMAGE_FORMAT_NOT_SUPPORTED,
  UPLOAD_CONCURRENCY,
  UPLOAD_MEMORY_BUDGET
} from './upload.constants.js';
import { getImageFormatStrategy } from './upload-format.strategy.js';
import { ImageBatchUploadException } from './errors/index.js';
import type { ImageBatchUploadResult } from './types/upload-result.type.js';

const DEFAULT_CATEGORY = 'other';
const UPLOAD_FAILURE_REASON = '图片上传失败，请稍后重试';
const CATEGORY_PATTERN = /^[a-zA-Z0-9_-]+$/;

/** 负责图片校验、处理和对象存储上传。 */
@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);
  private readonly storage: ObjectStorage;

  constructor(
    @Inject(ConfigService) private readonly configService: ConfigService,
    @Inject(OBJECT_STORAGE) storage: ObjectStorage
  ) {
    this.storage = storage;
  }

  /** 返回单次上传请求允许占用的最大内存。 */
  getMemoryBudget(): number {
    return UPLOAD_MEMORY_BUDGET;
  }

  /** 上传单张图片并返回内部结果，控制器负责映射公开字段。 */
  async uploadImage(
    file: UploadImageFile,
    category = DEFAULT_CATEGORY,
    keyPrefix?: string,
    { allowGif = true }: { allowGif?: boolean } = {}
  ): Promise<UploadImageResult> {
    const config = this.getImageConfig();
    const normalizedCategory = this.normalizeCategory(category);
    this.validateFile(file, config);
    const processed = await this.processImage(file, config, allowGif);
    return this.uploadProcessedImage(processed, normalizedCategory, keyPrefix);
  }

  /** 在处理和上传前校验整个批次。 */
  validateBatch(files: readonly UploadImageFile[]): void {
    if (!files.length) throw new BadRequestException('请选择要上传的图片');
    const config = this.getImageConfig();
    if (files.length > config.maxFiles) throw new BadRequestException(`最多支持上传 ${config.maxFiles} 张图片`);
    let totalBytes = 0;
    for (const file of files) {
      this.validateFile(file, config);
      totalBytes += file.buffer.length;
      if (totalBytes > UPLOAD_MEMORY_BUDGET)
        throw new BadRequestException(`本次上传文件总大小不能超过 ${UPLOAD_MEMORY_BUDGET} 字节`);
    }
  }

  /** 批量处理图片并按输入顺序返回成功和失败明细。 */
  async batchUploadImages(files: UploadImageFile[], category = DEFAULT_CATEGORY): Promise<ImageBatchUploadResult> {
    this.validateBatch(files);
    const normalizedCategory = this.normalizeCategory(category);
    const processed = await this.processBatch(files, this.getImageConfig());
    const results = await this.uploadBatch(processed, normalizedCategory);
    const success: UploadImageResult[] = [];
    const failed: { filename: string; reason: string }[] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') success.push(result.value);
      else failed.push({ filename: files[index].originalname, reason: UPLOAD_FAILURE_REASON });
    });
    if (!success.length)
      throw new ImageBatchUploadException({ success, failed, totalCount: files.length, successCount: 0 });
    return { success, failed, totalCount: files.length, successCount: success.length };
  }

  /** 删除对象存储中的对象，用于入库失败补偿。 */
  deleteObject(storageKey: string): Promise<void> {
    return this.storage.delete(storageKey);
  }

  private async processBatch(files: readonly UploadImageFile[], config: ImageConfig): Promise<ProcessedImage[]> {
    const output: ProcessedImage[] = [];
    let totalBytes = 0;
    for (let offset = 0; offset < files.length; offset += UPLOAD_CONCURRENCY) {
      const results = await Promise.allSettled(
        files.slice(offset, offset + UPLOAD_CONCURRENCY).map(file => this.processImage(file, config))
      );
      const rejected = results.find(result => result.status === 'rejected');
      if (rejected?.status === 'rejected') throw rejected.reason;
      for (const result of results) {
        if (result.status === 'rejected') throw result.reason;
        totalBytes += result.value.buffer.length;
        if (totalBytes > UPLOAD_MEMORY_BUDGET)
          throw new BadRequestException(`处理后图片总大小不能超过 ${UPLOAD_MEMORY_BUDGET} 字节`);
        output.push(result.value);
      }
    }
    return output;
  }

  private async uploadBatch(
    processed: readonly ProcessedImage[],
    category: string
  ): Promise<PromiseSettledResult<UploadImageResult>[]> {
    const output: PromiseSettledResult<UploadImageResult>[] = [];
    for (let offset = 0; offset < processed.length; offset += UPLOAD_CONCURRENCY) {
      output.push(
        ...(await Promise.allSettled(
          processed.slice(offset, offset + UPLOAD_CONCURRENCY).map(image => this.uploadProcessedImage(image, category))
        ))
      );
    }
    return output;
  }

  private async uploadProcessedImage(
    image: ProcessedImage,
    category: string,
    keyPrefix?: string
  ): Promise<UploadImageResult> {
    const { buffer, extension, ...metadata } = image;
    const key = `${keyPrefix?.replace(/^\/+|\/+$/g, '') || `images/${category}`}/${Date.now()}-${randomUUID().slice(0, 8)}.${extension}`;
    try {
      const stored = await this.storage.put(key, buffer, metadata.mimeType);
      return { ...metadata, category, storageKey: stored.storageKey };
    } catch (error) {
      this.logger.error(`图片上传失败: ${key}`, error instanceof Error ? error.stack : undefined);
      throw new InternalServerErrorException(UPLOAD_FAILURE_REASON);
    }
  }

  private getImageConfig(): ImageConfig {
    return this.configService.getOrThrow<ImageConfig>(CONFIG_KEYS.image);
  }
  private validateFile(file: UploadImageFile, config: ImageConfig): void {
    if (!file?.buffer?.length) throw new BadRequestException('图片文件不能为空');
    if (!getImageFormatStrategy(file.mimetype)) throw new BadRequestException(IMAGE_FORMAT_NOT_SUPPORTED);
    if (file.size > config.maxFileSize || file.buffer.length > config.maxFileSize)
      throw new BadRequestException(`图片大小不能超过 ${config.maxFileSize} 字节`);
  }
  private normalizeCategory(category: string): string {
    const value = category || DEFAULT_CATEGORY;
    if (value.length > 64 || !CATEGORY_PATTERN.test(value)) throw new BadRequestException('图片分类格式无效');
    return value;
  }
  private async processImage(file: UploadImageFile, config: ImageConfig, allowGif = true): Promise<ProcessedImage> {
    const animated = file.mimetype === 'image/gif';
    if (animated && !allowGif) throw new BadRequestException('封面不支持 GIF 图片');
    try {
      const pipeline = sharp(file.buffer, animated ? { animated: true, limitInputPixels: GIF_MAX_INPUT_PIXELS } : {});
      const metadata = await pipeline.metadata();
      if (metadata.mediaType === 'image/gif' && !allowGif) throw new BadRequestException('封面不支持 GIF 图片');
      const strategy = getImageFormatStrategy(file.mimetype);
      if (!strategy || metadata.mediaType !== file.mimetype) throw new BadRequestException(IMAGE_FORMAT_MISMATCH);
      const { data, info } = await strategy
        .apply(
          pipeline.resize(config.maxWidth, config.maxHeight, { fit: 'inside', withoutEnlargement: true }),
          config.quality
        )
        .toBuffer({ resolveWithObject: true });
      return {
        buffer: data,
        extension: strategy.extension,
        mimeType: strategy.mimeType,
        size: info.size,
        width: info.width,
        height: info.pageHeight ?? info.height
      };
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadRequestException('图片处理失败，请检查文件格式');
    }
  }
}
