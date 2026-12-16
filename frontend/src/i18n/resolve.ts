type Dictionary = Record<'zh' | 'en', unknown>;
const reported = new Set<string>();
export function lookup(dict: unknown, path: string): unknown {
  let value = dict;
  for (const field of path.split('.')) {
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, field)) return;
    value = (value as Record<string, unknown>)[field];
  }
  return value;
}
function report(key: string) {
  if (process.env.NODE_ENV === 'development' && /^[a-zA-Z0-9._-]{1,100}$/.test(key)) {
    console.warn('[i18n] Missing translation', key);
  }
}
export function localized(dicts: Dictionary, locale: keyof Dictionary, key: string,
  params?: Record<string, string | number>, warn = report): string {
  let value = lookup(dicts[locale], key);
  if (typeof value !== 'string') {
    const id = locale + '.' + key;
    if ((warn !== report || process.env.NODE_ENV === 'development') && !reported.has(id) && reported.size < 500) {
      reported.add(id);
      warn(id);
    }
    value = lookup(dicts.zh, key);
  }
  if (typeof value !== 'string') return locale === 'zh' ? '暂不可用' : 'Unavailable';
  return !params ? value : value.replace(/\{(\w+)\}/g, (m, k) =>
    Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m);
}
