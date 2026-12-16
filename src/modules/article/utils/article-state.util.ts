import { ConflictException } from '@nestjs/common';
import { HttpCode } from '#/common/enums/index.js';
import type { ArticleDraftRecord } from '../types/article.types.js';

/** 阻止旧编辑页覆盖草稿的新修订。 */
export function assertDraftRevision(draft: ArticleDraftRecord, revision: number): void {
  if (draft.revision !== revision)
    throw new ConflictException({
      code: HttpCode.ARTICLE_DRAFT_REVISION_CONFLICT,
      message: '草稿已在其他页面修改，请重新加载后重试'
    });
}

/** 只允许在操作者已确认的线上版本之上发布。 */
export function assertArticleVersion(current: string | null, expected: string | null): void {
  if (current !== expected)
    throw new ConflictException({
      code: HttpCode.ARTICLE_VERSION_CONFLICT,
      message: '文章当前版本已更新，请确认最新版本后再发布'
    });
}
