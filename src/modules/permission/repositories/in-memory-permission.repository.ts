import { DomainNotFoundError } from '#/common/errors/index.js';
import type {
  PermissionCreateInput,
  PermissionDefinitionPatch,
  PermissionRecord
} from '#/modules/authorization/types/permission.types.js';
import type { PermissionRepository } from './permission-repository.port.js';
/** 在单元测试中保存动态权限目录。 */
export class InMemoryPermissionRepository implements PermissionRepository {
  /** 以权限主键为键保存的内存权限目录。 */
  private readonly permissions = new Map<string, PermissionRecord>();
  /** 下一个可分配的内存记录标识。 */
  private nextId = 1;
  /** 按分类和编码升序查询全部权限记录。 */
  async list(): Promise<PermissionRecord[]> {
    return [...this.permissions.values()]
      .sort((left, right) => left.category.localeCompare(right.category) || left.code.localeCompare(right.code))
      .map(item => ({ ...item }));
  }

  /** 按权限主键查询权限记录。 */
  async findById(id: string): Promise<PermissionRecord | null> {
    const item = this.permissions.get(id);
    return item ? { ...item } : null;
  }

  /** 按输入 ID 顺序返回存在的权限记录。 */
  async findByIds(ids: string[]): Promise<PermissionRecord[]> {
    return ids.flatMap(id => {
      const item = this.permissions.get(id);
      return item ? [{ ...item }] : [];
    });
  }

  /** 按权限编码查询权限记录。 */
  async findByCode(code: string): Promise<PermissionRecord | null> {
    const item = [...this.permissions.values()].find(permission => permission.code === code);
    return item ? { ...item } : null;
  }

  /** 创建权限记录并返回副本。 */
  async create(input: PermissionCreateInput): Promise<PermissionRecord> {
    const item: PermissionRecord = { ...input, id: String(this.nextId++) };
    this.permissions.set(item.id, item);
    return { ...item };
  }

  /** 更新权限定义字段；权限不存在时抛出 DomainNotFoundError。 */
  async updateDefinition(id: string, patch: PermissionDefinitionPatch): Promise<PermissionRecord> {
    const item = this.permissions.get(id);
    if (!item) throw new DomainNotFoundError('权限');
    const updated = { ...item, ...patch };
    this.permissions.set(id, updated);
    return { ...updated };
  }

  /** 设置权限启用状态；权限不存在时抛出 DomainNotFoundError。 */
  async setActive(id: string, isActive: boolean): Promise<PermissionRecord> {
    const item = await this.findById(id);
    if (!item) throw new DomainNotFoundError('权限');
    const updated = { ...item, isActive };
    this.permissions.set(id, updated);
    return { ...updated };
  }
}
