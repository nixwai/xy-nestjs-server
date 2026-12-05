import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable } from '@nestjs/common';

/** 为内存适配器提供跨资源共享、失败可回滚的事务快照。 */
@Injectable()
export class MemoryTransactionContext {
  private committed = new Map<symbol, unknown>();
  private readonly active = new AsyncLocalStorage<Map<symbol, unknown>>();
  private pending = Promise.resolve();

  /** 获取当前事务的资源状态，未开启事务时读取已提交状态。 */
  getState<T>(key: symbol, initialize: () => T): T {
    const state = this.active.getStore() ?? this.committed;
    if (!state.has(key)) state.set(key, initialize());
    return state.get(key) as T;
  }

  /** 复用当前事务；最外层写入串行执行并一次提交全部资源状态。 */
  run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active.getStore()) return work();
    const next = this.pending.then(async () => {
      const snapshot = new Map([...this.committed].map(([key, value]) => [key, structuredClone(value)]));
      const result = await this.active.run(snapshot, work);
      this.committed = snapshot;
      return result;
    });
    // 调用方继续收到原错误，后续事务不因前一次失败而中断排队。
    this.pending = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}
