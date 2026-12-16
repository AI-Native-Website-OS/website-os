export interface ChatQuota {
  scope: 'device' | 'account';
  remaining: number;
  limit: number;
  resetSeconds: number;
}
export type QuotaState =
  | {status:'ready'; quota:ChatQuota}
  | {status:'unavailable'|'loading'; quota:null};

export function quotaState(raw: unknown, scope: ChatQuota['scope'], browser = typeof window !== 'undefined'): QuotaState {
  const unavailable = {status:'unavailable',quota:null} as const;
  if (!browser) return unavailable;
  if (raw === undefined) return {status:'loading',quota:null};
  if (!raw || typeof raw !== 'object') return unavailable;
  const {remaining, limit, resetSeconds, scope:actual} = raw as Partial<ChatQuota>;
  if (actual !== scope || typeof remaining !== 'number' || typeof limit !== 'number' ||
      typeof resetSeconds !== 'number' || ![remaining,limit,resetSeconds].every(Number.isSafeInteger) ||
      remaining < 0 || limit < remaining || resetSeconds < 0) return unavailable;
  return {status:'ready', quota:{scope,remaining,limit,resetSeconds}};
}

// Only browser-local conversation continuity. Quota enforcement uses the server-issued cookie.
export function browserId(key: string, generate: () => string) {
  let volatile = '';
  return (renew = false): string => {
    if (typeof window === 'undefined') return '';
    if (volatile) return renew ? (volatile = generate()) : volatile;
    try {
      const existing = !renew && window.localStorage.getItem(key);
      if (existing) return existing;
      const id = generate();
      window.localStorage.setItem(key,id);
      return id;
    } catch {
      volatile = generate();
      return volatile;
    }
  };
}
