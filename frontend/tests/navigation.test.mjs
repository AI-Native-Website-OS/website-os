import test from 'node:test';
import assert from 'node:assert/strict';
import { publicBranches } from '../src/lib/businessMap.mjs';

test('business map preserves source order, drops disabled and unrelated records, and exports only public fields', () => {
  const item = {moduleKey:'products',status:1,moduleName:'Products',moduleDescription:'  Summary  ',internal:'private'};
  const modules = [
    {...item,moduleKey:'resources', status:0},
    {...item,moduleKey:'cases',moduleTitle:'Public cases'},
    {...item,moduleKey:'about'},item,
  ];
  const row = {moduleKey:'products',id:3,status:1,name:'One',internal:'private'};
  const products = [row,{...row,status:0},{...row,moduleKey:'about'},{...row,name:'  '}];
  assert.deepEqual(publicBranches(modules, { products }), [
    {key:'cases',label:'Public cases',description:'Summary',children:[]},
    {key:'products',label:'Products',description:'Summary',children:[{label:'One',slug:'3'}]},
  ]);
  assert.deepEqual(publicBranches([], { products }), []);
});
