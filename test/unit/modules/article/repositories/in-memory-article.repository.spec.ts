import { describe, expect, it } from 'vitest';
import { PageQueryDto } from '#/common/dto/index.js';
import { DomainConflictError } from '#/common/errors/index.js';
import { InMemoryArticleRepository } from '#/modules/article/repositories/in-memory-article.repository.js';
import type {
  ArticleCreateInput,
  ArticleDraftCreateInput,
  ArticleVersionCreateInput
} from '#/modules/article/types/article.types.js';
import { MemoryTransactionContext } from '#/shared/transactions/index.js';

const clock = '2026-12-04T10:00:00.000Z';
const author = { createdBy: '11', createdByName: '创建者' };
const publisher = { publishedBy: '11', publishedByName: '发布者' };
const onlineChange = { onlineChangedBy: '12', onlineChangedByName: '操作员', onlineChangedAt: new Date(clock) };

function articleInput(categoryId = '31'): ArticleCreateInput {
  return {
    ...author,
    ...publisher,
    categoryId,
    coverUrl: '/images/cover.jpg',
    currentVersionId: null,
    title: '现行文章',
    version: 0,
    isOnline: false,
    publishedAt: new Date(clock),
    ...onlineChange
  };
}

function draftInput(categoryId: string | null = '31'): ArticleDraftCreateInput {
  return {
    articleId: null,
    ownerId: '11',
    sourceVersionId: null,
    baseVersionId: null,
    revision: 1,
    title: '草稿%_展览',
    summary: '摘要',
    categoryId,
    coverUrl: null,
    bodyHtml: '<p>正文</p>',
    contentSha1: '0123456789abcdef0123456789abcdef01234567'
  };
}

const blankContent = {
  title: '',
  summary: '',
  categoryId: null,
  coverUrl: null,
  bodyHtml: '',
  contentSha1: '0'.repeat(40)
};

function blankDraftInput(ownerId = '11'): ArticleDraftCreateInput {
  return { ...blankContent, articleId: null, ownerId, sourceVersionId: null, baseVersionId: null, revision: 1 };
}

function versionInput(articleId: string, categoryId: string, draftId: string): ArticleVersionCreateInput {
  return {
    ...publisher,
    articleId,
    categoryId,
    version: 1,
    title: '发布版本',
    summary: '摘要',
    coverUrl: 'https://example.test/cover.jpg',
    bodyHtml: '<p>版本正文</p>',
    status: 'published',
    baseVersionId: null,
    sourceVersionId: null,
    submittedFromDraftId: draftId,
    submittedBy: '11',
    submittedByName: '发布者',
    submittedAt: new Date(clock),
    publishedAt: new Date(clock),
    rejectedBy: null,
    rejectedByName: null,
    rejectedAt: null,
    rejectReason: null
  };
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('文章内存仓储', () => {
  it('失败时回滚整个事务，包括文章、版本及被删除的草稿', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const draft = await repository.createDraft(draftInput());
    const input = articleInput();
    const aborted = new Error('发布中止');
    await expect(
      repository.run(async store => {
        const article = await store.createArticle(input);
        const version = await store.createVersion(versionInput(article.id, '31', draft.id));
        await store.updateArticle(article.id, { currentVersionId: version.id, version: 1 });
        await store.hardDeleteDraft(draft.id);
        expect(await repository.findArticle(article.id)).toMatchObject({ currentVersionId: version.id });
        throw aborted;
      })
    ).rejects.toBe(aborted);
    expect(await repository.findVersionByDraft(draft.id, draft.ownerId)).toBeNull();
    expect(await repository.findDraft(draft.id, draft.ownerId)).toEqual(draft);
    expect(input.currentVersionId).toBeNull();
    expect((await repository.listArticles(new PageQueryDto())).total).toBe(0);
    await expect(repository.run(store => store.createArticle(input))).resolves.toMatchObject({ id: '1' });
  });

  it('共享上下文的同领域实例读取同一快照，事务外只看已提交数据', async () => {
    const context = new MemoryTransactionContext();
    const repository = new InMemoryArticleRepository(context);
    const observer = new InMemoryArticleRepository(context);
    const paused = deferred();
    const resume = deferred();
    const writer = repository.run(async store => {
      const article = await store.createArticle(articleInput());
      expect(await observer.findArticle(article.id)).toEqual(article);
      paused.resolve();
      await resume.promise;
      return article;
    });
    try {
      await paused.promise;
      expect(await observer.findArticle('1')).toBeNull();
    } finally {
      resume.resolve();
    }
    const article = await writer;
    expect(await observer.findArticle(article.id)).toEqual(article);
    expect(await new InMemoryArticleRepository(new MemoryTransactionContext()).findArticle(article.id)).toBeNull();
  });

  it('不会丢失事务期间排队的独立写入，嵌套事务复用当前快照', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const paused = deferred();
    const resume = deferred();
    const inside = repository.run(async store => {
      await store.createDraft(draftInput());
      await repository.run(nested => nested.createDraft(draftInput(null)));
      paused.resolve();
      await resume.promise;
    });
    await paused.promise;
    const outside = repository.createDraft({ ...draftInput(), title: '单独写入' });
    resume.resolve();
    await Promise.all([inside, outside]);
    const result = await repository.listDrafts('11', new PageQueryDto());
    expect(result.total).toBe(3);
    expect(result.items).toEqual(expect.arrayContaining([expect.objectContaining({ title: '单独写入' })]));
  });

  it('只返回已发布文章及分类 ID，历史版本独立保留发布时分类快照', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const input = articleInput();
    const article = await repository.createArticle(input);
    await repository.createArticle(input);
    input.publishedAt?.setUTCFullYear(1970);
    const version = await repository.createVersion(versionInput(article.id, '32', '71'));
    await repository.updateArticle(article.id, { currentVersionId: version.id, version: 1 });
    const result = await repository.listArticles(
      Object.assign(new PageQueryDto(), {
        categoryId: '31',
        title: '现行',
        createdByName: '创建',
        publishedByName: '发布',
        isOnline: false,
        publishedFrom: clock,
        publishedTo: clock
      })
    );
    expect(result).toMatchObject({ total: 1, items: [{ id: article.id, isOnline: false, categoryId: '31' }] });
    expect(result.items.find(item => item.id === article.id)).not.toHaveProperty('categoryName');
    expect(await repository.hasCategoryReferences('31')).toBe(true);
    expect(await repository.hasCategoryReferences('32')).toBe(false);
    expect(await repository.findVersionByDraft('71', '11')).toEqual(version);
    expect(await repository.findVersionByDraft('71', '12')).toBeNull();
    expect(await repository.findVersion('999', version.id)).toBeNull();
    const versions = await repository.listVersions(article.id, new PageQueryDto());
    expect(versions).toMatchObject({ total: 1, items: [{ id: version.id, title: '发布版本' }] });
    expect(versions.items.find(item => item.id === version.id)).not.toHaveProperty('bodyHtml');
    expect(await repository.findVersion(article.id, version.id)).toMatchObject({
      articleId: article.id,
      version: 1,
      status: 'published'
    });
    await expect(repository.createVersion(versionInput(article.id, '31', '72'))).rejects.toThrow(DomainConflictError);
    await expect(repository.createVersion({ ...versionInput(article.id, '31', '71'), version: 2 })).rejects.toThrow(
      DomainConflictError
    );
  });

  it('an article shell without a current version does not occupy its category', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const article = await repository.createArticle(articleInput());

    expect(await repository.hasCategoryReferences('31')).toBe(false);

    const pending = await repository.createVersion({
      ...versionInput(article.id, '31', '71'),
      status: 'pending'
    });
    expect(await repository.hasCategoryReferences('31')).toBe(true);

    await repository.updateVersion(pending.id, { status: 'rejected' });
    expect(await repository.hasCategoryReferences('31')).toBe(false);

    await repository.updateArticle(article.id, { currentVersionId: pending.id, version: 1 });
    expect(await repository.hasCategoryReferences('31')).toBe(true);
  });

  it('待审核列表只返回待审核版本，按提交时间倒序并支持筛选分页', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const first = await repository.createVersion({
      ...versionInput('1', '31', '71'),
      status: 'pending',
      title: '待审核一',
      submittedByName: '运营',
      submittedAt: new Date(clock)
    });
    const second = await repository.createVersion({
      ...versionInput('2', '31', '72'),
      status: 'pending',
      title: '待审核二',
      submittedByName: '运营',
      submittedAt: new Date('2026-12-05T10:00:00.000Z')
    });
    await repository.createVersion({
      ...versionInput('3', '31', '73'),
      status: 'rejected',
      title: '待审核三',
      submittedByName: '运营',
      submittedAt: new Date('2026-12-06T10:00:00.000Z')
    });
    await repository.createVersion({
      ...versionInput('4', '32', '74'),
      status: 'pending',
      title: '其他分类',
      submittedByName: '运营',
      submittedAt: new Date('2026-12-06T10:00:00.000Z')
    });

    const result = await repository.listReviewVersions(
      Object.assign(new PageQueryDto(), {
        title: '待审核',
        categoryId: '31',
        submittedByName: '运营',
        submittedFrom: '2026-12-04T00:00:00.000Z',
        submittedTo: '2026-12-05T23:59:59.999Z',
        page: 1,
        pageSize: 1
      })
    );

    expect(result).toMatchObject({ total: 2, page: 1, pageSize: 1, totalPages: 2, hasNextPage: true });
    expect(result.items).toEqual([expect.objectContaining({ id: second.id, version: 1, status: 'pending' })]);
    expect(result.items[0]).not.toHaveProperty('bodyHtml');
    expect(first.submittedFromDraftId).toBe('71');
  });

  it('关联草稿按文章和本人唯一，多个新草稿仍可并存且列表不暴露内容', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const draft = await repository.createDraft(draftInput());
    await repository.createDraft(draftInput(null));
    const linked = await repository.createDraft({ ...draftInput(null), articleId: '9' });
    const other = await repository.createDraft({ ...draftInput(), articleId: '9', ownerId: '12' });
    await expect(repository.createDraft({ ...draftInput(null), articleId: '9' })).rejects.toThrow(
      new DomainConflictError('文章草稿')
    );
    expect(await repository.findArticleDraft('9', draft.ownerId)).toEqual(linked);
    expect(await repository.findArticleDraft('9', other.ownerId)).toEqual(other);
    expect(await repository.findDraft(draft.id, other.ownerId)).toBeNull();
    expect(await repository.hasCategoryReferences('31')).toBe(true);
    const drafts = await repository.listDrafts(
      draft.ownerId,
      Object.assign(new PageQueryDto(), { title: '%_', categoryId: '31' })
    );
    expect(drafts).toMatchObject({ total: 1, items: [{ id: draft.id, categoryId: '31' }] });
    const row = drafts.items.find(item => item.id === draft.id);
    for (const field of ['ownerId', 'bodyHtml', 'summary', 'coverUrl', 'categoryName', 'contentSha1'])
      expect(row).not.toHaveProperty(field);
    const { articleId: _articleId, ownerId: _ownerId, ...content } = draftInput(null);
    const update = { ...content, revision: 2, title: '保存后的草稿', sourceVersionId: '21', baseVersionId: '22' };
    await repository.updateDraft(draft.id, update);
    expect(await repository.findDraft(draft.id, draft.ownerId)).toMatchObject(update);
    await repository.hardDeleteDraft(draft.id);
    await repository.updateDraft(draft.id, update);
    expect(await repository.findDraft(draft.id, draft.ownerId)).toBeNull();
  });

  it('同一编辑者只保留一条空白新草稿，填写内容后可再次新建', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const first = await repository.createDraft(blankDraftInput());
    await expect(repository.createDraft(blankDraftInput())).rejects.toThrow(new DomainConflictError('文章草稿'));
    expect(await repository.findBlankNewDraft('11')).toEqual(first);
    expect(await repository.findBlankNewDraft('12')).toBeNull();
    await repository.updateDraft(first.id, {
      ...blankContent,
      title: '开始编辑',
      sourceVersionId: null,
      baseVersionId: null,
      revision: 2
    });
    expect(await repository.findBlankNewDraft('11')).toBeNull();
    const second = await repository.createDraft(blankDraftInput());
    expect(second.id).not.toBe(first.id);
    expect((await repository.createDraft(blankDraftInput('12'))).ownerId).toBe('12');
    expect((await repository.listDrafts('11', new PageQueryDto())).total).toBe(2);
  });

  it('已存在空白新草稿时，把另一篇草稿清空转换为领域冲突而不是写入', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const filled = await repository.createDraft(draftInput());
    const blank = await repository.createDraft(blankDraftInput());

    await expect(
      repository.updateDraft(filled.id, {
        ...blankContent,
        sourceVersionId: null,
        baseVersionId: null,
        revision: 2
      })
    ).rejects.toThrow(new DomainConflictError('空白草稿'));

    expect(await repository.findDraft(filled.id, '11')).toMatchObject({ title: '草稿%_展览', revision: 1 });
    expect(await repository.findBlankNewDraft('11')).toEqual(blank);
    await expect(
      repository.updateDraft(blank.id, { ...blankContent, sourceVersionId: null, baseVersionId: null, revision: 2 })
    ).resolves.toBeUndefined();
  });

  it('修改输入、读取结果和分页中的时间不会污染已提交记录', async () => {
    const repository = new InMemoryArticleRepository(new MemoryTransactionContext());
    const input = articleInput();
    const article = await repository.createArticle(input);
    await repository.updateArticle(article.id, { currentVersionId: '81', version: 1 });
    article.createdAt.setUTCFullYear(1970);
    input.publishedAt?.setUTCFullYear(1970);
    const update = { publishedAt: new Date(clock), isOnline: false };
    await repository.updateArticle(article.id, update);
    update.publishedAt.setUTCFullYear(1970);
    const page = await repository.listArticles(new PageQueryDto());
    const row = page.items.find(item => item.id === article.id);
    if (!row) throw new Error('缺少文章');
    row.publishedAt?.setUTCFullYear(1970);
    expect(await repository.findArticle(article.id)).toMatchObject({ publishedAt: new Date(clock), isOnline: false });
    const draft = await repository.createDraft(draftInput());
    const draftPage = await repository.listDrafts('11', new PageQueryDto());
    const metadata = draftPage.items.find(item => item.id === draft.id);
    if (!metadata) throw new Error('缺少草稿');
    metadata.createdAt.setUTCFullYear(1970);
    expect(await repository.findDraft(draft.id, '11')).toEqual(draft);
  });

  it('并发写入不会突破草稿和版本唯一约束', async () => {
    const context = new MemoryTransactionContext();
    const first = new InMemoryArticleRepository(context);
    const second = new InMemoryArticleRepository(context);
    const writes = await Promise.allSettled([
      first.createDraft({ ...draftInput(), articleId: '9' }),
      second.createDraft({ ...draftInput(), articleId: '9' })
    ]);
    expect(writes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(writes).toContainEqual({ status: 'rejected', reason: new DomainConflictError('文章草稿') });
    const blanks = await Promise.allSettled([
      first.createDraft(blankDraftInput('13')),
      second.createDraft(blankDraftInput('13'))
    ]);
    expect(blanks.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(blanks).toContainEqual({ status: 'rejected', reason: new DomainConflictError('文章草稿') });
    const versions = await Promise.allSettled([
      first.createVersion(versionInput('9', '31', '17')),
      second.createVersion(versionInput('9', '31', '17'))
    ]);
    expect(versions.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(versions).toContainEqual({ status: 'rejected', reason: new DomainConflictError('文章版本') });
  });
});
