import type { INestApplication } from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createE2eApplication } from '../../../e2e/test-app.js';
import { createSwaggerConfig } from '#/common/swagger/index.js';

let app: INestApplication;
let document: OpenAPIObject;

beforeAll(async () => {
  app = await createE2eApplication();
  document = SwaggerModule.createDocument(app, createSwaggerConfig('api'));
});
afterAll(async () => {
  await app?.close();
});

describe('文章接口公开文档契约', () => {
  it('分类领域归位后保留接口路径、请求方法和公开草稿模型', () => {
    expect(document.paths['/api/article/category/list']).toHaveProperty('get');
    expect(document.paths['/api/article/category/update']).toHaveProperty('post');
    expect(document.paths['/api/article/publish']).toHaveProperty('post');
    expect(document.paths['/api/article/content']).toHaveProperty('get');
    const draft = document.components?.schemas?.ArticleDraftResponseDto;
    expect(draft).toMatchObject({
      type: 'object',
      properties: {
        revision: { type: 'number' },
        articleId: { type: 'string', nullable: true },
        coverUrl: { type: 'string', nullable: true }
      }
    });
    expect(JSON.stringify(draft)).not.toContain('ownerId');
    expect(JSON.stringify(draft)).not.toContain('passwordHash');
  });

  it('分类可选更新字段保留非空类型，文章响应公开上下架操作人与正文契约', () => {
    const category = document.components?.schemas?.ArticleCategoryUpdateDto;
    expect(category).toMatchObject({
      type: 'object',
      required: ['id'],
      properties: { name: { type: 'string' }, sortOrder: { type: 'number' } }
    });
    const article = document.components?.schemas?.ArticleSummaryResponseDto;
    expect(article).toMatchObject({
      properties: {
        isOnline: { type: 'boolean' },
        version: { type: 'number' },
        onlineChangedBy: { type: 'string' },
        onlineChangedByName: { type: 'string' },
        onlineChangedAt: { type: 'string', format: 'date-time' }
      }
    });
    const content = document.components?.schemas?.ArticleContentResponseDto;
    expect(content).toMatchObject({
      type: 'object',
      properties: { versionId: { type: 'string' }, bodyHtml: { type: 'string' }, isOnline: { type: 'boolean' } }
    });
    expect(JSON.stringify(content)).not.toContain('publishedFromDraftId');
  });
});
