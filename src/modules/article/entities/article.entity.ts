import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** 文章当前的发布信息、上下线状态及状态变更操作人。 */
@Entity({ name: 'article' })
@Index('idx_article_page', ['publishedAt', 'id'])
@Index('idx_article_category_id', ['categoryId'])
export class ArticleEntity {
  /** 文章主键。 */
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  /** 当前发布标题。 */
  @Column({ type: 'varchar', length: 255 })
  title!: string;

  /** 当前分类 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  categoryId!: string;

  /** 当前发布版本的封面存储路径。 */
  @Column({ type: 'text' })
  coverUrl!: string;

  /** 当前发布版本 ID，首次发布事务尚未写入版本时为空。 */
  @Column({ type: 'bigint', unsigned: true, nullable: true })
  currentVersionId!: string | null;

  /** 当前发布序号。 */
  @Column({ type: 'int', unsigned: true })
  version!: number;

  /** 当前是否上线。 */
  @Column({ type: 'boolean', unsigned: true, default: 0 })
  isOnline!: boolean;

  /** 文章累计阅读量。 */
  @Column({ type: 'int', unsigned: true, default: 0 })
  readCount!: number;

  /** 首次发布该文章的管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  createdBy!: string;

  /** 首次发布该文章时的管理员名称。 */
  @Column({ type: 'varchar', length: 64 })
  createdByName!: string;

  /** 文章首次发布时间。 */
  @CreateDateColumn({ name: 'gmt_create', type: 'datetime', precision: 3 })
  createdAt!: Date;

  /** 当前版本的发布管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  publishedBy!: string;

  /** 当前版本的发布管理员名称。 */
  @Column({ type: 'varchar', length: 64 })
  publishedByName!: string;

  /** 当前版本的发布时间。 */
  @Column({ type: 'datetime', precision: 3 })
  publishedAt!: Date;

  /** 造成当前上下架状态的操作人 ID，发布与人工开关都会写入。 */
  @Column({ type: 'bigint', unsigned: true })
  onlineChangedBy!: string;

  /** 造成当前上下架状态时的操作人名称。 */
  @Column({ type: 'varchar', length: 64 })
  onlineChangedByName!: string;

  /** 当前上下架状态的变更时间。 */
  @Column({ type: 'datetime', precision: 3 })
  onlineChangedAt!: Date;
}
