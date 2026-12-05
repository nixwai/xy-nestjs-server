import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { shouldLoadDatabaseModule } from '../config/configuration.js';
import { DatabaseModule } from './database/database.module.js';
import { AdminRoleAssignmentEntity } from '../modules/admin/entities/admin-role-assignment.entity.js';
import { AdminSessionEntity } from '../modules/admin/entities/admin-session.entity.js';
import { AdminEntity } from '../modules/admin/entities/admin.entity.js';
import { AuditLogEntity } from '../modules/audit/entities/audit-log.entity.js';
import { PermissionEntity } from '../modules/permission/entities/permission.entity.js';
import { RolePermissionAssignmentEntity } from '../modules/role/entities/role-permission-assignment.entity.js';
import { RoleEntity } from '../modules/role/entities/role.entity.js';
import { MenuEntity } from '../modules/menu/entities/menu.entity.js';
import { AssetFolderEntity } from '../modules/asset/entities/asset-folder.entity.js';
import { AssetImageEntity } from '../modules/asset/entities/asset-image.entity.js';
import { UserEntity } from '../modules/user/entities/user.entity.js';
import { UserSessionEntity } from '../modules/user/entities/user-session.entity.js';
import { ADMIN_REPOSITORY, ADMIN_TRANSACTION_RUNNER } from '../modules/admin/repositories/admin-repository.port.js';
import { InMemoryAdminRepository } from '../modules/admin/repositories/in-memory-admin.repository.js';
import { TypeOrmAdminRepository } from '../modules/admin/repositories/typeorm-admin.repository.js';
import { InMemoryAdminTransactionRunner } from '../modules/admin/repositories/in-memory-admin-transaction-runner.js';
import { TypeOrmAdminTransactionRunner } from '../modules/admin/repositories/typeorm-admin-transaction-runner.js';
import { AUTH_SESSION_REPOSITORY } from '../modules/auth/admin/repositories/auth-session-repository.port.js';
import { InMemoryAuthSessionRepository } from '../modules/auth/admin/repositories/in-memory-auth-session.repository.js';
import { TypeOrmAuthSessionRepository } from '../modules/auth/admin/repositories/typeorm-auth-session.repository.js';
import { USER_AUTH_SESSION_REPOSITORY } from '../modules/auth/user/repositories/user-auth-session-repository.port.js';
import { InMemoryUserAuthSessionRepository } from '../modules/auth/user/repositories/in-memory-user-auth-session.repository.js';
import { TypeOrmUserAuthSessionRepository } from '../modules/auth/user/repositories/typeorm-user-auth-session.repository.js';
import { ROLE_REPOSITORY } from '../modules/role/repositories/role-repository.port.js';
import { InMemoryRoleRepository } from '../modules/role/repositories/in-memory-role.repository.js';
import { TypeOrmRoleRepository } from '../modules/role/repositories/typeorm-role.repository.js';
import { PERMISSION_REPOSITORY } from '../modules/permission/repositories/permission-repository.port.js';
import { InMemoryPermissionRepository } from '../modules/permission/repositories/in-memory-permission.repository.js';
import { TypeOrmPermissionRepository } from '../modules/permission/repositories/typeorm-permission.repository.js';
import { MENU_REPOSITORY } from '../modules/menu/repositories/menu-repository.port.js';
import { InMemoryMenuRepository } from '../modules/menu/repositories/in-memory-menu.repository.js';
import { TypeOrmMenuRepository } from '../modules/menu/repositories/typeorm-menu.repository.js';
import { ASSET_FOLDER_REPOSITORY } from '../modules/asset/repositories/asset-repository.port.js';
import { ASSET_IMAGE_REPOSITORY } from '../modules/asset/repositories/asset-image-repository.port.js';
import { InMemoryAssetFolderRepository } from '../modules/asset/repositories/in-memory-asset.repository.js';
import { TypeOrmAssetFolderRepository } from '../modules/asset/repositories/typeorm-asset.repository.js';
import { InMemoryAssetImageRepository } from '../modules/asset/repositories/in-memory-asset-image.repository.js';
import { TypeOrmAssetImageRepository } from '../modules/asset/repositories/typeorm-asset-image.repository.js';
import { USER_REPOSITORY } from '../modules/user/repositories/user-repository.port.js';
import { InMemoryUserRepository } from '../modules/user/repositories/in-memory-user.repository.js';
import { TypeOrmUserRepository } from '../modules/user/repositories/typeorm-user.repository.js';
import { ArticleCategoryEntity } from '../modules/article-category/entities/article-category.entity.js';
import { ArticleDraftEntity } from '../modules/article/entities/article-draft.entity.js';
import { ArticleEntity } from '../modules/article/entities/article.entity.js';
import { ArticleVersionEntity } from '../modules/article/entities/article-version.entity.js';
import { ARTICLE_STORE, ARTICLE_TRANSACTION_RUNNER } from '../modules/article/repositories/article-repository.port.js';
import { InMemoryArticleRepository } from '../modules/article/repositories/in-memory-article.repository.js';
import { TypeOrmArticleRepository } from '../modules/article/repositories/typeorm-article.repository.js';
import { TypeOrmArticleTransactionRunner } from '../modules/article/repositories/typeorm-article-transaction-runner.js';
import {
  ARTICLE_CATEGORY_STORE,
  ARTICLE_CATEGORY_REFERENCES,
  ARTICLE_CATEGORY_TRANSACTION_RUNNER
} from '../modules/article-category/repositories/article-category-repository.port.js';
import { ArticleCategoryReferenceService } from '../modules/article/article-category-reference.service.js';
import { InMemoryArticleCategoryRepository } from '../modules/article-category/repositories/in-memory-article-category.repository.js';
import { TypeOrmArticleCategoryRepository } from '../modules/article-category/repositories/typeorm-article-category.repository.js';
import { TypeOrmArticleCategoryTransactionRunner } from '../modules/article-category/repositories/typeorm-article-category-transaction-runner.js';
import { MemoryTransactionContext, TypeOrmTransactionContext } from './transactions/index.js';

const databaseEnabled = shouldLoadDatabaseModule();
const databaseEntities = [
  AdminEntity,
  AdminRoleAssignmentEntity,
  AdminSessionEntity,
  AuditLogEntity,
  PermissionEntity,
  RolePermissionAssignmentEntity,
  RoleEntity,
  MenuEntity,
  AssetFolderEntity,
  AssetImageEntity,
  UserEntity,
  UserSessionEntity,
  ArticleCategoryEntity,
  ArticleDraftEntity,
  ArticleEntity,
  ArticleVersionEntity
];

/** 统一装配数据库和内存持久化实现。 */
@Global()
@Module({
  imports: [
    ...(databaseEnabled ? [DatabaseModule] : []),
    ...(databaseEnabled ? [TypeOrmModule.forFeature(databaseEntities)] : [])
  ],
  providers: [
    { provide: ARTICLE_CATEGORY_REFERENCES, useClass: ArticleCategoryReferenceService },
    {
      provide: ADMIN_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmAdminRepository : InMemoryAdminRepository
    },
    {
      provide: ADMIN_TRANSACTION_RUNNER,
      useClass: databaseEnabled ? TypeOrmAdminTransactionRunner : InMemoryAdminTransactionRunner
    },
    {
      provide: AUTH_SESSION_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmAuthSessionRepository : InMemoryAuthSessionRepository
    },
    {
      provide: USER_AUTH_SESSION_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmUserAuthSessionRepository : InMemoryUserAuthSessionRepository
    },
    {
      provide: USER_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmUserRepository : InMemoryUserRepository
    },
    {
      provide: ROLE_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmRoleRepository : InMemoryRoleRepository
    },
    {
      provide: PERMISSION_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmPermissionRepository : InMemoryPermissionRepository
    },
    {
      provide: MENU_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmMenuRepository : InMemoryMenuRepository
    },
    {
      provide: ASSET_FOLDER_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmAssetFolderRepository : InMemoryAssetFolderRepository
    },
    {
      provide: ASSET_IMAGE_REPOSITORY,
      useClass: databaseEnabled ? TypeOrmAssetImageRepository : InMemoryAssetImageRepository
    },
    ...(databaseEnabled
      ? [
          TypeOrmTransactionContext,
          { provide: ARTICLE_CATEGORY_STORE, useClass: TypeOrmArticleCategoryRepository },
          { provide: ARTICLE_CATEGORY_TRANSACTION_RUNNER, useClass: TypeOrmArticleCategoryTransactionRunner },
          { provide: ARTICLE_STORE, useClass: TypeOrmArticleRepository },
          { provide: ARTICLE_TRANSACTION_RUNNER, useClass: TypeOrmArticleTransactionRunner }
        ]
      : [
          MemoryTransactionContext,
          InMemoryArticleCategoryRepository,
          { provide: ARTICLE_CATEGORY_STORE, useExisting: InMemoryArticleCategoryRepository },
          { provide: ARTICLE_CATEGORY_TRANSACTION_RUNNER, useExisting: InMemoryArticleCategoryRepository },
          InMemoryArticleRepository,
          { provide: ARTICLE_STORE, useExisting: InMemoryArticleRepository },
          { provide: ARTICLE_TRANSACTION_RUNNER, useExisting: InMemoryArticleRepository }
        ])
  ],
  exports: [
    ADMIN_REPOSITORY,
    ADMIN_TRANSACTION_RUNNER,
    AUTH_SESSION_REPOSITORY,
    USER_AUTH_SESSION_REPOSITORY,
    USER_REPOSITORY,
    ROLE_REPOSITORY,
    PERMISSION_REPOSITORY,
    MENU_REPOSITORY,
    ASSET_FOLDER_REPOSITORY,
    ASSET_IMAGE_REPOSITORY,
    ARTICLE_STORE,
    ARTICLE_TRANSACTION_RUNNER,
    ARTICLE_CATEGORY_STORE,
    ARTICLE_CATEGORY_TRANSACTION_RUNNER,
    ARTICLE_CATEGORY_REFERENCES
  ]
})
export class PersistenceModule {}
