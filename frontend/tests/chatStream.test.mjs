import test from 'node:test';
import assert from 'node:assert/strict';
import {readChat} from '../src/lib/chatStream.ts';

function stream(text){
  return new Response(new ReadableStream({start(controller){
    for(const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  }}),{headers:{'content-type':'text/event-stream'}});
}
test('SSE split UTF-8, keepalive, CRLF, multiline and final references',async()=>{
  const events=[];
  await readChat(stream(': ping\r\n\r\ndata:{"type":"content",\r\ndata: "content":"公开"}\r\n\r\ndata: {"type":"done","recommendations":{"items":[{"title":"依据","url":"/faqs/"}]}}'),e=>events.push(e));
  assert.equal(events[0].content,'公开');
  assert.equal(events[1].recommendations.items[0].url,'/faqs/');
});
test('terminal frames stop subsequent data; no implicit truncated success',async()=>{
  for (const type of ['limit','error','done']){
    const events=[];
    await readChat(stream('data: '+JSON.stringify({type})+'\n\ndata: {"type":"content"}\n\n'),e=>events.push(e));
    assert.deepEqual(events,[{type}]);
  }
  for(const raw of ['data: {"type":"content"}\n\n','data: ?\n\n','data: {"type":"done","content":4}']){
    await assert.rejects(readChat(stream(raw),()=>{}));
  }
});
test('JSON reply and cancellation while waiting',async()=>{
  await readChat(Response.json({content:'ok'}),e=>assert.equal(e.type,'done'));
  const controller=new AbortController();
  const pending=readChat(new Response(new ReadableStream(),{headers:{'content-type':'text/event-stream'}}),()=>assert.fail(),controller.signal);
  controller.abort();
  await assert.rejects(pending,{name:'AbortError'});
});
