'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import aiApi from '@/lib/aiApi';
import { useAuth } from './useAuth';

import { quotaState, type QuotaState } from '@/lib/quotaState';

export function useChatQuota(configured: boolean) {
  const { user, loading } = useAuth();
  const scope = user ? 'account' : 'device';
  const [state, setState] = useState<QuotaState>(() => quotaState(undefined, scope));
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    if (loading || !configured || typeof window === 'undefined') return;
    const revision = ++sequence.current;
    const raw = await aiApi.get<unknown, unknown>('/quota').catch(() => null);
    if (revision === sequence.current) setState(quotaState(raw ?? null, scope));
  }, [loading, configured, scope]);

  useEffect(() => {
    setState(quotaState(undefined, scope));
    void refresh();
    const invalidate = () => { sequence.current++; };
    window.addEventListener('focus', refresh);
    return () => { invalidate(); window.removeEventListener('focus', refresh); };
  }, [refresh, scope, user?.id]);

  const quota = state.quota?.scope === scope && configured && !loading ? state.quota : null;
  useEffect(() => {
    if (!quota || quota.remaining === quota.limit || quota.resetSeconds <= 0) return;
    const timer = setTimeout(refresh, quota.resetSeconds * 1000 + 250);
    return () => clearTimeout(timer);
  }, [quota, refresh]);
  return { quota, refresh, status:state.status };
}
