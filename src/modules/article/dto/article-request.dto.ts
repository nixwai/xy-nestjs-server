import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Allow,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf
} from 'class-validator';
import { ARTICLE_BODY_LIMIT, ARTICLE_REJECT_REASON_LIMIT } from '../constants/article.constant.js';

const idPattern = /^[1-9][0-9]{0,19}$/;

/** 按主键定位文章领域资源。 */
export class ArticleIdDto {
  /** 目标记录主键。 */
  @ApiProperty({ type: String, pattern: idPattern })
  @IsString({ message: '记录 ID 必须为字符串' })
  @Matches(idPattern, { message: '记录 ID 必须为正整数字符串' })
  id!: string;
}

/** 按文章 ID 查询当前或指定的版本正文。 */
export class ArticleContentQueryDto extends ArticleIdDto {
  /** 版本主键，未传时查询当前发布版本。 */
  @ApiPropertyOptional({ type: String, pattern: idPattern, description: '版本 ID；不传则查询当前版本' })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString({ message: '版本 ID 必须为字符串' })
  @Matches(idPattern, { message: '版本 ID 必须为正整数字符串' })
  versionId?: string;
}

/** 创建空草稿，不接收客户端声明的拥有者。 */
export class ArticleDraftCreateDto {}

/** 打开本人已有草稿，或从来源版本创建草稿。 */
export class ArticleDraftOpenDto {
  /** 正式文章主键。 */
  @ApiProperty({ type: String, pattern: idPattern })
  @IsString({ message: '文章 ID 必须为字符串' })
  @Matches(idPattern, { message: '文章 ID 必须为正整数字符串' })
  articleId!: string;
  /** 同篇文章中存在的版本主键；新草稿以此为来源，未传或为 null 时使用文章当前版本。 */
  @ApiPropertyOptional({ type: String, nullable: true, pattern: idPattern })
  @IsOptional()
  @IsString({ message: '版本 ID 必须为字符串' })
  @Matches(idPattern, { message: '版本 ID 必须为正整数字符串' })
  sourceVersionId?: string | null;
}

/** 携带草稿主键和编辑页最后读取的修订号，用于校验更新冲突。 */
export class ArticleDraftRevisionDto extends ArticleIdDto {
  /** 编辑页最后读取的草稿修订号。 */
  @ApiProperty({ type: Number, minimum: 0 })
  @IsInt({ message: '草稿修订号必须为整数' })
  @Min(0, { message: '草稿修订号不能小于0' })
  @Max(2147483647, { message: '草稿修订号超出允许范围' })
  revision!: number;
}

/** 用指定版本重置本人草稿，允许恢复当前来源。 */
export class ArticleDraftResetDto extends ArticleDraftRevisionDto {
  /** 属于同一篇文章的来源版本主键。 */
  @ApiProperty({ type: String, pattern: idPattern })
  @IsString({ message: '版本 ID 必须为字符串' })
  @Matches(idPattern, { message: '版本 ID 必须为正整数字符串' })
  sourceVersionId!: string;
}

/** 全量保存一份指定修订的个人草稿。 */
export class ArticleDraftSaveDto extends ArticleDraftRevisionDto {
  /** 草稿标题，可暂不填写。 */
  @ApiProperty({ type: String, maxLength: 40 })
  @IsString({ message: '标题必须为字符串' })
  @MaxLength(40, { message: '标题不能超过40个字符' })
  title!: string;
  /** 草稿摘要。 */
  @ApiProperty({ type: String, maxLength: 100 })
  @IsString({ message: '摘要必须为字符串' })
  @MaxLength(100, { message: '摘要不能超过100个字符' })
  summary!: string;
  /** 草稿分类，未选择时显式传 null。 */
  @ApiProperty({ type: String, nullable: true, pattern: idPattern })
  @ValidateIf((_object, value: unknown) => value !== null)
  @IsString({ message: '分类 ID 必须为字符串或null' })
  @Matches(idPattern, { message: '分类 ID 必须为正整数字符串' })
  categoryId!: string | null;
  /** 文章上传接口返回的封面地址。 */
  @ApiProperty({ type: String, nullable: true, maxLength: 2048 })
  @ValidateIf((_object, value: unknown) => value !== null)
  @IsString({ message: '封面地址必须为字符串或null' })
  @MaxLength(2048, { message: '封面地址过长' })
  coverUrl!: string | null;
  /** 编辑器生成的正文 HTML。 */
  @ApiProperty({ type: String, maxLength: ARTICLE_BODY_LIMIT })
  @IsString({ message: '正文必须为字符串' })
  @MaxLength(ARTICLE_BODY_LIMIT, { message: '正文 HTML 不能超过1 MiB' })
  bodyHtml!: string;
}

/** 将本人草稿提交文章审核。 */
export class ArticleReviewSubmitDto extends ArticleDraftRevisionDto {
  /** 提交时确认的文章当前版本；新文章显式传 null。 */
  @ApiProperty({ type: String, nullable: true, pattern: idPattern })
  @ValidateIf((_object, value: unknown) => value !== null)
  @IsString({ message: '当前版本 ID 必须为字符串或null' })
  @Matches(idPattern, { message: '当前版本 ID 必须为正整数字符串' })
  expectedCurrentVersionId!: string | null;
}

/** 审核操作确认的线上版本。 */
export class ArticleReviewActionDto {
  /** 待审核版本主键。 */
  @ApiProperty({ type: String, pattern: idPattern })
  @IsString({ message: '版本 ID 必须为字符串' })
  @Matches(idPattern, { message: '版本 ID 必须为正整数字符串' })
  versionId!: string;
  /** 当前文章版本；新文章为 null。 */
  @ApiProperty({ type: String, nullable: true, pattern: idPattern })
  @ValidateIf((_object, value: unknown) => value !== null)
  @IsString({ message: '文章版本 ID 必须为字符串或null' })
  @Matches(idPattern, { message: '文章版本 ID 必须为正整数字符串' })
  expectedCurrentVersionId!: string | null;
}

/** 驳回待审核版本。 */
export class ArticleReviewRejectDto extends ArticleReviewActionDto {
  /** 可选的驳回原因。 */
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: ARTICLE_REJECT_REASON_LIMIT })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsOptional()
  @IsString({ message: '驳回原因必须为字符串' })
  @MaxLength(ARTICLE_REJECT_REASON_LIMIT, { message: '驳回原因不能超过500个字符' })
  reason?: string | null;
}

/** 切换正式文章上下架状态，不产生发布版本。 */
export class ArticleStatusDto extends ArticleIdDto {
  /** 目标上架状态。 */
  @ApiProperty({ type: Boolean })
  @IsBoolean({ message: '上下架状态必须为布尔值' })
  isOnline!: boolean;
}

/** 上传一张文章封面或正文图片。 */
export class ArticleImageUploadDto {
  /** 由 multipart 拦截器读取的单张图片文件。 */
  @ApiProperty({ type: 'string', format: 'binary' })
  @Allow()
  file!: string;
}
