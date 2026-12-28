import type { MenuCreateInput, MenuRecord, MenuUpdateInput } from '../types/menu.types.js';
/** 菜单仓储注入令牌。 */
export const MENU_REPOSITORY = Symbol('MENU_REPOSITORY');
/** 菜单持久化访问契约。 */
export interface MenuRepository {
  /** 查询全部菜单记录。 */
  list(): Promise<MenuRecord[]>;
  /** 按菜单主键查询菜单记录。 */
  findById(id: string): Promise<MenuRecord | null>;
  /** 按稳定菜单标识查询菜单记录。 */
  findByMenuKey(menuKey: string): Promise<MenuRecord | null>;
  /** 创建菜单记录。 */
  create(input: MenuCreateInput): Promise<MenuRecord>;
  /** 更新菜单展示属性；记录不存在时抛出 DomainNotFoundError。 */
  update(id: string, input: MenuUpdateInput): Promise<MenuRecord>;
}
