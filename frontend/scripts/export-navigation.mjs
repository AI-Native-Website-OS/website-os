// Run only in the site-specific build tree. Never read a deployment .env.
import { rename, writeFile } from 'node:fs/promises';
import { entryKeys, publicBranches } from '../src/lib/businessMap.mjs';

const api = new URL(process.argv[2]);
if (!['http:', 'https:'].includes(api.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(api.hostname)
  || api.username || api.password || api.search || api.hash) {
  throw new Error('Supply a local public API URL including /api');
}
async function list(path) {
  const response = await fetch(api.href.replace(/\/$/, '') + path, {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Public API returned HTTP ' + response.status);
  const body = await response.json();
  if (body.code !== 200 || !Array.isArray(body.data)) throw new Error('Invalid public list');
  return body.data;
}
const modules = await list('/core-modules');
const categories = {};
for (const { moduleKey, status } of modules) {
  if (status === 1 && entryKeys.includes(moduleKey) && moduleKey !== 'cases') {
    categories[moduleKey] = await list('/content/' + moduleKey + '/categories');
  }
}
const groups = publicBranches(modules, categories);
const target = new URL('../src/lib/public-map.json', import.meta.url);
const temp = new URL(target.href + '.' + process.pid + '.tmp');
await writeFile(temp, JSON.stringify(groups, null, 2) + '\n', { flag: 'wx' });
await rename(temp, target);
console.log('Public navigation groups:', groups.length);
