import { createPrivateKey } from 'node:crypto';
import Joi from 'joi';

/**
 * 创建原始环境变量校验器。
 *
 * @returns 用于校验进程环境变量的 Joi schema。
 */
export function createConfigValidationSchema(): Joi.ObjectSchema {
  return Joi.object({
    NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
    PORT: Joi.number().port(),
    APP_PORT: Joi.number().port(),
    APP_JSON_BODY_LIMIT: Joi.number().integer().positive(),
    CORS_ORIGINS: Joi.string().allow(''),
    DB_ENABLED: Joi.boolean().truthy('true').falsy('false'),
    DB_HOST: Joi.string().allow(''),
    DB_PORT: Joi.number().port(),
    DB_USERNAME: Joi.string().allow(''),
    DB_PASSWORD: Joi.string().allow(''),
    DB_DATABASE: Joi.string().allow(''),
    JWT_SECRET: Joi.string().min(32).required(),
    JWT_ACCESS_TOKEN_EXPIRES_IN: Joi.string().min(1),
    JWT_REFRESH_TOKEN_EXPIRES_IN: Joi.string().min(1),
    AUTH_RSA_PRIVATE_KEY: Joi.string()
      .min(1)
      .required()
      .custom((value, helpers) => {
        if (!isValidRsaPrivateKey(value)) {
          return helpers.error('any.invalid');
        }
        return value;
      }),
    WECHAT_LOGIN_ENABLED: Joi.boolean().truthy('true').falsy('false'),
    WECHAT_APP_ID: Joi.string().allow(''),
    WECHAT_APP_SECRET: Joi.string().allow(''),
    SWAGGER_ENABLED: Joi.boolean().truthy('true').falsy('false'),
    OSS_REGION: Joi.string().allow(''),
    OSS_BUCKET: Joi.string().allow(''),
    OSS_ACCESS_KEY_ID: Joi.string().allow(''),
    OSS_ACCESS_KEY_SECRET: Joi.string().allow(''),
    OSS_PUBLIC_BASE_URL: Joi.string().uri({ allowRelative: false }).allow(''),
    IMAGE_QUALITY: Joi.number().integer().min(1).max(100),
    IMAGE_MAX_WIDTH: Joi.number().integer().positive(),
    IMAGE_MAX_HEIGHT: Joi.number().integer().positive(),
    IMAGE_MAX_FILE_SIZE: Joi.number().integer().positive(),
    IMAGE_MAX_FILES: Joi.number().integer().positive(),
    THROTTLE_TTL: Joi.number().integer().positive(),
    THROTTLE_LIMIT: Joi.number().integer().positive()
  })
    .custom((value, helpers) => {
      if (value.NODE_ENV !== 'test' && value.DB_ENABLED !== true) {
        return helpers.message({ custom: '开发和生产环境必须显式启用数据库' });
      }
      if (value.NODE_ENV === 'production') {
        const requiredKeys = ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD', 'DB_DATABASE'] as const;
        const missingKeys = requiredKeys.filter(key => !value[key]);
        if (missingKeys.length > 0) {
          return helpers.message({
            custom: `生产环境缺少数据库配置：${missingKeys.join(', ')}`
          });
        }
        if (isWeakProductionSecret(value.JWT_SECRET)) {
          return helpers.message({
            custom: '生产环境禁止使用占位或测试 JWT 密钥'
          });
        }
      }
      if (value.WECHAT_LOGIN_ENABLED === true && (!value.WECHAT_APP_ID || !value.WECHAT_APP_SECRET)) {
        return helpers.message({
          custom: '启用微信登录时必须提供 WECHAT_APP_ID 和 WECHAT_APP_SECRET'
        });
      }
      return value;
    })
    .unknown(true);
}

/**
 * 创建最终应用配置校验器。
 *
 * @returns 用于校验分组应用配置的 Joi schema。
 */
export function createApplicationConfigSchema(): Joi.ObjectSchema {
  return Joi.object({
    app: Joi.object({
      environment: Joi.string().valid('development', 'test', 'production').required(),
      port: Joi.number().port().required(),
      globalPrefix: Joi.string().min(1).required(),
      jsonBodyLimit: Joi.number().integer().positive().required()
    }).required(),
    cors: Joi.object({
      origins: Joi.array().items(Joi.string().uri()).required()
    }).required(),
    database: Joi.object({
      enabled: Joi.boolean().required(),
      host: Joi.string().allow('').required(),
      port: Joi.number().port().required(),
      username: Joi.string().allow('').required(),
      password: Joi.string().allow('').required(),
      database: Joi.string().allow('').required(),
      synchronize: Joi.boolean().valid(false).required()
    })
      .custom((value, helpers) => {
        if (value.enabled && (!value.host || !value.username || !value.password || !value.database)) {
          return helpers.message({
            custom: '启用数据库时必须提供完整连接配置'
          });
        }
        return value;
      })
      .required(),
    jwt: Joi.object({
      secret: Joi.string().min(32).required(),
      accessTokenExpiresIn: Joi.string().min(1).required(),
      refreshTokenExpiresIn: Joi.string().min(1).required()
    }).required(),
    auth: Joi.object({
      rsaPrivateKey: Joi.string().min(1).required()
    }).required(),
    wechat: Joi.object({
      enabled: Joi.boolean().required(),
      appId: Joi.string().allow('').required(),
      appSecret: Joi.string().allow('').required()
    })
      .custom((value, helpers) => {
        if (value.enabled && (!value.appId || !value.appSecret)) {
          return helpers.message({
            custom: '启用微信登录时必须提供完整 AppID 和 AppSecret'
          });
        }
        return value;
      })
      .required(),
    swagger: Joi.object({
      enabled: Joi.boolean().required(),
      path: Joi.string().min(1).required()
    }).required(),
    oss: Joi.object({
      region: Joi.string().allow('').required(),
      bucket: Joi.string().allow('').required(),
      accessKeyId: Joi.string().allow('').required(),
      accessKeySecret: Joi.string().allow('').required(),
      publicBaseUrl: Joi.string().uri({ allowRelative: false }).allow('').required()
    }).required(),
    image: Joi.object({
      quality: Joi.number().integer().min(1).max(100).required(),
      maxWidth: Joi.number().integer().positive().required(),
      maxHeight: Joi.number().integer().positive().required(),
      maxFileSize: Joi.number().integer().positive().required(),
      maxFiles: Joi.number().integer().positive().required()
    }).required(),
    throttler: Joi.object({
      ttl: Joi.number().integer().positive().required(),
      limit: Joi.number().integer().positive().required()
    }).required()
  })
    .custom((value, helpers) => {
      if (value.app.environment === 'production' && isWeakProductionSecret(value.jwt.secret)) {
        return helpers.message({
          custom: '生产环境禁止使用占位或测试 JWT 密钥'
        });
      }
      return value;
    })
    .unknown(false);
}

/**
 * 校验并归一化进程环境变量。
 *
 * @param environment - 待校验的环境变量记录。
 * @returns 通过校验并完成类型转换的环境变量记录。
 * @throws 当环境变量不符合约束时抛出错误。
 */
export function validateEnvironment(environment: Record<string, unknown>): Record<string, unknown> {
  const { error, value } = createConfigValidationSchema().validate(environment, {
    abortEarly: false,
    allowUnknown: true,
    convert: true
  });
  if (error) {
    throw new Error(`环境配置校验失败：${error.message}`);
  }
  return value as Record<string, unknown>;
}

/** 判断值是否为常见的占位或测试密钥。 */
function isWeakProductionSecret(value: unknown): boolean {
  if (typeof value !== 'string') {
    return true;
  }
  return /replace-with|change-me|test-only|example|default-secret/i.test(value);
}

/** 校验 Base64 编码的 PKCS#8 RSA 私钥。 */
function isValidRsaPrivateKey(value: unknown): boolean {
  if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return false;
  }

  try {
    const privateKey = createPrivateKey({
      key: Buffer.from(value, 'base64'),
      format: 'der',
      type: 'pkcs8'
    });
    return privateKey.asymmetricKeyType === 'rsa' && privateKey.asymmetricKeyDetails?.modulusLength === 2048;
  } catch {
    return false;
  }
}
