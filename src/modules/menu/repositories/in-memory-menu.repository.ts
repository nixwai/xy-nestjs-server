import { DomainNotFoundError } from '#/common/errors/index.js';
import type { MenuCreateInput, MenuRecord, MenuUpdateInput } from '../types/menu.types.js';
import type { MenuRepository } from './menu-repository.port.js';
/** 在无数据库测试环境中保存菜单目录。 */
export class InMemoryMenuRepository implements MenuRepository {
  /** 以菜单主键为键保存的内存菜单。 */
  private readonly items = new Map<string, MenuRecord>();
  /** 下一个可分配的内存记录标识。 */
  private nextId = 1;
  /** 查询全部菜单记录。 */
  async list() {
    return [...this.items.values()].map(item => ({ ...item }));
  }

  /** 按菜单主键查询菜单记录。 */
  async findById(id: string) {
    const item = this.items.get(id);
    return item ? { ...item } : null;
  }

  /** 按稳定菜单标识查询菜单记录。 */
  async findByMenuKey(menuKey: string) {
    const item = [...this.items.values()].find(candidate => candidate.menuKey === menuKey);
    return item ? { ...item } : null;
  }

  /** 创建菜单记录并返回副本。 */
  async create(input: MenuCreateInput) {
    const item = { ...input, id: String(this.nextId++) };
    this.items.set(item.id, item);
    return { ...item };
  }

  /** 更新菜单展示属性；记录不存在时抛出 DomainNotFoundError。 */
  async update(id: string, input: MenuUpdateInput) {
    const item = await this.findById(id);
    if (!item) throw new DomainNotFoundError('菜单');
    const next = { ...item, ...input };
    this.items.set(id, next);
    return { ...next };
  }
}
