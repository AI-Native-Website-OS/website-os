'use client';
import { showToast } from '@/lib/toast';

import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { aiService } from '@/lib/aiService';
import { useI18n } from '@/i18n/I18nProvider';
import TextStyleEditor from '@/components/TextStyleEditor';
import { DEFAULT_TEXT_STYLE, normalizeTextStyle } from '@/lib/textStyle';
import { adminApi } from '@/lib/adminApi';
import type { PromptConfigOut, TextStyle } from '@/types';

type Tab = 'system_prompt' | 'suggestions' | 'banned_words' | 'ui_text';

export default function AdminAiPrompts() {
  const { t, locale } = useI18n();
  const [tab, setTab] = useState<Tab>('system_prompt');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [bannedWords, setBannedWords] = useState('');
  const [bannedThreshold, setBannedThreshold] = useState(82);
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [inputPlaceholder, setInputPlaceholder] = useState('');
  const [welcomeStyle, setWelcomeStyle] = useState<TextStyle>(DEFAULT_TEXT_STYLE);
  const [inputStyle, setInputStyle] = useState<TextStyle>(DEFAULT_TEXT_STYLE);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [original, setOriginal] = useState<PromptConfigOut>();
  const [topics, setTopics] = useState<{ id: number; name: string; enabled: boolean }[]>([]);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    Promise.all([aiService.promptConfig.admin(), adminApi.forbiddenTopics.list()]).then(([res, list]) => {
      if (!active) return;
      if (!Array.isArray(list.data) || !Array.isArray(res.banned_words) || !Array.isArray(res.suggestions) ||
          typeof res.system_prompt !== 'string') throw new Error('Invalid prompt response');
      setOriginal(res);
      setTopics(list.data);
      setSystemPrompt(res.system_prompt || '');
      setSuggestions((res.suggestions || []).join('，'));
      setBannedWords((res.banned_words || []).join('，'));
      setBannedThreshold(Math.round((res.banned_threshold ?? 0.82) * 100));
      setWelcomeMessage(res.welcome_message || '');
      setInputPlaceholder(res.input_placeholder || '');
      setWelcomeStyle(normalizeTextStyle(res.welcome_message_style));
      setInputStyle(normalizeTextStyle(res.input_placeholder_style));
    }).catch(() => { if (active) setFailed(true); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const sugItems = suggestions.split(/[,，]/).map(s => s.trim()).filter(Boolean);
      const bannedItems = bannedWords.split(/[,，]/).map(s => s.trim()).filter(Boolean);
      if (!original) return;
      const changes: Partial<PromptConfigOut> = {};
      if (systemPrompt !== original.system_prompt) changes.system_prompt = systemPrompt;
      if (suggestions !== original.suggestions.join('，')) changes.suggestions = sugItems;
      if (bannedWords !== original.banned_words.join('，')) changes.banned_words = bannedItems;
      if (bannedThreshold !== Math.round(original.banned_threshold * 100)) changes.banned_threshold = bannedThreshold / 100;
      if (welcomeMessage !== (original.welcome_message || '')) changes.welcome_message = welcomeMessage;
      if (inputPlaceholder !== (original.input_placeholder || '')) changes.input_placeholder = inputPlaceholder;
      if (JSON.stringify(welcomeStyle) !== JSON.stringify(normalizeTextStyle(original.welcome_message_style))) changes.welcome_message_style = welcomeStyle;
      if (JSON.stringify(inputStyle) !== JSON.stringify(normalizeTextStyle(original.input_placeholder_style))) changes.input_placeholder_style = inputStyle;
      if (Object.keys(changes).length) {
        await aiService.promptConfig.save(changes);
        setAttempt(n => n + 1);
      }
      showToast(t('common.saveSuccess'), 'success');
    } catch { showToast(t('common.saveFail'), 'error'); }
    finally { setSaving(false); }
  };

  const handleExtractSuggestions = async () => {
    setExtracting(true);
    try {
      const res = await aiService.promptConfig.generateSuggestions({ count: 6, language: locale });
      const items: string[] = (res?.suggestions || []).map((s: string) => s.trim()).filter(Boolean);
      if (items.length === 0) { showToast(t('admin.ui.prompts.aiExtractEmpty'), 'error'); return; }
      const existing = suggestions.split(/[,，]/).map(s => s.trim()).filter(Boolean);
      const merged = [...existing];
      for (const it of items) if (!merged.includes(it)) merged.push(it);
      setSuggestions(merged.join('，'));
      showToast(t('admin.ui.prompts.aiExtractSuccess').replace('{n}', String(items.length)), 'success');
    } catch (err: any) {
      console.error(err);
      const detail = err?.detail || err?.message;
      showToast(detail ? `${t('admin.ui.prompts.aiExtractFail')}：${detail}` : t('admin.ui.prompts.aiExtractFail'), 'error');
    } finally {
      setExtracting(false);
    }
  };

  const tabs: { key: Tab; labelKey: string }[] = [
    { key: 'system_prompt', labelKey: 'admin.ui.prompts.tabSystem' },
    { key: 'ui_text', labelKey: 'admin.ui.prompts.tabUi' },
    { key: 'suggestions', labelKey: 'admin.ui.prompts.tabSuggestions' },
    { key: 'banned_words', labelKey: 'admin.ui.prompts.tabBanned' },
  ];

  if (loading) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-black"></div></div>;

  if (failed || !original) return <div role="alert">
    {t('admin.ui.prompts.readError')}
    <button className="ml-3 underline" onClick={() => setAttempt(n => n + 1)}>{t('publicComp.retry')}</button>
  </div>;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{t('admin.ui.prompts.title')}</h1>
        <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-black text-white rounded-lg text-sm font-medium hover:bg-gray-800 transition-colors disabled:opacity-50">
          {saving ? t('common.saving') : t('common.saveAll')}
        </button>
      </div>

      <div className="flex gap-1 mb-6 bg-gray-100 p-1 rounded-xl w-fit">
        {tabs.map(tb => (
          <button key={tb.key} onClick={() => setTab(tb.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === tb.key ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-black'}`}>
            {t(tb.labelKey)}
          </button>
        ))}
      </div>

      {tab === 'system_prompt' && (
        <div>
          <p className="text-sm text-gray-500 mb-3">{t('admin.ui.prompts.systemDescPrefix')}</p>
          <textarea value={systemPrompt} onChange={e => setSystemPrompt(e.target.value)}
            className="w-full h-64 px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-black resize-none"
            placeholder={t('admin.ui.prompts.systemPlaceholder')} />
        </div>
      )}

      {tab === 'ui_text' && (
        <div className="space-y-6">
          <div>
            <p className="text-sm text-gray-500 mb-3">{t('admin.ui.prompts.uiDesc')}</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.ui.prompts.welcomeLabel')}</label>
            <textarea value={welcomeMessage} onChange={e => setWelcomeMessage(e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-black"
              placeholder={t('admin.ui.prompts.welcomePlaceholder')} rows={2} />
            <TextStyleEditor value={welcomeStyle} onChange={setWelcomeStyle} t={t} previewText={welcomeMessage} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">{t('admin.ui.prompts.inputPlaceholderLabel')}</label>
            <input type="text" value={inputPlaceholder} onChange={e => setInputPlaceholder(e.target.value)}
              className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-black"
              placeholder={t('home.ai.placeholder')} />
            <TextStyleEditor value={inputStyle} onChange={setInputStyle} t={t} previewText={inputPlaceholder} />
          </div>
        </div>
      )}

      {tab === 'suggestions' && (
        <div>
          <div className="flex items-start justify-between gap-4 mb-3">
            <p className="text-sm text-gray-500">{t('admin.ui.prompts.suggestionsDesc')}</p>
            <button
              onClick={handleExtractSuggestions}
              disabled={extracting}
              className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-black rounded-lg hover:bg-gray-800 disabled:opacity-50 transition-colors shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              {extracting ? t('admin.ui.prompts.aiExtracting') : t('admin.ui.prompts.aiExtract')}
            </button>
          </div>
          <textarea value={suggestions} onChange={e => setSuggestions(e.target.value)}
            className="w-full h-64 px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-black resize-none"
            placeholder={t('admin.ui.prompts.suggestionsPlaceholder')} />
        </div>
      )}

      {tab === 'banned_words' && (
        <div>
          <p className="text-sm text-gray-500 mb-3">{t('admin.ui.prompts.bannedDesc')}</p>
          <div className="flex items-center gap-4 mb-4">
            <span className="text-sm font-medium text-gray-700 min-w-fit">{t('admin.ui.prompts.thresholdLabel')}</span>
            <input type="range" min="0" max="100" value={bannedThreshold}
              onChange={e => setBannedThreshold(Number(e.target.value))}
              className="flex-1 h-1.5 bg-gray-200 rounded-full appearance-none cursor-pointer accent-black" />
            <span className="text-sm font-semibold text-gray-900 w-12 text-right">{bannedThreshold}%</span>
          </div>
          <textarea value={bannedWords} onChange={e => setBannedWords(e.target.value)}
            className="w-full h-56 px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-black resize-none"
            placeholder={t('admin.ui.prompts.bannedPlaceholder')} />
          <h2 className="mt-6 font-medium">{t('admin.ui.prompts.topicList')} ({topics.length})</h2>
          <ul className="mt-2 divide-y">
            {topics.map(topic => <li key={topic.id} className="flex justify-between gap-3 py-2 text-sm">
              <span>{topic.name}</span>
              <span>{t(topic.enabled ? 'admin.ui.prompts.activeTopic' : 'admin.ui.prompts.inactiveTopic')}</span>
            </li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
