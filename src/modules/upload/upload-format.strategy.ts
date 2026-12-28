import type { Sharp } from 'sharp';

type OutputImageFormat = 'jpeg' | 'png' | 'webp' | 'gif';
/** 编码输出使用的对象存储扩展名。 */
export type ImageFileExtension = 'jpg' | 'png' | 'webp' | 'gif';

/** 由实际输入格式选择的输出编码及对象存储元数据。 */
export interface ImageFormatStrategy {
  /** 输出文件扩展名。 */
  readonly extension: ImageFileExtension;
  /** 输出 MIME 类型。 */
  readonly mimeType: `image/${OutputImageFormat}`;
  /** 将 Sharp 管线转换为目标编码；JPEG、PNG、WebP 输出应用压缩质量。 */
  readonly apply: (pipeline: Sharp, quality: number) => Sharp;
}

const webpStrategy: ImageFormatStrategy = {
  extension: 'webp',
  mimeType: 'image/webp',
  apply: (pipeline, quality) => pipeline.webp({ quality })
};

/** AVIF、TIFF 统一转为适合网页展示的 WebP；GIF 保留动画。 */
const strategies = {
  'image/jpeg': {
    extension: 'jpg',
    mimeType: 'image/jpeg',
    apply: (pipeline, quality) => pipeline.jpeg({ quality })
  },
  'image/png': {
    extension: 'png',
    mimeType: 'image/png',
    apply: (pipeline, quality) => pipeline.png({ quality })
  },
  'image/webp': webpStrategy,
  'image/avif': webpStrategy,
  'image/tiff': webpStrategy,
  'image/gif': {
    extension: 'gif',
    mimeType: 'image/gif',
    apply: pipeline => pipeline.gif()
  }
} satisfies Record<string, ImageFormatStrategy>;

/** 返回声明格式的编码策略；实际解码结果还需与声明比对。 */
export function getImageFormatStrategy(mimeType: string): ImageFormatStrategy | undefined {
  return Object.hasOwn(strategies, mimeType) ? strategies[mimeType as keyof typeof strategies] : undefined;
}
