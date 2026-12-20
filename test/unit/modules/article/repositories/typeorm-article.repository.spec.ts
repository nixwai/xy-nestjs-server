import { Test } from '@nestjs/testing';
import { DataSource, QueryFailedError, QueryResult } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { describe, expect, it, vi } from 'vitest';
import { PageQueryDto } from '#/common/dto/index.js';
import { DomainConflictError } from '#/common/errors/index.js';
import { CreateArticleTables1794007000000 } from '#/database/migrations/1794007000000-CreateArticleTables.js';
import { ArticleDraftEntity } from '#/modules/article/entities/article-draft.entity.js';
import { ArticleEntity } from '#/modules/article/entities/article.entity.js';
import { ArticleVersionEntity } from '#/modules/article/entities/article-version.entity.js';
import { ARTICLE_STORE, ARTICLE_TRANSACTION_RUNNER } from '#/modules/article/repositories/article-repository.port.js';
import type { ArticleStore, ArticleTransactionRunner } from '#/modules/article/repositories/article-repository.port.js';
import { TypeOrmArticleRepository } from '#/modules/article/repositories/typeorm-article.repository.js';
import { TypeOrmArticleTransactionRunner } from '#/modules/article/repositories/typeorm-article-transaction-runner.js';
import { PersistenceModule } from '#/shared/persistence.module.js';
import { TypeOrmTransactionContext } from '#/shared/transactions/index.js';

function articleInput() {
  return {
    title: '装配验证',
    categoryId: '31',
    coverUrl: '/images/cover.jpg',
    currentVersionId: null,
    version: 0,
    isOnline: false,
    createdBy: '11',
    createdByName: '创建者',
    publishedBy: '11',
    publishedByName: '发布者',
    publishedAt: new Date(),
    onlineChangedBy: '11',
    onlineChangedByName: '发布者',
    onlineChangedAt: new Date()
  };
}

const entities = [ArticleEntity, ArticleVersionEntity, ArticleDraftEntity];

class OfflineMysqlDataSource extends DataSource {
  async loadMetadata(): Promise<void> {
    await this.buildMetadatas();
  }
}

async function offlineMysql() {
  const source = new OfflineMysqlDataSource({
    type: 'mysql',
    database: 'unit_test',
    namingStrategy: new SnakeNamingStrategy(),
    entities
  });
  await source.loadMetadata();
  const runner = source.createQueryRunner();
  const query = vi.spyOn(runner, 'query').mockImplementation(async (sql: string) => {
    const result = new QueryResult();
    result.records = / AS `?cnt`?/i.test(sql) ? [{ cnt: '0' }] : [];
    return result;
  });
  vi.spyOn(source, 'createQueryRunner').mockReturnValue(runner);
  const context = new TypeOrmTransactionContext(source);
  const store = new TypeOrmArticleRepository(context);
  return { source, runner, query, store, context };
}

describe('文章 TypeORM 持久化契约（离线）', () => {
  it('以一条限定上架状态的原子更新累加阅读量', async () => {
    const { store, query } = await offlineMysql();
    const updated = new QueryResult();
    updated.affected = 1;
    const unavailable = new QueryResult();
    unavailable.affected = 0;
    query.mockResolvedValueOnce(updated).mockResolvedValueOnce(unavailable);

    expect(await store.incrementReadCount('31')).toBe(true);
    expect(await store.incrementReadCount('42')).toBe(false);
    const sql = /^UPDATE `article` SET `read_count` = `read_count` \+ 1 WHERE .*`id` = \?.*`is_online` = \?/;
    expect(query.mock.calls.map(([statement, params]) => [statement, params])).toEqual([
      [expect.stringMatching(sql), ['31', true]],
      [expect.stringMatching(sql), ['42', true]]
    ]);
  });

  it('MySQL 驱动水合布尔列，并用可空约束及命名索引保护写入', async () => {
    const { source } = await offlineMysql();
    const [articles, versions, drafts] = entities.map(entity => source.getMetadata(entity));
    const online = articles.findColumnWithPropertyName('isOnline');
    if (!online) throw new Error('缺少上下线列');
    expect(online).toMatchObject({ type: 'boolean', unsigned: true, default: 0 });
    expect(source.driver.prepareHydratedValue(1, online)).toBe(true);
    expect(source.driver.prepareHydratedValue(0, online)).toBe(false);
    expect(articles.findColumnWithPropertyName('currentVersionId')?.isNullable).toBe(true);
    expect(articles.findColumnWithPropertyName('readCount')).toMatchObject({
      databaseName: 'read_count',
      type: 'int',
      unsigned: true,
      isNullable: false,
      default: 0
    });
    expect(articles.findColumnWithPropertyName('coverUrl')).toMatchObject({
      databaseName: 'cover_url',
      type: 'text',
      isNullable: false
    });
    expect(drafts.findColumnWithPropertyName('articleId')?.isNullable).toBe(true);
    expect(drafts.findColumnWithPropertyName('contentSha1')).toMatchObject({
      type: 'char',
      length: '40',
      isNullable: false
    });
    expect(drafts.findColumnWithPropertyName('blankMarker')).toMatchObject({
      generatedType: 'STORED',
      isNullable: true,
      isInsert: false,
      isUpdate: false,
      isSelect: false
    });
    expect(drafts.findColumnWithPropertyName('blankMarker')?.asExpression).toContain('`cover_url` IS NULL,1,NULL');
    for (const property of [
      'publishedBy',
      'publishedByName',
      'publishedAt',
      'onlineChangedBy',
      'onlineChangedByName',
      'onlineChangedAt'
    ])
      expect(articles.findColumnWithPropertyName(property)).toMatchObject({ isNullable: true });
    expect(articles.findColumnWithPropertyName('onlineChangedAt')).toMatchObject({
      type: 'datetime',
      precision: 3
    });
    const uniqueFields = (indices: typeof drafts.indices) =>
      indices.filter(index => index.isUnique).map(index => index.columns.map(column => column.propertyName));
    expect(uniqueFields(drafts.indices)).toEqual(
      expect.arrayContaining([
        ['ownerId', 'articleId'],
        ['ownerId', 'blankMarker']
      ])
    );
    expect(versions.findColumnWithPropertyName('categoryName')).toBeUndefined();
    expect(versions.findColumnWithPropertyName('pendingMarker')).toMatchObject({
      generatedType: 'STORED',
      isNullable: true,
      isInsert: false,
      isUpdate: false,
      isSelect: false
    });
    expect(versions.findColumnWithPropertyName('pendingMarker')?.asExpression).toBe("IF(`status`='pending',1,NULL)");
    expect(uniqueFields(versions.indices)).toEqual(
      expect.arrayContaining([['articleId', 'version'], ['submittedFromDraftId'], ['articleId', 'pendingMarker']])
    );
    for (const entity of [articles, versions, drafts]) {
      expect(entity.foreignKeys).toHaveLength(0);
      expect(entity.primaryColumns).toMatchObject([
        { generationStrategy: 'increment', type: 'bigint', unsigned: true }
      ]);
    }
  });

  it('迁移仅新增四张业务表，记录生成列表达式并可逆清理', async () => {
    const { source, runner, query } = await offlineMysql();
    const migration = new CreateArticleTables1794007000000();
    await migration.up(runner);
    const ddl = query.mock.calls.map(([sql]) => sql).filter(sql => sql.startsWith('CREATE TABLE'));
    expect(ddl).toHaveLength(4);
    const articleDdl = ddl.find(sql => sql.startsWith('CREATE TABLE `article`'));
    expect(articleDdl).toContain('`cover_url` text NOT NULL');
    expect(articleDdl).toContain("`read_count` int UNSIGNED NOT NULL DEFAULT '0'");
    expect(ddl.join('\n')).not.toMatch(/\bFOREIGN KEY\b/i);
    expect(ddl.join('\n')).toMatch(
      /`active_marker` int GENERATED ALWAYS AS \(IF\(`deleted_at` IS NULL,1,NULL\)\) STORED/
    );
    expect(ddl.join('\n')).toMatch(/UNIQUE INDEX `\w+` \(`owner_id`, `article_id`\)/);
    expect(ddl.join('\n')).toMatch(/UNIQUE INDEX `uk_article_draft_owner_blank` \(`owner_id`, `blank_marker`\)/);
    expect(ddl.join('\n')).toMatch(/`content_sha1` char\(40\) NOT NULL/);
    expect(ddl.join('\n')).toMatch(/`online_changed_by` bigint UNSIGNED NULL/);
    expect(ddl.join('\n')).toMatch(/`online_changed_by_name` varchar\(64\) NULL/);
    expect(ddl.join('\n')).toMatch(/`online_changed_at` datetime\(3\) NULL/);
    expect(ddl.join('\n')).not.toContain('`category_name`');
    expect(ddl.join('\n')).toContain('`status` varchar(16) NOT NULL');
    expect(ddl.join('\n')).toMatch(
      /UNIQUE INDEX `uk_article_version_article_pending` \(`article_id`, `pending_marker`\)/
    );
    const blankExpression = source.getMetadata(ArticleDraftEntity).findColumnWithPropertyName('blankMarker')
      ?.asExpression as string;
    const pendingExpression = source.getMetadata(ArticleVersionEntity).findColumnWithPropertyName('pendingMarker')
      ?.asExpression as string;
    expect(ddl.join('\n')).toContain(`\`blank_marker\` int GENERATED ALWAYS AS (${blankExpression}) STORED`);
    expect(ddl.join('\n')).toContain(`\`pending_marker\` int GENERATED ALWAYS AS (${pendingExpression}) STORED`);
    const inserts = query.mock.calls.filter(([sql]) => sql.includes('INSERT INTO `typeorm_metadata`'));
    expect(inserts.map(([, params]) => params)).toEqual([
      ['GENERATED_COLUMN', 'article_category', 'active_marker', 'IF(`deleted_at` IS NULL,1,NULL)'],
      ['GENERATED_COLUMN', 'article_version', 'pending_marker', pendingExpression],
      ['GENERATED_COLUMN', 'article_draft', 'blank_marker', blankExpression]
    ]);
    query.mockClear();
    await migration.down(runner);
    const drops = query.mock.calls.map(([sql]) => sql).filter(sql => sql.startsWith('DROP TABLE'));
    expect(drops).toHaveLength(4);
    const deletes = query.mock.calls.filter(([sql]) => sql.includes('DELETE FROM `typeorm_metadata`'));
    expect(deletes.map(([, params]) => params)).toEqual([
      ['GENERATED_COLUMN', 'article_draft', 'blank_marker'],
      ['GENERATED_COLUMN', 'article_version', 'pending_marker'],
      ['GENERATED_COLUMN', 'article_category', 'active_marker']
    ]);
  });

  it('事务通过 READ COMMITTED 绑定单一管理器并仅在明确请求时锁目标行', async () => {
    const { runner, query, context } = await offlineMysql();
    const marker = Symbol('transaction-result');
    const result = await new TypeOrmArticleTransactionRunner(context).run(async store => {
      await store.findDraft('17', '42', true);
      await store.findArticle('21', true);
      await store.hasCategoryReferences('31');
      await store.findArticleDraft('21', '42');
      await store.findVersionByDraft('17', '42');
      return marker;
    });
    expect(result).toBe(marker);
    const [
      isolation,
      begin,
      draftLock,
      articleLock,
      articleRefs,
      draftRefs,
      versionRefs,
      existingDraft,
      previousPublish,
      commit
    ] = query.mock.calls;
    expect(isolation[0]).toBe('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    expect(begin[0]).toBe('START TRANSACTION');
    expect(commit[0]).toBe('COMMIT');
    expect(runner.isReleased).toBe(true);
    expect(draftLock[0]).toMatch(/FROM `article_draft`.*`draft`\.`id` = \?.*`draft`\.`owner_id` = \?.*FOR UPDATE/);
    expect(draftLock[1]).toEqual(['17', '42']);
    expect(articleLock[0]).toMatch(/FROM `article`.*FOR UPDATE/);
    for (const [sql] of [articleRefs, draftRefs, versionRefs, existingDraft, previousPublish])
      expect(sql).not.toContain('FOR UPDATE');
    expect(articleRefs[0]).toContain('`category_id`');
    expect(articleRefs[0]).toMatch(/NOT\(.*`current_version_id` IS NULL\)/);
    expect(articleRefs[0]).not.toContain('`is_online`');
    expect(draftRefs[0]).toContain('`category_id`');
    expect(previousPublish[1]).toEqual(['17', '42']);
  });

  it('事务回调失败时在同一个连接回滚并透传原始异常', async () => {
    const { runner, query, context } = await offlineMysql();
    const failure = new Error('业务校验失败');
    await expect(
      new TypeOrmArticleTransactionRunner(context).run(async store => {
        await store.hardDeleteDraft('17');
        throw failure;
      })
    ).rejects.toBe(failure);
    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      'SET TRANSACTION ISOLATION LEVEL READ COMMITTED',
      'START TRANSACTION',
      expect.stringMatching(/^DELETE FROM `article_draft`/),
      'ROLLBACK'
    ]);
    expect(runner.isReleased).toBe(true);
  });

  it('文章内容列表在 SQL 中分页，历史和草稿概要不读取正文，筛选值仅绑定为参数', async () => {
    const { store, query } = await offlineMysql();
    const page = Object.assign(new PageQueryDto(), { page: 2, pageSize: 2 });
    const title = '%_分类';
    const publishedAt = '2026-12-04T10:00:00.000Z';
    await store.listDrafts('42', Object.assign(new PageQueryDto(), page, { title, categoryId: '31' }));
    await store.listVersions('21', page);
    await store.listArticles(
      Object.assign(new PageQueryDto(), page, { isOnline: false, publishedFrom: publishedAt, publishedTo: publishedAt })
    );
    const rowsQuery = (table: string) => {
      const match = query.mock.calls.find(([sql]) => sql.includes(`FROM \`${table}\``) && /LIMIT 2 OFFSET 2/.test(sql));
      if (!match) throw new Error(`缺少分页查询：${table}`);
      return match;
    };
    const [draftSql, draftParams] = rowsQuery('article_draft');
    expect(draftSql).not.toMatch(/JOIN|`article_category`/);
    expect(draftSql).not.toMatch(/`body_html`|`summary`|`cover_url`|`content_sha1`|`blank_marker`/);
    expect(draftSql).not.toContain(title);
    expect(draftParams).toEqual(expect.arrayContaining(['42', '31', title]));
    const [versionSql] = rowsQuery('article_version');
    expect(versionSql).not.toMatch(/`body_html`|`summary`|`cover_url`/);
    const [articleSql, articleParams] = rowsQuery('article');
    expect(articleSql).not.toMatch(/\bJOIN\b|\bFROM\s+`article_(?:category|version)`/i);
    expect(articleSql).toContain('`article`.`cover_url`');
    expect(articleSql).toMatch(/`current_version_id` IS NOT NULL/);
    expect(articleSql).toMatch(/`published_at` >= \?.*`published_at` <= \?/);
    expect(articleParams).toEqual(expect.arrayContaining([false, new Date(publishedAt), new Date(publishedAt)]));
  });

  it('查询结果保留 bigint 字符串和布尔、日期类型，不读取当前分类名称', async () => {
    const { store, query } = await offlineMysql();
    const count = new QueryResult();
    count.records = [{ cnt: '1' }];
    const row = new QueryResult();
    const articleId = '9007199254740993';
    const publishedAt = new Date('2026-12-04T10:00:00.123Z');
    row.records = [
      {
        article_id: articleId,
        article_title: '文章标题',
        article_cover_url: '/images/shared/cover.jpg',
        article_category_id: '3',
        article_current_version_id: '12',
        article_version: 1,
        article_is_online: 0,
        article_created_by: '42',
        article_created_by_name: '操作员',
        article_gmt_create: publishedAt,
        article_published_by: '42',
        article_published_by_name: '操作员',
        article_published_at: publishedAt,
        category_name: '实时名称'
      }
    ];
    query.mockResolvedValueOnce(count).mockResolvedValueOnce(row);
    const result = await store.listArticles(new PageQueryDto());
    expect(result.total).toBe(1);
    expect(result.items.find(article => article.id === articleId)).not.toHaveProperty('categoryName');
    expect(result.items.find(article => article.id === articleId)).toMatchObject({
      title: '文章标题',
      coverUrl: '/images/shared/cover.jpg',
      isOnline: false,
      publishedAt,
      categoryId: '3',
      currentVersionId: '12'
    });
  });

  it('草稿列表映射可空分类及版本，详情保留完整内容和所有者', async () => {
    const { store, query } = await offlineMysql();
    const date = new Date('2026-12-04T10:00:00.123Z');
    const persisted = {
      draft_id: '17',
      draft_article_id: null,
      draft_title: '草稿标题',
      draft_category_id: null,
      draft_source_version_id: null,
      draft_base_version_id: null,
      draft_revision: 1,
      draft_content_sha1: '0123456789abcdef0123456789abcdef01234567',
      draft_gmt_create: date,
      draft_gmt_modified: date
    };
    const count = new QueryResult();
    count.records = [{ cnt: '1' }];
    const projected = new QueryResult();
    projected.records = [{ ...persisted, category_name: null }];
    const full = new QueryResult();
    full.records = [
      {
        ...persisted,
        draft_owner_id: '42',
        draft_summary: '摘要',
        draft_cover_url: null,
        draft_body_html: '<p>内容</p>',
        draft_content_sha1: '0123456789abcdef0123456789abcdef01234567'
      }
    ];
    query.mockResolvedValueOnce(count).mockResolvedValueOnce(projected).mockResolvedValueOnce(full);
    const page = await store.listDrafts('42', new PageQueryDto());
    expect(page.items).toEqual([
      {
        id: '17',
        articleId: null,
        title: '草稿标题',
        categoryId: null,
        sourceVersionId: null,
        baseVersionId: null,
        revision: 1,
        createdAt: date,
        updatedAt: date
      }
    ]);
    expect(await store.findDraft('17', '42')).toMatchObject({
      ownerId: '42',
      bodyHtml: '<p>内容</p>',
      contentSha1: '0123456789abcdef0123456789abcdef01234567'
    });
  });

  it('空白草稿查询按生成列过滤，读取内容指纹但不选取标记列', async () => {
    const { store, query } = await offlineMysql();

    await expect(store.findBlankNewDraft('42')).resolves.toBeNull();

    const [sql, params] = query.mock.calls[0];
    expect(sql).toMatch(/FROM `article_draft`.*`draft`\.`owner_id` = \?.*`draft`\.`blank_marker` = 1/);
    expect(params).toEqual(['42']);
    const projection = sql.slice(0, sql.indexOf('FROM'));
    expect(projection).not.toContain('blank_marker');
    expect(projection).toContain('content_sha1');
  });

  it('插入版本时保留驱动返回的高位 bigint 主键', async () => {
    const { store, query } = await offlineMysql();
    const inserted = new QueryResult();
    const id = '9007199254740993';
    inserted.raw = { insertId: id };
    query.mockResolvedValueOnce(inserted);
    const version = await store.createVersion({
      title: '文章标题',
      summary: '摘要',
      categoryId: '31',
      bodyHtml: '<p>内容</p>',
      coverUrl: 'https://example.test/cover.jpg',
      articleId: '21',
      version: 1,
      status: 'published' as const,
      baseVersionId: null,
      sourceVersionId: null,
      submittedFromDraftId: '17',
      submittedBy: '42',
      submittedByName: '操作员',
      submittedAt: new Date(),
      publishedBy: '42',
      publishedByName: '操作员',
      publishedAt: new Date(),
      rejectedBy: null,
      rejectedByName: null,
      rejectedAt: null,
      rejectReason: null
    });
    expect(version).toMatchObject({ id, status: 'published', submittedFromDraftId: '17' });
    expect(query.mock.calls.map(([sql]) => sql)).toEqual([expect.stringMatching(/^INSERT INTO `article_version`/)]);
  });

  it('版本和草稿仅把唯一键冲突转换为领域冲突，其他错误原样抛出', async () => {
    const { store, query } = await offlineMysql();
    const duplicate = new QueryFailedError('INSERT', [], Object.assign(new Error('重复'), { code: 'ER_DUP_ENTRY' }));
    const failure = new Error('写入连接不可用');
    const version = {
      title: '版本',
      summary: '',
      categoryId: '31',
      coverUrl: '',
      bodyHtml: '',
      articleId: '21',
      version: 1,
      status: 'published' as const,
      baseVersionId: null,
      sourceVersionId: null,
      submittedFromDraftId: '17',
      submittedBy: '42',
      submittedByName: '操作员',
      submittedAt: new Date(),
      publishedBy: '42',
      publishedByName: '操作员',
      publishedAt: new Date(),
      rejectedBy: null,
      rejectedByName: null,
      rejectedAt: null,
      rejectReason: null
    };
    const draft = {
      title: '草稿',
      summary: '',
      categoryId: null,
      coverUrl: null,
      bodyHtml: '',
      articleId: null,
      ownerId: '42',
      sourceVersionId: null,
      baseVersionId: null,
      revision: 1,
      contentSha1: '0123456789abcdef0123456789abcdef01234567'
    };
    query
      .mockRejectedValueOnce(duplicate)
      .mockRejectedValueOnce(duplicate)
      .mockRejectedValueOnce(failure)
      .mockRejectedValueOnce(failure);
    await expect(store.createVersion(version)).rejects.toThrow(new DomainConflictError('文章版本'));
    await expect(store.createDraft(draft)).rejects.toThrow(new DomainConflictError('文章草稿'));
    await expect(store.createVersion(version)).rejects.toBe(failure);
    await expect(store.createDraft(draft)).rejects.toBe(failure);
    const missingId = new QueryResult();
    query.mockResolvedValueOnce(missingId);
    await expect(store.createVersion(version)).rejects.toThrow('文章记录插入未返回主键');
  });

  it('空发布更新不发 SQL，显式下线仍写入且不存在的查询返回空值', async () => {
    const { store, query } = await offlineMysql();
    await store.updateArticle('21', {});
    await store.updateArticle('21', { title: undefined });
    expect(query).not.toHaveBeenCalled();
    await store.updateArticle('21', { isOnline: false });
    expect(query.mock.calls).toContainEqual([
      expect.stringMatching(/^UPDATE .article. SET .is_online. = /),
      [false, '21'],
      true
    ]);
    expect(await store.findArticle('999')).toBeNull();
    expect(await store.findVersion('999', '81')).toBeNull();
    expect(await store.findVersionByDraft('999', '42')).toBeNull();
    expect(await store.findArticleDraft('999', '42')).toBeNull();
    expect(await store.findDraft('999', '42')).toBeNull();
  });

  it('保存草稿命中空白草稿唯一键时转换为领域冲突', async () => {
    const { store, query } = await offlineMysql();
    const duplicate = new QueryFailedError('UPDATE', [], Object.assign(new Error('重复'), { code: 'ER_DUP_ENTRY' }));
    query.mockRejectedValueOnce(duplicate);

    await expect(
      store.updateDraft('17', {
        title: '',
        summary: '',
        categoryId: null,
        coverUrl: null,
        bodyHtml: '',
        sourceVersionId: null,
        baseVersionId: null,
        revision: 2,
        contentSha1: '0123456789abcdef0123456789abcdef01234567'
      })
    ).rejects.toThrow(new DomainConflictError('空白草稿'));
  });

  it('保存草稿是普通 UPDATE，删除后不会插回记录', async () => {
    const { store, query } = await offlineMysql();
    await store.updateDraft('17', {
      title: '更新标题',
      summary: '',
      categoryId: null,
      coverUrl: null,
      bodyHtml: '<p>内容</p>',
      sourceVersionId: null,
      baseVersionId: null,
      revision: 3,
      contentSha1: '0123456789abcdef0123456789abcdef01234567'
    });
    expect(query.mock.calls.map(([sql]) => sql)).toEqual([expect.stringMatching(/^UPDATE `article_draft` SET /)]);
  });

  it('覆盖普通仓储令牌不替换独立的事务执行器', async () => {
    const replacement = { findArticle: vi.fn() };
    const module = await Test.createTestingModule({ imports: [PersistenceModule] })
      .overrideProvider(ARTICLE_STORE)
      .useValue(replacement)
      .compile();
    try {
      const transaction = module.get<ArticleTransactionRunner>(ARTICLE_TRANSACTION_RUNNER);
      const article = await transaction.run(store => store.createArticle(articleInput()));
      expect(article.title).toBe('装配验证');
      expect(module.get(ARTICLE_STORE)).toBe(replacement);
    } finally {
      await module.close();
    }
  });

  it('从唯一装配点获得共享状态的内存 store 和事务执行器', async () => {
    const module = await Test.createTestingModule({ imports: [PersistenceModule] }).compile();
    try {
      const repository = module.get<ArticleStore>(ARTICLE_STORE);
      const transaction = module.get<ArticleTransactionRunner>(ARTICLE_TRANSACTION_RUNNER);
      const article = await transaction.run(store => store.createArticle(articleInput()));
      await expect(repository.findArticle(article.id)).resolves.toEqual(article);
    } finally {
      await module.close();
    }
  });
});
