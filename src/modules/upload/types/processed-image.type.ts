import type { ImageFileExtension } from '../upload-format.strategy.js';

/** 图片处理后的编码结果。 */
export type ProcessedImage = {
  /** 处理后的图片二进制内容。 */
  buffer: Buffer;
  /** 输出文件扩展名。 */
  extension: ImageFileExtension;
  /** 输出 MIME 类型。 */
  mimeType: string;
  /** 输出字节数。 */
  size: number;
  /** 输出图片宽度。 */
  width: number;
  /** 输出单帧高度。 */
  height: number;
};
