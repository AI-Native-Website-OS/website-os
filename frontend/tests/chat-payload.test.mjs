import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chatPayload} from '../src/lib/chatPayload.ts';

const label=(key,params)=>params?.name || key;
const image={type:'image',name:'photo',url:'/test'};
const text={type:'file',name:'readme',textContent:'example',rawBase64:'QQ==',url:'/example'};

test('home payload preserves attachment names and separates original input',()=>{
  const data=chatPayload(null,'s','',[image,text],label,{visitor_id:'v',language:'en'});
  assert.deepEqual(data.images,['/test']);
  assert.deepEqual(data.attachments,[{name:'readme',type:'file',base64:'QQ=='}]);
  assert.match(data.user_input,/readme[\s\S]*example[\s\S]*analyze/);
  assert.equal(data.original_input,'publicComp.viewAttachment');
  assert.equal(data.visitor_id,'v');
  assert.equal(data.language,'en');
  assert.ok(!('role' in data));
});
test('retained widget keeps its original role and audio shape',()=>{
  const data=chatPayload({username:'demo',role:'admin'},'s','hello',[{...text,type:'audio'}],label);
  assert.equal(data.user_input,'hello');
  assert.equal(data.role,'admin');
  assert.equal(data.attachments[0].name,'readme');
  assert.ok(!('visitor_id' in data));
});
