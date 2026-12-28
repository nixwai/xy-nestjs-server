/** 单次上传请求允许保留在内存中的最大字节数。 */
export const UPLOAD_MEMORY_BUDGET = 64 * 1024 * 1024;
/** 图片批处理与上传的最大并发数。 */
export const UPLOAD_CONCURRENCY = 3;

/** 限制 GIF 所有帧合计的解码像素量。 */
export const GIF_MAX_INPUT_PIXELS = 80_000_000;

/** 不支持的图片格式提示文案。 */
export const IMAGE_FORMAT_NOT_SUPPORTED = '仅支持 JPEG、PNG、WebP、AVIF、TIFF、GIF 图片';
/** 图片实际格式与文件类型不一致时的提示文案。 */
export const IMAGE_FORMAT_MISMATCH = '图片实际格式与文件类型不一致';
