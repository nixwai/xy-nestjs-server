import { describe, expect, it } from 'vitest';
import { loadBaseConfig } from '#/common/utils/config.util.js';
import { IMAGE_UPLOAD_MAX_BYTES } from '#/config/config.constants.js';
import { applyEnvironmentOverrides } from '#/config/configuration.js';

describe('图片上传容量配置', () => {
  it.each([
    [undefined, IMAGE_UPLOAD_MAX_BYTES],
    ['52428800', IMAGE_UPLOAD_MAX_BYTES],
    ['10485760', 10485760]
  ])('默认和旧配置都不超过统一硬上限，并保留更低的显式配置：%s', (configured, expected) => {
    const config = applyEnvironmentOverrides(loadBaseConfig(), { NODE_ENV: 'test', IMAGE_MAX_FILE_SIZE: configured });
    expect(config.image).toMatchObject({ maxFileSize: expected });
  });
});
