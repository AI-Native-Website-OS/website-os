import { readChat, type Answer } from './chatStream';
import { friendlyChatError } from './chatError';
import { t } from '@/i18n/translate';
import config from '@/config';
import { refreshAuthToken, restoredAccess } from './tokenRefresh';

// Retry only a pre-generation credential challenge. Never replay an interrupted answer.
export async function chatRequest(init: RequestInit) {
  const url = config.ai.baseUrl + '/chat';
  const send = (token: string | null) => {
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', 'Bearer ' + token);
    return fetch(url, { ...init, headers, credentials: 'same-origin' });
  };
  const token = await restoredAccess();
  const response = await send(token);
  if (response.status === 401 && token) return send(await refreshAuthToken());
  if (response.status === 428 && !token) {
    const configResult = await fetch(config.ai.baseUrl + '/config', {
      credentials: 'same-origin', cache: 'no-store', signal: init.signal,
    });
    if (configResult.ok) return send(null);
  }
  return response;
}

export async function sendChat(body:object, show:(answer:Answer)=>void, signal?:AbortSignal) {
  let answer:Answer={role:'assistant',content:''};
  try {
    const response=await chatRequest({method:'POST',headers:{'Content-Type':'application/json',Accept:'text/event-stream'},
      body:JSON.stringify(body),signal});
    await readChat(response,frame=>{
      switch(frame.type) {
        case 'error': answer={role:'assistant',content:friendlyChatError(frame.code)}; break;
        case 'limit': answer={role:'assistant',content:t(frame.reason==='guest_limit'?'publicHome.guestLimitReached':'publicHome.rateLimitGeneric')}; break;
        case 'content': answer={...answer,content:answer.content+(frame.content||'')}; break;
        case 'reasoning': answer={...answer,reasoning:(answer.reasoning||'')+(frame.content||'')}; break;
        case 'done':
          answer={...answer,content:frame.content||answer.content||frame.message||'',
            reasoning:frame.reasoning||answer.reasoning,recommendations:frame.recommendations,stopped:!!frame.stopped};
          if (!answer.content && !answer.stopped) answer.content=friendlyChatError('empty');
      }
      show(answer);
    },signal);
  } catch {
    show(signal?.aborted ? {...answer,stopped:true} : {role:'assistant',content:friendlyChatError('connection')});
  }
}
