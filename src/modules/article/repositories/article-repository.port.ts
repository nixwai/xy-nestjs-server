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
  ArticleUpdateInput,
  ArticleVersionCreateInput,
  ArticleVersionRecord,
  ArticleVersionSummary
} from '../types/article.types.js';

/** 文章内容持久化访问令牌。 */
export const ARTICLE_STORE = Symbol('ARTICLE_STORE');
/** 文章发布事务执行令牌。 */
export const ARTICLE_TRANSACTION_RUNNER = Symbol('ARTICLE_TRANSACTION_RUNNER');

/** 维护文章内容、发布版本和私人草稿的生命周期。 */
export interface ArticleStore {
  /** 分页读取已发布文章的当前元数据。 */
  listArticles(query: ArticleQuery): Promise<PageResult<ArticleRecord>>;
  /** 分页读取指定文章的历史版本概要。 */
  listVersions(articleId: string, query: PageQueryDto): Promise<PageResult<ArticleVersionSummary>>;
  /** 仅分页读取当前编辑者的草稿概要。 */
  listDrafts(ownerId: string, query: ArticleDraftQuery): Promise<PageResult<ArticleDraftMetadata>>;
  /** 判断当前文章或草稿是否仍使用分类，不计历史快照。 */
  hasCategoryReferences(categoryId: string): Promise<boolean>;
  /** 读取正式文章，可在当前事务中锁定记录。 */
  findArticle(id: string, lock?: boolean): Promise<ArticleRecord | null>;
  /** 在首次发布事务中创建正式文章记录。 */
  createArticle(input: ArticleCreateInput): Promise<ArticleRecord>;
  /** 更新已存在文章的发布字段和上下架状态。 */
  updateArticle(id: string, input: ArticleUpdateInput): Promise<void>;
  /** 为仍在上架的文章累加一次阅读量，未更新时返回 false。 */
  incrementReadCount(id: string): Promise<boolean>;
  /** 读取指定文章的不可变历史快照。 */
  findVersion(articleId: string, versionId: string): Promise<ArticleVersionRecord | null>;
  /** 读取由该编辑者从指定草稿发布的幂等结果。 */
  findVersionByDraft(draftId: string, ownerId: string): Promise<ArticleVersionRecord | null>;
  /** 追加不可变发布版本。 */
  createVersion(input: ArticleVersionCreateInput): Promise<ArticleVersionRecord>;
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

/** 在同一事务中发布文章并维护相关资源不变量。 */
export interface ArticleTransactionRunner {
  /** 原子提交成功的回调，失败时回滚并传播错误。 */
  run<T>(work: (store: ArticleStore) => Promise<T>): Promise<T>;
}
