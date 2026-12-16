import { localized, lookup } from './resolve';
import { zh, en } from './messages';
import { getLocale, type Locale } from '@/lib/localeStore';

const DICTS: Record<Locale, unknown> = { zh, en };

/** 非 React 模块（lib/hooks 等）使用的翻译函数，语言取自全局 localeStore。 */
export function t(key: string, params?: Record<string, string | number>): string {
  return localized(DICTS, getLocale(), key, params);
}

/** 非 React 模块使用的字符串数组翻译函数（如上传规则提示）。 */
export function tList(key: string): string[] {
  const locale = getLocale();
  const v = lookup(DICTS[locale], key);
  const raw = Array.isArray(v) ? v : lookup(zh, key);
  return Array.isArray(raw) ? raw.map((x) => String(x)) : [];
}
