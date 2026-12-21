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
    expect(document.paths['/api/article/content']).toHaveProperty('get');
    expect(document.paths['/api/article/review/submit']).toHaveProperty('post');
    expect(document.paths['/api/article/review/list']).toHaveProperty('get');
    expect(document.paths['/api/article/review/detail']).toHaveProperty('get');
    expect(document.paths['/api/article/review/publish']).toHaveProperty('post');
    expect(document.paths['/api/article/review/reject']).toHaveProperty('post');
    expect(document.paths['/api/article/publish']).toBeUndefined();
    const draft = document.components?.schemas?.ArticleDraftResponseDto;
    expect(draft).toMatchObject({
      type: 'object',
      properties: {
        revision: { type: 'number' },
        articleId: { type: 'string', nullable: true },
        coverUrl: { type: 'string', nullable: true },
        rejectReason: { type: 'string', nullable: true }
      }
    });
    expect(JSON.stringify(draft)).not.toContain('ownerId');
    expect(JSON.stringify(draft)).not.toContain('passwordHash');
  });

  it('正文查询保留必传文章 ID，并公开可选的字符串版本 ID', () => {
    const schema = { type: 'string', pattern: '^[1-9][0-9]{0,19}$' };
    const parameters = document.paths['/api/article/content']?.get?.parameters;
    expect(parameters).toHaveLength(2);
    expect(parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ in: 'query', name: 'id', required: true, schema }),
        expect.objectContaining({ in: 'query', name: 'versionId', required: false, schema })
      ])
    );
  });

  it('C 端只公开分页与当前文章详情，不声明管理权限或历史版本参数', () => {
    const list = document.paths['/api/article/public/list']?.get;
    const detail = document.paths['/api/article/public/detail']?.get;
    expect(list?.security).toBeUndefined();
    expect(detail?.security).toBeUndefined();
    expect(list?.parameters).toMatchObject([{ name: 'page' }, { name: 'pageSize' }]);
    expect(detail?.parameters).toMatchObject([{ name: 'id', required: true }]);
    expect(detail?.responses).toHaveProperty('404');
    expect(document.components?.schemas?.ArticlePublicListItemResponseDto).toHaveProperty('properties', {
      id: { type: 'string' },
      title: { type: 'string' },
      coverUrl: { type: 'string', format: 'uri' }
    });
    expect(document.components?.schemas?.ArticlePublicDetailResponseDto).toHaveProperty('properties', {
      id: { type: 'string' },
      title: { type: 'string' },
      summary: { type: 'string' },
      bodyHtml: { type: 'string' }
    });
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
    expect(JSON.stringify(content)).not.toContain('submittedFromDraftId');
  });
});
