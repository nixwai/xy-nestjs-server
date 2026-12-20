import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createE2eApplication } from './test-app.js';
import { createTestPassword, grantPermissions, seedAdmin } from './fixtures.js';
import { encryptPassword } from './password.js';
import { ADMIN_REPOSITORY } from '#/modules/admin/repositories/admin-repository.port.js';
import type { AdminRepository } from '#/modules/admin/repositories/admin-repository.port.js';
import { ROLE_REPOSITORY } from '#/modules/role/repositories/role-repository.port.js';
import type { RoleRepository } from '#/modules/role/repositories/role-repository.port.js';
import { PERMISSION_REPOSITORY } from '#/modules/permission/repositories/permission-repository.port.js';
import type { PermissionRepository } from '#/modules/permission/repositories/permission-repository.port.js';
import { PermissionCode } from '#/modules/authorization/constants/index.js';
import type { ArticleDraft, ArticleSummary } from '#/modules/article/types/article.types.js';
import type { CategoryRecord } from '#/modules/article-category/types/article-category.types.js';
import { IMAGE_UPLOAD_MAX_BYTES } from '#/config/config.constants.js';
import { ARTICLE_BODY_LIMIT } from '#/modules/article/constants/article.constant.js';

interface Published {
  articleId: string;
  versionId: string;
  version: number;
}
interface Content extends Published {
  title: string;
  bodyHtml: string;
  coverUrl: string;
  categoryName: string;
  isOnline: boolean;
  onlineChangedByName: string;
}
const coverUrl = 'https://test.local/images/cover.jpg';

describe('文章管理HTTP契约', () => {
  let app: INestApplication;
  const tokens: Record<string, string> = {};
  let png: Buffer;

  beforeAll(async () => {
    app = await createE2eApplication();
    const admins = app.get<AdminRepository>(ADMIN_REPOSITORY);
    const roles = app.get<RoleRepository>(ROLE_REPOSITORY);
    const permissions = app.get<PermissionRepository>(PERMISSION_REPOSITORY);
    const publicKey = (await request(app.getHttpServer()).get('/api/auth/admin/public-key')).body.data
      .publicKey as string;
    for (const name of ['alice', 'bob', 'root', 'reader', 'editor', 'outsider']) {
      const password = createTestPassword(name);
      const id = await seedAdmin(admins, `article-${name}`, password, name === 'root');
      if (name !== 'root')
        await grantPermissions(
          admins,
          roles,
          permissions,
          id,
          name === 'reader'
            ? [PermissionCode.ARTICLE_READ]
            : name === 'editor'
              ? [PermissionCode.ARTICLE_READ, PermissionCode.ARTICLE_EDIT]
              : name === 'outsider'
                ? [PermissionCode.ARTICLE_CATEGORY_READ]
                : Object.values(PermissionCode).filter(code => code.startsWith('article.')),
          'article'
        );
      const login = await request(app.getHttpServer())
        .post('/api/auth/admin/login')
        .send({ username: `article-${name}`, password: encryptPassword(publicKey, password) });
      expect(login.body.code).toBe(0);
      tokens[name] = login.body.data.accessToken as string;
    }
    png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#18a058' } })
      .png()
      .toBuffer();
  });
  afterAll(async () => {
    await app?.close();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function post<T>(path: string, body: object, user = 'alice'): Promise<T> {
    const response = await request(app.getHttpServer())
      .post(`/api/article/${path}`)
      .set('Authorization', `Bearer ${tokens[user]}`)
      .send(body)
      .expect(200);
    expect(response.body.code, JSON.stringify(response.body)).toBe(0);
    return response.body.data as T;
  }

  async function get<T>(
    path: string,
    query: Record<string, string | number | boolean> = {},
    user = 'alice'
  ): Promise<T> {
    const response = await request(app.getHttpServer())
      .get(`/api/article/${path}`)
      .set('Authorization', `Bearer ${tokens[user]}`)
      .query(query)
      .expect(200);
    expect(response.body.code, JSON.stringify(response.body)).toBe(0);
    return response.body.data as T;
  }

  async function category(user = 'alice'): Promise<CategoryRecord> {
    return post<CategoryRecord>('category/create', { name: `分类-${randomUUID()}`, sortOrder: 0 }, user);
  }

  async function prepare(user = 'alice', categoryId?: string): Promise<ArticleDraft> {
    const selected = categoryId ?? (await category(user)).id;
    const draft = await post<ArticleDraft>('draft/create', {}, user);
    return post<ArticleDraft>(
      'draft/save',
      {
        id: draft.id,
        revision: draft.revision,
        title: `文章-${randomUUID()}`,
        summary: '摘要',
        categoryId: selected,
        coverUrl,
        bodyHtml: '<p>完整的文章正文</p>'
      },
      user
    );
  }

  async function submitDraft(draft: ArticleDraft, expectedCurrentVersionId: string | null, user = 'alice') {
    return post<{ articleId: string; versionId: string; version: number; status: string }>(
      'review/submit',
      { id: draft.id, revision: draft.revision, expectedCurrentVersionId },
      user
    );
  }

  async function publishReview(versionId: string, expectedCurrentVersionId: string | null, user = 'alice') {
    return post<Published>('review/publish', { versionId, expectedCurrentVersionId }, user);
  }

  async function submitAndPublish(draft: ArticleDraft, expectedCurrentVersionId: string | null, user = 'alice') {
    const submitted = await submitDraft(draft, expectedCurrentVersionId, user);
    return publishReview(submitted.versionId, expectedCurrentVersionId, user);
  }

  async function publishPrepared(user = 'alice') {
    const draft = await prepare(user);
    const published = await submitAndPublish(draft, null, user);
    return { draft, published };
  }

  async function expectCode(path: string, body: object, code: number, user = 'alice') {
    const response = await request(app.getHttpServer())
      .post(`/api/article/${path}`)
      .set('Authorization', `Bearer ${tokens[user]}`)
      .send(body)
      .expect(200);
    expect(response.body).toMatchObject({ code, data: null });
  }

  it('点击新增即持久化空草稿，但不产生公共文章记录', async () => {
    const draft = await post<ArticleDraft>('draft/create', {});
    expect(draft).toMatchObject({ title: '', categoryId: null, articleId: null, coverUrl: null });
    expect(draft).not.toHaveProperty('ownerId');
    expect((await get<ArticleDraft>('draft/detail', { id: draft.id })).id).toBe(draft.id);
    const articles = await get<{ items: ArticleSummary[] }>('list');
    expect(articles.items.some(item => item.currentVersionId === null)).toBe(false);
  });

  it('匿名列表只分页读取当前上架文章，并且不泄露后台字段', async () => {
    const publicList = (query: Record<string, number | string> = {}) =>
      request(app.getHttpServer()).get('/api/article/public/list').query(query);
    const before = await publicList().expect(200).expect('Cache-Control', 'no-store');
    expect(before.body).toMatchObject({ code: 0, data: { page: 1, pageSize: 20 } });

    const first = await publishPrepared();
    const offline = await publishPrepared();
    const latest = await publishPrepared();
    await post('status', { id: offline.published.articleId, isOnline: false });
    await prepare('bob');

    const page = async (pageNumber: number) => (await publicList({ page: pageNumber, pageSize: 1 }).expect(200)).body;
    const total = Number(before.body.data.total) + 2;
    expect(await page(1)).toEqual({
      code: 0,
      message: 'success',
      data: {
        items: [{ id: latest.published.articleId, title: latest.draft.title, coverUrl }],
        total,
        page: 1,
        pageSize: 1,
        totalPages: total,
        hasNextPage: true,
        hasPreviousPage: false
      }
    });
    expect(await page(2)).toMatchObject({
      code: 0,
      data: { items: [{ id: first.published.articleId, title: first.draft.title, coverUrl }], total, page: 2 }
    });
    const invalidQueries: Record<string, number | string>[] = [
      { isOnline: 'false' },
      { categoryId: '1' },
      { page: 0 },
      { page: Number.MAX_SAFE_INTEGER },
      { pageSize: 101 }
    ];
    for (const query of invalidQueries) {
      expect((await publicList(query).expect(200)).body).toMatchObject({ code: 40001, data: null });
    }
  });

  it('只将成功访问的公开详情计入阅读量，并在后台列表返回累计值', async () => {
    const {
      draft,
      published: { articleId }
    } = await publishPrepared();
    const publicDetail = (id: string) => request(app.getHttpServer()).get('/api/article/public/detail').query({ id });
    const readCount = async () => {
      const { items } = await get<{ items: ArticleSummary[] }>('list', { title: draft.title });
      return items.find(item => item.id === articleId)?.readCount;
    };

    expect(await readCount()).toBe(0);
    await request(app.getHttpServer()).get('/api/article/public/list').expect(200);
    await get('detail', { id: articleId });
    await get('content', { id: articleId });
    await request(app.getHttpServer()).head('/api/article/public/detail').query({ id: articleId }).expect(200);
    expect((await publicDetail('invalid').expect(200)).body.code).toBe(40001);
    expect(await readCount()).toBe(0);

    const responses = await Promise.all(Array.from({ length: 3 }, () => publicDetail(articleId).expect(200)));
    expect(responses.map(response => response.body.code)).toEqual([0, 0, 0]);
    expect(await readCount()).toBe(3);

    await post('status', { id: articleId, isOnline: false });
    await publicDetail(articleId).expect(404);
    expect(await readCount()).toBe(3);
  });

  it('匿名详情读取当前上架版本，且保持后台授权读取不变', async () => {
    const first = await publishPrepared();
    const { articleId } = first.published;
    const publicDetail = (query: Record<string, string>) =>
      request(app.getHttpServer()).get('/api/article/public/detail').query(query);
    const opened = await post<{ draft: ArticleDraft }>('draft/open', { articleId });
    const nextBody =
      '<h2>章节</h2><figure class="image"><img src="https://test.local/images/body.jpg">' +
      '<figcaption>图注</figcaption></figure><a href="https://example.org/a" target="_blank">外部文章</a>' +
      '<a href="javascript:alert(1)">不可执行</a><ol><li class="ck-list-marker-bold">条目</li></ol>' +
      '<figure class="table"><table><tbody><tr><td>表格</td></tr></tbody></table></figure>';
    const saved = await post<ArticleDraft>('draft/save', {
      id: opened.draft.id,
      revision: opened.draft.revision,
      title: '文章新版',
      summary: '新版摘要',
      categoryId: opened.draft.categoryId,
      bodyHtml: nextBody,
      coverUrl
    });
    const readDetail = async () =>
      (await publicDetail({ id: articleId }).expect(200).expect('Cache-Control', 'no-store')).body;
    expect((await readDetail()).data.title).toBe(first.draft.title);
    await submitAndPublish(saved, first.published.versionId);

    const detail = await readDetail();
    expect(detail).toEqual({
      code: 0,
      message: 'success',
      data: { id: articleId, title: '文章新版', summary: '新版摘要', bodyHtml: expect.any(String) }
    });
    expect(detail.data.bodyHtml).toContain('<div class="image"><img src="https://test.local/images/body.jpg">');
    expect(detail.data.bodyHtml).toContain('<p class="article-image-caption">图注</p>');
    expect(detail.data.bodyHtml).toContain('<div class="table"><table>');
    expect(detail.data.bodyHtml).toContain('<h2>章节</h2>');
    expect(detail.data.bodyHtml).toContain('<ol><li class="ck-list-marker-bold">条目</li></ol>');
    expect(detail.data.bodyHtml).toContain('href="https://example.org/a" rel="noopener noreferrer" target="_blank"');
    expect(detail.data.bodyHtml).not.toMatch(/<figure|javascript:/);

    const history = await publicDetail({ id: articleId, versionId: first.published.versionId }).expect(200);
    expect(history.body).toMatchObject({ code: 40001, data: null });
    await post('status', { id: articleId, isOnline: false });
    const notFound = async (id: string) =>
      (await publicDetail({ id }).expect(404).expect('Cache-Control', 'no-store')).body;
    expect(await notFound(articleId)).toEqual({ code: 40400, message: '文章不存在', data: null });
    expect(await notFound('9007199254740993')).toEqual(await notFound(articleId));
    expect(await get<Content>('content', { id: articleId }, 'reader')).toMatchObject({
      isOnline: false,
      bodyHtml: expect.stringContaining('<figure class="image">')
    });
    const anonymous = await request(app.getHttpServer()).get('/api/article/content').query({ id: articleId });
    expect(anonymous.body).toMatchObject({ code: 40100, data: null });
  });

  it('首次发布原子生成v1、立即上架并删除对应草稿', async () => {
    const { draft, published } = await publishPrepared();
    expect(published.version).toBe(1);
    const article = await get<ArticleSummary>('detail', { id: published.articleId }, 'bob');
    expect(article).toMatchObject({
      title: draft.title,
      coverUrl,
      currentVersionId: published.versionId,
      version: 1,
      isOnline: true
    });
    const missing = await request(app.getHttpServer())
      .get('/api/article/draft/detail')
      .set('Authorization', `Bearer ${tokens.alice}`)
      .query({ id: draft.id });
    expect(missing.body).toMatchObject({ code: 40400, data: null });
    const versions = await get<{ items: object[]; total: number }>('version/list', { articleId: published.articleId });
    expect(versions.total).toBe(1);
    expect(versions.items[0]).not.toHaveProperty('bodyHtml');
  });

  it('仅发布更新列表封面，草稿保存和上下架不改变当前封面', async () => {
    const { draft, published } = await publishPrepared();
    const nextCoverUrl = 'https://test.local/images/shared/new-cover.jpg';
    const getListedArticle = async () => {
      const { items } = await get<{ items: ArticleSummary[] }>('list', { title: draft.title });
      return items.find(item => item.id === published.articleId);
    };
    expect(await getListedArticle()).toMatchObject({ coverUrl, currentVersionId: published.versionId });

    const opened = await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId });
    const saved = await post<ArticleDraft>('draft/save', {
      id: opened.draft.id,
      revision: opened.draft.revision,
      title: opened.draft.title,
      summary: opened.draft.summary,
      categoryId: opened.draft.categoryId,
      bodyHtml: opened.draft.bodyHtml,
      coverUrl: nextCoverUrl
    });
    const offline = await post<ArticleSummary>('status', { id: published.articleId, isOnline: false });
    expect(offline).toMatchObject({ isOnline: false, version: 1, currentVersionId: published.versionId, coverUrl });
    expect(await getListedArticle()).toMatchObject({ coverUrl, isOnline: false });

    const second = await submitAndPublish(saved, published.versionId);
    const publishedSummary = { isOnline: true, version: 2, currentVersionId: second.versionId, coverUrl: nextCoverUrl };
    expect(await getListedArticle()).toMatchObject(publishedSummary);
    expect(await get<ArticleSummary>('detail', { id: published.articleId })).toMatchObject(publishedSummary);
  });

  it('同人同篇并发打开仍只有一份草稿', async () => {
    const { published } = await publishPrepared();
    const opened = await Promise.all(
      [1, 2, 3].map(() => post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId }))
    );
    expect(new Set(opened.map(item => item.draft.id)).size).toBe(1);
  });

  it('提交审核强校验线上版本，冲突保留草稿并可加载最新版本重新提交', async () => {
    const { published } = await publishPrepared();
    const a = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const b = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId }, 'bob')).draft;
    const v2 = await submitAndPublish(a, published.versionId);
    await expectCode(
      'review/submit',
      { id: b.id, revision: b.revision, expectedCurrentVersionId: v2.versionId },
      40901,
      'bob'
    );
    await expectCode(
      'review/submit',
      { id: b.id, revision: b.revision, expectedCurrentVersionId: published.versionId },
      40901,
      'bob'
    );
    expect((await get<ArticleDraft>('draft/detail', { id: b.id }, 'bob')).id).toBe(b.id);
    const current = await get<ArticleSummary>('detail', { id: published.articleId }, 'bob');
    expect(current.currentVersionId).toBe(v2.versionId);
    const reset = await post<ArticleDraft>(
      'draft/reset',
      { id: b.id, revision: b.revision, sourceVersionId: current.currentVersionId },
      'bob'
    );
    const v3 = await submitAndPublish(reset, current.currentVersionId, 'bob');
    expect(v3.version).toBe(3);
  });

  it('一篇文存在待审核版本时阻止再次提交和编辑，审核列表可预览并发布', async () => {
    const { draft: original, published } = await publishPrepared();
    const a = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const b = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId }, 'bob')).draft;
    const edited = await post<ArticleDraft>('draft/save', {
      id: a.id,
      revision: a.revision,
      title: '待审核标题',
      summary: a.summary,
      categoryId: a.categoryId,
      coverUrl: a.coverUrl,
      bodyHtml: '<p>待审核正文</p>'
    });
    const submitted = await submitDraft(edited, published.versionId, 'alice');
    await expectCode(
      'review/submit',
      { id: b.id, revision: b.revision, expectedCurrentVersionId: published.versionId },
      40903,
      'bob'
    );
    const blocked = await request(app.getHttpServer())
      .get('/api/article/draft/detail')
      .set('Authorization', `Bearer ${tokens.bob}`)
      .query({ id: b.id });
    expect(blocked.body).toMatchObject({ code: 40903, data: null });
    const reviewList = await get<{ items: object[] }>('review/list');
    expect(reviewList.items).toContainEqual(
      expect.objectContaining({
        versionId: submitted.versionId,
        articleId: published.articleId,
        version: 2,
        status: 'pending',
        currentVersionId: published.versionId
      })
    );
    const reviewDetail = await get<{ versionId: string; title: string; isNewArticle: boolean }>('review/detail', {
      versionId: submitted.versionId
    });
    expect(reviewDetail).toMatchObject({ versionId: submitted.versionId, title: '待审核标题', isNewArticle: false });
    const publicBefore = await request(app.getHttpServer())
      .get('/api/article/public/detail')
      .query({ id: published.articleId })
      .expect(200);
    expect(publicBefore.body.data.title).toBe(original.title);
    await publishReview(submitted.versionId, published.versionId, 'alice');
    const publicAfter = await request(app.getHttpServer())
      .get('/api/article/public/detail')
      .query({ id: published.articleId })
      .expect(200);
    expect(publicAfter.body.data.title).toBe('待审核标题');
  });

  it('编辑者可提交审核但不能审核，只读管理员可查看列表和预览，旧发布接口已移除', async () => {
    const selectedCategory = await category();
    const draft = await prepare('editor', selectedCategory.id);
    const submitted = await submitDraft(draft, null, 'editor');

    const reviewList = await get<{ items: Array<Record<string, unknown>> }>(
      'review/list',
      { title: draft.title },
      'reader'
    );
    expect(reviewList.items).toContainEqual(
      expect.objectContaining({
        versionId: submitted.versionId,
        articleId: submitted.articleId,
        version: 1,
        status: 'pending',
        submittedByName: 'article-editor',
        currentVersionId: null,
        isNewArticle: true
      })
    );
    const reviewDetail = await get<{ versionId: string; title: string; bodyHtml: string; status: string }>(
      'review/detail',
      { versionId: submitted.versionId },
      'reader'
    );
    expect(reviewDetail).toMatchObject({
      versionId: submitted.versionId,
      title: draft.title,
      status: 'pending',
      bodyHtml: expect.stringContaining(draft.bodyHtml)
    });
    const editorReviewDetail = await get<{ categoryName: string; isNewArticle: boolean }>(
      'review/detail',
      { versionId: submitted.versionId },
      'editor'
    );
    expect(editorReviewDetail).toMatchObject({ categoryName: selectedCategory.name, isNewArticle: true });

    await expectCode(
      'review/publish',
      { versionId: submitted.versionId, expectedCurrentVersionId: null },
      40300,
      'editor'
    );
    await expectCode(
      'review/reject',
      { versionId: submitted.versionId, expectedCurrentVersionId: null },
      40300,
      'editor'
    );
    await expectCode(
      'review/submit',
      { id: draft.id, revision: draft.revision, expectedCurrentVersionId: null },
      40300,
      'reader'
    );

    const outsiderList = await request(app.getHttpServer())
      .get('/api/article/review/list')
      .set('Authorization', `Bearer ${tokens.outsider}`)
      .expect(200);
    expect(outsiderList.body).toMatchObject({ code: 40300, data: null });
    const anonymousList = await request(app.getHttpServer()).get('/api/article/review/list');
    expect(anonymousList.body).toMatchObject({ code: 40100, data: null });

    const publicList = await request(app.getHttpServer())
      .get('/api/article/public/list')
      .query({ page: 1, pageSize: 100 })
      .expect(200);
    expect(publicList.body.data.items.some((item: { id: string }) => item.id === submitted.articleId)).toBe(false);
    const publicDetail = await request(app.getHttpServer())
      .get('/api/article/public/detail')
      .query({ id: submitted.articleId })
      .expect(404);
    expect(publicDetail.body).toMatchObject({ code: 40400, data: null });

    const legacyPublish = await request(app.getHttpServer())
      .post('/api/article/publish')
      .set('Authorization', `Bearer ${tokens.alice}`)
      .send({ id: submitted.articleId, revision: draft.revision, expectedCurrentVersionId: null })
      .expect(200);
    expect(legacyPublish.body).toMatchObject({ code: 40400, data: null });
  });

  it('审核驳回记录可选原因并恢复提交人草稿，重新提交使用递增版本号', async () => {
    const { draft: original, published } = await publishPrepared();
    const editing = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId }, 'editor'))
      .draft;
    const saved = await post<ArticleDraft>(
      'draft/save',
      {
        id: editing.id,
        revision: editing.revision,
        title: `审核驳回-${randomUUID().slice(0, 8)}`,
        summary: editing.summary,
        categoryId: editing.categoryId,
        coverUrl: editing.coverUrl,
        bodyHtml: '<p>待审核驳回正文</p>'
      },
      'editor'
    );
    const submitted = await submitDraft(saved, published.versionId, 'editor');
    const rejected = await post<{ versionId: string; status: string; draftId: string }>(
      'review/reject',
      { versionId: submitted.versionId, expectedCurrentVersionId: published.versionId, reason: '  请补充来源  ' },
      'alice'
    );
    expect(rejected).toMatchObject({ versionId: submitted.versionId, status: 'rejected' });
    await expectCode(
      'review/publish',
      { versionId: submitted.versionId, expectedCurrentVersionId: published.versionId },
      40904,
      'alice'
    );

    const restored = await get<ArticleDraft>('draft/detail', { id: rejected.draftId }, 'editor');
    expect(restored).toMatchObject({
      id: rejected.draftId,
      articleId: published.articleId,
      sourceVersionId: submitted.versionId,
      baseVersionId: published.versionId,
      title: saved.title,
      bodyHtml: saved.bodyHtml,
      rejectReason: '请补充来源'
    });

    const resubmitted = await submitDraft(restored, published.versionId, 'editor');
    expect(resubmitted).toMatchObject({ version: 3, status: 'pending' });
    const rejectedAgain = await post<{ versionId: string; status: string; draftId: string }>(
      'review/reject',
      { versionId: resubmitted.versionId, expectedCurrentVersionId: published.versionId },
      'bob'
    );
    expect(rejectedAgain).toMatchObject({ versionId: resubmitted.versionId, status: 'rejected' });
    const secondRestored = await get<ArticleDraft>('draft/detail', { id: rejectedAgain.draftId }, 'editor');
    expect(secondRestored.rejectReason).toBeNull();

    const versions = await get<{ items: Array<Record<string, unknown>> }>('version/list', {
      articleId: published.articleId
    });
    expect(versions.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: published.versionId,
          version: 1,
          title: original.title,
          status: 'published',
          publishedByName: 'article-alice'
        }),
        expect.objectContaining({
          id: submitted.versionId,
          version: 2,
          status: 'rejected',
          rejectedByName: 'article-alice',
          rejectReason: '请补充来源'
        }),
        expect.objectContaining({
          id: resubmitted.versionId,
          version: 3,
          status: 'rejected',
          rejectedByName: 'article-bob',
          rejectReason: null
        })
      ])
    );
    const publicDetail = await request(app.getHttpServer())
      .get('/api/article/public/detail')
      .query({ id: published.articleId })
      .expect(200);
    expect(publicDetail.body.data.title).toBe(original.title);
  });

  it('deleting the restored draft after first rejection releases the old category', async () => {
    const oldCategory = await category();
    const draft = await prepare('alice', oldCategory.id);
    const submitted = await submitDraft(draft, null);
    const rejected = await post<{ draftId: string }>(
      'review/reject',
      { versionId: submitted.versionId, expectedCurrentVersionId: null },
      'bob'
    );
    const restored = await get<ArticleDraft>('draft/detail', { id: rejected.draftId });

    await post('draft/hard-delete', { id: restored.id, revision: restored.revision });
    await post('category/soft-delete', { id: oldCategory.id });
  });

  it('moving and abandoning the restored draft after first rejection releases the old category', async () => {
    const oldCategory = await category();
    const newCategory = await category();
    const draft = await prepare('alice', oldCategory.id);
    const submitted = await submitDraft(draft, null);
    const rejected = await post<{ draftId: string }>(
      'review/reject',
      { versionId: submitted.versionId, expectedCurrentVersionId: null },
      'bob'
    );
    const restored = await get<ArticleDraft>('draft/detail', { id: rejected.draftId });
    const moved = await post<ArticleDraft>('draft/save', {
      id: restored.id,
      revision: restored.revision,
      title: restored.title,
      summary: restored.summary,
      categoryId: newCategory.id,
      coverUrl: restored.coverUrl,
      bodyHtml: restored.bodyHtml
    });

    await post('draft/hard-delete', { id: moved.id, revision: moved.revision });
    await post('category/soft-delete', { id: oldCategory.id });
  });
  it('历史版本切换必须显式重置，旧页面修订不能覆盖', async () => {
    const { published } = await publishPrepared();
    const firstDraft = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const v2 = await submitAndPublish(firstDraft, published.versionId);
    const currentDraft = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const historical = await post<{ draft: ArticleDraft }>('draft/open', {
      articleId: published.articleId,
      sourceVersionId: published.versionId
    });
    expect(historical).toEqual({ draft: currentDraft });
    expect(historical.draft.sourceVersionId).toBe(v2.versionId);
    const reset = await post<ArticleDraft>('draft/reset', {
      id: currentDraft.id,
      revision: currentDraft.revision,
      sourceVersionId: published.versionId
    });
    expect(reset).toMatchObject({ sourceVersionId: published.versionId, baseVersionId: v2.versionId });
    await expectCode(
      'draft/reset',
      { id: currentDraft.id, revision: currentDraft.revision, sourceVersionId: v2.versionId },
      40902
    );
    expect((await submitAndPublish(reset, v2.versionId)).version).toBe(3);
  });

  it('草稿CAS阻止双标签页旧保存及旧删除', async () => {
    const draft = await prepare();
    const body = {
      id: draft.id,
      revision: draft.revision,
      title: draft.title,
      summary: draft.summary,
      categoryId: draft.categoryId,
      coverUrl: draft.coverUrl,
      bodyHtml: draft.bodyHtml
    };
    const saved = await post<ArticleDraft>('draft/save', { ...body, title: '新修订' });
    await expectCode('draft/save', { ...body, title: '旧页面' }, 40902);
    await expectCode('draft/hard-delete', { id: draft.id, revision: draft.revision }, 40902);
    expect(await get<ArticleDraft>('draft/detail', { id: draft.id })).toMatchObject({
      title: '新修订',
      revision: saved.revision
    });
  });

  it('普通管理员及根管理员均不能读取、更新、发布或删除他人草稿', async () => {
    const draft = await prepare();
    for (const user of ['bob', 'root']) {
      const response = await request(app.getHttpServer())
        .get('/api/article/draft/detail')
        .set('Authorization', `Bearer ${tokens[user]}`)
        .query({ id: draft.id });
      expect(response.body.code).toBe(40400);
      await expectCode(
        'draft/save',
        {
          id: draft.id,
          revision: draft.revision,
          title: '越权',
          summary: '',
          categoryId: draft.categoryId,
          coverUrl,
          bodyHtml: '<p>越权</p>'
        },
        40400,
        user
      );
      await expectCode('draft/reset', { id: draft.id, revision: draft.revision, sourceVersionId: '1' }, 40400, user);
      await expectCode('draft/hard-delete', { id: draft.id, revision: draft.revision }, 40400, user);
      await expectCode(
        'review/submit',
        { id: draft.id, revision: draft.revision, expectedCurrentVersionId: null },
        40400,
        user
      );
      const page = await get<{ items: ArticleDraft[] }>('draft/list', { title: draft.title }, user);
      expect(page.items).toHaveLength(0);
    }
  });

  it('删除本人草稿不影响正式文章和历史版本', async () => {
    const { published } = await publishPrepared();
    const draft = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    await post('draft/hard-delete', { id: draft.id, revision: draft.revision });
    expect(await get<ArticleSummary>('detail', { id: published.articleId })).toMatchObject({
      version: 1,
      isOnline: true
    });
    expect((await get<{ total: number }>('version/list', { articleId: published.articleId })).total).toBe(1);
  });

  it('分类被草稿或下架文章使用时不能删除', async () => {
    const draft = await prepare();
    await expectCode('category/soft-delete', { id: draft.categoryId }, 40900);
    const published = await submitAndPublish(draft, null);
    await post('status', { id: published.articleId, isOnline: false });
    await expectCode('category/soft-delete', { id: draft.categoryId }, 40900);
  });

  it('待审核版本引用的分类在审核期间不能删除', async () => {
    const primaryCategory = await category();
    const pendingCategory = await category();
    const draft = await prepare('alice', primaryCategory.id);
    const published = await submitAndPublish(draft, null);
    const opened = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const saved = await post<ArticleDraft>('draft/save', {
      id: opened.id,
      revision: opened.revision,
      title: opened.title,
      summary: opened.summary,
      categoryId: pendingCategory.id,
      coverUrl: opened.coverUrl,
      bodyHtml: opened.bodyHtml
    });
    await submitDraft(saved, published.versionId);
    await expectCode('category/soft-delete', { id: pendingCategory.id }, 40900);
  });

  it('历史分类不阻止删除，重新编辑历史版本需重新选择有效分类', async () => {
    const { draft, published } = await publishPrepared();
    const replacement = await category();
    const opened = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const saved = await post<ArticleDraft>('draft/save', {
      id: opened.id,
      revision: opened.revision,
      title: opened.title,
      summary: opened.summary,
      categoryId: replacement.id,
      coverUrl,
      bodyHtml: opened.bodyHtml
    });
    await submitAndPublish(saved, published.versionId);
    await post('category/soft-delete', { id: draft.categoryId });
    const historic = (
      await post<{ draft: ArticleDraft }>('draft/open', {
        articleId: published.articleId,
        sourceVersionId: published.versionId
      })
    ).draft;
    expect(historic.categoryId).toBeNull();
    await expectCode(
      'review/submit',
      { id: historic.id, revision: historic.revision, expectedCurrentVersionId: historic.baseVersionId },
      40001
    );
  });

  it('仅无引用分类可以软删除且名称随后可复用', async () => {
    const value = await category();
    await post('category/soft-delete', { id: value.id });
    const page = await get<{ items: CategoryRecord[] }>('category/list', { name: value.name });
    expect(page.items).toHaveLength(0);
    expect((await post<CategoryRecord>('category/create', { name: value.name, sortOrder: 0 })).id).not.toBe(value.id);
  });

  it('草稿保存清理XSS和外链图片，但保留图文排版', async () => {
    const draft = await prepare();
    const saved = await post<ArticleDraft>('draft/save', {
      id: draft.id,
      revision: draft.revision,
      title: draft.title,
      summary: '',
      categoryId: draft.categoryId,
      coverUrl,
      bodyHtml:
        '<h1>一级标题</h1><h2>标题</h2><p onclick="x()">正文</p><script>secret()</script><img src="https://evil.test/x.png"><img src="https://test.local/images/shared/body.png">'
    });
    expect(saved.bodyHtml).toContain('<h1>一级标题</h1>');
    expect(saved.bodyHtml).toContain('<h2>标题</h2>');
    expect(saved.bodyHtml).toContain('src="https://test.local/images/shared/body.png"');
    expect(saved.coverUrl).toBe(coverUrl);
    expect(saved.bodyHtml).not.toMatch(/onclick|script|secret|evil.test/);
    const page = await get<{ items: object[] }>('draft/list', { title: draft.title });
    expect(page.items[0]).not.toHaveProperty('bodyHtml');
    expect(page.items[0]).not.toHaveProperty('ownerId');
  });

  it('新草稿保存、重开和发布保留列表序号的粗体与斜体样式', async () => {
    const draft = await prepare();
    const list = '<ol><li class="ck-list-marker-bold ck-list-marker-italic"><strong><i>列表项</i></strong></li></ol>';
    const bodyHtml = `${list}<p>正文</p>`;
    const saved = await post<ArticleDraft>('draft/save', {
      id: draft.id,
      revision: draft.revision,
      title: draft.title,
      summary: draft.summary,
      categoryId: draft.categoryId,
      coverUrl: draft.coverUrl,
      bodyHtml: bodyHtml
        .replace('ck-list-marker-italic', 'ck-list-marker-italic unrelated')
        .replace('<p>', '<p class="ck-list-marker-bold">')
    });
    expect(saved.bodyHtml).toBe(bodyHtml);
    expect((await get<ArticleDraft>('draft/detail', { id: saved.id })).bodyHtml).toBe(bodyHtml);

    const published = await submitAndPublish(saved, null);
    const opened = await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId });
    expect(opened.draft.bodyHtml).toBe(bodyHtml);
  });

  it('允许超过旧100KiB默认容量的合法正文并稳定拒绝超限正文', async () => {
    const draft = await prepare();
    const body = {
      id: draft.id,
      revision: draft.revision,
      title: draft.title,
      summary: '',
      categoryId: draft.categoryId,
      coverUrl,
      bodyHtml: `<p>${'正文'.repeat(40000)}</p>`
    };
    const saved = await post<ArticleDraft>('draft/save', body);
    expect(saved.bodyHtml.length).toBeGreaterThan(100000 / 3);
    await expectCode(
      'draft/save',
      { ...body, revision: saved.revision, bodyHtml: 'a'.repeat(ARTICLE_BODY_LIMIT + 1) },
      40001
    );
    await expectCode(
      'draft/save',
      { ...body, revision: saved.revision, bodyHtml: 'a'.repeat(ARTICLE_BODY_LIMIT * 3) },
      40001
    );
  });

  it('提交审核和发布重试不新增版本，发布后下架状态不被幂等重试改回上架', async () => {
    const { published } = await publishPrepared();
    const next = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const submitted = await submitDraft(next, published.versionId);
    expect(await submitDraft(next, published.versionId)).toEqual(submitted);
    await publishReview(submitted.versionId, published.versionId);
    await post('status', { id: published.articleId, isOnline: false });
    const repeated = await request(app.getHttpServer())
      .post('/api/article/review/publish')
      .set('Authorization', `Bearer ${tokens.alice}`)
      .send({ versionId: submitted.versionId, expectedCurrentVersionId: published.versionId })
      .expect(200);
    expect(repeated.body.data).toMatchObject({
      versionId: submitted.versionId,
      version: 2,
      isOnline: false,
      status: 'published'
    });
    expect(await get<ArticleSummary>('detail', { id: published.articleId })).toMatchObject({
      version: 2,
      isOnline: false
    });
    await expectCode(
      'draft/save',
      {
        id: next.id,
        revision: next.revision,
        title: next.title,
        summary: next.summary,
        categoryId: next.categoryId,
        coverUrl: next.coverUrl,
        bodyHtml: '<p>晚到保存</p>'
      },
      40400
    );
  });

  it('文章图片上传不需要素材目录，校验实际格式及 30 MiB 上限', async () => {
    const upload = await request(app.getHttpServer())
      .post('/api/article/image/upload')
      .set('Authorization', `Bearer ${tokens.alice}`)
      .attach('file', png, { filename: 'cover.png', contentType: 'image/png' })
      .expect(200);
    expect(upload.body.code).toBe(0);
    expect(upload.body.data).toMatchObject({ width: 8, height: 8 });
    expect(upload.body.data.url).toMatch(/^https:\/\/test\.local\/images\/[^/]+$/);
    expect(upload.body.data).not.toHaveProperty('storageKey');
    const invalid = await request(app.getHttpServer())
      .post('/api/article/image/upload')
      .set('Authorization', `Bearer ${tokens.alice}`)
      .attach('file', Buffer.from('not an image'), { filename: 'fake.png', contentType: 'image/png' })
      .expect(200);
    expect(invalid.body.code).toBe(40001);
    const paddedImage = Buffer.alloc(IMAGE_UPLOAD_MAX_BYTES + 1);
    png.copy(paddedImage);
    for (const route of ['upload', 'upload-cover']) {
      const accepted = await request(app.getHttpServer())
        .post(`/api/article/image/${route}`)
        .set('Authorization', `Bearer ${tokens.alice}`)
        .attach('file', paddedImage.subarray(0, IMAGE_UPLOAD_MAX_BYTES), {
          filename: 'exact.png',
          contentType: 'image/png'
        })
        .expect(200);
      expect(accepted.body.code).toBe(0);
      const large = await request(app.getHttpServer())
        .post(`/api/article/image/${route}`)
        .set('Authorization', `Bearer ${tokens.alice}`)
        .attach('file', paddedImage, { filename: 'large.png', contentType: 'image/png' })
        .expect(200);
      expect(large.body).toMatchObject({ code: 40001, data: null });
    }
  });

  it('正文接收 GIF，封面上传及封面字段拒绝引用 GIF', async () => {
    const gif = await sharp(png).gif().toBuffer();
    const sendGif = (route: string, contentType = 'image/gif') =>
      request(app.getHttpServer())
        .post(`/api/article/image/${route}`)
        .set('Authorization', `Bearer ${tokens.alice}`)
        .attach('file', gif, { filename: 'renamed.png', contentType })
        .expect(200);
    const body = await sendGif('upload');
    expect(body.body).toMatchObject({ code: 0, data: { url: expect.stringMatching(/\.gif$/) } });
    for (const contentType of ['image/gif', 'image/png']) {
      const cover = await sendGif('upload-cover', contentType);
      expect(cover.body).toMatchObject({ code: 40001, data: null });
    }
    const draft = await post<ArticleDraft>('draft/create', {});
    const saved = await post<ArticleDraft>('draft/save', {
      id: draft.id,
      revision: draft.revision,
      title: 'GIF 正文',
      summary: '',
      categoryId: null,
      coverUrl: null,
      bodyHtml: `<p>正文</p><figure class="image"><img src="${body.body.data.url}"></figure>`
    });
    expect(saved.bodyHtml).toContain(body.body.data.url);
    for (const gifUrl of [body.body.data.url, 'https://test.local/images/gif-cover%2EGIF']) {
      const rejected = await request(app.getHttpServer())
        .post('/api/article/draft/save')
        .set('Authorization', `Bearer ${tokens.alice}`)
        .send({
          id: draft.id,
          revision: saved.revision,
          title: saved.title,
          summary: saved.summary,
          categoryId: saved.categoryId,
          coverUrl: gifUrl,
          bodyHtml: saved.bodyHtml
        })
        .expect(200);
      expect(rejected.body).toMatchObject({ code: 40001, message: '封面不支持 GIF 图片', data: null });
    }
  });

  it('分类排序缺省和0有效，显式null必须拒绝且不覆盖原值', async () => {
    const created = await post<CategoryRecord>('category/create', { name: `缺省排序-${randomUUID()}` });
    expect(created.sortOrder).toBe(0);
    const changed = await post<CategoryRecord>('category/update', { id: created.id, sortOrder: 9 });
    expect(changed).toMatchObject({ name: created.name, sortOrder: 9 });
    const omitted = await post<CategoryRecord>('category/update', { id: created.id });
    expect(omitted.sortOrder).toBe(9);
    await expectCode('category/create', { name: `非法排序-${randomUUID()}`, sortOrder: null }, 40001);
    await expectCode('category/update', { id: created.id, sortOrder: null }, 40001);
    await expectCode('category/update', { id: created.id, name: null }, 40001);
    const zero = await post<CategoryRecord>('category/update', { id: created.id, sortOrder: 0 });
    expect(zero).toMatchObject({ name: created.name, sortOrder: 0 });
  });

  it('角色权限与输入DTO不允许越界字段和错误类型', async () => {
    await expectCode('draft/create', {}, 40300, 'reader');
    await expectCode('draft/create', { ownerId: '1' }, 40001);
    await expectCode('category/create', { name: '  ', sortOrder: 0 }, 40001);
    await expectCode('category/create', { name: '分类', sortOrder: '1' }, 40001);
    const denied = await request(app.getHttpServer())
      .get('/api/article/category/list')
      .set('Authorization', `Bearer ${tokens.reader}`);
    expect(denied.body.code).toBe(40300);
    expect((await get<{ items: object[] }>('category-options', { pageSize: 100 }, 'reader')).items).toBeInstanceOf(
      Array
    );
    const invalid = await request(app.getHttpServer())
      .get('/api/article/list')
      .set('Authorization', `Bearer ${tokens.alice}`)
      .query({ isOnline: 'no', pageSize: 101 });
    expect(invalid.body.code).toBe(40001);
  });

  it('缺少发布必填项时保留草稿，不产生正式文章', async () => {
    const draft = await post<ArticleDraft>('draft/create', {});
    await expectCode(
      'review/submit',
      { id: draft.id, revision: draft.revision, expectedCurrentVersionId: null },
      40001
    );
    expect((await get<ArticleDraft>('draft/detail', { id: draft.id })).id).toBe(draft.id);
  });

  it('重复点击新增复用同一份空白草稿，填写内容后可再建', async () => {
    const first = await post<ArticleDraft>('draft/create', {});
    const second = await post<ArticleDraft>('draft/create', {});
    expect(second.id).toBe(first.id);
    expect(second).toMatchObject({ title: '', articleId: null, revision: first.revision });
    expect(second).not.toHaveProperty('contentSha1');
    const filled = await post<ArticleDraft>('draft/save', {
      id: first.id,
      revision: first.revision,
      title: '开始编辑',
      summary: '',
      categoryId: null,
      coverUrl: null,
      bodyHtml: ''
    });
    expect(filled.revision).toBe(first.revision + 1);
    const third = await post<ArticleDraft>('draft/create', {});
    expect(third.id).not.toBe(filled.id);
    expect(third).toMatchObject({ title: '', revision: 1 });
  });

  it('重复保存不递增修订，重开保留编辑，显式重置才恢复同一来源', async () => {
    const { published, draft: original } = await publishPrepared();
    const target = { articleId: published.articleId, sourceVersionId: published.versionId };
    const opened = await post<{ draft: ArticleDraft }>('draft/open', { articleId: target.articleId });
    expect(Object.keys(opened)).toEqual(['draft']);
    const { id, revision, title, summary, categoryId, coverUrl, bodyHtml } = opened.draft;
    expect(opened.draft).toMatchObject({ ...target, title: original.title, bodyHtml: original.bodyHtml });
    const body = { id, revision, title, summary, categoryId, coverUrl, bodyHtml };
    expect(await post<ArticleDraft>('draft/save', body)).toMatchObject({ revision });
    const changes = { title: `${title}改`, bodyHtml: '<p>编辑正文</p>' };
    const edited = await post<ArticleDraft>('draft/save', { ...body, ...changes });
    expect(edited).toMatchObject({ ...changes, revision: revision + 1 });
    expect(await post<{ draft: ArticleDraft }>('draft/open', target)).toEqual({ draft: edited });
    const reset = await post<ArticleDraft>('draft/reset', {
      id,
      revision: edited.revision,
      sourceVersionId: target.sourceVersionId
    });
    expect(reset).toMatchObject({ id, ...target, title, bodyHtml, revision: edited.revision + 1 });
    expect(await get<ArticleDraft>('draft/detail', { id })).toEqual(reset);
  });

  it('不传版本 ID 时读取当前发布正文且不暴露内部字段', async () => {
    const { published } = await publishPrepared();
    const content = await get<Content>('content', { id: published.articleId });
    expect(content).toMatchObject({
      articleId: published.articleId,
      versionId: published.versionId,
      version: 1,
      bodyHtml: '<p>完整的文章正文</p>',
      coverUrl,
      isOnline: true,
      onlineChangedByName: 'article-alice'
    });
    expect(content.categoryName).not.toBe('分类已删除');
    expect(content).not.toHaveProperty('publishedFromDraftId');
    expect(content).not.toHaveProperty('submittedFromDraftId');
  });

  it('只读管理员可读取下架文章的历史快照，不传版本 ID 仍读取当前正文', async () => {
    const { draft, published } = await publishPrepared();
    const currentDraft = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    const saved = await post<ArticleDraft>('draft/save', {
      id: currentDraft.id,
      revision: currentDraft.revision,
      title: '更新后的标题',
      summary: currentDraft.summary,
      categoryId: currentDraft.categoryId,
      coverUrl,
      bodyHtml: '<p>更新后的正文</p>'
    });
    const current = await submitAndPublish(saved, published.versionId);
    await post('status', { id: published.articleId, isOnline: false }, 'bob');

    const query = { id: published.articleId, versionId: published.versionId };
    expect(await get<Content>('content', query, 'reader')).toMatchObject({
      ...published,
      title: draft.title,
      bodyHtml: draft.bodyHtml,
      isOnline: false,
      onlineChangedByName: 'article-bob'
    });
    expect(await get<Content>('content', { id: query.id }, 'reader')).toMatchObject({
      ...current,
      title: saved.title,
      bodyHtml: saved.bodyHtml,
      isOnline: false
    });
    const read = () => request(app.getHttpServer()).get('/api/article/content').query(query).expect(200);
    const denied = await read().set('Authorization', `Bearer ${tokens.outsider}`);
    const anonymous = await read();
    expect(denied.body).toMatchObject({ code: 40300, data: null });
    expect(anonymous.body).toMatchObject({ code: 40100, data: null });
  });

  it('版本 ID 格式无效时返回参数错误，版本不存在或不属于文章时返回相同的业务 404', async () => {
    const { published } = await publishPrepared();
    const { published: other } = await publishPrepared('bob');
    const read = (versionId: string | string[], id = published.articleId) =>
      request(app.getHttpServer())
        .get('/api/article/content')
        .set('Authorization', `Bearer ${tokens.reader}`)
        .query({ id, versionId })
        .expect(200);

    for (const versionId of ['', 'abc', '0', '-1', '1.5', '01', '100000000000000000000', ['1', '2']]) {
      const invalid = await read(versionId);
      expect(invalid.body).toMatchObject({ code: 40001, data: null });
    }
    const invalidArticle = await read(published.versionId, 'abc');
    expect(invalidArticle.body).toMatchObject({ code: 40001, data: null });
    const missingArticle = await read(published.versionId, '999999');
    expect(missingArticle.body).toMatchObject({ code: 40400, message: '文章不存在', data: null });
    for (const versionId of ['9007199254740993', other.versionId]) {
      const missing = await read(versionId);
      expect(missing.body).toMatchObject({ code: 40400, message: '文章版本不存在', data: null });
    }
  });

  it('已存在空白草稿时清空另一篇草稿返回冲突，不产生服务端错误', async () => {
    const filled = await prepare();
    const blank = await post<ArticleDraft>('draft/create', {});
    expect(blank.id).not.toBe(filled.id);

    const response = await request(app.getHttpServer())
      .post('/api/article/draft/save')
      .set('Authorization', `Bearer ${tokens.alice}`)
      .send({
        id: filled.id,
        revision: filled.revision,
        title: '',
        summary: '',
        categoryId: null,
        coverUrl: null,
        bodyHtml: ''
      });

    expect(response.body).toMatchObject({ code: 40900, data: null });
    expect(await get<ArticleDraft>('draft/detail', { id: filled.id })).toMatchObject({ title: filled.title });
  });

  it('上下架记录操作人，再次发布覆盖为发布人', async () => {
    const { published } = await publishPrepared();
    expect(await get<ArticleSummary>('detail', { id: published.articleId })).toMatchObject({
      onlineChangedByName: 'article-alice'
    });
    const offline = await post<ArticleSummary>('status', { id: published.articleId, isOnline: false }, 'bob');
    expect(offline).toMatchObject({ isOnline: false, version: 1, onlineChangedByName: 'article-bob' });
    expect(new Date(offline.onlineChangedAt).getTime()).toBeGreaterThanOrEqual(new Date(offline.publishedAt).getTime());
    const list = await get<{ items: ArticleSummary[] }>('list', { pageSize: 100 });
    expect(list.items.find(item => item.id === published.articleId)).toMatchObject({
      onlineChangedByName: 'article-bob'
    });
    const next = (await post<{ draft: ArticleDraft }>('draft/open', { articleId: published.articleId })).draft;
    await submitAndPublish(next, published.versionId);
    expect(await get<ArticleSummary>('detail', { id: published.articleId })).toMatchObject({
      isOnline: true,
      version: 2,
      onlineChangedByName: 'article-alice'
    });
  });
});
