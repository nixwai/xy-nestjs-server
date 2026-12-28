import { ApiProperty } from '@nestjs/swagger';
import { PageResponseDto } from '#/common/dto/index.js';

/** 公共文章分类。 */
export class ArticleCategoryResponseDto {
  /** 分类主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 分类名称。 */
  @ApiProperty({ type: String }) name!: string;
  /** 分类排序。 */
  @ApiProperty({ type: Number }) sortOrder!: number;
  /** 创建者主键。 */
  @ApiProperty({ type: String }) createdBy!: string;
  /** 创建者账号。 */
  @ApiProperty({ type: String }) createdByName!: string;
  /** 创建时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  /** 更新时间。 */
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

/** 文章分类选择项。 */
export class ArticleCategoryOptionResponseDto {
  /** 分类主键。 */
  @ApiProperty({ type: String }) id!: string;
  /** 分类名称。 */
  @ApiProperty({ type: String }) name!: string;
}

/** 文章分类分页查询结果。 */
export class ArticleCategoryPageResponseDto extends PageResponseDto<ArticleCategoryResponseDto> {
  /** 当前页记录。 */
  @ApiProperty({ type: () => [ArticleCategoryResponseDto] }) declare items: ArticleCategoryResponseDto[];
}

/** 分类选项分页查询结果。 */
export class ArticleCategoryOptionPageResponseDto extends PageResponseDto<ArticleCategoryOptionResponseDto> {
  /** 当前页记录。 */
  @ApiProperty({ type: () => [ArticleCategoryOptionResponseDto] }) declare items: ArticleCategoryOptionResponseDto[];
}
