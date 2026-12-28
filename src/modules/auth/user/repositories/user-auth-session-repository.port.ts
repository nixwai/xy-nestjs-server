import type { UserAuthSessionInput, UserSessionRecord } from '../types/user-session.types.js';

/** 用户认证会话仓储注入令牌。 */
export const USER_AUTH_SESSION_REPOSITORY = Symbol('USER_AUTH_SESSION_REPOSITORY');

/** 用户刷新令牌会话持久化访问契约。 */
export interface UserAuthSessionRepository {
  /** 按刷新令牌摘要查询用户会话。 */
  findByTokenHash(tokenHash: string): Promise<UserSessionRecord | null>;
  /** 创建未撤销的用户刷新令牌会话。 */
  create(input: UserAuthSessionInput): Promise<UserSessionRecord>;
  /** 轮换用户刷新令牌会话，并返回 rotated、missing、expired 或 replayed 状态。 */
  rotate(
    sessionId: string,
    replacement: UserAuthSessionInput,
    now: Date
  ): Promise<{ status: 'rotated'; session: UserSessionRecord } | { status: 'missing' | 'expired' | 'replayed' }>;
  /** 按刷新令牌摘要撤销用户会话，返回是否找到会话。 */
  revokeByTokenHash(tokenHash: string, now: Date): Promise<boolean>;
  /** 撤销同一会话族中尚未撤销的全部用户会话。 */
  revokeBySessionFamilyId(sessionFamilyId: string, now: Date): Promise<void>;
  /** 删除所有会话均已失效且最后过期时间不晚于截止时间的用户会话族，最多处理 limit 个会话族，返回删除的会话数。 */
  deleteExpiredFamilies(now: Date, cutoff: Date, limit: number): Promise<number>;
}
