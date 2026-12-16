import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

test('interactive pages use async confirmation and non-blocking notifications', () => {
  const files = readdirSync('src', {recursive: true}).filter(file => file.endsWith('.tsx'));
  assert(files.length > 0);
  for (const file of files) {
    const source = readFileSync(join('src', file), 'utf8');
    assert.doesNotMatch(source, /\b(?:window\.)?alert\s*\(|\bwindow\.confirm\s*\(|\bif\s*\(\s*!confirm\s*\(/, file);
    if (/\bawait confirm\(/.test(source)) assert.match(source, /useConfirm\(\)/, file);
  }
});
