import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PageQueryDto } from '#/common/dto/index.js';
import { ResourceUrlService } from '#/common/services/index.js';
import { ARTICLE_IMAGE_PREFIX } from './constants/article.constant.js';
import type { ArticlePublicDetailResponseDto, ArticlePublicPageResponseDto } from './dto/article-response.dto.js';
import { ARTICLE_STORE } from './repositories/article-repository.port.js';
import type { ArticleStore } from './repositories/article-repository.port.js';
import { toClientArticleHtml, toPublicArticleImageUrl } from './utils/article-content.util.js';

/** 提供已上架文章的公开查询及详情阅读计数。 */
@Injectable()
export class ArticlePublicQueryService {
  /** 注入文章存储与公开图片地址生成能力。 */
  constructor(
    @Inject(ARTICLE_STORE) private readonly store: ArticleStore,
    @Inject(ResourceUrlService) private readonly urls: ResourceUrlService
  ) {}

  /** 分页查询公开卡片，不读取正文。 */
  async list({ page, pageSize, skip }: PageQueryDto): Promise<ArticlePublicPageResponseDto> {
    if (!Number.isSafeInteger(skip + pageSize)) throw new BadRequestException('页码超出支持范围');
    const result = await this.store.listArticles({ page, pageSize, skip, isOnline: true });
    const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
    return {
      ...result,
      items: result.items.map(({ id, title, coverUrl }) => ({
        id,
        title,
        coverUrl: toPublicArticleImageUrl(coverUrl, imagePrefix)
      }))
    };
  }

  /** 读取当前上架文章的最新正式版本，仅正文访问计入阅读量。 */
  async detail(id: string, recordRead = true): Promise<ArticlePublicDetailResponseDto> {
    const article = await this.store.findArticle(id);
    if (!article?.isOnline || !article.currentVersionId) throw new NotFoundException('文章不存在');
    const version = await this.store.findVersion(article.id, article.currentVersionId);
    if (!version) throw new NotFoundException('文章不存在');
    const imagePrefix = this.urls.toPublicUrl(`${ARTICLE_IMAGE_PREFIX}/`);
    const bodyHtml = toClientArticleHtml(version.bodyHtml, imagePrefix);
    if (recordRead && !(await this.store.incrementReadCount(article.id))) throw new NotFoundException('文章不存在');
    return { id: article.id, title: version.title, summary: version.summary, bodyHtml };
  }
}
