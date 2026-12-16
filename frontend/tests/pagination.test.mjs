import test from 'node:test';
import assert from 'node:assert/strict';
import {pageNumbers} from '../src/lib/pageNumbers.ts';
test('small or empty lists and out-of-bounds selections',()=>{
  for(const n of [0,1,-1,Infinity]) assert.deepEqual(pageNumbers(1,n),[]);
  assert.deepEqual(pageNumbers(4,3),[1,2,3]);
  assert.deepEqual(pageNumbers(100,9),[1,5,6,7,8,9]);
});
test('large page lists have constant size and keep both endpoints',()=>{
  assert.deepEqual(pageNumbers(55,100000),[1,53,54,55,56,57,100000]);
});
