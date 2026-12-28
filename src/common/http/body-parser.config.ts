import type { NestExpressApplication } from '@nestjs/platform-express';

/** 按应用配置设置 JSON 请求体大小上限。 */
export function configureHttpBodyParser(app: NestExpressApplication, limit: number): void {
  app.useBodyParser('json', { limit });
}
