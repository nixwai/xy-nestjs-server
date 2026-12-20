/** 文章标题允许的最大字符数。 */
export const ARTICLE_TITLE_LIMIT = 40;
/** 文章摘要允许的最大字符数。 */
export const ARTICLE_SUMMARY_LIMIT = 100;
/** 审核驳回原因允许的最大字符数。 */
export const ARTICLE_REJECT_REASON_LIMIT = 500;
/** 文章正文 HTML 的最大 UTF-8 字节数。 */
export const ARTICLE_BODY_LIMIT = 1024 * 1024;
/** 文章图片上传、保存和读取使用的对象存储目录。 */
export const ARTICLE_IMAGE_PREFIX = 'images';
/** 文章富文本允许的结构元素。 */
export const ARTICLE_HTML_TAGS = [
  'p',
  'br',
  'h1',
  'h2',
  'h3',
  'h4',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'ol',
  'ul',
  'li',
  'blockquote',
  'a',
  'figure',
  'figcaption',
  'img',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'colgroup',
  'col'
];
/** 文章富文本允许保留的排版属性。 */
export const ARTICLE_HTML_ATTRIBUTES = [
  'href',
  'src',
  'alt',
  'title',
  'class',
  'style',
  'target',
  'rel',
  'colspan',
  'rowspan',
  'scope',
  'width',
  'height',
  'start',
  'type',
  'data-list-item-id',
  'span'
];
