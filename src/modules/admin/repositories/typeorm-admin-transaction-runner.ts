import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AdminRoleAssignmentEntity } from '../entities/admin-role-assignment.entity.js';
import { AdminSessionEntity } from '../entities/admin-session.entity.js';
import { AdminEntity } from '../entities/admin.entity.js';
import type { AdminRepository, AdminTransactionRunner } from './admin-repository.port.js';
import { TypeOrmAdminRepository } from './typeorm-admin.repository.js';
/** 在 TypeORM 事务中执行管理员账户写入，并为回调提供绑定同一事务的仓储。 */
@Injectable()
export class TypeOrmAdminTransactionRunner implements AdminTransactionRunner {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  /** 在数据库事务中执行管理员写入回调，并传入绑定该事务的仓储。 */
  async run<T>(work: (repository: AdminRepository) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(async manager =>
      work(
        new TypeOrmAdminRepository(
          manager.getRepository(AdminEntity),
          manager.getRepository(AdminRoleAssignmentEntity),
          manager.getRepository(AdminSessionEntity)
        )
      )
    );
  }
}
