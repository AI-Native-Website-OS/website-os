export function pageNumbers(page: number, total: number): number[] {
  if (!Number.isSafeInteger(total) || total < 2) return [];
  const current = Number.isSafeInteger(page) ? Math.min(total, Math.max(1, page)) : 1;
  const start = Math.max(1, Math.min(current - 2, total - 4));
  const window = Array.from({ length: Math.min(5, total) }, (_, i) => start + i);
  return [...new Set([1, ...window, total])];
}
