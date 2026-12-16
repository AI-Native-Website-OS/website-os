import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeHtml, allowedRichUrl } from '../src/lib/sanitizeHtml.ts';

test('retains editorial formatting and safe links consistently', () => {
  const sample = '<h2>案例</h2><p><strong>重点</strong><br><a href="/about">链接</a></p>';
  const clean = sanitizeHtml(sample);
  assert.match(clean, /<strong>重点<\/strong>/);
  assert.match(clean, /href="\/about"/);
  assert.equal(sanitizeHtml(clean), clean);
  assert.match(sanitizeHtml('<span style="color:#333">text</span>'), /color:#333/);
  assert.match(sanitizeHtml('<table><tbody><tr><td>1</td></tr></tbody></table>'), /<td>1<\/td>/);
});

test('removes unapproved markup, attributes, styles and URL schemes', () => {
  const input = '<custom>文字</custom><p data-unknown="demo" style="position:fixed">内容</p>';
  assert.equal(sanitizeHtml(input), '文字<p>内容</p>');
  assert.equal(sanitizeHtml('<a href="unknown:sample">文档</a>'), '<a>文档</a>');
  assert.equal(sanitizeHtml('<img src="unknown:sample">'), '');
  assert.equal(allowedRichUrl('//example.test/image', true), false);
  assert.equal(allowedRichUrl('mailto:test@example.test', true), false);
  assert.equal(allowedRichUrl('https://example.test/pic.png', true), true);
  assert.equal(sanitizeHtml(null), '');
});

test('only document preview can use embedded raster images', () => {
  const img = '<img src="data:image/png;base64,YQ==" alt="fixture">';
  assert.equal(sanitizeHtml(img), '');
  assert.match(sanitizeHtml(img, true), /data:image\/png/);
  assert.equal(sanitizeHtml('<img src="data:text/plain;base64,YQ==">', true), '');
});
