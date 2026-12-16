'use client';

import { useEffect, useRef, useState } from 'react';
import { aiService } from '@/lib/aiService';
import { Bot, User, Brain, FileText, AlertCircle } from 'lucide-react';
import { mapHistoryToMessages } from '@/lib/chatHistory';
import type { RestoredMessage, Decision } from '@/lib/chatHistory';
import type { SessionOut } from '@/types';
import Markdown from '@/components/Markdown';
import { useI18n } from '@/i18n/I18nProvider';

const shanghai = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function RecordTime({ value }: { value?: string | number }) {
  const date = new Date(typeof value === 'number' ? value * 1000 : value || '');
  if (!Number.isFinite(date.valueOf())) return <span>—</span>;
  return <time dateTime={date.toISOString()}>{shanghai.format(date)}</time>;
}

function Trace({ value }: { value: Decision }) {
  const { t } = useI18n();
  return <span data-decision={value.rule} className="break-all">
    {value.rule} · {t('admin.ui.chats.' + value.rule)} · {value.result} {value.sources.join(', ')}
  </span>;
}

function Simulation() {
  const { t } = useI18n();
  const [result, setResult] = useState<Decision>();
  const [phase, setPhase] = useState<'ready'|'busy'|'error'>('ready');
  return <form className="flex flex-wrap gap-3 mb-4 items-center text-sm" onSubmit={async event => {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setPhase('busy');
    setResult(undefined);
    try {
      setResult(await aiService.sessions.simulate(String(input.get('question'))));
      setPhase('ready');
    } catch { setPhase('error'); }
  }}>
    <input className="rounded border px-3 py-2 w-72 max-w-full" name="question" required maxLength={500}
      disabled={phase==='busy'} onChange={() => setResult(undefined)}
      placeholder={t('admin.ui.chats.trial')} aria-label={t('admin.ui.chats.trial')} />
    <button className="bg-black text-white rounded px-4 py-2" disabled={phase==='busy'}>
      {t('admin.ui.chats.simulate')}
    </button>
    <output>{result && <Trace value={result} />}{phase==='error' && t('admin.ui.chats.trialFailed')}</output>
  </form>;
}

export default function AdminAiChats() {
  const { t } = useI18n();
  const [sessions, setSessions] = useState<SessionOut[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<RestoredMessage[]>([]);
  const sequence = useRef(0);
  const [loadError, setLoadError] = useState(false);
  const [msgLoading, setMsgLoading] = useState(false);

  useEffect(() => { loadSessions(); }, []);

  const loadSessions = async () => {
    setLoadError(false);
    setLoading(true);
    try {
      const res = await aiService.sessions.list();
      setSessions(Array.isArray(res) ? res : []);
    } catch { setLoadError(true); }
    finally { setLoading(false); }
  };

  const loadMessages = async (sessionId: string) => {
    const current = ++sequence.current;
    setLoadError(false);
    setMessages([]);
    setMsgLoading(true);
    setSelectedSessionId(sessionId);
    try {
      const res = await aiService.sessions.review(sessionId);
      if (current !== sequence.current) return;
      const msgs = res.messages;
      setMessages(mapHistoryToMessages(Array.isArray(msgs) ? msgs : []));
    } catch { if (current === sequence.current) setLoadError(true); }
    finally { if (current === sequence.current) setMsgLoading(false); }
  };

  const selected = sessions.find(item => item.session_id === selectedSessionId);

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-6">{t('admin.chatRecords')} <small className="text-sm font-normal">Asia/Shanghai</small></h1>
      <Simulation />
      {loadError && <p role="alert" className="mb-3 text-red-700">
        {t('admin.ui.chats.loadFailed')}
        <button type="button" className="ml-2 underline" onClick={() => selectedSessionId ? loadMessages(selectedSessionId) : loadSessions()}>{t('publicComp.retry')}</button>
      </p>}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Session List */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="p-4 border-b border-gray-200 bg-gray-50">
            <h3 className="font-semibold text-gray-900">{t('admin.ui.chats.listTitle').replace('{n}', String(sessions.length))}</h3>
          </div>
          {loading ? (
            <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-black"></div></div>
          ) : !loadError && sessions.length === 0 ? (
            <div className="text-center py-8 text-gray-400">{t('admin.ui.chats.noSessions')}</div>
          ) : (
            <div className="divide-y divide-gray-100 max-h-[500px] overflow-y-auto">
              {sessions.map(session => (
                <button key={session.session_id} onClick={() => loadMessages(session.session_id)}
                  className={`w-full text-left p-4 hover:bg-gray-50 transition-colors ${selectedSessionId === session.session_id ? 'bg-gray-50' : ''}`}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm font-medium text-gray-900 truncate max-w-[180px]">{session.title || session.session_id}</span>
                      <span className="text-xs text-gray-400">{t('admin.ui.chats.active')} <RecordTime value={session.last_active} /></span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-500">
                      {session.username && <span className="truncate max-w-[100px]">{session.username}</span>}
                      <span>{t('admin.ui.chats.messagesCount').replace('{n}', String(session.message_count))}</span>
                    </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Message Detail */}
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="p-4 border-b border-gray-200 bg-gray-50">
            <h3 className="font-semibold text-gray-900">{t('admin.ui.chats.msgDetailTitle')}</h3>
            {selected && <p className="mt-1 text-xs text-gray-600" data-session-start>
              {t('admin.ui.chats.started')} <RecordTime value={selected.created_at} />
            </p>}
          </div>
          <div className="p-4 max-h-[500px] overflow-y-auto space-y-3">
            {!selectedSessionId && <p className="text-center text-gray-400 py-8">{t('admin.ui.chats.selectSessionHint')}</p>}
            {msgLoading && <div className="flex justify-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-black"></div></div>}
            {selectedSessionId && !loadError && !msgLoading && messages.length === 0 && <p className="text-center text-gray-400 py-8">{t('admin.ui.chats.noMessages')}</p>}
            {messages.map((msg, index) => (
              <div key={index} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`flex items-start gap-2 max-w-[80%] ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${msg.role === 'user' ? 'bg-black text-white' : 'bg-gray-100 text-black'}`}>
                    {msg.role === 'user' ? <User className="w-3 h-3" /> : <Bot className="w-3 h-3" />}
                  </div>
                  <div className={`px-3 py-2 rounded-lg text-xs max-w-full ${msg.role === 'user' ? 'bg-black text-white' : 'bg-gray-100 text-black'}`}>
                    <div className="mb-1 flex flex-wrap gap-2 opacity-80">
                      <RecordTime value={msg.timestamp} />
                      {msg.decision && <Trace value={msg.decision} />}
                      {msg.role === 'user' && (
                        <span data-processing-status={msg.processing_status || 'legacy'}>
                          {msg.id && <span>#{msg.id} · </span>}
                          {t('admin.ui.chats.' + (msg.processing_status || 'legacy'))}
                        </span>
                      )}
                      {msg.role === 'assistant' && msg.question_id && <span>#{msg.question_id}</span>}
                    </div>
                    {msg.files && msg.files.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        {msg.files.map(f => (
                          <div key={f.id} className={`${f.type === 'image' ? '' : 'flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px]'} ${
                            msg.role === 'user' ? 'bg-white/10' : 'bg-white border border-gray-200'
                          }`}>
                            {f.type === 'image' ? (
                              <div className="relative w-16 h-16 rounded-lg overflow-hidden flex-shrink-0">
                                <img src={f.url} alt={f.name} className="w-full h-full object-cover" />
                              </div>
                            ) : (
                              <>
                                <FileText className={`w-3.5 h-3.5 ${msg.role === 'user' ? 'text-white/70' : 'text-gray-500'}`} />
                                <span className="truncate max-w-[140px]">{f.name}</span>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {msg.role === 'assistant' && msg.error && (
                      <div className="mb-2">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 text-red-600 text-[10px] font-medium">
                          <AlertCircle className="w-3 h-3" />
                          {t('admin.ui.chats.errorBadge')}{msg.error.code ? ` · ${msg.error.code}` : ''}
                        </span>
                        {msg.error.detail && (
                          <details className="mt-1">
                            <summary className="cursor-pointer select-none text-[10px] text-gray-500 hover:text-gray-700">
                              {t('admin.ui.chats.errorDetail')}
                            </summary>
                            <div className="mt-1 text-[10px] text-gray-500 bg-white border border-gray-200 rounded-lg p-2 whitespace-pre-wrap break-words">
                              {msg.error.detail}
                            </div>
                          </details>
                        )}
                      </div>
                    )}
                    {msg.role === 'assistant' && msg.reasoning && (
                      <details className="mb-2">
                        <summary className="cursor-pointer select-none flex items-center gap-1 text-gray-500 hover:text-gray-700">
                          <Brain className="w-3 h-3" />
                          <span>{t('home.ai.thinking')}</span>
                        </summary>
                        <div className="mt-2 text-[11px] text-gray-500 bg-white border border-gray-200 rounded-lg p-2.5 whitespace-pre-wrap leading-relaxed">
                          {msg.reasoning}
                        </div>
                      </details>
                    )}
                    {msg.role === 'user' ? (
                      <div className="whitespace-pre-wrap break-words">
                        {msg.content}
                      </div>
                    ) : (
                      <div className="break-words">
                        <Markdown content={msg.content} />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
