import { ApiProperty } from '@nestjs/swagger';
import { PageResponseDto } from '#/common/dto/index.js';

const articleVersionStatusValues = ['pending', 'published', 'rejected'];

/** 当前正式文章、最近发布信息及上下架操作人。 */
export class ArticleSummaryResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 文章标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 分类主键。 */
  @ApiProperty({ type: String }) categoryId!: string;
  /** 分类名称。 */
  @ApiProperty({ type: String }) categoryName!: string;
  /** 当前发布封面的完整访问地址。 */
  @ApiProperty({ type: String, format: 'uri' }) coverUrl!: string;
  /** 当前发布版本主键。 */
  @ApiProperty({ type: String }) currentVersionId!: string;
  /** 递增发布版本号。 */
  @ApiProperty({ type: Number }) version!: number;
  /** 是否上架。 */
  @ApiProperty({ type: Boolean }) isOnline!: boolean;
  /** 文章累计阅读量。 */
  @ApiProperty({ type: Number, minimum: 0 }) readCount!: number;
  /** 首次创建者主键。 */
  @ApiProperty({ type: String }) createdBy!: string;
  /** 首次创建者账号。 */
  @ApiProperty({ type: String }) createdByName!: string;
  /** 首次创建时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  /** 发布者主键。 */
  @ApiProperty({ type: String }) publishedBy!: string;
  /** 发布者账号。 */
  @ApiProperty({ type: String }) publishedByName!: string;
  /** 发布时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  /** 当前上下架操作人主键。 */
  @ApiProperty({ type: String }) onlineChangedBy!: string;
  /** 当前上下架操作人账号。 */
  @ApiProperty({ type: String }) onlineChangedByName!: string;
  /** 当前上下架变更时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) onlineChangedAt!: Date;
}

/** 指定版本的完整内容、审核信息及文章当前上下架状态。 */
export class ArticleContentResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 所查询的版本主键。 */
  @ApiProperty({ type: String }) versionId!: string;
  /** 递增版本号。 */
  @ApiProperty({ type: Number }) version!: number;
  /** 版本审核状态。 */
  @ApiProperty({ type: String, enum: articleVersionStatusValues }) status!: 'pending' | 'published' | 'rejected';
  /** 文章标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 文章摘要。 */
  @ApiProperty({ type: String }) summary!: string;
  /** 分类主键。 */
  @ApiProperty({ type: String }) categoryId!: string;
  /** 当前分类名称，分类已删除时为占位文案。 */
  @ApiProperty({ type: String }) categoryName!: string;
  /** 封面图片完整地址。 */
  @ApiProperty({ type: String }) coverUrl!: string;
  /** 已清理的正文 HTML。 */
  @ApiProperty({ type: String }) bodyHtml!: string;
  /** 编辑来源的历史版本主键。 */
  @ApiProperty({ type: String, nullable: true }) sourceVersionId!: string | null;
  /** 提交审核时文章当前版本主键。 */
  @ApiProperty({ type: String, nullable: true }) baseVersionId!: string | null;
  /** 提交审核管理员主键。 */
  @ApiProperty({ type: String }) submittedBy!: string;
  /** 提交审核管理员账号。 */
  @ApiProperty({ type: String }) submittedByName!: string;
  /** 提交审核时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt!: Date;
  /** 审核发布管理员主键。 */
  @ApiProperty({ type: String, nullable: true }) publishedBy!: string | null;
  /** 审核发布管理员账号。 */
  @ApiProperty({ type: String, nullable: true }) publishedByName!: string | null;
  /** 审核发布时间。 */
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
  /** 驳回管理员主键。 */
  @ApiProperty({ type: String, nullable: true }) rejectedBy!: string | null;
  /** 驳回管理员账号。 */
  @ApiProperty({ type: String, nullable: true }) rejectedByName!: string | null;
  /** 驳回时间。 */
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) rejectedAt!: Date | null;
  /** 可选的驳回原因。 */
  @ApiProperty({ type: String, nullable: true }) rejectReason!: string | null;
  /** 文章当前是否上架。 */
  @ApiProperty({ type: Boolean }) isOnline!: boolean;
  /** 当前上下架操作人主键。 */
  @ApiProperty({ type: String, nullable: true }) onlineChangedBy!: string | null;
  /** 当前上下架操作人账号。 */
  @ApiProperty({ type: String, nullable: true }) onlineChangedByName!: string | null;
  /** 当前上下架操作时间。 */
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) onlineChangedAt!: Date | null;
}

/** 不可变文章版本概要。 */
export class ArticleVersionSummaryResponseDto {
  /** 版本主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 递增版本号。 */
  @ApiProperty({ type: Number }) version!: number;
  /** 版本标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 版本来源历史主键。 */
  @ApiProperty({ type: String, nullable: true }) sourceVersionId!: string | null;
  /** 审核状态。 */
  @ApiProperty({ type: String, enum: articleVersionStatusValues }) status!: 'pending' | 'published' | 'rejected';
  /** 提交人主键。 */
  @ApiProperty({ type: String }) submittedBy!: string;
  /** 提交人账号。 */
  @ApiProperty({ type: String }) submittedByName!: string;
  /** 提交时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt!: Date;
  /** 发布人主键。 */
  @ApiProperty({ type: String, nullable: true }) publishedBy!: string | null;
  /** 发布人账号。 */
  @ApiProperty({ type: String, nullable: true }) publishedByName!: string | null;
  /** 发布时间。 */
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
  /** 驳回人主键。 */
  @ApiProperty({ type: String, nullable: true }) rejectedBy!: string | null;
  /** 驳回人账号。 */
  @ApiProperty({ type: String, nullable: true }) rejectedByName!: string | null;
  /** 驳回时间。 */
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) rejectedAt!: Date | null;
  /** 驳回原因。 */
  @ApiProperty({ type: String, nullable: true }) rejectReason!: string | null;
}

/** 本人草稿列表概要，不返回正文。 */
export class ArticleDraftSummaryResponseDto {
  /** 草稿主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 文章主键。 */
  @ApiProperty({ type: String, nullable: true }) articleId!: string | null;
  /** 草稿来源历史版本主键。 */
  @ApiProperty({ type: String, nullable: true }) sourceVersionId!: string | null;
  /** 开始编辑时的当前版本主键。 */
  @ApiProperty({ type: String, nullable: true }) baseVersionId!: string | null;
  /** 草稿修订号。 */
  @ApiProperty({ type: Number }) revision!: number;
  /** 文章标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 分类主键。 */
  @ApiProperty({ type: String, nullable: true }) categoryId!: string | null;
  /** 分类名称。 */
  @ApiProperty({ type: String, nullable: true }) categoryName!: string | null;
  /** 创建时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  /** 更新时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

/** 本人的完整文章草稿。 */
export class ArticleDraftResponseDto extends ArticleDraftSummaryResponseDto {
  /** 草稿摘要。 */
  @ApiProperty({ type: String }) summary!: string;
  /** 封面图片完整地址。 */
  @ApiProperty({ type: String, nullable: true }) coverUrl!: string | null;
  /** 已清理的正文 HTML。 */
  @ApiProperty({ type: String }) bodyHtml!: string;
  /** 来源版本被驳回时的原因。 */
  @ApiProperty({ type: String, nullable: true }) rejectReason!: string | null;
}

/** 打开或创建的个人草稿。 */
export class ArticleDraftOpenResponseDto {
  /** 当前编辑者的完整草稿。 */
  @ApiProperty({ type: () => ArticleDraftResponseDto }) draft!: ArticleDraftResponseDto;
}

/** 待审核列表项。 */
export class ArticleReviewListItemResponseDto {
  /** 版本主键。 */
  @ApiProperty({ type: String }) versionId!: string;
  /** 所属文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 待审核版本号。 */
  @ApiProperty({ type: Number }) version!: number;
  /** 待审核标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 待审核封面完整地址。 */
  @ApiProperty({ type: String, format: 'uri' }) coverUrl!: string;
  /** 分类主键。 */
  @ApiProperty({ type: String }) categoryId!: string;
  /** 分类名称。 */
  @ApiProperty({ type: String }) categoryName!: string;
  /** 审核状态。 */
  @ApiProperty({ type: String, enum: ['pending'] }) status!: 'pending';
  /** 提交人主键。 */
  @ApiProperty({ type: String }) submittedBy!: string;
  /** 提交人账号。 */
  @ApiProperty({ type: String }) submittedByName!: string;
  /** 提交时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) submittedAt!: Date;
  /** 当前线上版本主键。 */
  @ApiProperty({ type: String, nullable: true }) currentVersionId!: string | null;
  /** 当前线上版本号。 */
  @ApiProperty({ type: Number }) currentVersion!: number;
  /** 是否为尚未发布过的新文章。 */
  @ApiProperty({ type: Boolean }) isNewArticle!: boolean;
}

/** 待审核版本预览信息。 */
export class ArticleReviewDetailResponseDto extends ArticleContentResponseDto {
  /** 当前线上版本主键。 */
  @ApiProperty({ type: String, nullable: true }) currentVersionId!: string | null;
  /** 当前线上版本号。 */
  @ApiProperty({ type: Number }) currentVersion!: number;
  /** 是否为尚未发布过的新文章。 */
  @ApiProperty({ type: Boolean }) isNewArticle!: boolean;
}

/** 提交审核结果。 */
export class ArticleReviewSubmitResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 新版本主键。 */
  @ApiProperty({ type: String }) versionId!: string;
  /** 新版本号。 */
  @ApiProperty({ type: Number }) version!: number;
  /** 审核状态。 */
  @ApiProperty({ type: String, enum: articleVersionStatusValues }) status!: 'pending' | 'published' | 'rejected';
}

/** 审核发布结果。 */
export class ArticleReviewPublishResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 发布版本主键。 */
  @ApiProperty({ type: String }) versionId!: string;
  /** 发布版本号。 */
  @ApiProperty({ type: Number }) version!: number;
  /** 发布后上架状态。 */
  @ApiProperty({ type: Boolean }) isOnline!: boolean;
  /** 审核状态。 */
  @ApiProperty({ type: String, enum: ['published'] }) status!: 'published';
}

/** 审核驳回结果。 */
export class ArticleReviewRejectResponseDto {
  /** 驳回版本主键。 */
  @ApiProperty({ type: String }) versionId!: string;
  /** 审核状态。 */
  @ApiProperty({ type: String, enum: ['rejected'] }) status!: 'rejected';
  /** 自动恢复的草稿主键。 */
  @ApiProperty({ type: String }) draftId!: string;
}

/** 文章图片上传结果。 */
export class ArticleImageResponseDto {
  /** 公开图片地址。 */
  @ApiProperty({ type: String }) url!: string;
  /** 图片宽度。 */
  @ApiProperty({ type: Number }) width!: number;
  /** 图片高度。 */
  @ApiProperty({ type: Number }) height!: number;
}

/** 文章分页查询结果。 */
export class ArticlePageResponseDto extends PageResponseDto<ArticleSummaryResponseDto> {
  /** 当前页记录。 */
  @ApiProperty({ type: () => [ArticleSummaryResponseDto] }) declare items: ArticleSummaryResponseDto[];
}

/** 历史版本分页查询结果。 */
export class ArticleVersionPageResponseDto extends PageResponseDto<ArticleVersionSummaryResponseDto> {
  /** 当前页记录。 */
  @ApiProperty({ type: () => [ArticleVersionSummaryResponseDto] }) declare items: ArticleVersionSummaryResponseDto[];
}

/** 个人草稿分页查询结果。 */
export class ArticleDraftPageResponseDto extends PageResponseDto<ArticleDraftSummaryResponseDto> {
  /** 当前页记录。 */
  @ApiProperty({ type: () => [ArticleDraftSummaryResponseDto] }) declare items: ArticleDraftSummaryResponseDto[];
}

/** 待审核文章分页查询结果。 */
export class ArticleReviewPageResponseDto extends PageResponseDto<ArticleReviewListItemResponseDto> {
  /** 当前页待审核记录。 */
  @ApiProperty({ type: () => [ArticleReviewListItemResponseDto] })
  declare items: ArticleReviewListItemResponseDto[];
}

/** 公开文章列表卡片。 */
export class ArticlePublicListItemResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 当前发布标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 封面完整访问地址。 */
  @ApiProperty({ type: String, format: 'uri' }) coverUrl!: string;
}

/** 已上架文章的分页结果。 */
export class ArticlePublicPageResponseDto extends PageResponseDto<ArticlePublicListItemResponseDto> {
  /** 当前页卡片。 */
  @ApiProperty({ type: () => [ArticlePublicListItemResponseDto] }) declare items: ArticlePublicListItemResponseDto[];
}

/** 公开文章的当前发布正文。 */
export class ArticlePublicDetailResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 当前发布标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 当前发布摘要，没有摘要时为空字符串。 */
  @ApiProperty({ type: String }) summary!: string;
  /** 已清洗并适配阅读端的正文 HTML。 */
  @ApiProperty({ type: String }) bodyHtml!: string;
}
