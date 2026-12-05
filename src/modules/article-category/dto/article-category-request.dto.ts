import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

const idPattern = /^[1-9][0-9]{0,19}$/;

/** 指定要操作的分类。 */
export class ArticleCategoryIdDto {
  /** 分类主键。 */
  @ApiProperty({ type: String, pattern: idPattern })
  @IsString({ message: '分类 ID 必须为字符串' })
  @Matches(idPattern, { message: '分类 ID 必须为正整数字符串' })
  id!: string;
}

/** 创建公共文章分类。 */
export class ArticleCategoryCreateDto {
  /** 分类名称。 */
  @ApiProperty({ type: String, maxLength: 128 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '分类名称必须为字符串' })
  @IsNotEmpty({ message: '请输入分类名称' })
  @MaxLength(128, { message: '分类名称不能超过128个字符' })
  name!: string;
  /** 分类排序，较小的值优先展示。 */
  @ApiPropertyOptional({ type: Number, default: 0 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt({ message: '排序必须为整数' })
  @Min(-2147483648, { message: '排序超出允许范围' })
  @Max(2147483647, { message: '排序超出允许范围' })
  sortOrder = 0;
}

/** 更新指定分类，未传字段保留原值。 */
export class ArticleCategoryUpdateDto extends ArticleCategoryIdDto {
  /** 分类名称。 */
  @ApiPropertyOptional({ type: String, maxLength: 128 })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: '分类名称必须为字符串' })
  @IsNotEmpty({ message: '请输入分类名称' })
  @MaxLength(128, { message: '分类名称不能超过128个字符' })
  name?: string;
  /** 分类排序。 */
  @ApiPropertyOptional({ type: Number })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt({ message: '排序必须为整数' })
  @Min(-2147483648, { message: '排序超出允许范围' })
  @Max(2147483647, { message: '排序超出允许范围' })
  sortOrder?: number;
}
