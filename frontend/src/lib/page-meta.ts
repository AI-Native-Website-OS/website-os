import { zh, en } from '@/i18n/parts/pageTitles';
import type { Metadata } from 'next';

export interface PageMeta {
  title: string;
  description?: string;
}

/**
 * 页面名称集中配置：路由 → 页面名称/描述。
 * 用于 generateMetadata 方案生成动态 title（由根布局 title.template 统一拼接）。
 * 新增页面只需在此登记，无需在每个组件中重复设置。
 * 说明：站点名称/描述/域名等品牌信息不在此硬编码，运行时由站点配置（system_configs.site_brand）
 * 与 SEO/GEO 配置（seo_configs）提供并即时生效。
 */
const PAGE_META: Record<string, {title:keyof typeof zh; description?:keyof typeof zh}> = {
  '/': {
    title: 'home',
  },
  '/about': {
    title: 'about',
  },
  '/faqs': {
    title: 'faq',
    description: 'faqDesc',
  },
  '/version': {
    title: 'version',
    description: 'versionDesc',
  },
  '/login': {
    title: 'login',
  },
  '/register': {
    title: 'register',
  },
  '/user-center': {
    title: 'center',
  },
  '/admin': { title: 'admin' },
  '/admin/home': { title: 'dashboard' },
  '/admin/modules': { title: 'modules' },
  '/admin/about': { title: 'company' },
  '/admin/content': { title: 'content' },
  '/admin/faqs': { title: 'questions' },
  '/admin/leads': { title: 'leads' },
  '/admin/seo': { title: 'seo' },
  '/admin/users': { title: 'users' },
  '/admin/roles': { title: 'roles' },
  '/admin/permissions': { title: 'permissions' },
  '/admin/settings': { title: 'settings' },
  '/admin/ai-website': { title: 'editions' },
  '/admin/api-docs': { title: 'api' },
  '/admin/stats': { title: 'stats' },
  '/admin/stats/traffic': { title: 'traffic' },
  '/admin/stats/conversion': { title: 'conversion' },
  '/admin/stats/content': { title: 'contentStats' },
  '/admin/stats/ai': { title: 'aiStats' },
  '/admin/ai': { title: 'ai' },
  '/admin/ai/knowledge': { title: 'knowledge' },
  '/admin/ai/memory': { title: 'memory' },
  '/admin/ai/chats': { title: 'chats' },
  '/admin/ai/prompts': { title: 'prompts' },
  '/admin/ai/model-config': { title: 'model' },
  '/admin/ai/suggestions': { title: 'suggestions' },
};

export function routeMetadata(route: string, locale: 'zh' | 'en' = 'zh'): PageMeta | undefined {
  const labels = locale === 'en' ? en : zh;
  const item = PAGE_META[route];
  if (!item) return;
  return {title: labels[item.title], description: item.description && labels[item.description]};
}

export function pageMetadata(route: string): Metadata {
  const meta = routeMetadata(route);
  if (!meta) return {};
  return {
    title: meta.title,
    ...(meta.description ? { description: meta.description } : {}),
  };
}

/**
 * 用于同时拥有子路由的中间段布局（如 /admin/ai、/admin/stats）：
 * 通过 default + template 同时给出本段页面标题并向下传递标题模板，
 * 避免子路由丢失根布局的标题模板。
 */
export function pageMetadataTemplate(route: string): Metadata {
  const meta = routeMetadata(route);
  if (!meta) return {};
  return {
    title: {
      default: meta.title,
      template: '%s',
    },
    ...(meta.description ? { description: meta.description } : {}),
  };
}
