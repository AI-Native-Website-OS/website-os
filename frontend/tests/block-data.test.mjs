import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBlock} from '../src/lib/renderBlock.ts';

test('all seven CMS block payloads remain supported',()=>{
  for(const [type,data] of Object.entries({
    list:{columns:['col'],rows:[{col:0}]},module:{items:[{icon:'Globe',title:'Hello'}]},
    image_text:{groups:[{image:'/a.png'}]},timeline:{timeline:[{date:'2026'}]},
    rich_text:{content:'<b>Example</b>'},html:{html:'<p>Example</p>'},
    carousel:{items:[{image:'/b.png'}],autoPlay:false,interval:4}
  })) assert.ok(parseBlock(type,data),type);
});
test('unknown and malformed values never reach JSX, valid siblings survive',()=>{
  assert.equal(parseBlock('plugin',{}),null);
  assert.equal(parseBlock('module',null),null);
  assert.equal(parseBlock('html',{html:{nested:true}}),null);
  assert.equal(parseBlock('rich_text',{content:[]}),null);
  assert.deepEqual(parseBlock('module',{items:[null,{title:{bad:true}},{title:'OK'}]}).items,[{title:'OK'}]);
  assert.deepEqual(parseBlock('timeline',{timeline:'text'}).timeline,[]);
  assert.deepEqual(parseBlock('list',{rows:[{cell:{}},{cell:0}]}).rows,[{cell:0}]);
  assert.equal(parseBlock('carousel',{interval:-1}).interval,3);
});
