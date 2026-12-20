import { Inject, Injectable } from '@nestjs/common';
import type { PageQueryDto } from '#/common/dto/index.js';
import { DomainConflictError } from '#/common/errors/index.js';
import type { PageResult } from '#/common/types/index.js';
import { createPageResult } from '#/common/utils/index.js';
import { MemoryTransactionContext } from '#/shared/transactions/index.js';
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
import type { ArticleStore, ArticleTransactionRunner } from './article-repository.port.js';

interface ArticleState {
  articles: Map<string, ArticleRecord>;
  versions: Map<string, ArticleVersionRecord>;
  drafts: Map<string, ArticleDraftRecord>;
  sequences: Record<'articles' | 'versions' | 'drafts', number>;
}
const ARTICLE_STATE = Symbol('ARTICLE_STATE');

function includesText(value: string, search?: string): boolean {
  return !search || value.toLowerCase().includes(search.toLowerCase());
}

function inDateRange(date: Date | null, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  if (!date) return false;
  return (!from || date >= new Date(from)) && (!to || date <= new Date(to));
}

function page<T>(rows: T[], query: PageQueryDto): PageResult<T> {
  return createPageResult(structuredClone(rows.slice(query.skip, query.skip + query.pageSize)), rows.length, query);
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
}: ArticleVersionRecord): ArticleVersionSummary {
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
}: ArticleVersionRecord): ArticleReviewVersionSummaryRecord {
  return { id, articleId, version, title, categoryId, coverUrl, status, submittedBy, submittedByName, submittedAt };
}

function toPublicCard({ id, title, coverUrl }: ArticleRecord): PublicArticleCardRecord {
  return { id, title, coverUrl };
}

type DraftBlankState = Pick<
  ArticleDraftRecord,
  'articleId' | 'title' | 'summary' | 'bodyHtml' | 'categoryId' | 'coverUrl'
>;

/** 判断草稿是否为尚未填写内容的新文章草稿。 */
function isBlankNewDraft(draft: DraftBlankState): boolean {
  return (
    draft.articleId === null &&
    !draft.title &&
    !draft.summary &&
    !draft.bodyHtml &&
    draft.categoryId === null &&
    draft.coverUrl === null
  );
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
}: ArticleDraftRecord): ArticleDraftMetadata {
  return { id, articleId, title, categoryId, sourceVersionId, baseVersionId, revision, createdAt, updatedAt };
}

/** 保存文章、版本和草稿，事务外只读已提交数据。 */
@Injectable()
export class InMemoryArticleRepository implements ArticleStore, ArticleTransactionRunner {
  /** 注入与分类仓储共用的事务上下文。 */
  constructor(@Inject(MemoryTransactionContext) private readonly context: MemoryTransactionContext) {}

  private get state(): ArticleState {
    return this.context.getState(ARTICLE_STATE, () => ({
      articles: new Map(),
      versions: new Map(),
      drafts: new Map(),
      sequences: { articles: 0, versions: 0, drafts: 0 }
    }));
  }

  /** 在共享快照中执行原子写入，失败时回滚当前事务。 */
  run<T>(work: (store: ArticleStore) => Promise<T>): Promise<T> {
    return this.context.run(() => work(this));
  }

  /** 分页读取已发布文章的当前记录及分类 ID。 */
  async listArticles(query: ArticleQuery): Promise<PageResult<ArticleRecord>> {
    const matches = [...this.state.articles.values()].filter(item => this.matchesArticle(item, query));
    return page(
      matches.sort(
        (left, right) =>
          (right.publishedAt?.getTime() ?? 0) - (left.publishedAt?.getTime() ?? 0) || Number(right.id) - Number(left.id)
      ),
      query
    );
  }

  /** 分页读取公开文章卡片所需的最小字段。 */
  async listPublicArticles(query: PageQueryDto): Promise<PageResult<PublicArticleCardRecord>> {
    const matches = [...this.state.articles.values()]
      .filter(item => item.currentVersionId !== null && item.isOnline)
      .sort(
        (left, right) =>
          (right.publishedAt?.getTime() ?? 0) - (left.publishedAt?.getTime() ?? 0) || Number(right.id) - Number(left.id)
      )
      .map(toPublicCard);
    return page(matches, query);
  }

  /** 按提交序号倒序分页读取版本概要。 */
  async listVersions(articleId: string, query: PageQueryDto): Promise<PageResult<ArticleVersionSummary>> {
    const matches = [...this.state.versions.values()].filter(item => item.articleId === articleId);
    return page(matches.sort((left, right) => right.version - left.version).map(toVersionSummary), query);
  }

  /** 分页读取全部待审核版本概要。 */
  async listReviewVersions(query: ArticleReviewQuery): Promise<PageResult<ArticleReviewVersionSummaryRecord>> {
    const matches = [...this.state.versions.values()].filter(
      item =>
        item.status === 'pending' &&
        includesText(item.title, query.title) &&
        includesText(item.submittedByName, query.submittedByName) &&
        (query.categoryId === undefined || item.categoryId === query.categoryId) &&
        inDateRange(item.submittedAt, query.submittedFrom, query.submittedTo)
    );
    return page(
      matches
        .sort(
          (left, right) =>
            right.submittedAt.getTime() - left.submittedAt.getTime() || Number(right.id) - Number(left.id)
        )
        .map(toReviewSummary),
      query
    );
  }

  /** 分页读取本人草稿元数据，不读取正文或分类名称。 */
  async listDrafts(ownerId: string, query: ArticleDraftQuery): Promise<PageResult<ArticleDraftMetadata>> {
    const matches = [...this.state.drafts.values()].filter(
      item =>
        item.ownerId === ownerId &&
        includesText(item.title, query.title) &&
        (query.categoryId === undefined || item.categoryId === query.categoryId)
    );
    return page(
      matches
        .sort(
          (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime() || Number(right.id) - Number(left.id)
        )
        .map(toDraftMetadata),
      query
    );
  }

  /** 正式文章、草稿和待审核版本的分类引用。 */
  async hasCategoryReferences(id: string): Promise<boolean> {
    return (
      [...this.state.articles.values()].some(item => item.categoryId === id && item.currentVersionId !== null) ||
      [...this.state.drafts.values()].some(item => item.categoryId === id) ||
      [...this.state.versions.values()].some(item => item.categoryId === id && item.status === 'pending')
    );
  }

  /** 按主键读取文章，事务中使用当前快照。 */
  async findArticle(id: string, _lock = false): Promise<ArticleRecord | null> {
    return structuredClone(this.state.articles.get(id) ?? null);
  }

  /** 批量读取文章当前记录。 */
  async findArticlesByIds(ids: readonly string[]): Promise<ArticleRecord[]> {
    return [...new Set(ids)].flatMap(id => {
      const article = this.state.articles.get(id);
      return article ? [structuredClone(article)] : [];
    });
  }

  /** 新增文章当前状态，允许首次提交审核时暂未关联版本。 */
  createArticle(input: ArticleCreateInput): Promise<ArticleRecord> {
    return this.context.run(async () => {
      const article = { ...structuredClone(input), id: this.nextId('articles'), createdAt: new Date(), readCount: 0 };
      this.state.articles.set(article.id, article);
      return structuredClone(article);
    });
  }

  /** 更新已有文章的当前投影和上下架状态，保留未指定值和显式 null。 */
  updateArticle(id: string, input: ArticleUpdateInput): Promise<void> {
    return this.context.run(async () => {
      const article = this.state.articles.get(id);
      if (!article) return;
      const changes = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
      this.state.articles.set(id, { ...article, ...structuredClone(changes) });
    });
  }

  /** 原子累加上架文章的阅读量。 */
  incrementReadCount(id: string): Promise<boolean> {
    return this.context.run(async () => {
      const article = this.state.articles.get(id);
      if (!article?.isOnline) return false;
      this.state.articles.set(id, { ...article, readCount: article.readCount + 1 });
      return true;
    });
  }

  /** 查询属于指定文章的版本快照。 */
  async findVersion(articleId: string, versionId: string): Promise<ArticleVersionRecord | null> {
    const version = this.state.versions.get(versionId);
    return version?.articleId === articleId ? structuredClone(version) : null;
  }

  /** 按版本主键读取版本快照。 */
  async findVersionById(id: string, _lock = false): Promise<ArticleVersionRecord | null> {
    const version = this.state.versions.get(id);
    return version ? structuredClone(version) : null;
  }

  /** 查询提交人从指定草稿产生的历史版本。 */
  async findVersionByDraft(draftId: string, ownerId: string): Promise<ArticleVersionRecord | null> {
    const version = [...this.state.versions.values()].find(
      item => item.submittedFromDraftId === draftId && item.submittedBy === ownerId
    );
    return structuredClone(version ?? null);
  }

  /** 判断文章是否存在待审核版本。 */
  async hasPendingVersion(articleId: string): Promise<boolean> {
    return [...this.state.versions.values()].some(item => item.articleId === articleId && item.status === 'pending');
  }

  /** 读取文章下一个可用版本号。 */
  async findNextVersionNumber(articleId: string): Promise<number> {
    const max = [...this.state.versions.values()]
      .filter(item => item.articleId === articleId)
      .reduce((value, item) => Math.max(value, item.version), 0);
    return max + 1;
  }

  /** 新增版本快照，同一草稿、文章版本和待审核状态均不得重复。 */
  createVersion(input: ArticleVersionCreateInput): Promise<ArticleVersionRecord> {
    return this.context.run(async () => {
      const exists = [...this.state.versions.values()].some(
        item =>
          item.submittedFromDraftId === input.submittedFromDraftId ||
          (item.articleId === input.articleId && item.version === input.version) ||
          (item.articleId === input.articleId && item.status === 'pending' && input.status === 'pending')
      );
      if (exists) throw new DomainConflictError('文章版本');
      const version = { ...structuredClone(input), id: this.nextId('versions') };
      this.state.versions.set(version.id, version);
      return structuredClone(version);
    });
  }

  /** 更新版本审核状态和审核结果。 */
  updateVersion(id: string, input: ArticleVersionUpdateInput): Promise<void> {
    return this.context.run(async () => {
      const current = this.state.versions.get(id);
      if (!current) return;
      const changes = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
      const updated = { ...current, ...structuredClone(changes) };
      if (
        updated.status === 'pending' &&
        [...this.state.versions.values()].some(
          item => item.id !== id && item.articleId === updated.articleId && item.status === 'pending'
        )
      )
        throw new DomainConflictError('文章版本');
      this.state.versions.set(id, updated);
    });
  }

  /** 按主键和所有者查询私人草稿。 */
  async findDraft(id: string, ownerId: string, _lock = false): Promise<ArticleDraftRecord | null> {
    const draft = this.state.drafts.get(id);
    return draft?.ownerId === ownerId ? structuredClone(draft) : null;
  }

  /** 查找该编辑者为指定文章保留的草稿。 */
  async findArticleDraft(articleId: string, ownerId: string): Promise<ArticleDraftRecord | null> {
    return structuredClone(this.linkedDraft(articleId, ownerId) ?? null);
  }

  /** 查找该编辑者最早创建的空白新草稿。 */
  async findBlankNewDraft(ownerId: string): Promise<ArticleDraftRecord | null> {
    return structuredClone(this.blankNewDraft(ownerId) ?? null);
  }

  /** 新增草稿，同一编辑者对同一文章只能保留一个关联草稿，且只能保留一条空白新草稿。 */
  createDraft(input: ArticleDraftCreateInput): Promise<ArticleDraftRecord> {
    return this.context.run(async () => {
      if (input.articleId !== null && this.linkedDraft(input.articleId, input.ownerId))
        throw new DomainConflictError('文章草稿');
      if (isBlankNewDraft(input) && this.blankNewDraft(input.ownerId)) throw new DomainConflictError('文章草稿');
      const now = new Date();
      const draft = { ...structuredClone(input), id: this.nextId('drafts'), createdAt: now, updatedAt: now };
      this.state.drafts.set(draft.id, draft);
      return structuredClone(draft);
    });
  }

  /** 更新草稿内容和修订基准，不重建已删除草稿；清空内容时同样受空白草稿唯一约束限制。 */
  updateDraft(id: string, input: ArticleDraftUpdateInput): Promise<void> {
    return this.context.run(async () => {
      const draft = this.state.drafts.get(id);
      if (!draft) return;
      const updated = { ...draft, ...structuredClone(input), updatedAt: new Date() };
      if (isBlankNewDraft(updated) && this.blankNewDraft(draft.ownerId)?.id !== id)
        throw new DomainConflictError('空白草稿');
      this.state.drafts.set(id, updated);
    });
  }

  /** 物理删除指定草稿。 */
  hardDeleteDraft(id: string): Promise<void> {
    return this.context.run(async () => {
      this.state.drafts.delete(id);
    });
  }

  private nextId(table: keyof ArticleState['sequences']): string {
    return String(++this.state.sequences[table]);
  }

  private linkedDraft(articleId: string, ownerId: string): ArticleDraftRecord | undefined {
    return [...this.state.drafts.values()].find(item => item.articleId === articleId && item.ownerId === ownerId);
  }

  private blankNewDraft(ownerId: string): ArticleDraftRecord | undefined {
    return [...this.state.drafts.values()].find(item => item.ownerId === ownerId && isBlankNewDraft(item));
  }

  private matchesArticle(article: ArticleRecord, query: ArticleQuery): boolean {
    return (
      article.currentVersionId !== null &&
      (query.categoryId === undefined || article.categoryId === query.categoryId) &&
      (query.isOnline === undefined || article.isOnline === query.isOnline) &&
      includesText(article.title, query.title) &&
      includesText(article.createdByName, query.createdByName) &&
      includesText(article.publishedByName ?? '', query.publishedByName) &&
      inDateRange(article.publishedAt, query.publishedFrom, query.publishedTo)
    );
  }
}
