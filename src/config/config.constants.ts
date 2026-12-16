/** ConfigService 使用的配置键。 */
export const CONFIG_KEYS = {
  /** 应用运行配置键。 */
  app: 'app',

  /** CORS 配置键。 */
  cors: 'cors',

  /** 数据库配置键。 */
  database: 'database',

  /** JWT 配置键。 */
  jwt: 'jwt',

  /** 管理员认证配置键。 */
  auth: 'auth',

  /** 微信小程序登录配置键。 */
  wechat: 'wechat',

  /** Swagger 配置键。 */
  swagger: 'swagger',

  /** 阿里 OSS 配置键。 */
  oss: 'oss',

  /** 图片处理配置键。 */
  image: 'image',

  /** 限流配置键。 */
  throttler: 'throttler'
} as const;

/** 所有图片上传入口共用的单张文件硬上限。 */
export const IMAGE_UPLOAD_MAX_BYTES = 30 * 1024 * 1024;
