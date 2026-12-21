import { Inject, Injectable } from '@nestjs/common';
import { IsNull, Not } from 'typeorm';
import type {
  ObjectLiteral,
  QueryDeepPartialEntity,
  Repository,
  SelectQueryBuilder,
  WhereExpressionBuilder
} from 'typeorm';
import type { PageQueryDto } from '#/common/dto/index.js';
import { DomainConflictError } from '#/common/errors/index.js';
import type { PageResult } from '#/common/types/index.js';
import { createPageResult, getMysqlDuplicateKey } from '#/common/utils/index.js';
import { TypeOrmTransactionContext } from '#/shared/transactions/index.js';
import { ArticleDraftEntity } from '../entities/article-draft.entity.js';
import { ArticleEntity } from '../entities/article.entity.js';
import { ArticleVersionEntity } from '../entities/article-version.entity.js';
import type {
  ArticleCreateInput,
  ArticleDraftCreateInput,
  ArticleDraftMetadata,
  ArticleDraftQuery,
  ArticleDraftRecord,
  ArticleDraftUpdateInput,
  ArticleQuery,
  ArticleRecord,
  ArticleReviewQuery,
  ArticleReviewVersionSummaryRecord,
  ArticleUpdateInput,
  ArticleVersionCreateInput,
  ArticleVersionRecord,
  ArticleVersionSummary,
  ArticleVersionUpdateInput,
  PublicArticleCardRecord
} from '../types/article.types.js';
import type { ArticleStore } from './article-repository.port.js';

const versionSummaryColumns = [
  'version.id',
  'version.articleId',
  'version.version',
  'version.title',
  'version.sourceVersionId',
  'version.status',
  'version.submittedBy',
  'version.submittedByName',
  'version.submittedAt',
  'version.publishedBy',
  'version.publishedByName',
  'version.publishedAt',
  'version.rejectedBy',
  'version.rejectedByName',
  'version.rejectedAt',
  'version.rejectReason'
];
const reviewSummaryColumns = [
  'version.id',
  'version.articleId',
  'version.version',
  'version.title',
  'version.categoryId',
  'version.coverUrl',
  'version.status',
  'version.submittedBy',
  'version.submittedByName',
  'version.submittedAt'
];
const draftSummaryColumns = [
  'draft.id',
  'draft.articleId',
  'draft.title',
  'draft.categoryId',
  'draft.sourceVersionId',
  'draft.baseVersionId',
  'draft.revision',
  'draft.createdAt',
  'draft.updatedAt'
];

/** 按不区分大小写的字面子串匹配，百分号和下划线不作为通配符。 */
function filterContains(builder: WhereExpressionBuilder, column: string, parameter: string, value?: string): void {
  if (value) {
    builder.andWhere(`LOCATE(CAST(LOWER(:${parameter}) AS BINARY), CAST(LOWER(${column}) AS BINARY)) > 0`, {
      [parameter]: value
    });
  }
}

function filterDateRange(builder: WhereExpressionBuilder, column: string, from?: string, to?: string): void {
  if (from) builder.andWhere(`${column} >= :from`, { from: new Date(from) });
  if (to) builder.andWhere(`${column} <= :to`, { to: new Date(to) });
}

function toArticleRecord({
  id,
  title,
  categoryId,
  coverUrl,
  currentVersionId,
  version,
  isOnline,
  readCount,
  createdBy,
  createdByName,
  createdAt,
  publishedBy,
  publishedByName,
  publishedAt,
  onlineChangedBy,
  onlineChangedByName,
  onlineChangedAt
}: ArticleEntity): ArticleRecord {
  return {
    id,
    title,
    categoryId,
    coverUrl,
    currentVersionId,
    version,
    isOnline,
    readCount,
    createdBy,
    createdByName,
    createdAt,
    publishedBy,
    publishedByName,
    publishedAt,
    onlineChangedBy,
    onlineChangedByName,
    onlineChangedAt
  };
}

function toVersionSummary({
  id,
  articleId,
  version,
  title,
  sourceVersionId,
  status,
  submittedBy,
  submittedByName,
  submittedAt,
  publishedBy,
  publishedByName,
  publishedAt,
  rejectedBy,
  rejectedByName,
  rejectedAt,
  rejectReason
}: ArticleVersionEntity): ArticleVersionSummary {
  return {
    id,
    articleId,
    version,
    title,
    sourceVersionId,
    status,
    submittedBy,
    submittedByName,
    submittedAt,
    publishedBy,
    publishedByName,
    publishedAt,
    rejectedBy,
    rejectedByName,
    rejectedAt,
    rejectReason
  };
}

function toVersionRecord(entity: ArticleVersionEntity): ArticleVersionRecord {
  const { summary, categoryId, coverUrl, bodyHtml, baseVersionId, submittedFromDraftId } = entity;
  return { ...toVersionSummary(entity), summary, categoryId, coverUrl, bodyHtml, baseVersionId, submittedFromDraftId };
}

function toReviewSummary({
  id,
  articleId,
  version,
  title,
  categoryId,
  coverUrl,
  status,
  submittedBy,
  submittedByName,
  submittedAt
}: ArticleVersionEntity): ArticleReviewVersionSummaryRecord {
  return { id, articleId, version, title, categoryId, coverUrl, status, submittedBy, submittedByName, submittedAt };
}

function toDraftMetadata({
  id,
  articleId,
  title,
  categoryId,
  sourceVersionId,
  baseVersionId,
  revision,
  createdAt,
  updatedAt
}: ArticleDraftEntity): ArticleDraftMetadata {
  return { id, articleId, title, categoryId, sourceVersionId, baseVersionId, revision, createdAt, updatedAt };
}

function toDraftRecord(entity: ArticleDraftEntity): ArticleDraftRecord {
  const { ownerId, summary, coverUrl, bodyHtml, contentSha1 } = entity;
  return { ...toDraftMetadata(entity), ownerId, summary, coverUrl, bodyHtml, contentSha1 };
}

function selectRow<T extends ObjectLiteral>(builder: SelectQueryBuilder<T>, lock: boolean): Promise<T | null> {
  if (lock) builder.setLock('pessimistic_write');
  return builder.getOne();
}

/** 单行插入直接读取驱动返回的 bigint 主键，避免对字符串主键做数字偏移。 */
async function insertRow<T extends ObjectLiteral>(
  repository: Repository<T>,
  input: QueryDeepPartialEntity<T>
): Promise<string> {
  const { raw } = await repository.createQueryBuilder().insert().values(input).updateEntity(false).execute();
  const id: unknown = raw?.insertId;
  if (typeof id !== 'string' && typeof id !== 'number') throw new Error('文章记录插入未返回主键');
  return String(id);
}

function rethrowDuplicate(error: unknown, resource: string): never {
  if (getMysqlDuplicateKey(error)) throw new DomainConflictError(resource);
  throw error;
}

/** 通过 MySQL 仓储读写文章；锁定读取使用当前仓储所属的事务。 */
@Injectable()
export class TypeOrmArticleRepository implements ArticleStore {
  /** 注入当前异步事务使用的数据库上下文。 */
  constructor(@Inject(TypeOrmTransactionContext) private readonly context: TypeOrmTransactionContext) {}

  private get articles(): Repository<ArticleEntity> {
    return this.context.getRepository(ArticleEntity);
  }
  private get versions(): Repository<ArticleVersionEntity> {
    return this.context.getRepository(ArticleVersionEntity);
  }
  private get drafts(): Repository<ArticleDraftEntity> {
    return this.context.getRepository(ArticleDraftEntity);
  }

  /** 分页读取已发布文章的当前记录，不访问分类数据。 */
  async listArticles(query: ArticleQuery): Promise<PageResult<ArticleRecord>> {
    const builder = this.articles.createQueryBuilder('article').where('article.currentVersionId IS NOT NULL');
    filterContains(builder, 'article.title', 'title', query.title);
    filterContains(builder, 'article.createdByName', 'createdByName', query.createdByName);
    filterContains(builder, 'article.publishedByName', 'publishedByName', query.publishedByName);
    filterDateRange(builder, 'article.publishedAt', query.publishedFrom, query.publishedTo);
    if (query.categoryId !== undefined)
      builder.andWhere('article.categoryId = :categoryId', { categoryId: query.categoryId });
    if (query.isOnline !== undefined) builder.andWhere('article.isOnline = :isOnline', { isOnline: query.isOnline });
    const total = await builder.getCount();
    const items = await builder
      .orderBy('article.publishedAt', 'DESC')
      .addOrderBy('article.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getMany();
    return createPageResult(items.map(toArticleRecord), total, query);
  }

  /** 分页读取公开文章卡片所需的最小字段。 */
  async listPublicArticles(query: PageQueryDto): Promise<PageResult<PublicArticleCardRecord>> {
    const [items, total] = await this.articles
      .createQueryBuilder('article')
      .select(['article.id', 'article.title', 'article.coverUrl'])
      .where('article.currentVersionId IS NOT NULL')
      .andWhere('article.isOnline = :isOnline', { isOnline: true })
      .orderBy('article.publishedAt', 'DESC')
      .addOrderBy('article.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return createPageResult(
      items.map(({ id, title, coverUrl }) => ({ id, title, coverUrl })),
      total,
      query
    );
  }

  /** 按发布序号倒序分页读取版本概要，不读取正文及其他内容字段。 */
  async listVersions(articleId: string, query: PageQueryDto): Promise<PageResult<ArticleVersionSummary>> {
    const [items, total] = await this.versions
      .createQueryBuilder('version')
      .select(versionSummaryColumns)
      .where('version.articleId = :articleId', { articleId })
      .orderBy('version.version', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return createPageResult(items.map(toVersionSummary), total, query);
  }

  /** 分页读取全部待审核版本概要。 */
  async listReviewVersions(query: ArticleReviewQuery): Promise<PageResult<ArticleReviewVersionSummaryRecord>> {
    const builder = this.versions
      .createQueryBuilder('version')
      .select(reviewSummaryColumns)
      .where('version.status = :status', { status: 'pending' });
    filterContains(builder, 'version.title', 'title', query.title);
    filterContains(builder, 'version.submittedByName', 'submittedByName', query.submittedByName);
    filterDateRange(builder, 'version.submittedAt', query.submittedFrom, query.submittedTo);
    if (query.categoryId !== undefined)
      builder.andWhere('version.categoryId = :categoryId', { categoryId: query.categoryId });
    const [items, total] = await builder
      .orderBy('version.submittedAt', 'DESC')
      .addOrderBy('version.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return createPageResult(items.map(toReviewSummary), total, query);
  }

  /** 分页读取本人草稿元数据，不读取内容或分类名称。 */
  async listDrafts(ownerId: string, query: ArticleDraftQuery): Promise<PageResult<ArticleDraftMetadata>> {
    const builder = this.drafts
      .createQueryBuilder('draft')
      .select(draftSummaryColumns)
      .where('draft.ownerId = :ownerId', { ownerId });
    filterContains(builder, 'draft.title', 'title', query.title);
    if (query.categoryId !== undefined)
      builder.andWhere('draft.categoryId = :categoryId', { categoryId: query.categoryId });
    const total = await builder.getCount();
    const items = await builder
      .orderBy('draft.updatedAt', 'DESC')
      .addOrderBy('draft.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getMany();
    return createPageResult(items.map(toDraftMetadata), total, query);
  }

  /** 正式文章、草稿和待审核版本对分类的引用。 */
  async hasCategoryReferences(id: string): Promise<boolean> {
    return (
      (await this.articles.existsBy({ categoryId: id, currentVersionId: Not(IsNull()) })) ||
      (await this.drafts.existsBy({ categoryId: id })) ||
      (await this.versions.existsBy({ categoryId: id, status: 'pending' }))
    );
  }

  /** 按主键读取文章，可锁定该文章行。 */
  async findArticle(id: string, lock = false): Promise<ArticleRecord | null> {
    const article = await selectRow(
      this.articles.createQueryBuilder('article').where('article.id = :id', { id }),
      lock
    );
    return article ? toArticleRecord(article) : null;
  }

  /** 批量读取文章当前记录。 */
  async findArticlesByIds(ids: readonly string[]): Promise<ArticleRecord[]> {
    const uniqueIds = [...new Set(ids)];
    if (!uniqueIds.length) return [];
    const items = await this.articles
      .createQueryBuilder('article')
      .where('article.id IN (:...ids)', { ids: uniqueIds })
      .getMany();
    return items.map(toArticleRecord);
  }

  /** 新增文章当前状态，首次提交审核时允许暂未关联版本。 */
  async createArticle(input: ArticleCreateInput): Promise<ArticleRecord> {
    const id = await insertRow(this.articles, input);
    return toArticleRecord(await this.articles.findOneByOrFail({ id }));
  }

  /** 更新指定文章的当前投影和上下架状态。 */
  async updateArticle(id: string, input: ArticleUpdateInput): Promise<void> {
    if (Object.values(input).some(value => value !== undefined)) await this.articles.update(id, input);
  }

  /** 原子累加上架文章的阅读量。 */
  async incrementReadCount(id: string): Promise<boolean> {
    const { affected } = await this.articles.increment({ id, isOnline: true }, 'readCount', 1);
    return affected === 1;
  }

  /** 按文章及版本 ID 查询版本快照。 */
  async findVersion(articleId: string, versionId: string): Promise<ArticleVersionRecord | null> {
    const version = await this.versions.findOneBy({ articleId, id: versionId });
    return version ? toVersionRecord(version) : null;
  }

  /** 按版本主键读取版本快照，可锁定该行。 */
  async findVersionById(id: string, lock = false): Promise<ArticleVersionRecord | null> {
    const version = await selectRow(
      this.versions.createQueryBuilder('version').where('version.id = :id', { id }),
      lock
    );
    return version ? toVersionRecord(version) : null;
  }

  /** 普通读取由该编辑者从指定草稿提交的版本。 */
  async findVersionByDraft(draftId: string, ownerId: string): Promise<ArticleVersionRecord | null> {
    const version = await this.versions.findOneBy({ submittedFromDraftId: draftId, submittedBy: ownerId });
    return version ? toVersionRecord(version) : null;
  }

  /** 判断文章是否存在待审核版本。 */
  hasPendingVersion(articleId: string): Promise<boolean> {
    return this.versions.existsBy({ articleId, status: 'pending' });
  }

  /** 读取文章下一个可用版本号。 */
  async findNextVersionNumber(articleId: string): Promise<number> {
    const result = await this.versions
      .createQueryBuilder('version')
      .select('MAX(version.version)', 'maxVersion')
      .where('version.articleId = :articleId', { articleId })
      .getRawOne<{ maxVersion: string | number | null }>();
    return Number(result?.maxVersion ?? 0) + 1;
  }

  /** 插入完整版本快照，不覆盖历史版本。 */
  async createVersion(input: ArticleVersionCreateInput): Promise<ArticleVersionRecord> {
    try {
      const id = await insertRow(this.versions, input);
      return { ...input, id };
    } catch (error) {
      rethrowDuplicate(error, '文章版本');
    }
  }

  /** 更新版本审核状态和审核结果。 */
  async updateVersion(id: string, input: ArticleVersionUpdateInput): Promise<void> {
    if (!Object.values(input).some(value => value !== undefined)) return;
    try {
      await this.versions.update(id, input);
    } catch (error) {
      rethrowDuplicate(error, '文章版本');
    }
  }

  /** 读取本人草稿，写操作可锁定该草稿行。 */
  async findDraft(id: string, ownerId: string, lock = false): Promise<ArticleDraftRecord | null> {
    const builder = this.drafts
      .createQueryBuilder('draft')
      .where('draft.id = :id', { id })
      .andWhere('draft.ownerId = :ownerId', { ownerId });
    const draft = await selectRow(builder, lock);
    return draft ? toDraftRecord(draft) : null;
  }

  /** 查找本人关联草稿，不在持有文章锁时追加草稿锁。 */
  async findArticleDraft(articleId: string, ownerId: string): Promise<ArticleDraftRecord | null> {
    const draft = await this.drafts.findOneBy({ articleId, ownerId });
    return draft ? toDraftRecord(draft) : null;
  }

  /** 按数据库生成的空白标记查找本人未填写内容的新文章草稿。 */
  async findBlankNewDraft(ownerId: string): Promise<ArticleDraftRecord | null> {
    const draft = await this.drafts
      .createQueryBuilder('draft')
      .where('draft.ownerId = :ownerId', { ownerId })
      .andWhere('draft.blankMarker = 1')
      .getOne();
    return draft ? toDraftRecord(draft) : null;
  }

  /** 插入私有草稿，关联文章的草稿与空白新草稿均不得重复。 */
  async createDraft(input: ArticleDraftCreateInput): Promise<ArticleDraftRecord> {
    try {
      const id = await insertRow(this.drafts, input);
      return toDraftRecord(await this.drafts.findOneByOrFail({ id }));
    } catch (error) {
      rethrowDuplicate(error, '文章草稿');
    }
  }

  /** 只更新已存在的草稿，不会插回已删除的草稿；清空内容命中空白草稿唯一约束时转换为领域冲突。 */
  async updateDraft(id: string, input: ArticleDraftUpdateInput): Promise<void> {
    try {
      await this.drafts.update(id, { ...input, updatedAt: () => 'CURRENT_TIMESTAMP(3)' });
    } catch (error) {
      rethrowDuplicate(error, '空白草稿');
    }
  }

  /** 物理删除草稿。 */
  async hardDeleteDraft(id: string): Promise<void> {
    await this.drafts.delete(id);
  }
}
