'use client';
import { chatPayload, type ChatFile } from '@/lib/chatPayload';
import { t as translate } from '@/i18n/translate';

import React, { useEffect, useMemo, useState, useRef } from 'react';

import Link from 'next/link';

import { useRouter } from 'next/navigation';

import { motion } from 'framer-motion';

import {
  Send, Bot, Sparkles, ArrowRight, ChevronRight, CheckCircle,
  Database, Shield, Cpu, Globe, TrendingUp, Target, BookOpen,
  Award, FileText, Quote, Layers, Lightbulb, Building2, X, Paperclip, Brain, SquarePen, Square,

} from 'lucide-react';

import api from '@/lib/api';
import { DialogFrame } from '@/components/DialogFrame';
import { useHomeList, HomeRetry } from '@/components/HomeList';

import { aiService } from '@/lib/aiService';

import { sendChat } from '@/lib/chatRequest';

import { useI18n } from '@/i18n/I18nProvider';

import BusinessMap from '@/components/BusinessMap';
import { publicBranches, entryKeys } from '@/lib/businessMap.mjs';
import staticBranches from '@/lib/public-map.json';
import { HomeModule } from '@/components/HomeModule';
import { formatDate, shuffleArray, secureRandomString } from '@/lib/utils';

import { getVisitorId } from '@/lib/aiQuota';
import { useChatQuota } from '@/hooks/useChatQuota';

import { isValidPhone, isValidEmail } from '@/lib/validators';

import { currentChoice } from '@/lib/homeChoice';
import { recommendedEntry, moduleHref, listUrl, isSystemPageModuleKey } from '@/lib/moduleConfig';
import Footer from '@/components/Footer';

import SeoHead from '@/components/SeoHead';

import ParticleBackground from '@/components/ParticleBackground';

import { generateSoftwareApplicationSchema, toSiteIdentity } from '@/lib/seo';
import { DEFAULT_TEXT_STYLE, normalizeTextStyle, textStyleToCss, inputTextStyleToCss } from '@/lib/textStyle';

import { useAuth } from '@/hooks/useAuth';
import { useSiteConfig } from '@/hooks/useSiteConfig';

import dynamic from 'next/dynamic';

import { getOrCreateSessionId, createNewSessionId, trimMessages, mapHistoryToMessages, MAX_CONTEXT_MESSAGES } from '@/lib/chatHistory';
import { parseDocumentFile } from '@/lib/fileParser';

import type { HomeSection, CoreModule, ContentItem, ContentModuleCategory, TextStyle, ContentRecommendation } from '@/types';
import { BlockRenderer } from '@/components/BlockRenderer';
import AdvisorBrief from '@/components/AdvisorBrief';
import RecommendationChips from '@/components/RecommendationChips';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  stopped?: boolean;
  animate?: boolean;
  files?: ChatFile[];
  recommendations?: {
    items?: ContentRecommendation[];
    action?: 'showForm' | 'handoff';
    actionData?: { mode?: string; requirement?: string };
  };

}

const iconMap: Record<string, any> = {
  Database, Globe, Shield, Cpu, Layers, Lightbulb, Target, Award, BookOpen, TrendingUp,

};

const Markdown = dynamic(() => import('@/components/Markdown'));

const formTitleKeys: Record<string, string> = {
  consult: 'publicHome.labelConsult',
  'login-prompt': 'publicHome.formTitleTip',
  demo: 'publicHome.bookDemo',
  solution: 'publicHome.getSolution',
};

const formSubmitKeys: Record<string, string> = {
  demo: 'publicHome.formSubmitDemo',
  solution: 'publicHome.formSubmitGetNow',
};

// 打字机效果：流式/一次性拿到全文时都按固定节奏逐字显示，保证可见的逐字输出。
function TypewriterMarkdown({ content, animate, onTick }: { content: string; animate: boolean; onTick?: () => void }) {
  const [shown, setShown] = useState<number>(() => (animate ? 0 : content.length));
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;
  useEffect(() => {
    if (!animate) {
      setShown(content.length);
      return;
    }
    if (shown >= content.length) return;
    const timer = setTimeout(() => {
      setShown(prev => Math.min(content.length, prev + 4));
      onTickRef.current?.();
    }, 20);
    return () => clearTimeout(timer);
  }, [animate, shown, content]);
  return <Markdown content={content.slice(0, shown)} />;
}

export default function HomePage() {
  const { user, loading: restoringSession } = useAuth();
  const { siteConfig } = useSiteConfig();
  const site = toSiteIdentity(siteConfig);
  const { t, locale } = useI18n();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [historyLoading, setHistoryLoading] = useState(true);
  const [thinkingAutoCollapse, setThinkingAutoCollapse] = useState(true);
  const [thinkingEnabled, setThinkingEnabled] = useState(false);
  const [visitorId, setVisitorId] = useState('');
  const [quotaReady, setQuotaReady] = useState(false);
  const { quota, refresh: refreshQuota } = useChatQuota(quotaReady);
  const guestLocked = !user && quota?.scope === 'device' && quota.remaining === 0;
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [inputPlaceholder, setInputPlaceholder] = useState('');
  const [welcomeStyle, setWelcomeStyle] = useState<TextStyle>(DEFAULT_TEXT_STYLE);
  const [inputStyle, setInputStyle] = useState<TextStyle>(DEFAULT_TEXT_STYLE);
  const products = useHomeList<ContentModuleCategory>('/content/products/categories');
  const counts = useHomeList<ContentItem>('/content/products', 50);
  const solutions = useHomeList<ContentModuleCategory>('/content/solutions/categories');
  const resources = useHomeList<ContentModuleCategory>('/content/resources/categories');
  const cases = useHomeList<ContentItem>('/content/cases', 50);
  const sections = useHomeList<HomeSection>('/home/sections');
  const modules = useHomeList<CoreModule>('/core-modules');
  const coreModules = useMemo(() => modules.items.filter(m => m.status === 1 && !isSystemPageModuleKey(m.moduleKey)), [modules.items]);
  const entry = useMemo(() => {
    if (restoringSession || typeof document === 'undefined') return null;
    return recommendedEntry(currentChoice(user?.id), document.referrer, modules.items, resources.items);
  }, [restoringSession, user?.id, modules.items, resources.items]);
  const homeCases = useMemo(() => shuffleArray(cases.items).slice(0, 4), [cases.items]);
  const homeProductCounts = useMemo(() => {
    const result: Record<string, number> = Object.create(null);
    for (const item of counts.items) {
      if (item.groupName?.trim()) result[item.groupName] = (result[item.groupName] || 0) + 1;
    }
    return result;
  }, [counts.items]);
  const [activeSection, setActiveSection] = useState('section-hero');
  const [summaryConfirmed, setSummaryConfirmed] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formMode, setFormMode] = useState<string>('demo');
  const [formData, setFormData] = useState({ name: '', company: '', phone: '', email: '', requirement: '' });
  const [formLoading, setFormLoading] = useState(false);
  const [formSuccess, setFormSuccess] = useState(false);
  const [formError, setFormError] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const scrollChatToBottom = () => {
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const isFirstRender = useRef(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLDivElement>(null);

  const abortRef = useRef<AbortController | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<ChatFile[]>([]);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [chatUnavailable, setChatUnavailable] = useState(false);
  const retryChat = useRef<() => void>(() => {});
  useEffect(() => {
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
    const sid = getOrCreateSessionId();
    const vid = getVisitorId();
    setSessionId(sid);
    setVisitorId(vid);
    setMessages([]);
    let active = true;
    const pending = new Set<() => Promise<void>>();
    const load = (job: () => Promise<void>) => {
      pending.delete(job);
      job().catch(() => {
        if (active) {
          pending.add(job);
          setChatUnavailable(true);
        }
      });
    };
    retryChat.current = () => {
      setChatUnavailable(false);
      [...pending].forEach(load);
    };
    load(async () => {
      if (sid !== getOrCreateSessionId()) return;
      try {
        const result = await aiService.sessions.history(sid);
        if (!active || sid !== getOrCreateSessionId()) return;
        const history = Array.isArray(result?.messages) ? result.messages : Array.isArray(result) ? result : [];
        if (history.length) {
          const restored = trimMessages(mapHistoryToMessages(history));
          setMessages(current => current.length ? current : restored);
        }
      } finally {
        if (active) setHistoryLoading(false);
      }
    });
    load(async () => {
      const res = await aiService.promptConfig.get();
      if (!active) return;
      if (Array.isArray(res.suggestions) && res.suggestions.length) setSuggestions(res.suggestions);
      if (res.welcome_message) setWelcomeMessage(res.welcome_message);
      if (res.input_placeholder) setInputPlaceholder(res.input_placeholder);
      setWelcomeStyle(normalizeTextStyle(res.welcome_message_style));
      setInputStyle(normalizeTextStyle(res.input_placeholder_style));
    });
    load(async () => {
      const cfg = await aiService.config.get();
      if (!active) return;
      if (typeof cfg?.llm_thinking_auto_collapse === 'boolean') setThinkingAutoCollapse(cfg.llm_thinking_auto_collapse);
      if (typeof cfg?.llm_thinking_enabled === 'boolean') setThinkingEnabled(cfg.llm_thinking_enabled);
      setQuotaReady(true);
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {

    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, [messages]);
  useEffect(() => {
    if (messages.length > MAX_CONTEXT_MESSAGES) {
      setMessages(messages.slice(-MAX_CONTEXT_MESSAGES));
    }
  }, [messages]);
  useEffect(() => {
    const ids = ['hero', ...coreModules.map((m) => m.moduleKey), 'cta'];
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          setActiveSection(entry.target.id);
        }
      }
    }, { rootMargin: '-40% 0px -55% 0px' });
    ids.forEach((id) => {
      const el = document.getElementById(`section-${id}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [coreModules]);
  const startNewSession = () => {
    if (chatLoading || uploading) return;
    setMessages([]);
    const sid = createNewSessionId();
    setSessionId(sid);
  };
  const sendMessage = async (message?: string) => {
    const text = (message || input).trim();
    const files = pendingFiles;
    if (!text && files.length === 0) return;
    if (chatLoading) return;
    if (guestLocked) return;
    setInput('');
    setPendingFiles([]);
    if (files.length > 0) {
      setMessages(prev => [...prev, { role: 'user', content: text || t('publicHome.attachment'), files }]);
    } else {
      setMessages(prev => [...prev, { role: 'user', content: text }]);
    }
    setChatLoading(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const body = chatPayload(user, sessionId, text, files, translate, {visitor_id:visitorId || getVisitorId(), language:locale});
      await sendChat(body, answer => setMessages(prev => {
        const reply: Message = { ...answer, animate: !answer.stopped };
        return [...(prev[prev.length - 1]?.role === 'assistant' ? prev.slice(0, -1) : prev), reply];
      }), controller.signal);
    } finally {
      setChatLoading(false);
      void refreshQuota();
      if (abortRef.current === controller) abortRef.current = null;
    }
  };
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileInputRef.current) fileInputRef.current.value = '';
    setUploading(true);
    try {
      const id = Date.now().toString(36) + secureRandomString(4);
      let fileType: 'image' | 'audio' | 'file' = 'file';
      if (file.type.startsWith('image/')) fileType = 'image';
      else if (file.type.startsWith('audio/')) fileType = 'audio';
      if (fileType === 'image') {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        setPendingFiles(prev => [...prev, { id, type: fileType, url: dataUrl, name: file.name }]);
      } else {
        // 解析文档内容（PDF/Word/txt 等）；失败时由后端兜底解析
        const parsed = await parseDocumentFile(file);
        setPendingFiles(prev => [...prev, { id, type: fileType, url: '', name: file.name, textContent: parsed.textContent, rawBase64: parsed.rawBase64, parseError: parsed.error }]);
      }
    } catch {
      // ignore read error
    } finally {
      setUploading(false);
    }
  };
  const removePendingFile = (id: string) => {
    setPendingFiles(prev => prev.filter(f => f.id !== id));
  };
  useEffect(() => {
    if (!attachMenuOpen) return;
    const close = (e: MouseEvent) => {
      if (attachRef.current && !attachRef.current.contains(e.target as Node)) {
        setAttachMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [attachMenuOpen]);
  const openForm = (mode: 'demo' | 'solution' | 'consult', requirement = '') => {
    setSummaryConfirmed(false);
    if (!user && mode !== 'consult') {
      setFormMode('login-prompt');
    } else {
      setFormMode(mode);
    setFormData({
      name: user?.realName || user?.username || '',
      company: '',
      phone: user?.phone || '',
      email: user?.email || '',
      requirement,
    });
      setFormSuccess(false);
      setFormError('');
    }
    setShowForm(true);
  };
  const moduleDots = [
    { id: 'hero', label: t('publicHome.dotAiChat') },
    ...coreModules.map((m) => ({ id: m.moduleKey, label: m.moduleTitle || m.moduleName })),
    { id: 'cta', label: t('publicHome.ctaTitle') },
  ];
  const entryModules = coreModules.filter(m => entryKeys.includes(m.moduleKey));
  const hasResourceModule = coreModules.some((m) => m.moduleKey === 'resources');
  return (
    <>
      <SeoHead
        title={site.name || t('publicHome.seoHomeTitle')}
        description={site.description || ''}
        keywords=""
        path="/"
        additionalSchemas={site.name ? [
          generateSoftwareApplicationSchema({
            name: site.name,
            description: site.description || '',
            category: 'BusinessApplication',
          }, site),
        ] : []}
      />
      {/* ===== Screen 1: Hero + AI顾问 (OpenAI-style) ===== */}
      <section id="section-hero" className="relative min-h-screen flex flex-col overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-gray-50 to-white" />
        <ParticleBackground />
        <div className="h-16 flex-shrink-0 relative z-10" />
        <div className="flex-1 flex flex-col items-center justify-center px-6 pb-12 max-w-[90rem] mx-auto w-full relative z-10">
          {messages.length === 0 && (
            <div className="relative mb-5 w-full max-w-4xl text-center">
              {site.name && (
                <>
                  <h1 className="break-words text-3xl font-semibold tracking-tight text-black md:text-5xl">{site.name}</h1>
                  {site.description && (
                    <p className="mx-auto mt-4 max-w-3xl break-words text-base leading-relaxed text-gray-700 md:text-lg">
                      {site.description}
                    </p>
                  )}
                </>
              )}
              {entry && (
                <Link href={entry.href} data-home-recommendation=""
                  className="mt-5 inline-flex max-w-full items-center gap-2 rounded-full bg-black px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 focus-visible:outline-offset-4">
                  <span className="text-gray-300">{t('publicHome.recommended')}</span>
                  <span className="break-words">{entry.label}</span>
                  <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </Link>
              )}
              {entryModules.length > 0 && (
                <nav aria-label={t('publicHome.moduleLabel')} className="mx-auto mt-6 grid grid-cols-2 gap-x-4 gap-y-3 md:flex md:justify-center md:gap-8">
                  {entryModules.map(module => (
                    <Link key={module.moduleKey} href={moduleHref(module)}
                      className="group min-w-0 rounded-md py-1.5 text-left md:max-w-48">
                      <span className="flex items-center gap-2 font-semibold text-black group-hover:underline">
                        {module.moduleTitle || module.moduleName}
                        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                      </span>
                      {!site.description && module.moduleDescription && (
                        <span className="mt-1 block break-words text-sm leading-snug text-gray-600">{module.moduleDescription}</span>
                      )}
                    </Link>
                  ))}
                </nav>
              )}
              {!historyLoading && (site.name ? (
                <p style={textStyleToCss(welcomeStyle)} className="mt-7 text-lg text-gray-700">
                  {welcomeMessage || t('publicHome.welcomeDefault')}
                </p>
              ) : (
                <h1 style={textStyleToCss(welcomeStyle)} className="mt-5 text-3xl font-semibold tracking-tight text-black md:text-5xl">
                  {welcomeMessage || t('publicHome.welcomeDefault')}
                </h1>
              ))}
            </div>
          )}
          <HomeRetry source={{ failed: chatUnavailable, retry: () => retryChat.current() }} name={t('publicHome.dotAiChat')} />
          {/* Chat - Clean ChatGPT-like input */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="w-full max-w-3xl"
          >
            <div className="relative">
              <div ref={messagesContainerRef} className="overflow-y-auto max-h-[50vh] space-y-3 mb-3 scrollbar-hide">
                {messages.map((message, index) => (
                  <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div>
                      {message.files && message.files.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-2">
                          {message.files.map(f => (
                            <div key={f.id} className={`${f.type === 'image' ? '' : 'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs'} ${
                              message.role === 'user' ? 'bg-white/10' : 'bg-gray-200/70'
                            }`}>
                              {f.type === 'image' ? (
                                <div className="relative w-16 h-16 rounded-lg overflow-hidden flex-shrink-0">
                                  <img src={f.url} alt={f.name} className="w-full h-full object-cover" />
                                </div>
                              ) : (
                                <>
                                  <FileText className={`w-4 h-4 ${message.role === 'user' ? 'text-white/70' : 'text-gray-500'}`} />
                                  <span className="truncate max-w-[120px]">{f.name}</span>
                                  {f.parseError && <span className="text-amber-500 text-[10px] flex-shrink-0" title={f.parseError}>{t('publicHome.parseFailed')}</span>}
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                        message.role === 'user'
                          ? 'bg-gradient-to-br from-gray-800 to-black text-white shadow-sm'
                          : 'bg-white/70 backdrop-blur-md border border-gray-200/50 text-black shadow-sm'
                      }`}>
                      {message.role === 'assistant' && thinkingEnabled && message.reasoning && (
                        <details open={!thinkingAutoCollapse} className="mb-2">
                          <summary className="cursor-pointer select-none text-xs text-gray-400 hover:text-gray-600 flex items-center gap-1">
                            <Brain className="w-3 h-3" />
                            <span>{t('home.ai.thinking')}</span>
                          </summary>
                          <div className="mt-2 text-xs text-gray-500 bg-gray-50/80 border border-gray-100 rounded-lg p-3 whitespace-pre-wrap leading-relaxed">
                            {message.reasoning}
                          </div>
                        </details>
                      )}
                      {message.role === 'user' ? (
                        <div className="whitespace-nowrap">
                          {message.content.split('\n').map((line, i) => (
                            <React.Fragment key={i}>
                              {i > 0 && <br />}
                              {line}
                            </React.Fragment>
                          ))}
                        </div>
                      ) : (
                        <TypewriterMarkdown
                          content={message.content}
                          animate={message.animate === true}
                          onTick={scrollChatToBottom}
                        />
                      )}
                      {message.role === 'assistant' && message.stopped && (
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-gray-400">
                          <Square className="w-3 h-3" />
                          <span>{t('home.ai.stopped')}</span>
                        </div>
                      )}
                    </div>
                    {message.role === 'assistant' && (
                      <RecommendationChips items={message.recommendations?.items} />
                    )}
                    </div>
                  </div>
                ))}
                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="px-4 py-2.5 bg-white/70 backdrop-blur-md border border-gray-200/50 rounded-2xl">
                      <div className="flex gap-1.5">
                        <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>
            {/* Input Area - ChatGPT style */}
            <div className="border border-gray-200 rounded-2xl shadow-sm bg-white px-4 py-3 focus-within:border-gray-400 focus-within:shadow-md transition-all">
              <input type="file" ref={fileInputRef} className="hidden" onChange={handleFileSelect} accept=".txt,.md,.csv,.docx,.pdf,.jpg,.jpeg,.png,.gif,.webp,.mp3,.wav,.ogg" />
              {pendingFiles.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {pendingFiles.map(f => (
                    <div key={f.id} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-gray-100 rounded-lg text-xs text-gray-700 max-w-[220px]">
                      <FileText className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                      <span className="truncate">{f.name}</span>
                      {f.parseError && <span className="text-amber-600 truncate" title={f.parseError}>{t('publicHome.parseFailed')}</span>}
                      <button aria-label={t('publicComp.removeFile', { name: f.name })} onClick={() => removePendingFile(f.id)} className="p-0.5 text-gray-400 hover:text-red-500 flex-shrink-0 ml-0.5"><X className="w-3 h-3" /></button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex items-center gap-2">
                <button
                  onClick={startNewSession}
                  disabled={chatLoading || uploading || guestLocked}
                  title={t('home.ai.newSession')}
                  className="p-1.5 text-gray-400 hover:text-black transition-colors disabled:opacity-50 flex-shrink-0"
                >
                  <SquarePen className="w-5 h-5" />
                </button>
                <textarea
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                  placeholder={guestLocked ? t('publicHome.guestInputPlaceholder') : (inputPlaceholder || t('home.ai.placeholder'))}
                  rows={1}
                  style={inputTextStyleToCss(inputStyle)}
                  className="flex-1 bg-transparent text-base focus:outline-none placeholder:text-[color:var(--ph-color)] resize-none"
                  disabled={chatLoading || uploading || guestLocked}
                />
                <div ref={attachRef} className="relative flex-shrink-0">
                  <button
                    onClick={() => setAttachMenuOpen(v => !v)}
                    disabled={chatLoading || uploading || guestLocked}
                    title={t('home.ai.uploadFile')}
                    className="p-1.5 text-gray-400 hover:text-black transition-colors disabled:opacity-50 flex-shrink-0 relative"
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>
                  {attachMenuOpen && !chatLoading && !uploading && !guestLocked && (
                    <div className="absolute bottom-full right-0 mb-2 w-48 rounded-xl border border-gray-200 bg-white shadow-lg py-1 z-20">
                      <button
                        onClick={() => { setAttachMenuOpen(false); fileInputRef.current?.click(); }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 transition-colors text-left"
                      >
                        <FileText className="w-4 h-4 text-gray-400 flex-shrink-0" />
                        {t('home.ai.uploadFile')}
                      </button>
                    </div>
                  )}
                </div>
                {chatLoading && !uploading ? (
                  <button
                    onClick={() => abortRef.current?.abort()}
                    title={t('publicHome.stopGenerating')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors flex-shrink-0 text-xs font-medium"
                  >
                    <Square className="w-3.5 h-3.5" /> {t('home.ai.stop')}
                  </button>
                ) : (
                  <button
                    aria-label={t('publicComp.sendMessage')}
                    onClick={() => sendMessage()}
                    disabled={uploading || guestLocked || (input.trim() === '' && pendingFiles.length === 0)}
                    className="p-1.5 text-gray-400 hover:text-black transition-colors disabled:opacity-50 flex-shrink-0"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                )}
              </div>
              {uploading && <div className="text-xs text-gray-400 mt-1.5">{t('home.ai.uploading')}</div>}
              {guestLocked && !user && (
                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3">
                  <div className="flex items-center gap-2 text-sm text-amber-800">
                    <Sparkles className="w-4 h-4 flex-shrink-0" />
                    <span>{t('publicHome.guestQuotaExhausted')}</span>
                  </div>
                  <Link
                    href="/login"
                    className="flex-shrink-0 px-4 py-1.5 rounded-lg bg-black text-white text-sm font-medium hover:bg-gray-800 transition-colors"
                  >
                    {t('auth.goLogin')}
                  </Link>
                </div>
              )}
            </div>
            {/* Suggestion pills below input, hidden after user sends first message */}
            {suggestions.length > 0 && messages.length === 0 && (
              <div className="flex flex-wrap gap-2 justify-center mt-3">
                {suggestions.map((q) => (
                  <button key={q} onClick={() => sendMessage(q)} className="px-3 py-1.5 bg-gray-100 text-gray-500 rounded-full text-xs hover:bg-gray-200 transition-colors whitespace-nowrap">{q}</button>
                ))}
              </div>
            )}
          </motion.div>
        </div>
      </section>
      {staticBranches.length > 0 && (
        <noscript><BusinessMap branches={staticBranches} label={t('publicHome.moduleLabel')} /></noscript>
      )}
      <BusinessMap label={t('publicHome.moduleLabel')} branches={publicBranches(entryModules, {
        products: products.items, solutions: solutions.items, resources: resources.items,
      })} />
      {/* ===== 核心模块区块（由后台核心模块配置动态渲染，支持排序与启停）===== */}
      <HomeRetry source={modules} name={t('publicHome.moduleLabel')} />
      {coreModules.map((m, index) => (
        <React.Fragment key={m.id}>
          <HomeModule module={m} index={index} products={products} cases={cases} solutions={solutions}
            resources={resources} counts={counts} homeProductCounts={homeProductCounts} homeCases={homeCases} />
        </React.Fragment>
      ))}
      {/* ===== Blocks from Admin ===== */}
      <HomeRetry source={sections} name={t('publicHome.sectionLabel')} />
      {sections.items.map((s, i) => (
        <BlockRenderer key={s.id} section={s} index={i}
          className={s.sectionType === 'carousel' && s.title?.trim() === '资质荣誉' ? '[&_.block-carousel]:max-w-[50rem]' : ''} />
      ))}
      {/* ===== Screen 8: CTA ===== */}
      <section id="section-cta" className="py-16 bg-gradient-to-b from-gray-50 to-white text-black">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
            <h2 className="section-title mb-4">{t('publicHome.ctaTitle')}</h2>
            <p className="text-gray-500 mb-8 max-w-xl mx-auto text-lg">
              {t('publicHome.ctaSubtitle')}
            </p>
            <div className="flex items-center justify-center gap-4 flex-wrap">
              <button onClick={() => openForm('solution')} className="btn-primary">{t('publicHome.getSolution')} <ArrowRight className="w-4 h-4" /></button>
              {hasResourceModule && (
                <Link href={listUrl('resources')} className="btn-outline">{t('publicHome.browseResources')}</Link>
              )}
              <button onClick={() => openForm('demo')} className="btn-outline">{t('publicHome.bookDemo')}</button>
            </div>
          </motion.div>
        </div>
      </section>
      <Footer />
      {/* Form / Auth Modal */}
      {showForm && (
        <DialogFrame label={t(formTitleKeys[formMode] || 'publicHome.getSolution')} onClose={() => setShowForm(false)}>
          <div className="bg-white/90 backdrop-blur-2xl rounded-2xl p-6 w-[min(28rem,92vw)] max-h-[92dvh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-5">
              <h3 className="text-lg font-semibold">{t(formTitleKeys[formMode] || 'publicHome.getSolution')}</h3>
              <button aria-label={t('publicComp.close')} onClick={() => setShowForm(false)} className="p-1 hover:bg-gray-100 rounded-full"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            {formMode === 'login-prompt' ? (
              <div className="text-center py-6">
                <p className="text-gray-700 mb-6">{t('publicHome.loginToSubmit')}</p>
                <div className="flex gap-3 justify-center">
                  <button onClick={() => router.push('/login')} className="px-5 py-2 bg-black text-white rounded-lg text-sm font-medium hover:bg-gray-800">{t('auth.goLogin')}</button>
                  <button onClick={() => setShowForm(false)} className="px-5 py-2 border border-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-50">{t('publicHome.later')}</button>
                </div>
              </div>
            ) : formSuccess ? (
              <div className="text-center py-8">
                <CheckCircle className="w-12 h-12 text-green-500 mx-auto mb-3" />
                <p className="text-gray-700 font-medium mb-1">{t('publicHome.submitSuccess')}</p>
                <p className="text-sm text-gray-500">{t('publicHome.consultantContact')}</p>
                <button onClick={() => { setShowForm(false); setFormSuccess(false); }} className="mt-4 px-4 py-2 bg-black text-white rounded-lg text-sm">{t('publicHome.gotIt')}</button>
              </div>
            ) : (
              <form onSubmit={async e => {
                e.preventDefault();
                const phoneErr = !isValidPhone(formData.phone) ? t('publicHome.phoneError') : '';
                const emailErr = formMode !== 'solution' && formData.email && !isValidEmail(formData.email) ? t('publicHome.emailError') : '';
                if (formLoading || phoneErr || emailErr ||
                  (formMode === 'consult' && (!summaryConfirmed || !formData.requirement.trim()))) return;
                setFormLoading(true);
                setFormError('');
                try {
                  const source = formMode === 'demo' ? 'demo-booking' : formMode === 'consult' ? 'ai_chat' : formMode;
                  const res = await api.post<unknown, {code: number; message: string}>('/leads', { ...formData, source, sourcePage: '/', summaryConfirmed });
                  if (res.code !== 200) {
                    if (res.code === 400 && res.message === 'duplicate_submission') {
                      setFormError(t('publicHome.duplicateSubmission'));
                    } else {
                      setFormError(res.message || t('publicHome.submitFailRetryShort'));
                    }
                    return;
                  }
                  setFormSuccess(true);
                  setFormData({ name: '', company: '', phone: '', email: '', requirement: '' });
                } catch {
                  setFormError(t('publicHome.submitFailRetryShort'));
                }
                finally { setFormLoading(false); }
              }} className="space-y-3">
                <div>
                  <label htmlFor="home-name" className="block text-xs text-gray-500 mb-1">{t('publicHome.labelName')} <span className="text-red-400">*</span></label>
                  <input required id="home-name" value={formData.name} onChange={e => setFormData(p => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-black" placeholder={t('publicHome.namePlaceholder')} />
                </div>
                <div>
                  <label htmlFor="home-phone" className="block text-xs text-gray-500 mb-1">{t('publicHome.labelPhone')} <span className="text-red-400">*</span></label>
                  <input required id="home-phone" value={formData.phone} onChange={e => setFormData(p => ({ ...p, phone: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-black" placeholder={t('publicHome.phonePlaceholder')} />
                  {formData.phone && !isValidPhone(formData.phone) && <p className="text-xs text-red-500 mt-1">{t('publicHome.phoneInvalid11')}</p>}
                </div>
                {formMode !== 'solution' && (<><div>
                  <label htmlFor="home-company" className="block text-xs text-gray-500 mb-1">{t('publicHome.labelCompany')}</label>
                  <input id="home-company" value={formData.company} onChange={e => setFormData(p => ({ ...p, company: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-black" placeholder={t('publicHome.companyPlaceholder')} />
                </div>
                <div>
                  <label htmlFor="home-email" className="block text-xs text-gray-500 mb-1">{t('publicHome.labelEmail')}</label>
                  <input id="home-email" value={formData.email} onChange={e => setFormData(p => ({ ...p, email: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-black" placeholder={t('publicHome.emailPlaceholder')} />
                </div>
                {formMode === 'consult' ? <AdvisorBrief value={formData.requirement} confirmed={summaryConfirmed}
                  onChange={requirement => setFormData(prev => ({...prev, requirement}))}
                  onConfirm={setSummaryConfirmed} /> : <div>
                  <label htmlFor="home-requirement" className="block text-xs text-gray-500 mb-1">{t('publicHome.labelRequirement')}</label>
                  <textarea id="home-requirement" value={formData.requirement} onChange={e => setFormData(p => ({ ...p, requirement: e.target.value }))} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-black" rows={3} placeholder={t('publicHome.requirementPlaceholder')} />
                </div>}</>)}
                <button type="submit" disabled={formLoading || (formMode === 'consult' && !summaryConfirmed)} className="w-full py-2.5 bg-black text-white rounded-lg text-sm font-medium hover:bg-gray-800 transition-colors disabled:opacity-50">
                  {formLoading ? t('publicHome.submitting') : t(formSubmitKeys[formMode] || 'publicHome.formSubmitGetNow')}
                </button>
                {formError && <p className="text-sm text-red-500 mt-2">{formError}</p>}
              </form>
            )}
          </div>
        </DialogFrame>
      )}
      {/* Dot Navigation */}
      <style>{`@keyframes df{0%,100%{opacity:.3;transform:scale(1)}50%{opacity:.7;transform:scale(1.2)}}`}</style>
      <div className="fixed right-4 top-1/2 -translate-y-1/2 z-40 flex flex-col items-center gap-3">
        {moduleDots.map((dot) => {
          const isActive = activeSection === `section-${dot.id}`;
          return (
            <button
              key={dot.id}
              onClick={() => document.getElementById(`section-${dot.id}`)?.scrollIntoView({ behavior: 'smooth' })}
              className="group relative flex items-center justify-center"
              aria-current={isActive ? "location" : undefined}
              aria-label={dot.label}
              title={dot.label}
            >
              <span className={`rounded-full transition-all duration-500 ${isActive ? 'w-3 h-3 bg-black scale-110' : 'w-2.5 h-2.5 bg-gray-300 hover:bg-gray-400'}`} style={isActive ? {} : { animation: `df 2.4s ease-in-out infinite`, animationDelay: `${moduleDots.indexOf(dot) * 0.3}s` }} />
              <span className="absolute right-5 px-2 py-0.5 bg-black text-white text-xs rounded whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                {dot.label}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );

}
