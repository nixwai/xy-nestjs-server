import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { DomainNotFoundError } from '#/common/errors/index.js';
import { MenuEntity } from '../entities/menu.entity.js';
import type { MenuCreateInput, MenuRecord, MenuUpdateInput } from '../types/menu.types.js';
import type { MenuRepository } from './menu-repository.port.js';
/** 使用 TypeORM 保存菜单目录。 */
@Injectable()
export class TypeOrmMenuRepository implements MenuRepository {
  constructor(@InjectRepository(MenuEntity) private readonly menus: Repository<MenuEntity>) {}

  /** 查询全部菜单，按显示顺序和主键升序返回。 */
  async list() {
    return (await this.menus.find({ order: { order: 'ASC', id: 'ASC' } })).map(item => this.toRecord(item));
  }

  /** 按菜单主键查询菜单记录。 */
  async findById(id: string) {
    const item = await this.menus.findOne({ where: { id } });
    return item ? this.toRecord(item) : null;
  }

  /** 按稳定菜单标识查询菜单记录。 */
  async findByMenuKey(menuKey: string) {
    const item = await this.menus.findOne({ where: { menuKey } });
    return item ? this.toRecord(item) : null;
  }

  /** 创建菜单记录。 */
  async create(input: MenuCreateInput) {
    return this.toRecord(await this.menus.save(this.menus.create(input)));
  }

  /** 更新菜单展示属性；记录不存在时抛出 DomainNotFoundError。 */
  async update(id: string, input: MenuUpdateInput) {
    const item = await this.menus.findOne({ where: { id } });
    if (!item) throw new DomainNotFoundError('菜单');
    this.menus.merge(item, input);
    return this.toRecord(await this.menus.save(item));
  }

  /** 将 TypeORM 菜单实体映射为领域记录。 */
  private toRecord(item: MenuEntity): MenuRecord {
    return {
      id: String(item.id),
      menuKey: item.menuKey,
      parentKey: item.parentKey,
      title: item.title,
      path: item.path,
      order: item.order,
      permissionCode: item.permissionCode,
      isRootOnly: item.isRootOnly,
      isActive: item.isActive
    };
  }
}
