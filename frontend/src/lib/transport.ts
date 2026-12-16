export function publicPage(pathname: string, query: string): string {
  const source = new URLSearchParams(query);
  const allowed = new URLSearchParams();
  for (const key of ['moduleKey', 'categorySlug', 'categoryId', 'slug', 'page', 'locale']) {
    const value = source.get(key);
    if (value && /^[\p{L}\p{N}._~-]{1,128}$/u.test(value)) allowed.set(key, value);
  }
  const search = allowed.toString();
  return search ? pathname + '?' + search : pathname;
}

export function originOnly(value: string): string {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.origin : '';
  } catch {
    return '';
  }
}

export function formBody(data: Record<string, string | number | undefined>) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) body.set(key, String(value));
  }
  return body;
}

/** Generate once per user action. Retries send the same encoded form. */
export function eventForm(data: Record<string, string | number | undefined>) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const eventId = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return formBody({ ...data, eventId });
}
