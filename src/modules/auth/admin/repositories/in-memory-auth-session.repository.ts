import type { AuthSessionRepository } from './auth-session-repository.port.js';
import type { AdminSessionRecord, AuthSessionInput, SessionRotationResult } from '../types/session.types.js';
/** 在无数据库测试环境中保存刷新会话。 */
export class InMemoryAuthSessionRepository implements AuthSessionRepository {
  /** 内存中的认证会话。 */
  private readonly sessions = new Map<string, AdminSessionRecord>();
  /** 下一个可分配的内存记录标识。 */
  private nextId = 1;
  /** 按刷新令牌摘要查询会话。 */
  async findByTokenHash(tokenHash: string): Promise<AdminSessionRecord | null> {
    return [...this.sessions.values()].find(item => item.tokenHash === tokenHash) ?? null;
  }

  /** 创建未撤销的刷新令牌会话。 */
  async create(input: AuthSessionInput): Promise<AdminSessionRecord> {
    const item: AdminSessionRecord = {
      id: String(this.nextId++),
      ...input,
      revokedAt: null,
      replacedBySessionId: null,
      createdAt: new Date(),
      lastUsedAt: null
    };
    this.sessions.set(item.id, item);
    return item;
  }

  /** 轮换未撤销且未过期的会话；成功时创建替代会话并撤销原会话。 */
  async rotate(sessionId: string, replacement: AuthSessionInput, now: Date): Promise<SessionRotationResult> {
    const current = this.sessions.get(sessionId);
    if (!current) {
      return { status: 'missing' };
    }
    if (current.revokedAt) {
      return { status: 'replayed' };
    }
    if (current.expiresAt <= now) {
      this.sessions.set(sessionId, {
        ...current,
        revokedAt: now,
        lastUsedAt: now
      });
      return { status: 'expired' };
    }
    const next = await this.create(replacement);
    this.sessions.set(sessionId, {
      ...current,
      revokedAt: now,
      lastUsedAt: now,
      replacedBySessionId: next.id
    });
    return { status: 'rotated', session: next };
  }

  /** 按刷新令牌摘要撤销会话，返回是否找到会话。 */
  async revokeByTokenHash(tokenHash: string, now: Date): Promise<boolean> {
    const item = await this.findByTokenHash(tokenHash);
    if (!item) {
      return false;
    }
    if (item.revokedAt) {
      return true;
    }
    this.sessions.set(item.id, { ...item, revokedAt: now, lastUsedAt: now });
    return true;
  }

  /** 撤销同一会话族中尚未撤销的全部会话。 */
  async revokeBySessionFamilyId(sessionFamilyId: string, now: Date): Promise<void> {
    for (const item of this.sessions.values()) {
      if (item.sessionFamilyId === sessionFamilyId && !item.revokedAt) {
        this.sessions.set(item.id, { ...item, revokedAt: now, lastUsedAt: now });
      }
    }
  }

  /** 删除所有会话均已失效且最后过期时间不晚于截止时间的会话族，最多处理 limit 个会话族，返回删除的会话数。 */
  async deleteExpiredFamilies(now: Date, cutoff: Date, limit: number): Promise<number> {
    if (limit <= 0) {
      return 0;
    }
    const families = new Map<string, AdminSessionRecord[]>();
    for (const item of this.sessions.values()) {
      const family = families.get(item.sessionFamilyId) ?? [];
      families.set(item.sessionFamilyId, [...family, item]);
    }
    let deleted = 0;
    for (const items of families.values()) {
      const hasActiveSession = items.some(item => !item.revokedAt && item.expiresAt > now);
      const lastExpiry = items.reduce(
        (latest, item) => (item.expiresAt > latest ? item.expiresAt : latest),
        new Date(0)
      );
      if (!hasActiveSession && lastExpiry <= cutoff) {
        for (const item of items) {
          this.sessions.delete(item.id);
          deleted += 1;
        }
        if (--limit === 0) {
          break;
        }
      }
    }
    return deleted;
  }
}
