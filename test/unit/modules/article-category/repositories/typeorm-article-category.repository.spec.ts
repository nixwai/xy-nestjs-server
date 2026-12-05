import { Test } from '@nestjs/testing';
import { DataSource, QueryFailedError, QueryResult } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { describe, expect, it, vi } from 'vitest';
import { PageQueryDto } from '#/common/dto/index.js';
import { DomainConflictError } from '#/common/errors/index.js';
import { ArticleCategoryEntity } from '#/modules/article-category/entities/article-category.entity.js';
import {
  ARTICLE_CATEGORY_STORE,
  ARTICLE_CATEGORY_TRANSACTION_RUNNER
} from '#/modules/article-category/repositories/article-category-repository.port.js';
import type {
  ArticleCategoryStore,
  ArticleCategoryTransactionRunner
} from '#/modules/article-category/repositories/article-category-repository.port.js';
import { TypeOrmArticleCategoryRepository } from '#/modules/article-category/repositories/typeorm-article-category.repository.js';
import { TypeOrmArticleCategoryTransactionRunner } from '#/modules/article-category/repositories/typeorm-article-category-transaction-runner.js';
import { ArticleEntity } from '#/modules/article/entities/article.entity.js';
import { ArticleDraftEntity } from '#/modules/article/entities/article-draft.entity.js';
import { ArticleVersionEntity } from '#/modules/article/entities/article-version.entity.js';
import { TypeOrmArticleRepository } from '#/modules/article/repositories/typeorm-article.repository.js';
import { TypeOrmArticleTransactionRunner } from '#/modules/article/repositories/typeorm-article-transaction-runner.js';
import { PersistenceModule } from '#/shared/persistence.module.js';
import { TypeOrmTransactionContext } from '#/shared/transactions/index.js';

const input = { name: '分类', sortOrder: 0, createdBy: '11', createdByName: '创建者' };
class OfflineMysqlDataSource extends DataSource {
  async loadMetadata(): Promise<void> {
    await this.buildMetadatas();
  }
}
async function offlineMysql(shared = false) {
  const source = new OfflineMysqlDataSource({
    type: 'mysql',
    database: 'unit_test',
    namingStrategy: new SnakeNamingStrategy(),
    entities: shared
      ? [ArticleCategoryEntity, ArticleEntity, ArticleDraftEntity, ArticleVersionEntity]
      : [ArticleCategoryEntity]
  });
  await source.loadMetadata();
  const runner = source.createQueryRunner();
  const query = vi.spyOn(runner, 'query').mockImplementation(async (sql: string) => {
    const result = new QueryResult();
    result.records = / AS \x60?cnt\x60?/i.test(sql) ? [{ cnt: '0' }] : [];
    return result;
  });
  const createRunner = vi.spyOn(source, 'createQueryRunner').mockReturnValue(runner);
  const context = new TypeOrmTransactionContext(source);
  return { source, runner, query, context, createRunner, store: new TypeOrmArticleCategoryRepository(context) };
}
function row(id = '9007199254740993') {
  const result = new QueryResult();
  const date = new Date('2026-12-04T10:00:00.123Z');
  result.records = [
    {
      category_id: id,
      category_name: input.name,
      category_sort_order: 0,
      category_created_by: '11',
      category_created_by_name: '创建者',
      category_gmt_create: date,
      category_gmt_modified: date,
      category_deleted_at: null
    }
  ];
  return result;
}
function duplicate() {
  return new QueryFailedError(
    'INSERT',
    [],
    Object.assign(new Error('Duplicate entry'), {
      code: 'ER_DUP_ENTRY',
      sqlMessage: "Duplicate entry for key 'article_category.uk_article_category_active_name'"
    })
  );
}

describe('分类 TypeORM 持久化契约（离线）', () => {
  it('实体迁移保持表名、全部列与索引兼容，不引入外键', async () => {
    const { source } = await offlineMysql();
    const metadata = source.getMetadata(ArticleCategoryEntity);
    expect(metadata.tableName).toBe('article_category');
    expect(
      metadata.columns.map(column => [column.propertyName, column.databaseName, column.type, column.isNullable])
    ).toEqual([
      ['id', 'id', 'bigint', false],
      ['name', 'name', 'varchar', false],
      ['sortOrder', 'sort_order', 'int', false],
      ['createdBy', 'created_by', 'bigint', false],
      ['createdByName', 'created_by_name', 'varchar', false],
      ['createdAt', 'gmt_create', 'datetime', false],
      ['updatedAt', 'gmt_modified', 'datetime', false],
      ['deletedAt', 'deleted_at', 'datetime', true],
      ['activeMarker', 'active_marker', 'int', true]
    ]);
    expect(metadata.primaryColumns).toMatchObject([{ generationStrategy: 'increment', unsigned: true }]);
    expect(metadata.findColumnWithPropertyName('name')).toMatchObject({ length: '128', collation: 'utf8mb4_bin' });
    expect(metadata.findColumnWithPropertyName('sortOrder')).toMatchObject({ default: 0 });
    expect(metadata.findColumnWithPropertyName('activeMarker')).toMatchObject({
      asExpression: 'IF(\x60deleted_at\x60 IS NULL,1,NULL)',
      generatedType: 'STORED',
      isNullable: true,
      isInsert: false,
      isUpdate: false,
      isSelect: false
    });
    expect(metadata.createDateColumn).toMatchObject({ databaseName: 'gmt_create', precision: 3 });
    expect(metadata.updateDateColumn).toMatchObject({ databaseName: 'gmt_modified', precision: 3 });
    expect(metadata.deleteDateColumn).toMatchObject({ databaseName: 'deleted_at', precision: 3, isNullable: true });
    expect(
      metadata.indices.map(index => [index.name, index.isUnique, index.columns.map(column => column.propertyName)])
    ).toEqual(
      expect.arrayContaining([
        ['uk_article_category_active_name', true, ['name', 'activeMarker']],
        ['idx_article_category_page', false, ['deletedAt', 'sortOrder', 'id']]
      ])
    );
    expect(metadata.foreignKeys).toHaveLength(0);
  });

  it('分类列表在 SQL 中过滤和分页，只绑定参数且默认排除软删除数据', async () => {
    const { store, query } = await offlineMysql();
    const literal = '%_分类';
    const boundary = '2026-12-04T10:00:00.123Z';
    await store.list(
      Object.assign(new PageQueryDto(), {
        page: 2,
        pageSize: 2,
        name: literal,
        createdByName: '创建',
        createdFrom: boundary,
        createdTo: boundary
      })
    );
    const match = query.mock.calls.find(([sql]) => /LIMIT 2 OFFSET 2/.test(sql));
    if (!match) throw new Error('缺少分类分页查询');
    const [sql, parameters] = match;
    expect(sql).toMatch(/ORDER BY .*sort_order.* ASC, .*id.* ASC/);
    expect(sql).toContain('deleted_at');
    expect(sql).toContain('IS NULL');
    expect(sql).toContain('LOCATE(CAST(LOWER(');
    expect(sql).not.toContain(literal);
    expect(sql).not.toMatch(/JOIN|article_draft|article_version/);
    expect(parameters).toEqual(expect.arrayContaining([literal, '创建', new Date(boundary)]));
  });

  it('批量读取只选择 ID、名称并跳过空输入，返回记录不暴露删除和生成列', async () => {
    const { store, query } = await offlineMysql();
    expect(await store.findByIds([])).toEqual([]);
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce(row());
    expect(await store.findByIds(['9007199254740993', '999', '9007199254740993'])).toEqual([
      { id: '9007199254740993', name: input.name }
    ]);
    const [sql, parameters] = query.mock.calls[0];
    expect(sql).toContain('IN (?, ?)');
    expect(sql).toContain('IS NULL');
    expect(sql).not.toMatch(/sort_order|created_by|gmt_create|active_marker/);
    expect(parameters).toEqual(['9007199254740993', '999']);
    query.mockResolvedValueOnce(row());
    const record = await store.findById('9007199254740993');
    expect(record).toMatchObject({ id: '9007199254740993', createdAt: expect.any(Date), updatedAt: expect.any(Date) });
    expect(record).not.toHaveProperty('deletedAt');
    expect(record).not.toHaveProperty('activeMarker');
    expect(await store.findById('999')).toBeNull();
  });

  it('插入保留 bigint 主键，改名和删除仅作用于有效分类且不改引用', async () => {
    const { store, query } = await offlineMysql();
    const inserted = new QueryResult();
    inserted.raw = { insertId: '9007199254740993' };
    const persisted = row();
    persisted.records = persisted.records.map(record =>
      Object.fromEntries(
        Object.entries(record).map(([key, value]) => [key.replace(/^category_/, 'ArticleCategoryEntity_'), value])
      )
    );
    query.mockResolvedValueOnce(inserted).mockResolvedValueOnce(persisted);
    const record = await store.create(input);
    expect(record).toMatchObject({ ...input, id: '9007199254740993' });
    await store.update(record.id, { name: '新名称', sortOrder: 1 });
    await store.softDelete(record.id);
    const commands = query.mock.calls.map(([sql]) => sql);
    expect(commands).toContainEqual(expect.stringMatching(/^INSERT INTO .article_category./));
    expect(commands).toContainEqual(
      expect.stringMatching(
        /^UPDATE .article_category. SET .*gmt_modified.*CURRENT_TIMESTAMP\(3\).*deleted_at. IS NULL/
      )
    );
    expect(commands).toContainEqual(
      expect.stringMatching(/^UPDATE .article_category. SET .*deleted_at.*deleted_at. IS NULL/)
    );
    expect(commands.join('\n')).not.toMatch(/DELETE FROM|article_draft|article_version|UPDATE .article. /);
  });

  it('只将重复键错误映射为分类冲突，其他失败原样传播', async () => {
    const { store, query } = await offlineMysql();
    const failure = new Error('写入连接不可用');
    query.mockRejectedValueOnce(duplicate()).mockRejectedValueOnce(duplicate()).mockRejectedValueOnce(failure);
    await expect(store.create(input)).rejects.toThrow(new DomainConflictError('分类名称'));
    await expect(store.update('3', input)).rejects.toThrow(new DomainConflictError('分类名称'));
    await expect(store.create(input)).rejects.toBe(failure);
    const noId = new QueryResult();
    query.mockResolvedValueOnce(noId);
    await expect(store.create(input)).rejects.toThrow('分类记录插入未返回主键');
  });

  it('覆盖分类普通仓储不会替换事务执行器，默认装配共享上下文', async () => {
    const replacement = { findById: vi.fn() };
    const overridden = await Test.createTestingModule({ imports: [PersistenceModule] })
      .overrideProvider(ARTICLE_CATEGORY_STORE)
      .useValue(replacement)
      .compile();
    try {
      const runner = overridden.get<ArticleCategoryTransactionRunner>(ARTICLE_CATEGORY_TRANSACTION_RUNNER);
      await expect(runner.run(store => store.create(input))).resolves.toMatchObject({ name: input.name });
      expect(overridden.get(ARTICLE_CATEGORY_STORE)).toBe(replacement);
    } finally {
      await overridden.close();
    }
    const module = await Test.createTestingModule({ imports: [PersistenceModule] }).compile();
    try {
      const repository = module.get<ArticleCategoryStore>(ARTICLE_CATEGORY_STORE);
      const runner = module.get<ArticleCategoryTransactionRunner>(ARTICLE_CATEGORY_TRANSACTION_RUNNER);
      const category = await runner.run(store => store.create(input));
      expect(await repository.findById(category.id)).toEqual(category);
    } finally {
      await module.close();
    }
  });
});

describe('分类与文章共享 TypeORM 事务（离线）', () => {
  it('两个执行器嵌套时复用同一连接，分类锁与文章引用查询使用 READ COMMITTED', async () => {
    const { runner, query, context, store, createRunner } = await offlineMysql(true);
    const articles = new TypeOrmArticleRepository(context);
    const marker = Symbol('结果');
    const value = await new TypeOrmArticleTransactionRunner(context).run(async articleStore => {
      await articleStore.findDraft('17', '42', true);
      await new TypeOrmArticleCategoryTransactionRunner(context).run(async categoryStore => {
        await categoryStore.findById('31', true);
        await articles.hasCategoryReferences('31');
      });
      await store.findById('31');
      return marker;
    });
    expect(value).toBe(marker);
    const commands = query.mock.calls.map(([sql]) => sql);
    expect(commands.filter(sql => sql === 'SET TRANSACTION ISOLATION LEVEL READ COMMITTED')).toHaveLength(1);
    expect(commands.filter(sql => sql === 'START TRANSACTION')).toHaveLength(1);
    expect(commands.filter(sql => sql === 'COMMIT')).toHaveLength(1);
    expect(commands).toContainEqual(expect.stringMatching(/FROM .article_category..*deleted_at.*IS NULL.*FOR UPDATE/));
    const references = commands.filter(sql => /SELECT 1 AS.*FROM .article(_draft)?./.test(sql));
    expect(references).toHaveLength(2);
    for (const sql of references) expect(sql).not.toMatch(/FOR UPDATE|article_version|is_online/);
    expect(commands.filter(sql => /FROM .article_category./.test(sql) && !sql.includes('FOR UPDATE'))).toHaveLength(1);
    expect(createRunner).toHaveBeenCalledTimes(1);
    expect(runner.isReleased).toBe(true);
  });

  it('分类事务中的文章写入和分类修改失败时，一次回滚并透传异常', async () => {
    const { runner, query, context } = await offlineMysql(true);
    const failure = new Error('发布失败');
    await expect(
      new TypeOrmArticleCategoryTransactionRunner(context).run(async categories => {
        await categories.update('31', { name: '未提交', sortOrder: 1 });
        await new TypeOrmArticleTransactionRunner(context).run(store => store.hardDeleteDraft('17'));
        throw failure;
      })
    ).rejects.toBe(failure);
    expect(query.mock.calls.map(([sql]) => sql)).toEqual([
      'SET TRANSACTION ISOLATION LEVEL READ COMMITTED',
      'START TRANSACTION',
      expect.stringMatching(/^UPDATE .article_category./),
      expect.stringMatching(/^DELETE FROM .article_draft./),
      'ROLLBACK'
    ]);
    expect(runner.isReleased).toBe(true);
  });
});
