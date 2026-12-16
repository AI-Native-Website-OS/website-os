import { rememberChoice } from './homeChoice';
import axios from 'axios';
import config from '@/config';
import type { LoginResponse } from '@/types';
import { t } from '@/i18n/translate';

export const sessionHeaders = { 'X-Sino-Session': 'browser' };
const sessionClient = axios.create({ baseURL: config.api.baseUrl, timeout: 10000, headers: sessionHeaders });
let access: string | null = null;
let pending: Promise<string> | null = null;
let generation = 0;
let update: ((data: LoginResponse | null) => void) | null = null;

export function registerTokenUpdater(cb: typeof update) {
  update = cb;
}

export function accessToken() {
  return access;
}

/** Wait for an existing startup refresh without starting one for every guest page. */
export async function restoredAccess() {
  if (pending) await pending.catch(() => null);
  return accessToken();
}

export function setSession(data: LoginResponse | null) {
  generation++;
  pending = null;
  access = data?.token ?? null;
  update?.(data);
}

export function clearLegacyStorage() {
  if (typeof window === 'undefined') return;
  try {
    for (const key of ['token', 'refreshToken', 'user', 'permissions', 'userIdentityKey']) localStorage.removeItem(key);
  } catch { /* Storage may be disabled. The session does not depend on it. */ }
  document.cookie = 'token=; path=/; max-age=0; SameSite=Lax';
}

export function clearAuthStorage() {
  rememberChoice(undefined);
  setSession(null);
  clearLegacyStorage();
}

export async function logoutSession() {
  const res = await sessionClient.post('/auth/logout');
  if (res.data?.code !== 200) throw new Error(t('libUi.token.refreshFailed'));
  clearAuthStorage();
}

export class SessionUnavailable extends Error {}

async function requestRefresh(epoch: number, retry: boolean): Promise<import('axios').AxiosResponse> {
  try {
    const response = await sessionClient.post('/auth/refresh');
    if (!(response.data?.code >= 500)) return response;
  } catch (error) {
    if (!axios.isAxiosError(error) || (error.response && error.response.status < 500)) throw error;
  }
  if (retry) {
    await new Promise(resolve => setTimeout(resolve, 350));
    if (generation !== epoch) throw new Error(t('libUi.token.refreshFailed'));
    return requestRefresh(epoch, false);
  }
  throw new SessionUnavailable();
}

export function refreshAuthToken(retry = false): Promise<string> {
  if (pending) return pending;
  const epoch = generation;
  const request = requestRefresh(epoch, retry).then(({ data }) => {
    if (epoch !== generation || data?.code !== 200 || !data?.data?.token) {
      throw new Error(t('libUi.token.refreshFailed'));
    }
    setSession(data.data);
    return data.data.token as string;
  }).finally(() => {
    if (pending === request) pending = null;
  });
  pending = request;
  return request;
}
