import type { PageQueryDto } from '#/common/dto/index.js';
import type { PageResult } from '#/common/types/index.js';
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

/** 文章内容持久化访问令牌。 */
export const ARTICLE_STORE = Symbol('ARTICLE_STORE');
/** 文章审核事务执行令牌。 */
export const ARTICLE_TRANSACTION_RUNNER = Symbol('ARTICLE_TRANSACTION_RUNNER');

/** 维护文章内容、审核版本和私人草稿的生命周期。 */
export interface ArticleStore {
  /** 分页读取已发布文章的当前元数据。 */
  listArticles(query: ArticleQuery): Promise<PageResult<ArticleRecord>>;
  /** 分页读取公开文章卡片所需的最小字段。 */
  listPublicArticles(query: PageQueryDto): Promise<PageResult<PublicArticleCardRecord>>;
  /** 分页读取指定文章的历史版本概要。 */
  listVersions(articleId: string, query: PageQueryDto): Promise<PageResult<ArticleVersionSummary>>;
  /** 分页读取全部待审核版本概要。 */
  listReviewVersions(query: ArticleReviewQuery): Promise<PageResult<ArticleReviewVersionSummaryRecord>>;
  /** 仅分页读取当前编辑者的草稿概要。 */
  listDrafts(ownerId: string, query: ArticleDraftQuery): Promise<PageResult<ArticleDraftMetadata>>;
  /** 判断当前文章、草稿或待审核版本是否仍使用分类。 */
  hasCategoryReferences(categoryId: string): Promise<boolean>;
  /** 读取文章，可在当前事务中锁定记录。 */
  findArticle(id: string, lock?: boolean): Promise<ArticleRecord | null>;
  /** 批量读取文章当前记录。 */
  findArticlesByIds(ids: readonly string[]): Promise<ArticleRecord[]>;
  /** 创建文章记录，允许创建尚未发布的文章壳。 */
  createArticle(input: ArticleCreateInput): Promise<ArticleRecord>;
  /** 更新文章当前投影和上下架状态。 */
  updateArticle(id: string, input: ArticleUpdateInput): Promise<void>;
  /** 为仍在上架的文章累加一次阅读量，未更新时返回 false。 */
  incrementReadCount(id: string): Promise<boolean>;
  /** 读取指定文章的版本快照。 */
  findVersion(articleId: string, versionId: string): Promise<ArticleVersionRecord | null>;
  /** 按版本主键读取版本快照，可锁定记录。 */
  findVersionById(id: string, lock?: boolean): Promise<ArticleVersionRecord | null>;
  /** 读取由该编辑者从指定草稿提交的版本。 */
  findVersionByDraft(draftId: string, ownerId: string): Promise<ArticleVersionRecord | null>;
  /** 判断文章是否存在待审核版本。 */
  hasPendingVersion(articleId: string): Promise<boolean>;
  /** 读取文章下一个可用版本号。 */
  findNextVersionNumber(articleId: string): Promise<number>;
  /** 追加不可变版本快照。 */
  createVersion(input: ArticleVersionCreateInput): Promise<ArticleVersionRecord>;
  /** 更新版本审核状态和审核结果。 */
  updateVersion(id: string, input: ArticleVersionUpdateInput): Promise<void>;
  /** 读取仅属于当前编辑者的草稿，可锁定修订。 */
  findDraft(id: string, ownerId: string, lock?: boolean): Promise<ArticleDraftRecord | null>;
  /** 查找编辑者为同一篇文章保留的草稿。 */
  findArticleDraft(articleId: string, ownerId: string): Promise<ArticleDraftRecord | null>;
  /** 查找编辑者尚未填写内容的新文章草稿。 */
  findBlankNewDraft(ownerId: string): Promise<ArticleDraftRecord | null>;
  /** 创建新的个人草稿。 */
  createDraft(input: ArticleDraftCreateInput): Promise<ArticleDraftRecord>;
  /** 更新存在的草稿内容和修订号，不执行插入。 */
  updateDraft(id: string, input: ArticleDraftUpdateInput): Promise<void>;
  /** 硬删除个人草稿，不删除正式文章或媒体。 */
  hardDeleteDraft(id: string): Promise<void>;
}

/** 在同一事务中维护文章、版本和草稿不变量。 */
export interface ArticleTransactionRunner {
  /** 原子提交成功的回调，失败时回滚并传播错误。 */
  run<T>(work: (store: ArticleStore) => Promise<T>): Promise<T>;
}
