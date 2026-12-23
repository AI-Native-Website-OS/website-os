'use client';

import { useState } from 'react';
import { Save } from 'lucide-react';
import { useConfirm } from '@/components/ConfirmDialog';
import { useI18n } from '@/i18n/I18nProvider';
import { adminApi, type GeoFiles, type GeoChanges, type GeoFileKey } from '@/lib/adminApi';

const documents = [
  ['llmsTxt', 'llms.txt', 'admin.ui.seo.geoDescLlms'],
  ['llmsFullTxt', 'llms-full.txt', 'admin.ui.seo.geoDescLlmsFull'],
  ['robotsTxt', 'robots.txt', 'admin.ui.seo.geoDescRobots'],
  ['sitemapXml', 'sitemap.xml', 'admin.ui.seo.geoDescSitemap'],
] as const;

type Props = {
  files: GeoFiles;
  canPublish: boolean;
  busy: boolean;
  onPublished: (files: GeoFiles) => void;
};

export default function GeoFileEditor({ files, canPublish, busy, onPublished }: Props) {
  const { t } = useI18n();
  const { confirm, ConfirmDialog } = useConfirm();
  const [changes, setChanges] = useState<GeoChanges>({});
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState('');
  const changed = documents.filter(([key]) => changes[key]);
  const locked = saving || busy || checking;

  async function verify(snapshot: GeoFiles) {
    setChecking(true);
    setNotice('');
    const failed: string[] = [];
    try {
      for (const [key, name] of documents) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const response = await fetch('/' + name, {
            cache: 'no-store', credentials: 'omit', signal: controller.signal,
          });
          const type = response.headers.get('content-type') || '';
          const validType = name.endsWith('.xml') ? /^(application|text)\/xml\b/i : /^text\/plain\b/i;
          if (!response.ok || !validType.test(type) ||
              (await response.text()).replace(/\r\n/g, '\n') !== snapshot[key].replace(/\r\n/g, '\n')) failed.push(name);
        } catch {
          failed.push(name);
        } finally {
          clearTimeout(timer);
        }
      }
      setNotice(failed.length ? t('admin.ui.seo.geoMismatch') + ' ' + failed.join(', ') : t('admin.ui.seo.geoVerified'));
    } finally {
      setChecking(false);
    }
  }

  function change(key: GeoFileKey, value: string | null) {
    const next = { ...changes };
    const version = files.versions[key];
    if (value === files[key]) delete next[key];
    else next[key] = { version: changes[key]?.version ?? version.version, body: value, automatic: value === null };
    setChanges(next);
    setNotice('');
  }

  function discard(key: GeoFileKey) {
    const next = { ...changes };
    delete next[key];
    setChanges(next);
    setNotice('');
  }

  async function save() {
    const names = changed.map(([, name]) => name).join(', ');
    if (!await confirm(t('admin.ui.seo.geoConfirm') + ' ' + names, t('admin.ui.seo.geoSave'))) return;
    setSaving(true);
    try {
      const result = await adminApi.seo.publishGeoFiles(changes);
      if (result.code !== 200 || !result.data) {
        setNotice(t(result.code === 409 ? 'admin.ui.seo.geoConflict' :
          result.code === 400 ? 'admin.ui.seo.geoInvalid' : 'revisions.failedAction'));
        return;
      }
      onPublished(result.data);
      setChanges({});
      await verify(result.data);
    } catch {
      setNotice(t('revisions.retryAction'));
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-semibold text-lg">{t('revisions.files')}</h2>
        {canPublish && <p className="mt-1 text-sm text-gray-600">{t('admin.ui.seo.geoFilesHint')}</p>}
      </div>
      <button type="button" disabled={locked} className="rounded-lg border px-4 py-2 disabled:opacity-50"
        onClick={() => verify(files)}>{t(checking ? 'admin.ui.seo.geoChecking' : 'admin.ui.seo.geoVerify')}</button>
      {canPublish && <button type="button" disabled={!changed.length || locked} onClick={save}
        className="inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2 text-sm text-white hover:bg-gray-800 disabled:opacity-50">
        <Save className="size-4" />{t('admin.ui.seo.geoSave')}
      </button>}
    </div>
    {notice && <p role="status">{notice}</p>}
    <div className="grid gap-4 lg:grid-cols-2">
      {documents.map(([key, name, description]) => {
        const state = files.versions[key];
        const draft = changes[key];
        const previous = !state.active && state.manual;
        const status = draft?.automatic ? 'admin.ui.seo.geoRestorePending' : draft ? 'admin.ui.seo.geoChanged' :
          state.active ? 'admin.ui.seo.geoManual' : 'admin.ui.seo.geoAuto';
        return <div key={key} className="min-w-0 rounded-xl border bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <label className="font-semibold text-black" htmlFor={key}>{name}</label>
            <span className={draft ? 'text-xs text-amber-800' : 'text-xs text-gray-500'}>{t(status)}</span>
          </div>
          <p id={key + '-hint'} className="mt-1 text-xs text-gray-600">{t(description)}</p>
          <textarea id={key} aria-describedby={key + '-hint'} spellCheck={false} readOnly={!canPublish || locked}
            className="mt-3 block h-56 w-full resize-y rounded-lg border p-3 font-mono text-xs leading-5 focus:ring-2 focus:ring-gray-400"
            value={draft ? draft.body ?? state.generated : files[key]} onChange={e => change(key, e.target.value)} />
          {canPublish && <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-gray-700">
            {draft && <button disabled={locked} className="underline" onClick={() => discard(key)}>{t('admin.ui.seo.geoUndo')}</button>}
            {previous && !draft && <>
              <span>{t('admin.ui.seo.geoOutdated')}</span>
              <button disabled={locked} className="underline" onClick={() => change(key, previous)}>{t('admin.ui.seo.geoPrevious')}</button>
            </>}
            {state.manual && !draft?.automatic && <button disabled={locked} className="underline" onClick={() => change(key, null)}>
              {t('admin.ui.seo.geoRestore')}
            </button>}
          </div>}
        </div>;
      })}
    </div>
    {ConfirmDialog}
  </section>;
}
