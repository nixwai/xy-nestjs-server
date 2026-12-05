import { describe, expect, it, vi } from 'vitest';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureHttpBodyParser } from '#/common/http/body-parser.config.js';
import { applyEnvironmentOverrides } from '#/config/configuration.js';
import { createApplicationConfigSchema } from '#/config/config.validation.js';
import { loadBaseConfig } from '#/common/utils/config.util.js';

describe('应用JSON请求容量配置', () => {
  it('基础配置为整个应用提供有界容量，环境变量可显式覆盖', () => {
    const base = loadBaseConfig();
    expect(base.app).toMatchObject({ jsonBodyLimit: 2113536 });
    const configured = applyEnvironmentOverrides(base, { NODE_ENV: 'test', APP_JSON_BODY_LIMIT: '3145728' });
    expect(configured.app).toMatchObject({ jsonBodyLimit: 3145728 });
  });

  it('应用配置拒绝非正整数容量', () => {
    const config = applyEnvironmentOverrides(loadBaseConfig(), { NODE_ENV: 'test' });
    for (const jsonBodyLimit of [0, -1, 1.5]) {
      const input = { ...config, app: { ...(config.app as object), jsonBodyLimit } };
      expect(createApplicationConfigSchema().validate(input).error).toBeDefined();
    }
  });

  it('配置HTTP解析器不依赖任何业务模块或文章常量', () => {
    const useBodyParser = vi.fn();
    configureHttpBodyParser({ useBodyParser } as unknown as NestExpressApplication, 3145728);
    expect(useBodyParser).toHaveBeenCalledExactlyOnceWith('json', { limit: 3145728 });
  });
});
