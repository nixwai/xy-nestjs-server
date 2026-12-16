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
  ArticleUpdateInput,
  ArticleVersionCreateInput,
  ArticleVersionRecord,
  ArticleVersionSummary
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
function inDateRange(date: Date, from?: string, to?: string): boolean {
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
  publishedBy,
  publishedByName,
  publishedAt
}: ArticleVersionRecord): ArticleVersionSummary {
  return { id, articleId, version, title, sourceVersionId, publishedBy, publishedByName, publishedAt };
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
        (left, right) => right.publishedAt.getTime() - left.publishedAt.getTime() || Number(right.id) - Number(left.id)
      ),
      query
    );
  }

  /** 按发布序号倒序分页读取历史版本概要。 */
  async listVersions(articleId: string, query: PageQueryDto): Promise<PageResult<ArticleVersionSummary>> {
    const matches = [...this.state.versions.values()].filter(item => item.articleId === articleId);
    return page(matches.sort((left, right) => right.version - left.version).map(toVersionSummary), query);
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

  /** 检查当前文章和草稿的分类引用，不检查发布历史。 */
  async hasCategoryReferences(id: string): Promise<boolean> {
    return (
      [...this.state.articles.values()].some(item => item.categoryId === id) ||
      [...this.state.drafts.values()].some(item => item.categoryId === id)
    );
  }

  /** 按主键读取文章，事务中使用当前快照。 */
  async findArticle(id: string, _lock = false): Promise<ArticleRecord | null> {
    return structuredClone(this.state.articles.get(id) ?? null);
  }

  /** 新增文章当前状态，允许首次发布时暂未关联版本。 */
  createArticle(input: ArticleCreateInput): Promise<ArticleRecord> {
    return this.context.run(async () => {
      const article = { ...structuredClone(input), id: this.nextId('articles'), createdAt: new Date(), readCount: 0 };
      this.state.articles.set(article.id, article);
      return structuredClone(article);
    });
  }

  /** 更新已有文章的发布字段，保留未指定值和显式下线状态。 */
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

  /** 查询属于指定文章的完整发布快照。 */
  async findVersion(articleId: string, versionId: string): Promise<ArticleVersionRecord | null> {
    const version = this.state.versions.get(versionId);
    return version?.articleId === articleId ? structuredClone(version) : null;
  }

  /** 查询发布人从指定草稿产生的历史版本。 */
  async findVersionByDraft(draftId: string, ownerId: string): Promise<ArticleVersionRecord | null> {
    const version = [...this.state.versions.values()].find(
      item => item.publishedFromDraftId === draftId && item.publishedBy === ownerId
    );
    return structuredClone(version ?? null);
  }

  /** 新增发布快照，同一草稿和文章内版本号均不得重复。 */
  createVersion(input: ArticleVersionCreateInput): Promise<ArticleVersionRecord> {
    return this.context.run(async () => {
      const exists = [...this.state.versions.values()].some(
        item =>
          item.publishedFromDraftId === input.publishedFromDraftId ||
          (item.articleId === input.articleId && item.version === input.version)
      );
      if (exists) throw new DomainConflictError('文章版本');
      const version = { ...structuredClone(input), id: this.nextId('versions') };
      this.state.versions.set(version.id, version);
      return structuredClone(version);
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
      includesText(article.publishedByName, query.publishedByName) &&
      inDateRange(article.publishedAt, query.publishedFrom, query.publishedTo)
    );
  }
}
