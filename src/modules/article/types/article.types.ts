import type { PageQueryDto } from '#/common/dto/index.js';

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
  /** 经过白名单清理的正文HTML。 */
  bodyHtml: string;
}

/** 文章当前的发布状态及发布者快照。 */
export interface ArticleRecord {
  /** 记录唯一主键。 */
  id: string;
  /** 当前发布版本标题。 */
  title: string;
  /** 所选分类的稳定主键。 */
  categoryId: string;
  /** 当前发布版本的封面存储路径。 */
  coverUrl: string;
  /** 当前发布快照主键，首次发布事务中可为空。 */
  currentVersionId: string | null;
  /** 文章内递增的发布序号。 */
  version: number;
  /** 文章当前是否上架。 */
  isOnline: boolean;
  /** 文章累计阅读量。 */
  readCount: number;
  /** 首次发布该文章的管理员主键。 */
  createdBy: string;
  /** 首次发布时的管理员账号快照。 */
  createdByName: string;
  /** 首次发布时间。 */
  createdAt: Date;
  /** 发布者管理员主键。 */
  publishedBy: string;
  /** 最近发布者账号快照。 */
  publishedByName: string;
  /** 发布时间。 */
  publishedAt: Date;
  /** 造成当前上下架状态的操作人主键，发布与人工开关都会写入。 */
  onlineChangedBy: string;
  /** 造成当前上下架状态时的操作人账号快照。 */
  onlineChangedByName: string;
  /** 当前上下架状态的变更时间。 */
  onlineChangedAt: Date;
}

/** 带有当前分类名称和封面访问地址的文章摘要。 */
export type ArticleSummary = ArticleRecord & { categoryName: string };

/** 一次发布所产生的不可变内容和归属快照。 */
export interface ArticleVersionRecord extends ArticleContent {
  /** 记录唯一主键。 */
  id: string;
  /** 关联的正式文章主键。 */
  articleId: string;
  /** 文章内递增的发布序号。 */
  version: number;
  /** 所选分类的稳定主键。 */
  categoryId: string;
  /** 分类名称的发布快照。 */
  categoryName: string;
  /** 封面的无域名存储路径。 */
  coverUrl: string;
  /** 编辑来源的历史版本主键。 */
  sourceVersionId: string | null;
  /** 本次发布消费的草稿主键。 */
  publishedFromDraftId: string;
  /** 发布者管理员主键。 */
  publishedBy: string;
  /** 发布者账号关键词或快照。 */
  publishedByName: string;
  /** 发布时间。 */
  publishedAt: Date;
}

/** 不含正文的文章历史版本列表记录。 */
export type ArticleVersionSummary = Pick<
  ArticleVersionRecord,
  'id' | 'articleId' | 'version' | 'title' | 'sourceVersionId' | 'publishedBy' | 'publishedByName' | 'publishedAt'
>;

/** 编辑者私有的文章草稿，初次发布前可以不关联文章。 */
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

/** 带有当前分类名称且不暴露编辑者 ID 的草稿。 */
export type ArticleDraft = Omit<ArticleDraftRecord, 'ownerId' | 'contentSha1'> & { categoryName: string | null };

/** 不含摘要、封面及正文的草稿列表记录。 */
export type ArticleDraftSummary = Omit<ArticleDraft, 'summary' | 'coverUrl' | 'bodyHtml'>;

/** 发布版本的完整内容与文章当前上下架状态。 */
export type ArticlePublishedContent = Omit<ArticleVersionRecord, 'id' | 'publishedFromDraftId'> & {
  /** 所查询的发布版本主键。 */
  versionId: string;
} & Pick<ArticleRecord, 'isOnline' | 'onlineChangedBy' | 'onlineChangedByName' | 'onlineChangedAt'>;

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

/** 草稿列表持久化记录，不读取正文或其他领域的数据。 */
export type ArticleDraftMetadata = Omit<
  ArticleDraftRecord,
  'ownerId' | 'summary' | 'coverUrl' | 'bodyHtml' | 'contentSha1'
>;
/** 创建正式文章时的持久化输入。 */
export type ArticleCreateInput = Omit<ArticleRecord, 'id' | 'createdAt' | 'readCount'>;
/** 切换文章当前内容和发布状态的持久化输入。 */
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
/** 新增不可变发布快照的持久化输入。 */
export type ArticleVersionCreateInput = Omit<ArticleVersionRecord, 'id'>;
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
