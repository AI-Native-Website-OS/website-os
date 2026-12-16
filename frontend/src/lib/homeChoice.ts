// Optional presentation preference only. Never used for account permissions.
const key = 'userIdentityKey';

export function rememberChoice(id: number | undefined, identity?: string | null) {
  try {
    if (id && identity) sessionStorage.setItem(key, JSON.stringify({ id, identity }));
    else sessionStorage.removeItem(key);
  } catch { /* Storage can be disabled without affecting sign-in. */ }
}

export function currentChoice(id?: number): string | null {
  if (!id) return null;
  try {
    const choice = JSON.parse(sessionStorage.getItem(key) || 'null');
    return choice?.id === id && typeof choice.identity === 'string' ? choice.identity : null;
  } catch { return null; }
}
