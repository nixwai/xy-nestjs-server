import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageQueryDto } from '#/common/dto/index.js';

/** 按标题与分类查询文章内容。 */
export class ArticleDraftQueryDto extends PageQueryDto {
  /** 标题关键词。 */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString({ message: '标题必须为字符串' })
  @MaxLength(40, { message: '标题不能超过40个字符' })
  title?: string;
  /** 分类主键。 */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString({ message: '分类 ID 必须为字符串' })
  @Matches(/^[1-9][0-9]{0,19}$/, { message: '分类 ID 必须为正整数字符串' })
  categoryId?: string;
}

/** 公共文章列表支持的筛选条件。 */
export class ArticleQueryDto extends ArticleDraftQueryDto {
  /** 首次发布者账号关键词。 */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString({ message: '首次发布人必须为字符串' })
  @MaxLength(128, { message: '首次发布人过长' })
  createdByName?: string;
  /** 最近发布者账号关键词。 */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString({ message: '发布人必须为字符串' })
  @MaxLength(128, { message: '发布人过长' })
  publishedByName?: string;
  /** 最近发布时间起点。 */
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: '发布开始时间格式无效' })
  publishedFrom?: string;
  /** 最近发布时间终点。 */
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: '发布结束时间格式无效' })
  publishedTo?: string;
  /** 上架状态，未提供时查询全部。 */
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean({ message: '上下架状态必须为布尔值' })
  isOnline?: boolean;
}

/** 查询指定文章的历史版本。 */
export class ArticleVersionQueryDto extends PageQueryDto {
  /** 正式文章主键。 */
  @ApiProperty({ type: String })
  @IsString({ message: '文章 ID 必须为字符串' })
  @Matches(/^[1-9][0-9]{0,19}$/, { message: '文章 ID 必须为正整数字符串' })
  articleId!: string;
}

/** 查询全部待审核文章。 */
export class ArticleReviewQueryDto extends ArticleDraftQueryDto {
  /** 提交人账号关键词。 */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString({ message: '提交人必须为字符串' })
  @MaxLength(128, { message: '提交人过长' })
  submittedByName?: string;
  /** 提交时间起点。 */
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: '提交开始时间格式无效' })
  submittedFrom?: string;
  /** 提交时间终点。 */
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: '提交结束时间格式无效' })
  submittedTo?: string;
}

/** 按版本主键查询待审核文章详情。 */
export class ArticleReviewDetailQueryDto {
  /** 待审核版本主键。 */
  @ApiProperty({ type: String, pattern: /^[1-9][0-9]{0,19}$/ })
  @IsString({ message: '版本 ID 必须为字符串' })
  @Matches(/^[1-9][0-9]{0,19}$/, { message: '版本 ID 必须为正整数字符串' })
  versionId!: string;
}
