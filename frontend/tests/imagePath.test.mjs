import test from 'node:test';
import assert from 'node:assert/strict';
import { imagePath } from '../src/lib/imagePath.ts';

test('legacy category images use exactly one upload prefix', () => {
  for (const source of ['image/a.png', '/uploads/image/a.png', 'uploads/image/a.png',
                        'uploads\\image\\a.png', '/api/uploads/image/a.png', 'api/uploads/image/a.png']) {
    assert.equal(imagePath(source, '/api/'), '/api/uploads/image/a.png');
  }
  assert.equal(imagePath(' /logo.png ', '/api'), '/logo.png');
  assert.equal(imagePath('https://cdn.example.test/cover.jpg', '/api'), 'https://cdn.example.test/cover.jpg');
  assert.equal(imagePath('/uploads/a.png', ''), '/uploads/a.png');
  assert.equal(imagePath('//external.example.test/a.png', '/api'), '');
  assert.equal(imagePath(undefined, '/api'), '');
});
