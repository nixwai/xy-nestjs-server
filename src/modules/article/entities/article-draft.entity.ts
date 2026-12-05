import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** 编辑者私有且可持续更新的文章草稿。 */
@Entity({ name: 'article_draft' })
@Index('uk_article_draft_owner_article', ['ownerId', 'articleId'], { unique: true })
@Index('uk_article_draft_owner_blank', ['ownerId', 'blankMarker'], { unique: true })
@Index('idx_article_draft_owner_page', ['ownerId', 'updatedAt', 'id'])
@Index('idx_article_draft_category_id', ['categoryId'])
export class ArticleDraftEntity {
  /** 草稿主键。 */
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  /** 所属文章 ID，新文章草稿为空。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  articleId!: string | null;

  /** 草稿所有者管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  ownerId!: string;

  /** 草稿标题。 */
  @Column({ type: 'varchar', length: 255 })
  title!: string;

  /** 草稿摘要。 */
  @Column({ type: 'text' })
  summary!: string;

  /** 草稿选择的分类 ID。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  categoryId!: string | null;

  /** 草稿封面 URL。 */
  @Column({ type: 'text', nullable: true })
  coverUrl!: string | null;

  /** 草稿 HTML 正文。 */
  @Column({ type: 'longtext' })
  bodyHtml!: string;

  /** 草稿内容来源的历史版本 ID。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  sourceVersionId!: string | null;

  /** 创建或者重置草稿时的文章当前版本 ID。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  baseVersionId!: string | null;

  /** 草稿修订号。 */
  @Column({ type: 'int', unsigned: true })
  revision!: number;

  /** 归一化内容的 SHA-1 指纹，用于跳过内容未变化的重复保存。 */
  @Column({ type: 'char', length: 40 })
  contentSha1!: string;

  /** 使空白草稿唯一约束只作用于未填写内容的新文章草稿。 */
  @Column({
    type: 'int',
    asExpression:
      "IF(`article_id` IS NULL AND `title`='' AND `summary`='' AND `body_html`='' AND `category_id` IS NULL AND `cover_url` IS NULL,1,NULL)",
    generatedType: 'STORED',
    nullable: true,
    insert: false,
    update: false,
    select: false
  })
  blankMarker!: number | null;

  /** 草稿创建时间。 */
  @CreateDateColumn({ name: 'gmt_create', type: 'datetime', precision: 3 })
  createdAt!: Date;

  /** 草稿最近保存时间。 */
  @UpdateDateColumn({ name: 'gmt_modified', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
