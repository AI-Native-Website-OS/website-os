import { useState } from 'react';
import { accountIssues, type AccountMode } from '@/lib/validators';
import { useI18n } from '@/i18n/I18nProvider';

export function useAccountFeedback(mode: AccountMode, values: Record<string, string>) {
  const { t } = useI18n();
  const [touched, setTouched] = useState<Record<string,boolean>>({});
  const issues = accountIssues(mode, values);
  const mark = (key: string) => setTouched(prev => ({ ...prev, [key]: true }));
  const visible = (key: string) => Boolean(touched[key] && issues[key]);
  const input = (key: string) => ({
    id: key,
    name: key,
    onBlur: () => mark(key),
    onInput: () => mark(key),
    'aria-invalid': visible(key),
    'aria-describedby': visible(key) ? key + '-error' : undefined,
  });
  const hint = (key: string) => visible(key)
    ? <p id={key + '-error'} role="alert" className="mt-1 text-xs text-red-700">
        {t('publicPages.register.' + issues[key])}
      </p> : null;

  const validate = (only?: string) => {
    const keys = Object.keys(issues).filter(key => !only || key === only);
    if (!keys.length) return true;
    keys.forEach(mark);
    document.getElementById(keys[0])?.focus();
    return false;
  };
  return { input, hint, validate, reset: () => setTouched({}) };
}
