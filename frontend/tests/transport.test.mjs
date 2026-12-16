import test from 'node:test';
import assert from 'node:assert/strict';
import { publicPage, formBody, originOnly, eventForm } from '../src/lib/transport.ts';

test('public navigation keeps the module and slug but drops unknown fields', () => {
  const path = publicPage('/list/detail/', 'moduleKey=cases&slug=案例&email=private&session_id=example&keyword=hidden');
  assert.equal(decodeURIComponent(path), '/list/detail/?moduleKey=cases&slug=案例');
  assert.equal(publicPage('/', 'slug=' + 'x'.repeat(500)), '/');
  assert.equal(originOnly('https://example.test/private/?token=hidden'), 'https://example.test');
  assert.equal(originOnly('bad'), '');
});

test('tracking form encodes body values, omits missing fields and keeps zero', () => {
  const form = formBody({ visitorId: 'a&b', targetId: 0, metadata: undefined });
  assert.equal(form.toString(), 'visitorId=a%26b&targetId=0');
});

test('a single event keeps its identifier on retry while distinct visits get fresh identifiers', () => {
  const visit = eventForm({ visitorId: 'sample' });
  const replay = new URLSearchParams(visit.toString());
  assert.match(visit.get('eventId'), /^[a-f0-9]{32}$/);
  assert.equal(visit.get('eventId'), replay.get('eventId'));
  assert.notEqual(visit.get('eventId'), eventForm({ visitorId:'sample' }).get('eventId'));
});
