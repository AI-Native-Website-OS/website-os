import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendedEntry } from '../src/lib/moduleConfig.ts';
import { rememberChoice, currentChoice } from '../src/lib/homeChoice.ts';

const modules = ['products', 'solutions', 'resources', 'about'].map(moduleKey => ({moduleKey, status:1, moduleName:moduleKey}));
const papers = [{moduleKey:'resources', name:'深度资料', status:1, slug:'shendu-ziliao'}];
const ai = 'https://gemini.google.com/app';
const recommend = (identity, referrer, list = modules, categories = papers) =>
  recommendedEntry(identity, referrer, list, categories)?.href;

test('explicit identity takes priority over the referring host', () => {
  for (const key of ['government','soe','agency']) assert.equal(recommend(key,ai),'/list/category?moduleKey=solutions');
  for (const key of ['data','ai']) assert.equal(recommend(key,ai),'/list/category?moduleKey=products');
  assert.equal(recommend('partner',ai),'/about');
  assert.equal(recommend('other',ai),undefined);
});

test('known referring domains only, no disabled modules or unpublished categories', () => {
  assert.equal(recommend(null,ai),'/list/category?moduleKey=resources&categorySlug=shendu-ziliao');
  assert.equal(recommend(null,'https://www.baidu.com/s?q=a'),'/list/category?moduleKey=solutions');
  for (const url of ['', 'bad', 'https://notchatgpt.com', 'https://chatgpt.com.test', 'https://example.org/?q=google.com'])
    assert.equal(recommend(null,url), undefined);
  assert.equal(recommend('ai',ai,modules.slice(1)),undefined);
  assert.equal(recommend(null,ai,modules,[]),undefined);
  assert.equal(recommend(null,ai,modules,[{...papers[0],status:0}]),undefined);
  assert.equal(recommend('partner',ai,[{...modules[3],status:0}]),undefined);
});

test('identity is confined to a signed-in account in the tab and cleared on logout', () => {
  const store = new Map();
  globalThis.sessionStorage = {setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),getItem:k=>store.get(k)};
  rememberChoice(1,'data');
  assert.equal(currentChoice(1),'data');
  assert.equal(currentChoice(2),null);
  assert.equal(currentChoice(undefined),null);
  rememberChoice(1,null);
  assert.equal(currentChoice(1),null);
  delete globalThis.sessionStorage;
  assert.equal(currentChoice(1),null);
});
