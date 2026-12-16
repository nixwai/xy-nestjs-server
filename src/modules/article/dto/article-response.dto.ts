import { ApiProperty } from '@nestjs/swagger';
import { PageResponseDto } from '#/common/dto/index.js';

/** 当前正式文章、最近发布信息及上下架操作人。 */
export class ArticleSummaryResponseDto {
  /** 主键。 */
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
  /** 首次发布者主键。 */
  @ApiProperty({ type: String }) createdBy!: string;
  /** 首次发布者账号。 */
  @ApiProperty({ type: String }) createdByName!: string;
  /** 首次发布时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  /** 发布者主键。 */
  @ApiProperty({ type: String }) publishedBy!: string;
  /** 发布者账号。 */
  @ApiProperty({ type: String }) publishedByName!: string;
  /** 发布时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  /** 造成当前上下架状态的操作人主键。 */
  @ApiProperty({ type: String }) onlineChangedBy!: string;
  /** 造成当前上下架状态的操作人账号。 */
  @ApiProperty({ type: String }) onlineChangedByName!: string;
  /** 当前上下架状态的变更时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) onlineChangedAt!: Date;
}

/** 所查询发布版本的完整正文及文章当前上下架状态。 */
export class ArticleContentResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 所查询的发布版本主键。 */
  @ApiProperty({ type: String }) versionId!: string;
  /** 递增发布版本号。 */
  @ApiProperty({ type: Number }) version!: number;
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
  /** 是否上架。 */
  @ApiProperty({ type: Boolean }) isOnline!: boolean;
  /** 发布者主键。 */
  @ApiProperty({ type: String }) publishedBy!: string;
  /** 发布者账号。 */
  @ApiProperty({ type: String }) publishedByName!: string;
  /** 发布时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
  /** 造成当前上下架状态的操作人主键。 */
  @ApiProperty({ type: String }) onlineChangedBy!: string;
  /** 造成当前上下架状态的操作人账号。 */
  @ApiProperty({ type: String }) onlineChangedByName!: string;
  /** 当前上下架状态的变更时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) onlineChangedAt!: Date;
}

/** 不可变历史版本概要。 */
export class ArticleVersionSummaryResponseDto {
  /** 主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 递增发布版本号。 */
  @ApiProperty({ type: Number }) version!: number;
  /** 文章标题。 */
  @ApiProperty({ type: String }) title!: string;
  /** 草稿来源历史版本主键。 */
  @ApiProperty({ type: String, nullable: true }) sourceVersionId!: string | null;
  /** 发布者主键。 */
  @ApiProperty({ type: String }) publishedBy!: string;
  /** 发布者账号。 */
  @ApiProperty({ type: String }) publishedByName!: string;
  /** 发布时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) publishedAt!: Date;
}

/** 本人草稿列表概要，不返回正文。 */
export class ArticleDraftSummaryResponseDto {
  /** 主键。 */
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
}

/** 打开或创建的个人草稿。 */
export class ArticleDraftOpenResponseDto {
  /** 当前编辑者的完整草稿。 */
  @ApiProperty({ type: () => ArticleDraftResponseDto }) draft!: ArticleDraftResponseDto;
}

/** 本次发布的幂等结果。 */
export class ArticlePublishResponseDto {
  /** 文章主键。 */
  @ApiProperty({ type: String }) articleId!: string;
  /** 本次发布版本主键。 */
  @ApiProperty({ type: String }) versionId!: string;
  /** 递增发布版本号。 */
  @ApiProperty({ type: Number }) version!: number;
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
  /** 已清理并适配阅读端的正文 HTML。 */
  @ApiProperty({ type: String }) bodyHtml!: string;
}
