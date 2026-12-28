/** 刷新令牌会话持久化记录。 */
export interface AdminSessionRecord {
  /** 会话主键。 */
  id: string;
  /** 会话所属管理员主键。 */
  adminId: string;
  /** 会话族标识。 */
  sessionFamilyId: string;
  /** 刷新令牌摘要。 */
  tokenHash: string;
  /** 会话过期时间。 */
  expiresAt: Date;
  /** 会话撤销时间。 */
  revokedAt: Date | null;
  /** 替换当前会话的新会话主键。 */
  replacedBySessionId: string | null;
  /** 记录创建时间。 */
  createdAt: Date;
  /** 最近使用时间。 */
  lastUsedAt: Date | null;
}

/** 刷新令牌会话的创建和轮换输入。 */
export interface AuthSessionInput {
  /** 会话归属的管理员 ID。 */
  adminId: string;
  /** 会话族标识。 */
  sessionFamilyId: string;
  /** 刷新令牌的不可逆存储摘要。 */
  tokenHash: string;
  /** 会话过期时间。 */
  expiresAt: Date;
}

/** 会话轮换结果，只有 rotated 携带新会话。 */
export type SessionRotationResult =
  | {
      /** 轮换结果状态。 */
      status: 'rotated';
      /** 认证会话。 */
      session: AdminSessionRecord;
    }
  | {
      /** 轮换结果状态。 */
      status: 'missing' | 'expired' | 'replayed';
    };
