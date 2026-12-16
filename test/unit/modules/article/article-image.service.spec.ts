import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IMAGE_UPLOAD_MAX_BYTES } from '#/config/config.constants.js';
import { ResourceUrlService } from '#/common/services/index.js';
import { ArticleImageService } from '#/modules/article/article-image.service.js';
import { UploadService } from '#/modules/upload/upload.service.js';
import type { UploadImageFile } from '#/modules/upload/types/index.js';
import type { ObjectStorage, UploadImageResult } from '#/modules/upload/types/upload-result.type.js';

function imageConfig() {
  return new ConfigService({
    image: { maxFileSize: IMAGE_UPLOAD_MAX_BYTES, maxWidth: 100, maxHeight: 100, quality: 85, maxFiles: 5 },
    oss: { publicBaseUrl: 'https://cdn.example.com/', bucket: 'image-unit-test', region: 'oss-cn-hangzhou' }
  });
}

function imageFile(buffer: Buffer, changes: Partial<UploadImageFile> = {}): UploadImageFile {
  return {
    fieldname: 'file',
    originalname: 'image.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size: buffer.length,
    buffer,
    ...changes
  };
}

function uploadResult(changes: Partial<UploadImageResult> = {}): UploadImageResult {
  return {
    storageKey: 'images/image.png',
    category: 'article',
    mimeType: 'image/png',
    size: 94,
    width: 3,
    height: 2,
    ...changes
  };
}

function smallImage(format: 'png' | 'jpeg' | 'gif' | 'webp' | 'avif' | 'tiff'): Promise<Buffer> {
  return sharp({ create: { width: 3, height: 2, channels: 3, background: '#2468ac' } })
    .toFormat(format)
    .toBuffer();
}

/** 保留可识别的图片头，但截断像素数据以触发真实解码失败。 */
function truncatePixels(buffer: Buffer, format: 'png' | 'jpeg'): Buffer {
  if (format === 'png') {
    const marker = buffer.indexOf(Buffer.from('IDAT'));
    if (marker < 0) throw new Error('测试 PNG 缺少像素块');
    return buffer.subarray(0, marker + 8);
  }
  const marker = buffer.indexOf(Buffer.from([0xff, 0xda]));
  if (marker < 0) throw new Error('测试 JPEG 缺少扫描段');
  return buffer.subarray(0, marker + 2 + buffer.readUInt16BE(marker + 2) + 1);
}

async function createService() {
  const uploads = {
    uploadImage: vi.fn<UploadService['uploadImage']>().mockResolvedValue(uploadResult())
  } satisfies Pick<UploadService, 'uploadImage'>;
  const urls = new ResourceUrlService(imageConfig());
  const module = await Test.createTestingModule({
    providers: [
      ArticleImageService,
      { provide: UploadService, useValue: uploads },
      { provide: ResourceUrlService, useValue: urls }
    ]
  }).compile();
  return { service: module.get(ArticleImageService), uploads };
}

function createDecodedService() {
  const storage = {
    put: vi.fn<ObjectStorage['put']>().mockImplementation(async key => ({ storageKey: key })),
    delete: vi.fn<ObjectStorage['delete']>().mockResolvedValue(undefined)
  } satisfies ObjectStorage;
  const config = imageConfig();
  const service = new ArticleImageService(new UploadService(config, storage), new ResourceUrlService(config));
  return { service, storage };
}
afterEach(() => vi.restoreAllMocks());

describe('ArticleImageService 独立文章图片上传', () => {
  it.each([
    { format: 'png', mimetype: 'image/png', filename: 'renamed.gif', extension: 'png' },
    { format: 'jpeg', mimetype: 'image/jpeg', filename: 'renamed.png', extension: 'jpg' }
  ] as const)('转交 $format 图片并仅返回公开地址和宽高', async ({ format, mimetype, filename, extension }) => {
    const { service, uploads } = await createService();
    const buffer = await smallImage(format);
    const original = Buffer.from(buffer);
    const file = Object.freeze(imageFile(buffer, { mimetype, originalname: filename }));
    uploads.uploadImage.mockResolvedValue(
      uploadResult({
        storageKey: `images/image.${extension}`,
        mimeType: mimetype,
        size: buffer.length
      })
    );

    await expect(service.upload(file)).resolves.toEqual({
      url: `https://cdn.example.com/images/image.${extension}`,
      width: 3,
      height: 2
    });

    expect(uploads.uploadImage).toHaveBeenCalledExactlyOnceWith(file, 'article', 'images', { allowGif: true });
    expect(file).toEqual(imageFile(original, { mimetype, originalname: filename }));
  });

  it('缺少文件时直接提示选择图片，不调用上传依赖', async () => {
    const { service, uploads } = await createService();
    const operation = service.upload();

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('请选择要上传的图片');
    expect(uploads.uploadImage).not.toHaveBeenCalled();
  });

  it('空 Buffer 即使声称有文件大小也必须拒绝', async () => {
    const { service, uploads } = await createService();
    const operation = service.upload(imageFile(Buffer.alloc(0), { size: 100 }));

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('请选择要上传的图片');
    expect(uploads.uploadImage).not.toHaveBeenCalled();
  });

  it.each(['image/svg+xml', 'image/bmp', 'image/heic', 'text/plain', 'application/octet-stream'])(
    '拒绝声明为 %s 的文件，不依赖文件扩展名放行',
    async mimetype => {
      const { service, storage } = createDecodedService();
      const operation = service.upload(imageFile(await smallImage('png'), { mimetype }));

      await expect(operation).rejects.toBeInstanceOf(BadRequestException);
      await expect(operation).rejects.toThrow('仅支持 JPEG、PNG、WebP、AVIF、TIFF、GIF 图片');
      expect(storage.put).not.toHaveBeenCalled();
    }
  );

  it.each(['image/png', 'image/jpeg'])('拒绝伪装为 %s 的真实 GIF', async mimetype => {
    const { service, storage } = createDecodedService();
    const file = imageFile(await smallImage('gif'), { mimetype, originalname: 'disguised.png' });
    await expect(service.upload(file)).rejects.toThrow('图片实际格式与文件类型不一致');
    await expect(service.upload(file, 'cover')).rejects.toThrow('封面不支持 GIF 图片');
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('拒绝声明为 PNG 的非图片数据，不写入对象存储', async () => {
    const { service, storage } = createDecodedService();
    const operation = service.upload(imageFile(Buffer.from('这不是 PNG 文件')));

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('图片处理失败，请检查文件格式');
    expect(storage.put).not.toHaveBeenCalled();
  });

  it.each([
    { format: 'png', mimetype: 'image/png' },
    { format: 'jpeg', mimetype: 'image/jpeg' }
  ] as const)('真实解码拒绝元数据可读但像素损坏的 $format，失败前不写入对象存储', async ({ format, mimetype }) => {
    const { service, storage } = createDecodedService();
    const buffer = truncatePixels(await smallImage(format), format);
    expect((await sharp(buffer).metadata()).format).toBe(format);
    await expect(sharp(buffer).raw().toBuffer()).rejects.toThrow();
    const operation = service.upload(imageFile(buffer, { mimetype }));

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('图片处理失败，请检查文件格式');
    expect(storage.put).not.toHaveBeenCalled();
    expect(storage.delete).not.toHaveBeenCalled();
  });

  it('声明大小超过 30 MiB时拒绝，即使 Buffer 本身很小', async () => {
    const { service, storage } = createDecodedService();
    const operation = service.upload(imageFile(await smallImage('png'), { size: IMAGE_UPLOAD_MAX_BYTES + 1 }));

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow(`图片大小不能超过 ${IMAGE_UPLOAD_MAX_BYTES} 字节`);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('真实 Buffer 超过 30 MiB时拒绝，不能用虚报较小的 size 绕过', async () => {
    const { service, storage } = createDecodedService();
    const png = await smallImage('png');
    const buffer = Buffer.concat([png, Buffer.alloc(IMAGE_UPLOAD_MAX_BYTES + 1 - png.length)]);
    const operation = service.upload(imageFile(buffer, { size: png.length }));

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow(`图片大小不能超过 ${IMAGE_UPLOAD_MAX_BYTES} 字节`);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('真实 Buffer 和声明大小恰好 30 MiB仍可上传', async () => {
    const { service, storage } = createDecodedService();
    const png = await smallImage('png');
    const file = imageFile(Buffer.concat([png, Buffer.alloc(IMAGE_UPLOAD_MAX_BYTES - png.length)]));

    await expect(service.upload(file)).resolves.toEqual({
      url: expect.stringMatching(/^https:\/\/cdn\.example\.com\/images\/.+\.png$/),
      width: 3,
      height: 2
    });
    expect(storage.put).toHaveBeenCalledOnce();
  });

  it.each([
    { label: '解码错误', error: () => new BadRequestException('图片处理失败，请检查文件格式') },
    { label: '对象存储错误', error: () => new InternalServerErrorException('图片上传失败，请稍后重试') },
    { label: '未预期错误', error: () => new Error('上传服务不可用') }
  ])('UploadService $label 原样传播，不误报为格式校验失败', async ({ error }) => {
    const { service, uploads } = await createService();
    const failure = error();
    uploads.uploadImage.mockRejectedValue(failure);
    const file = imageFile(await smallImage('png'));

    await expect(service.upload(file)).rejects.toBe(failure);

    expect(uploads.uploadImage).toHaveBeenCalledExactlyOnceWith(file, 'article', 'images', { allowGif: true });
  });

  it.each([
    { format: 'png', mimetype: 'image/png', extension: 'png' },
    { format: 'jpeg', mimetype: 'image/jpeg', extension: 'jpg' }
  ] as const)(
    '复用真实 $format 处理只写文章独立存储，不依赖素材模块或素材记录',
    async ({ format, mimetype, extension }) => {
      const { service, storage } = createDecodedService();
      const file = imageFile(await smallImage(format), { mimetype });

      const result = await service.upload(file);

      expect(storage.put).toHaveBeenCalledTimes(1);
      const [key, content, mimeType] = storage.put.mock.calls[0];
      expect(key).toMatch(new RegExp(`^images/\\d+-[0-9a-f-]+\\.${extension}$`));
      expect(mimeType).toBe(mimetype);
      expect((await sharp(content).metadata()).format).toBe(format);
      expect(result).toEqual({ url: `https://cdn.example.com/${key}`, width: 3, height: 2 });
      expect(storage.delete).not.toHaveBeenCalled();
    }
  );
});

it('正文保留 GIF 多帧、延迟和单帧高度，封面拒绝 GIF', async () => {
  const { service, storage } = createDecodedService();
  const width = 12;
  const height = 8;
  const frameSize = width * height * 3;
  const pixels = Buffer.concat([Buffer.alloc(frameSize, 40), Buffer.alloc(frameSize, 190)]);
  const buffer = await sharp(pixels, { raw: { width, height: height * 2, pageHeight: height, channels: 3 } })
    .gif({ delay: [90, 160], loop: 2 })
    .toBuffer();
  const file = imageFile(buffer, { mimetype: 'image/gif', originalname: 'animated.gif' });

  const published = await service.upload(file);
  expect(published).toMatchObject({ url: expect.stringMatching(/\.gif$/), width, height });
  const [, output, mimeType] = storage.put.mock.calls[0]!;
  expect(mimeType).toBe('image/gif');
  expect(await sharp(output, { animated: true }).metadata()).toMatchObject({ pages: 2, delay: [90, 160], loop: 2 });
  await expect(service.upload(file, 'cover')).rejects.toThrow('封面不支持 GIF 图片');
  expect(storage.put).toHaveBeenCalledTimes(1);
});

it.each(['webp', 'avif', 'tiff'] as const)('允许 %s 作为正文和封面，输出浏览器可直接展示的 WebP', async format => {
  const { service, storage } = createDecodedService();
  const file = imageFile(await smallImage(format), { mimetype: `image/${format}` });
  for (const purpose of ['body', 'cover'] as const) {
    await expect(service.upload(file, purpose)).resolves.toMatchObject({ url: expect.stringMatching(/\.webp$/) });
  }
  for (const [, output, mimetype] of storage.put.mock.calls) {
    expect(mimetype).toBe('image/webp');
    expect((await sharp(output).metadata()).format).toBe('webp');
  }
});
