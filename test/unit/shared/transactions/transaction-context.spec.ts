import { describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import { MemoryTransactionContext } from '#/shared/transactions/memory-transaction-context.service.js';
import { TypeOrmTransactionContext } from '#/shared/transactions/typeorm-transaction-context.service.js';

function deferredSignal() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

const categoryKey = Symbol('category-state');
const articleKey = Symbol('article-state');

function state(context: MemoryTransactionContext, key: symbol) {
  return context.getState(key, () => ({ items: new Map<string, string>() }));
}

describe('跨领域事务上下文', () => {
  it('分类和文章状态在同一事务提交，失败时一同回滚', async () => {
    const context = new MemoryTransactionContext();
    state(context, categoryKey);
    state(context, articleKey);
    await expect(
      context.run(async () => {
        state(context, categoryKey).items.set('c1', '分类');
        state(context, articleKey).items.set('a1', '文章');
        throw new Error('保存失败');
      })
    ).rejects.toThrow('保存失败');
    expect(state(context, categoryKey).items.size).toBe(0);
    expect(state(context, articleKey).items.size).toBe(0);
    await context.run(async () => {
      state(context, categoryKey).items.set('c1', '分类');
      await context.run(async () => {
        state(context, articleKey).items.set('a1', '文章');
      });
    });
    expect(state(context, categoryKey).items.get('c1')).toBe('分类');
    expect(state(context, articleKey).items.get('a1')).toBe('文章');
  });

  it('事务提交前普通查询仍读取已提交快照，并发写入等待前一个事务', async () => {
    const context = new MemoryTransactionContext();
    state(context, categoryKey);
    const ready = deferredSignal();
    const release = deferredSignal();
    const first = context.run(async () => {
      state(context, categoryKey).items.set('first', '1');
      ready.resolve();
      await release.promise;
    });
    await ready.promise;
    expect(state(context, categoryKey).items.size).toBe(0);
    const second = context.run(async () => {
      state(context, categoryKey).items.set('second', '2');
    });
    release.resolve();
    await Promise.all([first, second]);
    expect([...state(context, categoryKey).items.keys()]).toEqual(['first', 'second']);
  });

  it('TypeORM适配器共享事务管理器，嵌套调用不另起连接', async () => {
    class RecordEntity {}
    const scopedRepository = { scope: 'transaction' };
    const defaultRepository = { scope: 'default' };
    const manager = { getRepository: vi.fn((_entity: EntityTarget<ObjectLiteral>) => scopedRepository) };
    const source = {
      manager: { getRepository: vi.fn(() => defaultRepository) },
      transaction: vi.fn(async (_isolation: string, work: (manager: EntityManager) => Promise<unknown>) =>
        work(manager as unknown as EntityManager)
      )
    };
    const context = new TypeOrmTransactionContext(source as unknown as DataSource);
    expect(context.getRepository(RecordEntity)).toBe(defaultRepository);
    await context.run(async () => {
      expect(context.getRepository(RecordEntity)).toBe(scopedRepository);
      await context.run(async () => {
        expect(context.getRepository(RecordEntity)).toBe(scopedRepository);
      });
    });
    expect(source.transaction).toHaveBeenCalledTimes(1);
    expect(source.transaction).toHaveBeenCalledWith('READ COMMITTED', expect.any(Function));
    expect(context.getRepository(RecordEntity)).toBe(defaultRepository);
  });
});
