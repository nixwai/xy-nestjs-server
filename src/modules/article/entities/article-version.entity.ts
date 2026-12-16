import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** 不可变的文章发布快照。 */
@Entity({ name: 'article_version' })
@Index('uk_article_version_article_version', ['articleId', 'version'], { unique: true })
@Index('uk_article_version_published_from_draft', ['publishedFromDraftId'], { unique: true })
export class ArticleVersionEntity {
  /** 发布版本主键。 */
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  /** 所属文章 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  articleId!: string;

  /** 文章内的发布序号。 */
  @Column({ type: 'int', unsigned: true })
  version!: number;

  /** 发布标题。 */
  @Column({ type: 'varchar', length: 255 })
  title!: string;

  /** 发布摘要。 */
  @Column({ type: 'text' })
  summary!: string;

  /** 发布时的分类 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  categoryId!: string;

  /** 发布时的分类名称快照，分类改名或删除后历史仍显示当时名称。 */
  @Column({ type: 'varchar', length: 128 })
  categoryName!: string;

  /** 发布时的封面 URL。 */
  @Column({ type: 'text' })
  coverUrl!: string;

  /** 发布时的 HTML 正文。 */
  @Column({ type: 'longtext' })
  bodyHtml!: string;

  /** 生成版本时沿用的历史版本 ID。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  sourceVersionId!: string | null;

  /** 发布后已消耗的草稿 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  publishedFromDraftId!: string;

  /** 发布管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  publishedBy!: string;

  /** 发布时的管理员名称。 */
  @Column({ type: 'varchar', length: 64 })
  publishedByName!: string;

  /** 发布时间。 */
  @Column({ type: 'datetime', precision: 3 })
  publishedAt!: Date;
}
