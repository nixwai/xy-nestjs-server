import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { DomainNotFoundError } from '#/common/errors/index.js';
import { PermissionEntity } from '../entities/permission.entity.js';
import type {
  PermissionCreateInput,
  PermissionDefinitionPatch,
  PermissionRecord
} from '#/modules/authorization/types/permission.types.js';
import type { PermissionRepository } from './permission-repository.port.js';
/** 使用 TypeORM 保存动态权限目录。 */
@Injectable()
export class TypeOrmPermissionRepository implements PermissionRepository {
  constructor(@InjectRepository(PermissionEntity) private readonly permissions: Repository<PermissionEntity>) {}

  /** 按分类、编码和主键升序查询全部权限记录。 */
  async list(): Promise<PermissionRecord[]> {
    return (await this.permissions.find({ order: { category: 'ASC', code: 'ASC', id: 'ASC' } })).map(item =>
      this.toRecord(item)
    );
  }

  /** 按权限主键查询权限记录。 */
  async findById(id: string): Promise<PermissionRecord | null> {
    const item = await this.permissions.findOne({ where: { id } });
    return item ? this.toRecord(item) : null;
  }

  /** 按输入 ID 顺序返回存在的权限记录。 */
  async findByIds(ids: string[]): Promise<PermissionRecord[]> {
    if (!ids.length) return [];
    const items = await this.permissions
      .createQueryBuilder('permission')
      .where('permission.id IN (:...ids)', { ids })
      .getMany();
    const records = new Map(items.map(item => [String(item.id), this.toRecord(item)]));
    return ids.flatMap(id => {
      const item = records.get(id);
      return item ? [item] : [];
    });
  }

  /** 按权限编码查询权限记录。 */
  async findByCode(code: string): Promise<PermissionRecord | null> {
    const item = await this.permissions.findOne({ where: { code } });
    return item ? this.toRecord(item) : null;
  }

  /** 创建权限记录。 */
  async create(input: PermissionCreateInput): Promise<PermissionRecord> {
    return this.toRecord(await this.permissions.save(this.permissions.create(input)));
  }

  /** 更新权限定义字段；权限不存在时抛出 DomainNotFoundError。 */
  async updateDefinition(id: string, patch: PermissionDefinitionPatch): Promise<PermissionRecord> {
    const item = await this.permissions.findOne({ where: { id } });
    if (!item) throw new DomainNotFoundError('权限');
    this.permissions.merge(item, patch);
    return this.toRecord(await this.permissions.save(item));
  }

  /** 设置权限启用状态；权限不存在时抛出 DomainNotFoundError。 */
  async setActive(id: string, isActive: boolean): Promise<PermissionRecord> {
    const item = await this.permissions.findOne({ where: { id } });
    if (!item) throw new DomainNotFoundError('权限');
    item.isActive = isActive;
    return this.toRecord(await this.permissions.save(item));
  }

  /** 将 TypeORM 权限实体映射为领域记录。 */
  private toRecord(item: PermissionEntity): PermissionRecord {
    return {
      id: String(item.id),
      code: item.code,
      name: item.name,
      description: item.description,
      category: item.category,
      isAssignable: item.isAssignable,
      isProtected: item.isProtected,
      isActive: item.isActive
    };
  }
}
