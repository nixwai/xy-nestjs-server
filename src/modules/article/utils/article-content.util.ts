import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import DOMPurify from 'isomorphic-dompurify';
import type { ArticleContent, ArticleSummary, PublishedArticleRecord } from '../types/article.types.js';
import {
  ARTICLE_BODY_LIMIT,
  ARTICLE_HTML_ATTRIBUTES,
  ARTICLE_HTML_TAGS,
  ARTICLE_IMAGE_PREFIX,
  ARTICLE_SUMMARY_LIMIT,
  ARTICLE_TITLE_LIMIT
} from '../constants/article.constant.js';

const contentClasses = new Set([
  'image',
  'image-inline',
  'image-style-align-left',
  'image-style-align-center',
  'image-style-align-right',
  'image-style-side',
  'table'
]);
const listMarkerClasses = new Set(['ck-list-marker-bold', 'ck-list-marker-italic']);
const numericLayoutAttributes = ['width', 'height', 'colspan', 'rowspan', 'span', 'start'];
const uriSafeAttributes = [...numericLayoutAttributes, 'type', 'scope', 'data-list-item-id'];

const articleImagePathPrefix = `/${ARTICLE_IMAGE_PREFIX}/`;
const absoluteArticleUri = /^(?:(?:https?|mailto|tel):)/i;
const storedArticleUri = new RegExp(`^(?:(?:https?|mailto|tel):|${articleImagePathPrefix})`, 'i');

/** 验证图片属于当前资源域名的图片目录，并去除访问域名和代理前缀。 */
function toArticleImageStoragePath(value: string, imagePrefix: string): string | null {
  try {
    const image = new URL(value);
    const prefix = new URL(imagePrefix);
    if (
      !['https:', 'http:'].includes(image.protocol) ||
      image.origin !== prefix.origin ||
      !image.pathname.startsWith(prefix.pathname) ||
      image.pathname.length === prefix.pathname.length ||
      image.username ||
      image.password ||
      image.search ||
      image.hash
    )
      return null;
    return `${articleImagePathPrefix}${image.pathname.slice(prefix.pathname.length)}`;
  } catch {
    return null;
  }
}

/** 清理富文本，并将自有插图的访问地址转换为存储路径。 */
export function sanitizeArticleHtml(html: string, imagePrefix: string): string {
  return mapArticleHtmlImages(html, absoluteArticleUri, url => toArticleImageStoragePath(url, imagePrefix));
}

/** 将无域名图片路径映射为当前环境的访问地址。 */
export function toPublicArticleImageUrl(path: string, imagePrefix: string): string {
  return `${imagePrefix}${path.slice(articleImagePathPrefix.length)}`;
}

/** 组装文章摘要，将封面存储路径转换为访问地址。 */
export function toPublicArticleSummary(
  article: PublishedArticleRecord,
  categoryName: string,
  imagePrefix: string
): ArticleSummary {
  return { ...article, categoryName, coverUrl: toPublicArticleImageUrl(article.coverUrl, imagePrefix) };
}

/** 使用当前环境的访问地址展示正文图片。 */
export function toPublicArticleHtml(html: string, imagePrefix: string): string {
  if (!html.includes(articleImagePathPrefix)) return html;
  return mapArticleHtmlImages(html, storedArticleUri, path =>
    path.startsWith(articleImagePathPrefix) ? toPublicArticleImageUrl(path, imagePrefix) : null
  );
}

/** 清理公开正文、还原图片 URL，并将图文容器适配为富文本可识别的标签。 */
export function toClientArticleHtml(html: string, imagePrefix: string): string {
  return mapArticleHtmlImages(
    html,
    storedArticleUri,
    path => (path.startsWith(articleImagePathPrefix) ? toPublicArticleImageUrl(path, imagePrefix) : null),
    adaptClientArticleMarkup
  );
}

function adaptClientArticleMarkup(fragment: DocumentFragment): void {
  for (const link of fragment.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href') ?? '';
    const url = URL.parse(href);
    if (!url || !absoluteArticleUri.test(url.protocol)) {
      link.removeAttribute('href');
      link.removeAttribute('target');
    } else if (url.protocol === 'http:' || url.protocol === 'https:') {
      link.setAttribute('target', '_blank');
    }
  }
  for (const element of fragment.querySelectorAll('figure, figcaption')) {
    const isCaption = element.localName === 'figcaption';
    const replacement = fragment.ownerDocument.createElement(isCaption ? 'p' : 'div');
    for (const attribute of element.attributes) replacement.setAttribute(attribute.name, attribute.value);
    if (isCaption) replacement.classList.add('article-image-caption');
    while (element.firstChild) replacement.appendChild(element.firstChild);
    element.replaceWith(replacement);
  }
}

function mapArticleHtmlImages(
  html: string,
  allowedUri: RegExp,
  mapImageUrl: (url: string) => string | null,
  adaptMarkup?: (fragment: DocumentFragment) => void
): string {
  const fragment = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ARTICLE_HTML_TAGS,
    ALLOWED_ATTR: ARTICLE_HTML_ATTRIBUTES,
    ADD_URI_SAFE_ATTR: uriSafeAttributes,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: allowedUri,
    RETURN_DOM_FRAGMENT: true
  });
  if (!fragment) return '';
  for (const element of fragment.querySelectorAll('*')) {
    cleanPresentation(element);
    if (element.tagName === 'IMG') {
      const src = mapImageUrl(element.getAttribute('src') ?? '');
      if (src) element.setAttribute('src', src);
      else element.remove();
    }
    if (element.tagName === 'A') {
      element.setAttribute('rel', 'noopener noreferrer');
      if (element.getAttribute('target') !== '_blank') element.removeAttribute('target');
    }
  }
  adaptMarkup?.(fragment);
  const container = fragment.ownerDocument.createElement('div');
  container.append(fragment);
  return container.innerHTML;
}

function cleanPresentation(element: Element): void {
  const alignment = element
    .getAttribute('style')
    ?.match(/^\s*text-align\s*:\s*(left|center|right|justify)\s*;?\s*$/i)?.[1];
  element.removeAttribute('style');
  if (alignment) element.setAttribute('style', `text-align: ${alignment.toLowerCase()};`);
  const classes = [...element.classList].filter(
    name => contentClasses.has(name) || (element.localName === 'li' && listMarkerClasses.has(name))
  );
  element.removeAttribute('class');
  if (classes.length) element.setAttribute('class', classes.join(' '));
  for (const name of numericLayoutAttributes) {
    const value = element.getAttribute(name);
    if (value !== null && !/^[1-9]\d{0,4}$/.test(value)) element.removeAttribute(name);
  }
}

/** 校验草稿字段与图片来源，并返回不修改输入对象的干净内容。 */
export function normalizeArticleContent(input: ArticleContent, imagePrefix: string): ArticleContent {
  if (typeof input.title !== 'string' || Array.from(input.title).length > ARTICLE_TITLE_LIMIT)
    throw new BadRequestException('标题不能超过40个字符');
  if (typeof input.summary !== 'string' || Array.from(input.summary).length > ARTICLE_SUMMARY_LIMIT)
    throw new BadRequestException('摘要不能超过100个字符');
  if (typeof input.bodyHtml !== 'string' || Buffer.byteLength(input.bodyHtml, 'utf8') > ARTICLE_BODY_LIMIT)
    throw new BadRequestException('正文 HTML 不能超过1 MiB');
  const coverUrl = typeof input.coverUrl === 'string' ? toArticleImageStoragePath(input.coverUrl, imagePrefix) : null;
  if (input.coverUrl !== null && !coverUrl) throw new BadRequestException('封面必须使用文章上传的图片');
  if (coverUrl) {
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(coverUrl);
    } catch {
      throw new BadRequestException('封面图片路径无效');
    }
    if (/\.gif$/i.test(decodedPath)) throw new BadRequestException('封面不支持 GIF 图片');
  }
  const bodyHtml = sanitizeArticleHtml(input.bodyHtml, imagePrefix);
  if (Buffer.byteLength(bodyHtml, 'utf8') > ARTICLE_BODY_LIMIT)
    throw new BadRequestException('清理后的正文 HTML 不能超过1 MiB');
  return {
    title: input.title.trim(),
    summary: input.summary.trim(),
    categoryId: input.categoryId,
    coverUrl,
    bodyHtml
  };
}

/** 计算归一化内容的稳定指纹，用于识别内容未变化的重复保存。 */
export function hashArticleContent(content: ArticleContent): string {
  return createHash('sha1')
    .update(JSON.stringify([content.title, content.summary, content.categoryId, content.coverUrl, content.bodyHtml]))
    .digest('hex');
}

/** 发布前要求标题、有效正文、分类与封面全部完整。 */
export function assertPublishableContent(
  content: ArticleContent
): asserts content is ArticleContent & { categoryId: string; coverUrl: string } {
  const text =
    DOMPurify.sanitize(content.bodyHtml, { ALLOWED_TAGS: [], ALLOWED_ATTR: [], RETURN_DOM_FRAGMENT: true })
      ?.textContent ?? '';
  if (!content.title.replace(/[\p{White_Space}\p{Cf}]/gu, '') || !text.replace(/[\p{White_Space}\p{Cf}]/gu, ''))
    throw new BadRequestException('请填写文章标题和正文');
  if (!content.categoryId) throw new BadRequestException('请选择文章分类');
  if (!content.coverUrl) throw new BadRequestException('请上传文章封面');
}
