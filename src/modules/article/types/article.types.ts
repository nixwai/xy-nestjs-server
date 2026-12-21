import type { PageQueryDto } from '#/common/dto/index.js';

/** 文章版本审核状态。 */
export type ArticleVersionStatus = 'pending' | 'published' | 'rejected';

/** 文章草稿和发布版本共用的内容字段。 */
export interface ArticleContent {
  /** 用户编辑的文章标题。 */
  title: string;
  /** 可选的文章摘要。 */
  summary: string;
  /** 所选分类的稳定主键。 */
  categoryId: string | null;
  /** 封面的无域名存储路径。 */
  coverUrl: string | null;
  /** 经过白名单清理的正文 HTML。 */
  bodyHtml: string;
}

/** 文章当前的发布状态及操作人快照。 */
export interface ArticleRecord {
  /** 记录唯一主键。 */
  id: string;
  /** 当前发布版本标题；未发布文章保存待审核内容。 */
  title: string;
  /** 当前分类主键。 */
  categoryId: string;
  /** 当前发布版本的封面存储路径。 */
  coverUrl: string;
  /** 当前发布快照主键；未发布文章为空。 */
  currentVersionId: string | null;
  /** 当前正式发布序号；未发布文章为 0。 */
  version: number;
  /** 文章当前是否上架。 */
  isOnline: boolean;
  /** 文章累计阅读量。 */
  readCount: number;
  /** 首次创建该文章的管理员主键。 */
  createdBy: string;
  /** 首次创建该文章时的管理员账号快照。 */
  createdByName: string;
  /** 文章首次创建时间。 */
  createdAt: Date;
  /** 最近发布者管理员主键。 */
  publishedBy: string | null;
  /** 最近发布者账号快照。 */
  publishedByName: string | null;
  /** 最近发布时间。 */
  publishedAt: Date | null;
  /** 造成当前上下架状态的操作人主键。 */
  onlineChangedBy: string | null;
  /** 造成当前上下架状态时的操作人账号快照。 */
  onlineChangedByName: string | null;
  /** 当前上下架状态的变更时间。 */
  onlineChangedAt: Date | null;
}

/** 已有正式发布版本的文章记录。 */
export type PublishedArticleRecord = ArticleRecord & {
  /** 当前发布版本主键。 */
  currentVersionId: string;
  /** 最近发布者主键。 */
  publishedBy: string;
  /** 最近发布者账号快照。 */
  publishedByName: string;
  /** 最近发布时间。 */
  publishedAt: Date;
  /** 最近上下架操作人主键。 */
  onlineChangedBy: string;
  /** 最近上下架操作人账号快照。 */
  onlineChangedByName: string;
  /** 最近上下架操作时间。 */
  onlineChangedAt: Date;
};

/** 带有当前分类名称和封面访问地址的文章摘要。 */
export type ArticleSummary = PublishedArticleRecord & { categoryName: string };

/** 一次提交或发布产生的不可变内容与审核快照。 */
export interface ArticleVersionRecord extends ArticleContent {
  /** 记录唯一主键。 */
  id: string;
  /** 关联的正式文章主键。 */
  articleId: string;
  /** 文章内递增的提交版本序号。 */
  version: number;
  /** 所选分类的稳定主键。 */
  categoryId: string;
  /** 封面的无域名存储路径。 */
  coverUrl: string;
  /** 版本审核状态。 */
  status: ArticleVersionStatus;
  /** 提交审核时文章当前版本主键，新文章为空。 */
  baseVersionId: string | null;
  /** 编辑来源的历史版本主键。 */
  sourceVersionId: string | null;
  /** 本次提交消费的草稿主键。 */
  submittedFromDraftId: string;
  /** 提交审核的管理员主键。 */
  submittedBy: string;
  /** 提交审核的管理员账号快照。 */
  submittedByName: string;
  /** 提交审核时间。 */
  submittedAt: Date;
  /** 审核发布管理员主键。 */
  publishedBy: string | null;
  /** 审核发布管理员账号快照。 */
  publishedByName: string | null;
  /** 审核发布时间。 */
  publishedAt: Date | null;
  /** 驳回管理员主键。 */
  rejectedBy: string | null;
  /** 驳回管理员账号快照。 */
  rejectedByName: string | null;
  /** 驳回时间。 */
  rejectedAt: Date | null;
  /** 可选的驳回原因。 */
  rejectReason: string | null;
}

/** 不含正文的文章版本历史概要。 */
export type ArticleVersionSummary = Pick<
  ArticleVersionRecord,
  | 'id'
  | 'articleId'
  | 'version'
  | 'title'
  | 'sourceVersionId'
  | 'status'
  | 'submittedBy'
  | 'submittedByName'
  | 'submittedAt'
  | 'publishedBy'
  | 'publishedByName'
  | 'publishedAt'
  | 'rejectedBy'
  | 'rejectedByName'
  | 'rejectedAt'
  | 'rejectReason'
>;

/** 待审核列表持久化概要，不读取正文。 */
export type ArticleReviewVersionSummaryRecord = Pick<
  ArticleVersionRecord,
  | 'id'
  | 'articleId'
  | 'version'
  | 'title'
  | 'categoryId'
  | 'coverUrl'
  | 'status'
  | 'submittedBy'
  | 'submittedByName'
  | 'submittedAt'
>;

/** 带有当前分类名称的公开文章卡片。 */
export type PublicArticleCardRecord = Pick<ArticleRecord, 'id' | 'title' | 'coverUrl'>;

/** 编辑者私有的文章草稿，初次提交前可以不关联文章。 */
export interface ArticleDraftRecord extends ArticleContent {
  /** 记录唯一主键。 */
  id: string;
  /** 关联的正式文章主键。 */
  articleId: string | null;
  /** 草稿所属编辑者主键。 */
  ownerId: string;
  /** 编辑来源的历史版本主键。 */
  sourceVersionId: string | null;
  /** 开始编辑时的当前版本主键。 */
  baseVersionId: string | null;
  /** 保护草稿并发写入的修订号。 */
  revision: number;
  /** 归一化内容的 SHA-1 指纹。 */
  contentSha1: string;
  /** 创建时间。 */
  createdAt: Date;
  /** 最后保存时间。 */
  updatedAt: Date;
}

/** 带有当前分类名称、驳回原因且不暴露编辑者 ID 的草稿。 */
export type ArticleDraft = Omit<ArticleDraftRecord, 'ownerId' | 'contentSha1'> & {
  categoryName: string | null;
  rejectReason: string | null;
};

/** 不含摘要、封面、正文及驳回原因的草稿列表记录。 */
export type ArticleDraftSummary = Omit<ArticleDraft, 'summary' | 'coverUrl' | 'bodyHtml' | 'rejectReason'>;

/** 版本完整正文及文章当前上下架状态。 */
export type ArticlePublishedContent = Omit<ArticleVersionRecord, 'id' | 'submittedFromDraftId'> & {
  /** 所查询的版本主键。 */
  versionId: string;
  /** 当前分类名称，分类已删除时为占位文案。 */
  categoryName: string;
  /** 文章当前是否上架。 */
  isOnline: boolean;
  /** 当前上下架操作人主键。 */
  onlineChangedBy: string | null;
  /** 当前上下架操作人账号。 */
  onlineChangedByName: string | null;
  /** 当前上下架操作时间。 */
  onlineChangedAt: Date | null;
};

/** 按当前发布信息及上下线状态筛选文章。 */
export interface ArticleQuery extends PageQueryDto {
  /** 文章标题查询关键词。 */
  title?: string;
  /** 限定查询的分类主键。 */
  categoryId?: string;
  /** 创建人账号查询关键词。 */
  createdByName?: string;
  /** 发布人账号查询关键词。 */
  publishedByName?: string;
  /** 发布时间筛选起点。 */
  publishedFrom?: string;
  /** 发布时间筛选终点。 */
  publishedTo?: string;
  /** 限定查询的上下架状态。 */
  isOnline?: boolean;
}

/** 按标题及分类筛选本人草稿。 */
export interface ArticleDraftQuery extends PageQueryDto {
  /** 草稿标题查询关键词。 */
  title?: string;
  /** 限定查询的分类主键。 */
  categoryId?: string;
}

/** 按标题、分类、提交人和提交时间筛选待审核版本。 */
export interface ArticleReviewQuery extends PageQueryDto {
  /** 文章标题查询关键词。 */
  title?: string;
  /** 限定查询的分类主键。 */
  categoryId?: string;
  /** 提交人账号查询关键词。 */
  submittedByName?: string;
  /** 提交时间筛选起点。 */
  submittedFrom?: string;
  /** 提交时间筛选终点。 */
  submittedTo?: string;
}

/** 草稿列表持久化记录，不读取正文或其他领域的数据。 */
export type ArticleDraftMetadata = Omit<
  ArticleDraftRecord,
  'ownerId' | 'summary' | 'coverUrl' | 'bodyHtml' | 'contentSha1'
>;

/** 创建文章记录时的持久化输入。 */
export type ArticleCreateInput = Omit<ArticleRecord, 'id' | 'createdAt' | 'readCount'>;

/** 更新文章当前投影和上下架状态的持久化输入。 */
export type ArticleUpdateInput = Partial<
  Pick<
    ArticleRecord,
    | 'title'
    | 'categoryId'
    | 'coverUrl'
    | 'currentVersionId'
    | 'version'
    | 'isOnline'
    | 'publishedBy'
    | 'publishedByName'
    | 'publishedAt'
    | 'onlineChangedBy'
    | 'onlineChangedByName'
    | 'onlineChangedAt'
  >
>;

/** 新增审核版本的持久化输入。 */
export type ArticleVersionCreateInput = Omit<ArticleVersionRecord, 'id'>;

/** 更新审核版本状态及审核结果的持久化输入。 */
export type ArticleVersionUpdateInput = Partial<
  Pick<
    ArticleVersionRecord,
    | 'status'
    | 'publishedBy'
    | 'publishedByName'
    | 'publishedAt'
    | 'rejectedBy'
    | 'rejectedByName'
    | 'rejectedAt'
    | 'rejectReason'
  >
>;

/** 创建个人草稿的持久化输入。 */
export type ArticleDraftCreateInput = Omit<ArticleDraftRecord, 'id' | 'createdAt' | 'updatedAt'>;

/** 更新个人草稿内容和修订基准的持久化输入。 */
export type ArticleDraftUpdateInput = Pick<
  ArticleDraftRecord,
  | 'title'
  | 'summary'
  | 'categoryId'
  | 'bodyHtml'
  | 'coverUrl'
  | 'sourceVersionId'
  | 'baseVersionId'
  | 'revision'
  | 'contentSha1'
>;
