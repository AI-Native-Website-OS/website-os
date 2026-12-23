import test from 'node:test';
import assert from 'node:assert/strict';
import templates from '../scripts/seo-pages.cjs';

const shell = '<head><title>Default</title><meta name="robots" content="index"/></head>' +
  '<body><noscript id="public-copy"></noscript><script>start()</script></body>';

test('SSI is confined to public metadata and the noscript slot', () => {
  const html = templates.renderTemplate(shell, 'detail');
  assert.ok(html.includes('<!--# block name="static_head" --><title>Default</title>'));
  assert.ok(html.includes('/api/seo/fragments/head/detail?moduleKey=$arg_modulekey&slug=$arg_slug'));
  assert.ok(html.includes('<noscript id="public-copy"><!--# include virtual="/api/seo/fragments/body/detail?'));
  assert.ok(html.includes('<script>start()</script>'));
  assert.ok(!html.includes('$args'));
  assert.ok(!templates.renderTemplate(shell, 'home').includes('$arg_'));
  assert.ok(!templates.renderTemplate(shell, 'category').includes('$arg_slug'));
});

test('unexpected template or pre-existing directives fail the build', () => {
  assert.throws(() => templates.renderTemplate('<html></html>', 'home'));
  assert.throws(() => templates.renderTemplate(shell + '<!--# echo var="uri" -->', 'home'));
});
