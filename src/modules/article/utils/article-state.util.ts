import { ConflictException } from '@nestjs/common';
import { HttpCode } from '#/common/enums/index.js';
import type { ArticleDraftRecord, ArticleRecord, PublishedArticleRecord } from '../types/article.types.js';

/** 阻止旧编辑页覆盖草稿的新修订。 */
export function assertDraftRevision(draft: ArticleDraftRecord, revision: number): void {
  if (draft.revision !== revision)
    throw new ConflictException({
      code: HttpCode.ARTICLE_DRAFT_REVISION_CONFLICT,
      message: '草稿已在其他页面修改，请重新加载后重试'
    });
}

/** 阻止基于旧文章版本提交或发布。 */
export function assertArticleVersion(current: string | null, expected: string | null): void {
  if (current !== expected)
    throw new ConflictException({
      code: HttpCode.ARTICLE_VERSION_CONFLICT,
      message: '文章当前版本已更新，请重新加载后再操作'
    });
}

/** 阻止文章在已有待审核版本时继续编辑或提交。 */
export function assertNoPendingReview(pending: boolean): void {
  if (pending)
    throw new ConflictException({
      code: HttpCode.ARTICLE_REVIEW_PENDING,
      message: '文章已有待审核版本，请先完成审核'
    });
}

/** 确认文章具备正式发布状态并返回带完整发布信息的记录。 */
export function requirePublishedArticle(article: ArticleRecord): PublishedArticleRecord {
  if (
    !article.currentVersionId ||
    article.publishedBy === null ||
    article.publishedByName === null ||
    article.publishedAt === null ||
    article.onlineChangedBy === null ||
    article.onlineChangedByName === null ||
    article.onlineChangedAt === null
  )
    throw new Error('文章发布状态不完整');
  return article as PublishedArticleRecord;
}
