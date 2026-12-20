import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertPublishableContent,
  hashArticleContent,
  normalizeArticleContent,
  sanitizeArticleHtml,
  toClientArticleHtml,
  toPublicArticleHtml
} from '#/modules/article/utils/article-content.util.js';

const prefix = 'https://test.local/images/';
const content = () => ({
  title: '文章标题',
  summary: '',
  categoryId: '1',
  coverUrl: `${prefix}cover.jpg`,
  bodyHtml: '<p>文章正文</p>'
});

describe('文章富文本边界', () => {
  it('自有封面和插图保存为无域名路径，不改写链接或文本中的 URL', () => {
    const base = 'https://cdn.test.local/media/images/';
    const coverUrl = `${base}cover.jpg`;
    const imageUrl = `${base}shared/body.png`;
    const result = normalizeArticleContent(
      { ...content(), coverUrl, bodyHtml: `<img src="${imageUrl}"><a href="${imageUrl}">${imageUrl}</a>` },
      base
    );

    expect(result.coverUrl).toBe('/images/cover.jpg');
    expect(result.bodyHtml).toBe(
      `<img src="/images/shared/body.png"><a href="${imageUrl}" rel="noopener noreferrer">${imageUrl}</a>`
    );
  });

  it('保留基础排版、表格和文章上传图片', () => {
    const html =
      '<h2>标题</h2><p style="text-align:center">正文<strong>加粗</strong><u>下划线</u></p><figure class="table"><table><tbody><tr><td>内容</td></tr></tbody></table></figure><figure class="image"><img src="https://test.local/images/article/body.png" alt="插图"></figure>';
    const sanitized = sanitizeArticleHtml(html, prefix);
    expect(sanitized).toContain('<h2>标题</h2>');
    expect(sanitized).toContain('text-align: center');
    expect(sanitized).toContain('<td>内容</td>');
    expect(sanitized).toContain('body.png');
  });

  it('清除脚本、事件、危险协议、任意样式和嵌入内容', () => {
    const sanitized = sanitizeArticleHtml(
      '<p onclick="alert(1)" style="background:url(https://evil.test)">安全</p><script>alert(1)</script><iframe src="https://evil.test"></iframe><svg onload="alert(1)"></svg><a href="javascript:alert(1)">链接</a>',
      prefix
    );
    expect(sanitized).toContain('安全');
    expect(sanitized).not.toMatch(/script|onclick|iframe|<svg|javascript:|background|evil\.test/);
  });

  it('拒绝外部、伪装前缀和内联图片，保留安全文字', () => {
    const sanitized = sanitizeArticleHtml(
      '<p>文字</p><img src="https://evil.test/a.jpg"><img src="https://test.local.evil.test/images/article/a.jpg"><img src="https://test.local/images-other/not-allowed.jpg"><img src="https://test.local/assets/not-allowed.jpg"><img src="data:image/png;base64,YQ=="><img src="blob:unsafe">',
      prefix
    );
    expect(sanitized).toBe('<p>文字</p>');
  });

  it('链接在新窗口打开时隔离引用页面', () => {
    const sanitized = sanitizeArticleHtml('<p><a href="https://example.com" target="_blank">网站</a></p>', prefix);
    expect(sanitized).toContain('href="https://example.com"');
    expect(sanitized).toContain('rel="noopener noreferrer"');
  });

  it('公开投影保留已存排版属性，即使正文没有插图也执行清洗', () => {
    const html =
      '<script>alert(1)</script><h2 onclick="alert(1)">标题</h2>' +
      '<ol start="3"><li>列表</li></ol><table><tbody><tr><td colspan="2">单元格</td></tr></tbody></table>' +
      '<p><a href="/images/relative">相对链接</a><a href="http://">无效链接</a>' +
      '<a href="mailto:reader@example.org">邮件</a><a href="tel:123">电话</a></p>';
    const body = toClientArticleHtml(html, prefix);
    expect(body).not.toMatch(/script|onclick|\/images\/relative|href="http:\/\/"/);
    expect(body).toContain('<ol start="3">');
    expect(body).toContain('<td colspan="2">');
    expect(body).toContain('href="mailto:reader@example.org"');
    expect(body).toContain('href="tel:123"');
    expect(body).not.toContain('target=');
  });

  it('保存、后台回显和公开投影保留数字排版属性及列表项标识', () => {
    const bodyHtml =
      '<figure class="image"><img src="https://test.local/images/article/body.png" width="800" height="600"></figure>' +
      '<table><tbody><tr><th colspan="2" rowspan="3" scope="col" span="4">标题</th></tr></tbody></table>' +
      '<ol type="a" start="3"><li data-list-item-id="item-1" data-other="drop">列表项</li></ol>';
    const saved = normalizeArticleContent({ ...content(), bodyHtml }, prefix);
    for (const html of [
      saved.bodyHtml,
      toPublicArticleHtml(saved.bodyHtml, prefix),
      toClientArticleHtml(saved.bodyHtml, prefix)
    ]) {
      expect(html).toContain('width="800"');
      expect(html).toContain('height="600"');
      expect(html).toContain('colspan="2"');
      expect(html).toContain('rowspan="3"');
      expect(html).toContain('scope="col"');
      expect(html).toContain('span="4"');
      expect(html).toContain('type="a"');
      expect(html).toContain('start="3"');
      expect(html).toContain('data-list-item-id="item-1"');
      expect(html).not.toContain('data-other');
    }
  });

  it('允许空草稿，不把合法空值转换成其他状态', () => {
    expect(
      normalizeArticleContent({ title: '', summary: '', categoryId: null, coverUrl: null, bodyHtml: '' }, prefix)
    ).toEqual({ title: '', summary: '', categoryId: null, coverUrl: null, bodyHtml: '' });
  });

  it('归一化标题并清理正文，不修改调用方对象', () => {
    const input = { ...content(), title: '  标题  ', bodyHtml: '<p onclick="x()">正文</p>' };
    const original = { ...input };
    expect(normalizeArticleContent(input, prefix)).toEqual({
      ...input,
      title: '标题',
      coverUrl: '/images/cover.jpg',
      bodyHtml: '<p>正文</p>'
    });
    expect(input).toEqual(original);
  });

  it.each([
    { title: '文'.repeat(41) },
    { summary: '文'.repeat(101) },
    { bodyHtml: '文'.repeat(350000) },
    { bodyHtml: `<p>${'&'.repeat(250000)}</p>` },
    { coverUrl: 'javascript:alert(1)' },
    { coverUrl: 'https://other.test/cover.jpg' }
  ])('拒绝超限字段或非法封面（用例 %#）', invalid => {
    expect(() => normalizeArticleContent({ ...content(), ...invalid }, prefix)).toThrow(BadRequestException);
  });

  it.each([
    { title: '' },
    { bodyHtml: '<p>&nbsp; \u200B</p>' },
    { bodyHtml: '<p><br></p>' },
    { categoryId: null },
    { coverUrl: null }
  ])('发布拒绝不完整内容：%o', invalid => {
    expect(() => assertPublishableContent(normalizeArticleContent({ ...content(), ...invalid }, prefix))).toThrow(
      BadRequestException
    );
  });

  it('标题和摘要按Unicode字符计数，与编辑页显示一致', () => {
    const value = { ...content(), title: '🌱'.repeat(40), summary: '🌱'.repeat(100) };
    expect(() => assertPublishableContent(normalizeArticleContent(value, prefix))).not.toThrow();
  });

  it('只含不可见字符的标题不能发布', () => {
    expect(() => assertPublishableContent(normalizeArticleContent({ ...content(), title: '\u200B' }, prefix))).toThrow(
      BadRequestException
    );
  });

  it('发布接受完整且有效的内容', () => {
    expect(() => assertPublishableContent(normalizeArticleContent(content(), prefix))).not.toThrow();
  });

  it('内容指纹稳定，且随任一字段变化', () => {
    const base = normalizeArticleContent(content(), prefix);
    const fingerprint = hashArticleContent(base);
    expect(fingerprint).toMatch(/^[0-9a-f]{40}$/);
    expect(hashArticleContent({ ...base })).toBe(fingerprint);
    expect(hashArticleContent({ ...base, title: `${base.title}改` })).not.toBe(fingerprint);
    expect(hashArticleContent({ ...base, summary: '新摘要' })).not.toBe(fingerprint);
    expect(hashArticleContent({ ...base, categoryId: null })).not.toBe(fingerprint);
    expect(hashArticleContent({ ...base, coverUrl: null })).not.toBe(fingerprint);
    expect(hashArticleContent({ ...base, bodyHtml: '<p>其他正文</p>' })).not.toBe(fingerprint);
  });

  it('内容指纹按字段边界序列化，相邻字段拼接不产生相同指纹', () => {
    expect(hashArticleContent({ ...content(), title: 'ab', summary: '' })).not.toBe(
      hashArticleContent({ ...content(), title: 'a', summary: 'b' })
    );
  });
});
