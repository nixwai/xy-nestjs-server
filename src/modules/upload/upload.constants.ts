export const UPLOAD_MEMORY_BUDGET = 64 * 1024 * 1024;
export const UPLOAD_CONCURRENCY = 3;

/** 限制 GIF 所有帧合计的解码像素量。 */
export const GIF_MAX_INPUT_PIXELS = 80_000_000;

/** 可对调用方公开的文件格式校验提示。 */
export const IMAGE_FORMAT_NOT_SUPPORTED = '仅支持 JPEG、PNG、WebP、AVIF、TIFF、GIF 图片';
export const IMAGE_FORMAT_MISMATCH = '图片实际格式与文件类型不一致';
