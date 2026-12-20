import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DomainConflictError } from '#/common/errors/index.js';
import { createPageResult } from '#/common/utils/index.js';
import { AdminService } from '#/modules/admin/admin.service.js';
import { ArticleCategoryService } from '#/modules/article-category/article-category.service.js';
import { ArticleCategoryQueryDto } from '#/modules/article-category/dto/article-category-query.dto.js';
import { ArticleCategoryUpdateDto } from '#/modules/article-category/dto/article-category-request.dto.js';
import {
  ARTICLE_CATEGORY_REFERENCES,
  ARTICLE_CATEGORY_STORE,
  ARTICLE_CATEGORY_TRANSACTION_RUNNER
} from '#/modules/article-category/repositories/article-category-repository.port.js';
import type {
  ArticleCategoryStore,
  ArticleCategoryTransactionRunner
} from '#/modules/article-category/repositories/article-category-repository.port.js';
import type {
  ArticleCategoryReferences,
  CategoryRecord
} from '#/modules/article-category/types/article-category.types.js';

function category(changes: Partial<CategoryRecord> = {}): CategoryRecord {
  return {
    id: '11',
    name: '原分类',
    sortOrder: 17,
    createdBy: '2',
    createdByName: 'editor',
    createdAt: new Date('2026-12-01T01:00:00.000Z'),
    updatedAt: new Date('2026-12-02T01:00:00.000Z'),
    ...changes
  };
}

async function createService() {
  const store = {
    list: vi
      .fn<ArticleCategoryStore['list']>()
      .mockResolvedValue(createPageResult([], 0, new ArticleCategoryQueryDto())),
    findById: vi.fn<ArticleCategoryStore['findById']>().mockResolvedValue(category()),
    findByIds: vi.fn<ArticleCategoryStore['findByIds']>().mockResolvedValue([]),
    create: vi.fn<ArticleCategoryStore['create']>().mockResolvedValue(category()),
    update: vi.fn<ArticleCategoryStore['update']>().mockResolvedValue(undefined),
    softDelete: vi.fn<ArticleCategoryStore['softDelete']>().mockResolvedValue(undefined)
  } satisfies ArticleCategoryStore;
  const transactions: ArticleCategoryTransactionRunner = { run: async work => work(store) };
  const references = {
    hasReferences: vi.fn<ArticleCategoryReferences['hasReferences']>().mockResolvedValue(false)
  } satisfies ArticleCategoryReferences;
  const admins = {
    findById: vi.fn<AdminService['findById']>().mockResolvedValue(null)
  } satisfies Pick<AdminService, 'findById'>;
  const module = await Test.createTestingModule({
    providers: [
      ArticleCategoryService,
      { provide: ARTICLE_CATEGORY_STORE, useValue: store },
      { provide: ARTICLE_CATEGORY_TRANSACTION_RUNNER, useValue: transactions },
      { provide: ARTICLE_CATEGORY_REFERENCES, useValue: references },
      { provide: AdminService, useValue: admins }
    ]
  }).compile();
  return { service: module.get(ArticleCategoryService), store, references, admins };
}

function actor() {
  return {
    id: '2',
    username: 'editor',
    passwordHash: '',
    passwordSalt: '',
    isActive: true,
    isRoot: false,
    deletedAt: null,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z')
  };
}

afterEach(() => vi.restoreAllMocks());

describe('ArticleCategoryService 公开分类行为', () => {
  it.each(['名'.repeat(128), '🧭'.repeat(128)])('创建名称按 Unicode 码点计数并去除首尾空白', async name => {
    const { service, store, admins } = await createService();
    admins.findById.mockResolvedValue(actor());
    const input = Object.freeze({ name: ` \t${name}\n `, sortOrder: -7 });
    const record = category({ name, sortOrder: -7 });
    store.create.mockResolvedValue(record);

    await expect(service.create('2', input)).resolves.toEqual(record);

    expect(admins.findById).toHaveBeenCalledWith('2');
    expect(store.create).toHaveBeenCalledExactlyOnceWith({
      name,
      sortOrder: -7,
      createdBy: '2',
      createdByName: 'editor'
    });
    expect(input).toEqual({ name: ` \t${name}\n `, sortOrder: -7 });
  });

  it.each(['', ' \t\n ', '名'.repeat(129), '🧭'.repeat(129)])('拒绝空名称或超过128个码点的名称', async name => {
    const { service, store, admins } = await createService();
    const operation = service.create('2', { name, sortOrder: 0 });

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('分类名称必须为1至128个字符');
    expect(admins.findById).not.toHaveBeenCalled();
    expect(store.create).not.toHaveBeenCalled();
  });

  it('创建者不存在时不写入分类', async () => {
    const { service, store } = await createService();
    const operation = service.create('2', { name: '新分类', sortOrder: 0 });

    await expect(operation).rejects.toBeInstanceOf(NotFoundException);
    await expect(operation).rejects.toThrow('管理员不存在');
    expect(store.create).not.toHaveBeenCalled();
  });

  it.each(['create', 'update'] as const)('%s 原样传播持久化唯一冲突', async action => {
    const { service, store, admins } = await createService();
    admins.findById.mockResolvedValue(actor());
    const conflict = new DomainConflictError('分类名称');
    store[action].mockRejectedValueOnce(conflict);
    const operation =
      action === 'create'
        ? service.create('2', { name: '已存在分类', sortOrder: 0 })
        : service.update({ id: '11', name: '已存在分类' });

    await expect(operation).rejects.toBe(conflict);
  });

  it.each([
    { label: '只改名称', changes: { name: ' 新分类 ' }, expected: { name: '新分类', sortOrder: 17 } },
    { label: '只把排序改为零', changes: { sortOrder: 0 }, expected: { name: '原分类', sortOrder: 0 } },
    { label: '不提供可选字段', changes: {}, expected: { name: '原分类', sortOrder: 17 } }
  ])('$label 时保留未提供的字段与创建者快照', async ({ changes, expected }) => {
    const { service, store } = await createService();
    const current = Object.freeze(category());
    const updated = category(expected);
    const input = Object.freeze(Object.assign(new ArticleCategoryUpdateDto(), { id: '11', ...changes }));
    const original = { ...input };
    store.findById.mockResolvedValueOnce(current).mockResolvedValueOnce(updated);

    await expect(service.update(input)).resolves.toEqual(updated);

    expect(store.update).toHaveBeenCalledExactlyOnceWith('11', expected);
    expect(input).toEqual(original);
    expect(current).toEqual(category());
  });

  it('更新也拒绝超过 Unicode 名称上限，且不修改原记录', async () => {
    const { service, store } = await createService();
    const operation = service.update({ id: '11', name: '🧭'.repeat(129) });

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('分类名称必须为1至128个字符');
    expect(store.update).not.toHaveBeenCalled();
  });

  it.each(['update', 'softDelete'] as const)('%s 拒绝不存在或已删除的分类', async action => {
    const { service, store, references } = await createService();
    store.findById.mockResolvedValue(null);
    const operation = action === 'update' ? service.update({ id: '99', name: '新分类' }) : service.softDelete('99');

    await expect(operation).rejects.toBeInstanceOf(NotFoundException);
    await expect(operation).rejects.toThrow('分类不存在或已删除');
    expect(store.update).not.toHaveBeenCalled();
    expect(store.softDelete).not.toHaveBeenCalled();
    expect(references.hasReferences).not.toHaveBeenCalled();
  });

  it('无当前引用时只软删除分类', async () => {
    const { service, store, references } = await createService();

    await expect(service.softDelete('11')).resolves.toBeUndefined();

    expect(references.hasReferences).toHaveBeenCalledExactlyOnceWith('11');
    expect(store.softDelete).toHaveBeenCalledExactlyOnceWith('11');
    expect(store.update).not.toHaveBeenCalled();
    expect(store.create).not.toHaveBeenCalled();
  });

  it('存在文章或草稿引用时拒绝删除', async () => {
    const { service, store, references } = await createService();
    references.hasReferences.mockResolvedValue(true);
    const operation = service.softDelete('11');

    await expect(operation).rejects.toBeInstanceOf(ConflictException);
    await expect(operation).rejects.toThrow('分类仍被文章、草稿或待审核版本引用，请先调整分类');
    expect(store.softDelete).not.toHaveBeenCalled();
  });

  it('引用检查失败时原样传播错误，不跳过约束执行删除', async () => {
    const { service, store, references } = await createService();
    const failure = new Error('引用查询不可用');
    references.hasReferences.mockRejectedValue(failure);

    await expect(service.softDelete('11')).rejects.toBe(failure);

    expect(store.softDelete).not.toHaveBeenCalled();
  });

  it('软删除持久化失败时原样传播错误', async () => {
    const { service, store } = await createService();
    const failure = new Error('软删除未提交');
    store.softDelete.mockRejectedValue(failure);

    await expect(service.softDelete('11')).rejects.toBe(failure);
  });

  it('options 保留分页信息和展示顺序，只公开 id 与 name', async () => {
    const { service, store } = await createService();
    const query = Object.assign(new ArticleCategoryQueryDto(), { page: 2, pageSize: 2, name: '分类' });
    const records = [category({ id: '22', name: '第二分类', sortOrder: -1 }), category()];
    const page = createPageResult(records, 7, query);
    const before = structuredClone(page);
    store.list.mockResolvedValue(page);

    await expect(service.options(query)).resolves.toEqual({
      ...page,
      items: [
        { id: '22', name: '第二分类' },
        { id: '11', name: '原分类' }
      ]
    });

    expect(store.list).toHaveBeenCalledExactlyOnceWith(query);
    expect(page).toEqual(before);
  });

  it.each(['findById', 'lockForReference'] as const)('%s 跨模块只返回 id/name，不暴露完整分类记录', async method => {
    const { service, store } = await createService();
    const record = Object.freeze(category());
    store.findById.mockResolvedValue(record);

    await expect(service[method]('11')).resolves.toEqual({ id: '11', name: '原分类' });

    if (method === 'lockForReference') expect(store.findById).toHaveBeenCalledExactlyOnceWith('11', true);
    else expect(store.findById).toHaveBeenCalledExactlyOnceWith('11');
    expect(record).toEqual(category());
  });

  it.each(['findById', 'lockForReference'] as const)('%s 对不存在或已删除的分类返回 null', async method => {
    const { service, store } = await createService();
    store.findById.mockResolvedValue(null);

    await expect(service[method]('99')).resolves.toBeNull();
  });

  it('findMany 一次批量查找去重后的 ID，保留公开选项且不修改输入', async () => {
    const { service, store } = await createService();
    const ids = Object.freeze(['22', '11', '22', '99']);
    const options = [
      { id: '11', name: '原分类' },
      { id: '22', name: '第二分类' }
    ];
    store.findByIds.mockResolvedValue(options);

    await expect(service.findMany(ids)).resolves.toEqual(options);

    expect(store.findByIds).toHaveBeenCalledExactlyOnceWith(['22', '11', '99']);
    expect(store.findById).not.toHaveBeenCalled();
    expect(ids).toEqual(['22', '11', '22', '99']);
  });

  it('findMany 空输入返回空选项，不逐条查询', async () => {
    const { service, store } = await createService();

    await expect(service.findMany([])).resolves.toEqual([]);

    expect(store.findById).not.toHaveBeenCalled();
  });

  it.each(['list', 'options'] as const)('%s 按真实时间先拒绝逆序区间，不访问持久化', async method => {
    const { service, store } = await createService();
    const query = Object.assign(new ArticleCategoryQueryDto(), {
      createdFrom: '2026-12-04T00:00:00-03:00',
      createdTo: '2026-12-04T02:00:00Z'
    });
    const operation = Promise.resolve().then(() => service[method](query));

    await expect(operation).rejects.toBeInstanceOf(BadRequestException);
    await expect(operation).rejects.toThrow('开始时间不能晚于结束时间');
    expect(store.list).not.toHaveBeenCalled();
  });

  it.each(['list', 'options'] as const)('%s 接受不同时区表示的同一时刻且不改写查询', async method => {
    const { service, store } = await createService();
    const query = Object.freeze(
      Object.assign(new ArticleCategoryQueryDto(), {
        createdFrom: '2026-12-04T03:00:00+03:00',
        createdTo: '2026-12-04T00:00:00Z'
      })
    );

    await expect(service[method](query)).resolves.toMatchObject({ items: [], total: 0 });

    expect(store.list).toHaveBeenCalledExactlyOnceWith(query);
  });
});
