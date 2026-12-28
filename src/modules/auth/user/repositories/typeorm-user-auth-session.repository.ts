import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { UserSessionEntity } from '#/modules/user/entities/user-session.entity.js';
import type { UserAuthSessionRepository } from './user-auth-session-repository.port.js';
import type { UserAuthSessionInput, UserSessionRecord } from '../types/user-session.types.js';

/** 使用 TypeORM 保存用户刷新会话。 */
@Injectable()
export class TypeOrmUserAuthSessionRepository implements UserAuthSessionRepository {
  constructor(@InjectRepository(UserSessionEntity) private readonly sessions: Repository<UserSessionEntity>) {}

  /** 按刷新令牌摘要查询用户会话。 */
  async findByTokenHash(tokenHash: string): Promise<UserSessionRecord | null> {
    const item = await this.sessions.findOne({ where: { tokenHash } });
    return item ? this.toRecord(item) : null;
  }

  /** 创建未撤销的用户刷新令牌会话。 */
  async create(input: UserAuthSessionInput): Promise<UserSessionRecord> {
    const item = await this.sessions.save(
      this.sessions.create({
        ...input,
        revokedAt: null,
        replacedBySessionId: null,
        lastUsedAt: null
      })
    );
    return this.toRecord(item);
  }

  /** 轮换用户刷新令牌会话，并返回 rotated、missing、expired 或 replayed 状态。 */
  async rotate(
    sessionId: string,
    replacement: UserAuthSessionInput,
    now: Date
  ): Promise<{ status: 'rotated'; session: UserSessionRecord } | { status: 'missing' | 'expired' | 'replayed' }> {
    return this.sessions.manager.transaction(async manager => {
      const repository = manager.getRepository(UserSessionEntity);
      const current = await repository
        .createQueryBuilder('session')
        .setLock('pessimistic_write')
        .where('session.id = :id', { id: sessionId })
        .getOne();
      if (!current) return { status: 'missing' };
      if (current.revokedAt) return { status: 'replayed' };
      if (current.expiresAt <= now) {
        current.revokedAt = now;
        current.lastUsedAt = now;
        await repository.save(current);
        return { status: 'expired' };
      }
      const next = await repository.save(
        repository.create({
          ...replacement,
          revokedAt: null,
          replacedBySessionId: null,
          lastUsedAt: null
        })
      );
      current.revokedAt = now;
      current.lastUsedAt = now;
      current.replacedBySessionId = next.id;
      await repository.save(current);
      return { status: 'rotated', session: this.toRecord(next) };
    });
  }

  /** 按刷新令牌摘要撤销用户会话，返回是否找到会话。 */
  async revokeByTokenHash(tokenHash: string, now: Date): Promise<boolean> {
    const item = await this.sessions.findOne({ where: { tokenHash } });
    if (!item) return false;
    if (item.revokedAt) return true;
    item.revokedAt = now;
    item.lastUsedAt = now;
    await this.sessions.save(item);
    return true;
  }

  /** 撤销同一会话族中尚未撤销的全部用户会话。 */
  async revokeBySessionFamilyId(sessionFamilyId: string, now: Date): Promise<void> {
    await this.sessions.manager.transaction(async manager => {
      await manager
        .getRepository(UserSessionEntity)
        .createQueryBuilder()
        .update(UserSessionEntity)
        .set({ revokedAt: now, lastUsedAt: now })
        .where('session_family_id = :sessionFamilyId', { sessionFamilyId })
        .andWhere('revoked_at IS NULL')
        .execute();
    });
  }

  /** 删除所有会话均已失效且最后过期时间不晚于截止时间的用户会话族，最多处理 limit 个会话族，返回删除的会话数。 */
  async deleteExpiredFamilies(now: Date, cutoff: Date, limit: number): Promise<number> {
    if (limit <= 0) {
      return 0;
    }
    const families = await this.sessions
      .createQueryBuilder('session')
      .select('session.sessionFamilyId', 'sessionFamilyId')
      .groupBy('session.sessionFamilyId')
      .having('MAX(session.expiresAt) <= :cutoff', { cutoff })
      .andHaving('SUM(CASE WHEN session.revokedAt IS NULL AND session.expiresAt > :now THEN 1 ELSE 0 END) = 0', { now })
      .limit(limit)
      .getRawMany<{ sessionFamilyId: string }>();
    const familyIds = families.map(item => item.sessionFamilyId).filter(Boolean);
    if (!familyIds.length) {
      return 0;
    }
    const result = await this.sessions
      .createQueryBuilder()
      .delete()
      .from(UserSessionEntity)
      .where('session_family_id IN (:...familyIds)', { familyIds })
      .execute();
    return result.affected ?? 0;
  }

  /** 将 TypeORM 会话实体映射为领域记录。 */
  private toRecord(item: UserSessionEntity): UserSessionRecord {
    return {
      id: String(item.id),
      userId: String(item.userId),
      sessionFamilyId: item.sessionFamilyId,
      tokenHash: item.tokenHash,
      expiresAt: item.expiresAt,
      revokedAt: item.revokedAt,
      replacedBySessionId: item.replacedBySessionId,
      createdAt: item.createdAt,
      lastUsedAt: item.lastUsedAt
    };
  }
}
