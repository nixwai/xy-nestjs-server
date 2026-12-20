import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import type { ArticleVersionStatus } from '../types/article.types.js';

/** 带审核状态的文章内容版本快照。 */
@Entity({ name: 'article_version' })
@Index('uk_article_version_article_version', ['articleId', 'version'], { unique: true })
@Index('uk_article_version_submitted_from_draft', ['submittedFromDraftId'], { unique: true })
@Index('uk_article_version_article_pending', ['articleId', 'pendingMarker'], { unique: true })
@Index('idx_article_version_review_page', ['status', 'submittedAt', 'id'])
export class ArticleVersionEntity {
  /** 版本主键。 */
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  /** 所属文章 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  articleId!: string;

  /** 文章内递增的版本序号。 */
  @Column({ type: 'int', unsigned: true })
  version!: number;

  /** 版本标题。 */
  @Column({ type: 'varchar', length: 255 })
  title!: string;

  /** 版本摘要。 */
  @Column({ type: 'text' })
  summary!: string;

  /** 版本分类 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  categoryId!: string;

  /** 版本封面存储路径。 */
  @Column({ type: 'text' })
  coverUrl!: string;

  /** 版本 HTML 正文。 */
  @Column({ type: 'longtext' })
  bodyHtml!: string;

  /** 生成版本时沿用的历史版本 ID。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  sourceVersionId!: string | null;

  /** 提交审核时文章当前版本 ID，新文章为空。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  baseVersionId!: string | null;

  /** 版本审核状态。 */
  @Column({ type: 'varchar', length: 16 })
  status!: ArticleVersionStatus;

  /** 本次提交消费的草稿 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  submittedFromDraftId!: string;

  /** 提交审核管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  submittedBy!: string;

  /** 提交审核管理员名称。 */
  @Column({ type: 'varchar', length: 64 })
  submittedByName!: string;

  /** 提交审核时间。 */
  @Column({ type: 'datetime', precision: 3 })
  submittedAt!: Date;

  /** 审核发布管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  publishedBy!: string | null;

  /** 审核发布管理员名称。 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  publishedByName!: string | null;

  /** 审核发布时间。 */
  @Column({ type: 'datetime', precision: 3, nullable: true })
  publishedAt!: Date | null;

  /** 驳回管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  rejectedBy!: string | null;

  /** 驳回管理员名称。 */
  @Column({ type: 'varchar', length: 64, nullable: true })
  rejectedByName!: string | null;

  /** 驳回时间。 */
  @Column({ type: 'datetime', precision: 3, nullable: true })
  rejectedAt!: Date | null;

  /** 可选的驳回原因。 */
  @Column({ type: 'varchar', length: 500, nullable: true })
  rejectReason!: string | null;

  /** 使待审核版本在同一文章内唯一的生成列。 */
  @Column({
    type: 'int',
    asExpression: "IF(`status`='pending',1,NULL)",
    generatedType: 'STORED',
    nullable: true,
    insert: false,
    update: false,
    select: false
  })
  pendingMarker!: number | null;
}
