import type { ContentRecommendation } from '@/types';

export type Answer = {
  role: 'assistant'; content: string; reasoning?: string; stopped?: boolean;
  recommendations?: { items?: ContentRecommendation[]; action?: 'showForm'|'handoff' };
};
type Frame = Omit<Partial<Answer>, 'role'> & {
  type: 'done'|'limit'|'error'|'content'|'reasoning'; reason?: string; code?: string; message?: string;
};

function parse(raw: unknown, json=false): Frame {
  if (!raw || typeof raw !== 'object') throw Error('Invalid chat frame');
  const frame=raw as Partial<Frame>;
  if (!frame.type && json && (frame.content || frame.message)) frame.type='done';
  if (!frame.type || !['content','reasoning','limit','error','done'].includes(frame.type)) throw Error('Invalid event');
  for (const key of ['content','reasoning','message','code','reason'] as const) {
    if (frame[key]!=null && typeof frame[key]!=='string') throw Error('Invalid text');
  }
  if (frame.recommendations?.items && (!Array.isArray(frame.recommendations.items) ||
      frame.recommendations.items.some(item=>!item || typeof item.title!=='string' ||
        (item.url!=null && (typeof item.url!=='string'|| !/^\/(?![/\\])/.test(item.url)))))) throw Error('Invalid references');
  return frame as Frame;
}

export async function readChat(response:Response, emit:(event:Frame)=>void, signal?:AbortSignal) {
  signal?.throwIfAborted();
  if (!response.ok) {
    emit({type:'error',code:response.status===429?'rate_limit':'connection'});
    return;
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const value=parse(await response.json(),true);
    signal?.throwIfAborted();
    if (value.type==='content' || value.type==='reasoning') throw Error('Incomplete reply');
    emit(value);
    return;
  }
  if (!response.body) throw Error('Missing stream');
  const reader=response.body.getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const cancel=()=>{ void reader.cancel().catch(()=>undefined); };
  signal?.addEventListener('abort',cancel,{once:true});
  let buffer='';
  try {
    for (;;) {
      const {done,value}=await reader.read();
      signal?.throwIfAborted();
      buffer+=decoder.decode(value,{stream:!done});
      const events=buffer.split(/\r?\n\r?\n/);
      buffer=done?'':events.pop()||'';
      if (buffer.length>2000000) throw Error('Frame too large');
      for (const event of events) {
        const data=event.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart());
        if (!data.length) continue;
        const frame=parse(JSON.parse(data.join('\n')));
        emit(frame);
        if (['done','error','limit'].includes(frame.type)) return;
      }
      if (done) throw Error('Truncated stream');
    }
  } finally {
    signal?.removeEventListener('abort',cancel);
    cancel();
    reader.releaseLock();
  }
}
