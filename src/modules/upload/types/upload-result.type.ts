import type { UploadImageFile } from './upload-image-file.type.js';

/** 对象存储写入结果。 */
export interface StoredObject {
  /** 对象在存储中的实际 Key。 */
  storageKey: string;
}

/** 对象存储访问契约。 */
export interface ObjectStorage {
  /** 写入对象并返回存储结果。 */
  put(key: string, content: Buffer, mimeType: string): Promise<StoredObject>;
  /** 删除指定存储 Key 的对象。 */
  delete(key: string): Promise<void>;
}

/** 对象存储实现注入令牌。 */
export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');
/** 上传服务接收的文件类型。 */
export type UploadInputFile = UploadImageFile;

/** 单张图片上传后的内部结果。 */
export interface UploadImageResult {
  /** 对象存储中的实际 Key。 */
  storageKey: string;
  /** 图片分类。 */
  category: string;
  /** 实际存储图片的 MIME 类型。 */
  mimeType: string;
  /** 实际存储图片的字节数。 */
  size: number;
  /** 处理后图片宽度。 */
  width: number;
  /** 处理后图片高度。 */
  height: number;
}

/** 批量上传失败项。 */
export interface ImageBatchUploadFailure {
  /** 原始文件名。 */
  filename: string;
  /** 失败原因。 */
  reason: string;
}

/** 批量图片上传结果。 */
export interface ImageBatchUploadResult {
  /** 成功上传的图片结果列表。 */
  success: readonly UploadImageResult[];
  /** 失败明细列表。 */
  failed: readonly ImageBatchUploadFailure[];
  /** 输入文件总数。 */
  totalCount: number;
  /** 成功上传的图片数量。 */
  successCount: number;
}
