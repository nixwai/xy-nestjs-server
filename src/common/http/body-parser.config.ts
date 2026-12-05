import type { NestExpressApplication } from '@nestjs/platform-express';

/** 按应用配置设置有界JSON请求容量。 */
export function configureHttpBodyParser(app: NestExpressApplication, limit: number): void {
  app.useBodyParser('json', { limit });
}
