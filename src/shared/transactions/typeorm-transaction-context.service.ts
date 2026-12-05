import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager, EntityTarget, ObjectLiteral, Repository } from 'typeorm';

/** 将一次业务事务的管理器绑定到其异步调用范围。 */
@Injectable()
export class TypeOrmTransactionContext {
  private readonly active = new AsyncLocalStorage<EntityManager>();

  /** 注入应用数据库连接。 */
  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  /** 获取当前事务连接上的实体仓储，事务外使用普通管理器。 */
  getRepository<T extends ObjectLiteral>(entity: EntityTarget<T>): Repository<T> {
    return (this.active.getStore() ?? this.source.manager).getRepository(entity);
  }

  /** 复用已有事务，或以READ COMMITTED隔离级别开启原子操作。 */
  run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active.getStore()) return work();
    return this.source.transaction('READ COMMITTED', manager => this.active.run(manager, work));
  }
}
