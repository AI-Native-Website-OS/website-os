import ts from 'typescript';
import { readFileSync, readdirSync } from 'node:fs';
import { join,dirname,resolve } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

// Only pure TS dictionaries with relative imports. The application environment is never loaded.
function dictionary(file) {
  const path=resolve(file+'.ts');
  assert.ok(path===resolve('src/lib/page-meta.ts')||path.startsWith(resolve('src/i18n')+ (process.platform==='win32'?'\\':'/')));
  const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{
    target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const out={};
  Function('exports','require',code)(out,name=>dictionary(name.startsWith('@/i18n/') ? 'src/'+name.slice(2) : join(dirname(path),name)));
  return out;
}
const {zh,en}=dictionary('src/i18n/messages');
const flatten=(obj,prefix='')=>Object.entries(obj).flatMap(([k,v])=>
  typeof v==='object' ? flatten(v,prefix+k+'.') : [[prefix+k,String(v)]]);
const left=new Map(flatten(zh)),right=new Map(flatten(en));
test('both languages have matching keys and placeholders',()=>{
  const vars=s=>[...new Set(s.match(/\{\w+\}/g)||[])].sort().join('/');
  const missing=[...new Set([...left.keys(),...right.keys()])].filter(k=>
    !left.has(k)||!right.has(k)||vars(left.get(k))!==vars(right.get(k)));
  console.log('Dictionary keys',left.size,right.size,'differences',missing.join(','));
  assert.deepEqual(missing,[]);
});
test('all literal UI translation keys resolve',()=>{
  const missing=new Set();
  for(const name of readdirSync('src',{recursive:true})){
    if(!/\.tsx?$/.test(name)||name.startsWith('i18n'))continue;
    const tree=ts.createSourceFile(name,readFileSync(join('src',name),'utf8'),99,true);
    function visit(n){
      if(ts.isCallExpression(n)&&['t','translate','buttonLabel'].includes(n.expression.getText(tree))&&n.arguments.length){
        const arg=n.arguments[0];
        if(ts.isStringLiteralLike(arg)&&(!left.has(arg.text)||!right.has(arg.text))) missing.add(arg.text);
      }
      ts.forEachChild(n,visit);
    }
    visit(tree);
  }
  console.log('Missing literal keys',Array.from(missing).join(','));
  assert.deepEqual([...missing],[]);
});

const {localized,lookup}=dictionary('src/i18n/resolve');
test('fallback suppresses raw keys and reports each missing key once',()=>{
  const messages={zh:{hello:'你好 {who}'},en:{}};
  const log=[];
  const warn=key=>log.push(key);
  for(let i=0;i<3;i++)assert.equal(localized(messages,'en','hello',{who:'QA'},warn),'你好 QA');
  assert.deepEqual(log,['en.hello']);
  assert.equal(localized(messages,'en','private.field',undefined,warn),'Unavailable');
  assert.equal(localized(messages,'zh','missing',undefined,warn),'暂不可用');
  assert.equal(lookup(messages,'constructor.name'),undefined);
});
test('visible JSX text and attributes are localized',()=>{
  for(const name of readdirSync('src',{recursive:true})){
    if(!name.endsWith('.tsx'))continue;
    const tree=ts.createSourceFile(name,readFileSync(join('src',name),'utf8'),99,true);
    function visit(n){
      if(ts.isJsxText(n)||(ts.isStringLiteral(n)&&ts.isJsxAttribute(n.parent))){
        assert.ok(!/[一-龥]/.test(n.text),name+' at '+n.getStart());
      }
      ts.forEachChild(n,visit);
    }
    visit(tree);
  }
});

test('page title defaults have translations and preserve the static Chinese fallback',()=>{
  const {routeMetadata,pageMetadata}=dictionary('src/lib/page-meta');
  assert.equal(pageMetadata('/faqs').title,'常见问题');
  assert.equal(routeMetadata('/faqs','en').title,'FAQ');
  assert.match(routeMetadata('/faqs','en').description,/Answers/);
  assert.deepEqual(pageMetadata('/custom'),{});
});
