import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  categoryFilterValue,
  moduleHref,
  nestedDetailUrl,
} from '../src/lib/moduleConfig.ts';

test('about navigation has a public fallback when no path is configured', () => {
  assert.equal(moduleHref({ moduleKey: 'about' }), '/about');
});

test('category filters prefer slugs and support legacy numeric IDs', () => {
  assert.equal(categoryFilterValue({ slug: 'cloud', id: 42 }), 'cloud');
  assert.equal(categoryFilterValue({ slug: ' ', id: 42 }), '42');
});

test('nested detail links preserve the category and slug as distinct values', () => {
  const href = nestedDetailUrl('products', 'data & AI', 'a/b');
  const url = new URL(href, 'https://example.test');
  assert.equal(url.pathname, '/list/category/detail');
  assert.equal(url.searchParams.get('moduleKey'), 'products');
  assert.equal(url.searchParams.get('categorySlug'), 'data & AI');
  assert.equal(url.searchParams.get('slug'), 'a/b');
});

test('system navigation corrects swapped legacy paths without rewriting custom routes', () => {
  assert.equal(moduleHref({ moduleKey: 'about', path: '/' }), '/about');
  assert.equal(moduleHref({ moduleKey: 'about', path: '  ' }), '/about');
  assert.equal(moduleHref({ moduleKey: 'home', path: '/about/' }), '/');
  assert.equal(moduleHref({ moduleKey: 'about', path: '/company' }), '/company');
});
