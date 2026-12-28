/** 审计记录写入输入。 */
export interface AuditRecordInput {
  /** 操作者管理员 ID，系统操作为 null。 */
  actorAdminId: string | null;

  /** 操作动作编码。 */
  action: string;

  /** 被操作资源类型。 */
  resourceType: string;

  /** 被操作资源 ID，没有具体资源时省略。 */
  targetId?: string;

  /** 结构化变更摘要。 */
  details?: Record<string, unknown>;

  /** 操作是否成功，省略时按成功记录。 */
  succeeded?: boolean;
}

/** 审计筛选项。 */
export interface AuditOption {
  /** 筛选项展示名称。 */
  label: string;
  /** 筛选项编码。 */
  value: string;
}

/** 审计筛选项响应。 */
export interface AuditOptionsResponse {
  /** 可选的审计动作筛选项。 */
  actions: AuditOption[];
  /** 可选的资源类型筛选项。 */
  resources: AuditOption[];
  /** 可选的操作结果筛选项。 */
  results: AuditOption[];
}

/** 审计记录游标分页的定位信息。 */
export interface AuditLogCursor {
  /** 游标指向的创建时间。 */
  createdAt: Date;

  /** 游标指向的审计记录 ID。 */
  id: string;
}

/** 审计记录接口响应模型。 */
export interface AuditLogResponse {
  /** 审计记录主键。 */
  id: string;
  /** 操作者管理员主键，系统操作为 null。 */
  actorAdminId: string | null;
  /** 审计动作编码。 */
  action: string;
  /** 动作中文展示名称。 */
  actionLabel: string;
  /** 资源类型编码。 */
  resourceType: string;
  /** 资源类型中文展示名称。 */
  resourceTypeLabel: string;
  /** 被操作资源主键，没有具体资源时为 null。 */
  targetId: string | null;
  /** 结构化变更摘要。 */
  details: Record<string, unknown> | null;
  /** 操作是否成功。 */
  succeeded: boolean;
  /** 审计记录创建时间。 */
  createdAt: Date;
  /** 审计记录更新时间。 */
  updatedAt: Date;
}
