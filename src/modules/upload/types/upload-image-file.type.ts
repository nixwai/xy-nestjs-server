/** 内存模式 multipart 图片文件。 */
export interface UploadImageFile {
  /** multipart 表单字段名。 */
  fieldname: string;
  /** 原始文件名。 */
  originalname: string;
  /** 文件内容传输编码。 */
  encoding: string;
  /** 声明的 MIME 类型。 */
  mimetype: string;
  /** 文件字节数。 */
  size: number;
  /** 文件内存内容。 */
  buffer: Buffer;
}
