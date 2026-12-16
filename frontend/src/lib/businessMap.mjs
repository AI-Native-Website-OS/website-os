export const entryKeys = ['products', 'solutions', 'cases', 'resources'];

/**
 * @param {import('../types').CoreModule[]} modules
 * @param {Record<string,import('../types').ContentModuleCategory[]>} categories
 */
export function publicBranches(modules, categories) {
  return modules.filter(m => entryKeys.includes(m.moduleKey) && m.status === 1)
    .map(m => ({
      key: m.moduleKey,
      label: (m.moduleTitle || m.moduleName || '').trim(),
      description: (m.moduleDescription || '').trim(),
      children: (categories[m.moduleKey] || [])
        .filter(c => c.status === 1 && c.moduleKey === m.moduleKey && c.name?.trim())
        .map(c => ({ label: c.name.trim(), slug: c.slug?.trim() || String(c.id ?? '') }))
        .filter(c => c.slug).slice(0, 6),
    })).filter(m => m.label);
}
