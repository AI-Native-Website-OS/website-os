import test from 'node:test';
import assert from 'node:assert/strict';
import {quotaState, browserId} from '../src/lib/quotaState.ts';

const zero={scope:'device',remaining:0,limit:2,resetSeconds:120};
test('SSR, loading and failed reads differ from verified exhaustion',()=>{
  assert.equal(quotaState(zero,'device').status,'unavailable');
  assert.equal(quotaState(undefined,'device',true).status,'loading');
  for (const input of [null,{}, {...zero,remaining:5},{...zero,resetSeconds:-1},{...zero,scope:'account'}]){
    assert.equal(quotaState(input,'device',true).status,'unavailable');
  }
  assert.deepEqual(quotaState(zero,'device',true),{status:'ready',quota:zero});
  assert.equal(quotaState({...zero,remaining:2},'device',true).quota.remaining,2);
});
test('unavailable browser storage uses a stable in-page id, SSR stores nothing',()=>{
  let sequence=0;
  const id=browserId('qa',()=>String(++sequence));
  assert.equal(id(),'');
  globalThis.window={get localStorage(){throw Error('denied')}};
  try {
    assert.equal(id(),'1');
    assert.equal(id(),'1');
    assert.equal(id(true),'2');
    assert.equal(id(),'2');
  } finally {delete globalThis.window;}
});
