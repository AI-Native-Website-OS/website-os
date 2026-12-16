/** Normalize old CMS cover values before applying the configured asset base. */
export function imagePath(value: string | undefined, baseUrl: string): string {
  const path = value?.trim().replace(/\\/g, '/');
  if (!path || path.startsWith('//')) return '';
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith('/') && !/^\/(api\/)?uploads\//.test(path)) return path;
  const file = path.replace(/^\/?(?:api\/)?uploads\//, '');
  return baseUrl.replace(/\/+$/, '') + '/uploads/' + file;
}
