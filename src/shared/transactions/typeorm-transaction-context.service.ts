import { AsyncLocalStorage } from 'node:async_hooks';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager, EntityTarget, ObjectLiteral, Repository } from 'typeorm';

/** 将一次业务事务的管理器绑定到其异步调用范围。 */
@Injectable()
export class TypeOrmTransactionContext {
  private readonly active = new AsyncLocalStorage<EntityManager>();

  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  /** 获取当前事务连接上的实体仓储，事务外使用普通管理器。 */
  getRepository<T extends ObjectLiteral>(entity: EntityTarget<T>): Repository<T> {
    return (this.active.getStore() ?? this.source.manager).getRepository(entity);
  }

  /** 复用当前异步调用范围内的事务；否则以 READ COMMITTED 隔离级别开启事务。 */
  run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active.getStore()) return work();
    return this.source.transaction('READ COMMITTED', manager => this.active.run(manager, work));
  }
}
