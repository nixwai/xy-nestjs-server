import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm';

/** 可被文章和草稿引用的分类。 */
@Entity({ name: 'article_category' })
@Index('uk_article_category_active_name', ['name', 'activeMarker'], { unique: true })
@Index('idx_article_category_page', ['deletedAt', 'sortOrder', 'id'])
export class ArticleCategoryEntity {
  /** 分类主键。 */
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  /** 分类名称。 */
  @Column({ type: 'varchar', length: 128, collation: 'utf8mb4_bin' })
  name!: string;

  /** 分类显示顺序。 */
  @Column({ type: 'int', default: 0 })
  sortOrder!: number;

  /** 创建分类的管理员 ID。 */
  @Column({ type: 'bigint', unsigned: true })
  createdBy!: string;

  /** 创建分类时的管理员名称。 */
  @Column({ type: 'varchar', length: 64 })
  createdByName!: string;

  /** 创建时间。 */
  @CreateDateColumn({ name: 'gmt_create', type: 'datetime', precision: 3 })
  createdAt!: Date;

  /** 最近修改时间。 */
  @UpdateDateColumn({ name: 'gmt_modified', type: 'datetime', precision: 3 })
  updatedAt!: Date;

  /** 软删除时间。 */
  @DeleteDateColumn({ type: 'datetime', precision: 3, nullable: true })
  deletedAt!: Date | null;

  /** 使名称唯一约束只作用于未删除分类。 */
  @Column({
    type: 'int',
    asExpression: 'IF(`deleted_at` IS NULL,1,NULL)',
    generatedType: 'STORED',
    nullable: true,
    insert: false,
    update: false,
    select: false
  })
  activeMarker!: number | null;
}
