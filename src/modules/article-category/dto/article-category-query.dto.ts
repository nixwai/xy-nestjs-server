import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '#/common/dto/index.js';

/** 分类列表支持的筛选条件。 */
export class ArticleCategoryQueryDto extends PageQueryDto {
  /** 分类名称关键词。 */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString({ message: '名称必须为字符串' })
  @MaxLength(128, { message: '名称过长' })
  name?: string;
  /** 创建者账号关键词。 */
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString({ message: '创建人必须为字符串' })
  @MaxLength(128, { message: '创建人过长' })
  createdByName?: string;
  /** 创建时间起点。 */
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: '创建开始时间格式无效' })
  createdFrom?: string;
  /** 创建时间终点。 */
  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: '创建结束时间格式无效' })
  createdTo?: string;
}
