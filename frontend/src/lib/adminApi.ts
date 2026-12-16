import type { ForbiddenTopic, ForbiddenTopicExample, ContentItem, ConfigUpdateRequest } from '@/types';
import api from './api';
import aiApi from './aiApi';
import aiService from './aiService';
import { t } from '@/i18n/translate';
import { VisitSummary, ApiResponse, PageResult, User, Role, Permission, LoginResponse, DashboardStats, Lead, LeadFilterOptions, SyncProgress, Banner, SeoConfig, SeoDetail, SystemConfig, Faq, CoreModule, TrendPoint, HourlyPoint, NameValueItem, PageUrlItem, ContentCategory, MonthlyTrend, ChatTrend, HomeSection, AboutSection, ContactInfo, FooterConfig, ContentModuleCategory, ActivityPoint } from '@/types';

export type GeoFileKey = 'llmsTxt' | 'llmsFullTxt' | 'robotsTxt' | 'sitemapXml';
export type GeoFiles = Record<GeoFileKey, string> & {
  versions: Record<GeoFileKey, { generated: string; manual?: string; active: boolean; version: string }>;
};
export type GeoChanges = Partial<Record<GeoFileKey, { version: string; automatic: boolean; body: string | null }>>;

export const adminApi = {
  users: {
    list: (params: { page?: number; size?: number; role?: string; userType?: string; keyword?: string }) =>
      api.get<unknown, ApiResponse<PageResult<User>>>('/admin/users', { params }),
    get: (id: number) =>
      api.get<unknown, ApiResponse<User>>(`/admin/users/${id}`),
    create: (data: { username: string; password: string; email?: string; phone?: string; realName?: string; role: string; userType: string; department?: string }) =>
      api.post<unknown, ApiResponse<User>>('/admin/users', data),
    update: (id: number, data: { email?: string; phone?: string; realName?: string; role?: string; department?: string; status?: number }) =>
      api.put<unknown, ApiResponse<User>>(`/admin/users/${id}`, data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/users/${id}`),
    toggleStatus: (id: number) =>
      api.put<unknown, ApiResponse<User>>(`/admin/users/${id}/toggle-status`),
    resetPassword: (id: number, password: string) =>
      api.post<unknown, ApiResponse<void>>(`/admin/users/${id}/reset-password`, { password }),
  },

  roles: {
    list: () =>
      api.get<unknown, ApiResponse<Role[]>>('/admin/roles'),
    get: (code: string) =>
      api.get<unknown, ApiResponse<Role>>(`/admin/roles/${code}`),
    create: (data: { code: string; name: string; description?: string; userType?: string; sortOrder?: number }) =>
      api.post<unknown, ApiResponse<Role>>('/admin/roles', data),
    update: (code: string, data: { name?: string; description?: string; userType?: string; sortOrder?: number }) =>
      api.put<unknown, ApiResponse<Role>>(`/admin/roles/${code}`, data),
    delete: (code: string) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/roles/${code}`),
  },
  permissions: {
    list: () =>
      api.get<unknown, ApiResponse<Permission[]>>('/admin/permissions'),
    getByRole: (role: string) =>
      api.get<unknown, ApiResponse<Permission[]>>(`/admin/permissions/role/${role}`),
    assign: (role: string, permissionIds: number[]) =>
      api.post<unknown, ApiResponse<void>>('/admin/permissions/assign', { role, permissionIds }),
    create: (data: { code: string; name: string; module: string; description?: string }) =>
      api.post<unknown, ApiResponse<Permission>>('/admin/permissions', data),
    update: (id: number, data: { code?: string; name?: string; module?: string; description?: string }) =>
      api.put<unknown, ApiResponse<Permission>>(`/admin/permissions/${id}`, data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/permissions/${id}`),
  },

  leads: {
    activities: (id: number) =>
      api.get<unknown, ApiResponse<import('@/types').LeadActivity[]>>('/admin/leads/' + id + '/activities'),
    addActivity: (id: number, content: string) =>
      api.post<unknown, ApiResponse<void>>('/admin/leads/' + id + '/activities', { activityType: 'note', content }),
    assignees: () => api.get<unknown, ApiResponse<{ id: number; name: string }[]>>('/admin/leads/assignees'),
    assign: (id: number, userId: number) =>
      api.post<unknown, ApiResponse<void>>(`/admin/leads/${id}/assign`, null, { params: { userId } }),
    list: (params: {
      page?: number; size?: number; status?: string; keyword?: string;
      sortBy?: string; sortOrder?: string; startDate?: string; endDate?: string;
      name?: string; company?: string; phone?: string; sourcePage?: string; ipAddress?: string; location?: string;
    }) => api.get<unknown, ApiResponse<PageResult<Lead>>>('/admin/leads', { params }),
    get: (id: number) =>
      api.get<unknown, ApiResponse<Lead>>(`/admin/leads/${id}`),
    update: (id: number, data: Partial<Lead>) =>
      api.put<unknown, ApiResponse<Lead>>(`/admin/leads/${id}`, data),
    updateStatus: (id: number, status: string) =>
      api.post<unknown, ApiResponse<void>>(`/admin/leads/${id}/status`, null, { params: { status } }),
    batchUpdateStatus: (ids: number[], status: string) =>
      api.post<unknown, ApiResponse<void>>('/admin/leads/batch-status', ids, { params: { status } }),
    batchDelete: (ids: number[]) =>
      api.post<unknown, ApiResponse<void>>('/admin/leads/batch-delete', ids),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/leads/${id}`),
    export: (params: { status?: string; startDate?: string; endDate?: string; keyword?: string }) =>
      api.get<unknown, ApiResponse<void>>('/admin/leads/export', { params }),
    filterOptions: () =>
      api.get<unknown, ApiResponse<LeadFilterOptions>>('/admin/leads/filter-options'),
  },

  banners: {
    list: () =>
      api.get<unknown, ApiResponse<Banner[]>>('/admin/pages/banners'),
    create: (data: Partial<Banner>) =>
      api.post<unknown, ApiResponse<Banner>>('/admin/pages/banners', data),
    update: (id: number, data: Partial<Banner>) =>
      api.put<unknown, ApiResponse<Banner>>(`/admin/pages/banners/${id}`, data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/pages/banners/${id}`),
  },

  seo: {
    list: () =>
      api.get<unknown, ApiResponse<SeoConfig[]>>('/admin/seo'),
    get: (id: number) =>
      api.get<unknown, ApiResponse<SeoConfig>>(`/admin/seo/${id}`),
    detail: (id: number) =>
      api.get<unknown, ApiResponse<SeoDetail>>(`/admin/seo/${id}/detail`),
    pages: (origin?: string) =>
      api.get<unknown, ApiResponse<Array<{ type: string; label: string; pageId: number | null; title: string; url: string }>>>('/admin/seo/pages', { params: origin ? { origin } : {} }),
    sync: (origin?: string) =>
      api.post<unknown, ApiResponse<{ taskId: string; status: string }>>('/admin/seo/sync', origin ? { origin } : {}),
    getSyncProgress: (taskId: string) =>
      api.get<unknown, ApiResponse<SyncProgress>>(`/admin/seo/sync-progress/${taskId}`),
    geoFiles: () =>
      api.get<unknown, ApiResponse<GeoFiles>>('/admin/seo/geo-files'),
    publishGeoFiles: (changes: GeoChanges) =>
      api.post<unknown, ApiResponse<GeoFiles>>('/admin/seo/geo-files', changes),
  },

  stats: {
    visits: (page: number, size = 20, range?: string) =>
      api.get<unknown, ApiResponse<PageResult<VisitSummary>>>('/admin/stats/visits', { params: {page, size, range} }),
    uniqueVisitors: (range: string) =>
      api.get<unknown, ApiResponse<number>>('/admin/stats/unique-visitors', { params: { range } }),
    analytics: (range: string) =>
      api.get<unknown, ApiResponse<Analytics>>('/admin/stats/analytics', { params: { range } }),
    dashboard: () =>
      api.get<unknown, ApiResponse<DashboardStats>>('/admin/stats/dashboard'),
    weeklyTrend: () =>
      api.get<unknown, ApiResponse<TrendPoint[]>>('/admin/stats/chart/weekly-trend'),
    trafficTrend30d: () =>
      api.get<unknown, ApiResponse<TrendPoint[]>>('/admin/stats/chart/traffic-trend-30d'),
    activityTrend: (range: string) =>
      api.get<unknown, ApiResponse<ActivityPoint[]>>('/admin/stats/chart/activity-trend', { params: { range } }),
    geoDistribution: (params: { scope: 'china' | 'world'; source: 'visit' | 'lead'; range: string }) =>
      api.get<unknown, ApiResponse<NameValueItem[]>>('/admin/stats/chart/geo-distribution', { params }),
    hourlyDistribution: () =>
      api.get<unknown, ApiResponse<HourlyPoint[]>>('/admin/stats/chart/hourly-distribution'),
    hourlyDistributionYesterday: () =>
      api.get<unknown, ApiResponse<HourlyPoint[]>>('/admin/stats/chart/hourly-distribution-yesterday'),
    pageTypeDistribution: () =>
      api.get<unknown, ApiResponse<NameValueItem[]>>('/admin/stats/chart/page-type-distribution'),
    pageUrlDistribution: () =>
      api.get<unknown, ApiResponse<PageUrlItem[]>>('/admin/stats/chart/page-url-distribution'),
    dailyViews: () =>
      api.get<unknown, ApiResponse<NameValueItem[]>>('/admin/stats/chart/daily-views'),
    leadSources: () =>
      api.get<unknown, ApiResponse<NameValueItem[]>>('/admin/stats/chart/lead-sources'),
    monthlyLeadTrend: () =>
      api.get<unknown, ApiResponse<MonthlyTrend[]>>('/admin/stats/chart/monthly-lead-trend'),
    monthlySubmissionTrend: () =>
      api.get<unknown, ApiResponse<MonthlyTrend[]>>('/admin/stats/chart/monthly-submission-trend'),
    weeklyChatTrend: () =>
      api.get<unknown, ApiResponse<ChatTrend[]>>('/admin/stats/chart/weekly-chat-trend'),
    contentCategories: () =>
      api.get<unknown, ApiResponse<ContentCategory[]>>('/admin/stats/chart/content-categories'),
    conversionFunnel: () =>
      api.get<unknown, ApiResponse<NameValueItem[]>>('/admin/stats/chart/conversion-funnel'),
    leadPipeline: () =>
      api.get<unknown, ApiResponse<{ canReadLeads: boolean; stages: Array<{ status: string; label: string; count: number; recent: Array<{ id: number; name: string; company?: string; source: string; score: number }> }> }>>('/admin/stats/chart/lead-pipeline'),
  },

  envConfigs: {
    list: () =>
      api.get<unknown, ApiResponse<Array<{ key: string; value: string }>>>('/admin/system/env-configs'),
    update: (items: Array<{ key: string; value: string }>) =>
      api.put<unknown, ApiResponse<void>>('/admin/system/env-configs', items),
  },

  crypto: {
    publicKey: () =>
      api.get<unknown, ApiResponse<{ algorithm: string; publicKey: string }>>('/admin/system/crypto/public-key'),
  },

  systemConfigs: {
    list: () =>
      api.get<unknown, ApiResponse<SystemConfig[]>>('/admin/system-configs'),
    get: (key: string) =>
      api.get<unknown, ApiResponse<SystemConfig>>(`/admin/system-configs/${key}`),
    save: (data: Partial<SystemConfig>) =>
      api.post<unknown, ApiResponse<SystemConfig>>('/admin/system-configs', data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/system-configs/${id}`),
  },

  seoFiles: {
    getLlmsTxt: () =>
      api.get<unknown, ApiResponse<{ content: string; path: string }>>('/admin/system/files/llms-txt'),
    saveLlmsTxt: (content: string) =>
      api.post<unknown, ApiResponse<void>>('/admin/system/files/llms-txt', { content }),
    getLlmsFullTxt: () =>
      api.get<unknown, ApiResponse<{ content: string; path: string }>>('/admin/system/files/llms-full-txt'),
    saveLlmsFullTxt: (content: string) =>
      api.post<unknown, ApiResponse<void>>('/admin/system/files/llms-full-txt', { content }),
    getRobotsTxt: () =>
      api.get<unknown, ApiResponse<{ content: string; path: string }>>('/admin/system/files/robots-txt'),
    saveRobotsTxt: (content: string) =>
      api.post<unknown, ApiResponse<void>>('/admin/system/files/robots-txt', { content }),
    getSitemapXml: () =>
      api.get<unknown, ApiResponse<{ content: string; path: string }>>('/admin/system/files/sitemap-xml'),
    saveSitemapXml: (content: string) =>
      api.post<unknown, ApiResponse<void>>('/admin/system/files/sitemap-xml', { content }),
  },

  configFile: {
    get: () =>
      api.get<unknown, ApiResponse<{ content: string; path: string }>>('/admin/system/config-file'),
    save: (content: string) =>
      api.put<unknown, ApiResponse<void>>('/admin/system/config-file', { content }),
  },

  faqs: {
    list: (params: { page?: number; size?: number; keyword?: string; category?: string }) =>
      api.get<unknown, ApiResponse<PageResult<Faq>>>('/admin/faqs', { params }),
    create: (data: Partial<Faq>) =>
      api.post<unknown, ApiResponse<Faq>>('/admin/faqs', data),
    update: (id: number, data: Partial<Faq>) =>
      api.put<unknown, ApiResponse<Faq>>(`/admin/faqs/${id}`, data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/faqs/${id}`),
  },

  knowledge: {
    listBases: () =>
      aiApi.post('/memory/search', { keyword: '', username: '' }).then(() => ({ data: [{ id: 1, name: t('libUi.memory.baseName'), description: t('libUi.memory.baseDesc') }] })),
    createBase: (data: { name: string; description?: string }) =>
      Promise.resolve({ data: { id: Date.now(), name: data.name, description: data.description || '' } }),
    updateBase: (id: number, data: { name?: string; description?: string }) =>
      Promise.resolve({ data: null }),
    deleteBase: (id: number) =>
      aiService.memory.clear().then(() => ({ data: null })),
    listDocuments: (baseId: number) =>
      Promise.resolve({ data: [] }),
    uploadDocument: (baseId: number, file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return aiApi.post('/knowledge/bases/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }).catch(() => ({ data: null }));
    },
    deleteDocument: (id: number) =>
      Promise.resolve({ data: null }),
    search: (kbId: number, query: string, limit?: number) =>
      aiService.memory.search(query, '').then(r => ({ data: r.results || [] })),
    syncAll: () =>
      api.post<unknown, ApiResponse<{ taskId: string; status: string }>>('/admin/ai/sync-all'),
    getSyncProgress: (taskId: string) =>
      api.get<unknown, ApiResponse<SyncProgress>>(`/admin/ai/sync-progress/${taskId}`),
  },

  relatedContent: {
    list: (params: { type: string; page?: number; size?: number; keyword?: string }) =>
      api.get<unknown, ApiResponse<PageResult<{ id: number; title: string; slug: string; summary: string; coverImage: string; type: string }>>>('/admin/related-content/list', { params }),
    batch: (params: { type: string; ids: string }) =>
      api.get<unknown, ApiResponse<Array<{ id: number; title: string; slug: string; summary: string; coverImage: string; type: string }>>>('/admin/related-content/batch', { params }),
  },

  forbiddenTopics: {
    list: () =>
      api.get<unknown, ApiResponse<ForbiddenTopic[]>>('/admin/forbidden-topics'),
    listEnabled: () =>
      api.get<unknown, ApiResponse<ForbiddenTopic[]>>('/admin/forbidden-topics/enabled'),
    get: (id: number) =>
      api.get<unknown, ApiResponse<ForbiddenTopic>>(`/admin/forbidden-topics/${id}`),
    create: (data: Partial<ForbiddenTopic>) =>
      api.post<unknown, ApiResponse<ForbiddenTopic>>('/admin/forbidden-topics', data),
    update: (id: number, data: Partial<ForbiddenTopic>) =>
      api.put<unknown, ApiResponse<ForbiddenTopic>>(`/admin/forbidden-topics/${id}`, data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/forbidden-topics/${id}`),
    listExamples: (topicId: number) =>
      api.get<unknown, ApiResponse<ForbiddenTopicExample[]>>(`/admin/forbidden-topics/${topicId}/examples`),
    createExample: (topicId: number, data: Partial<ForbiddenTopicExample>) =>
      api.post<unknown, ApiResponse<ForbiddenTopicExample>>(`/admin/forbidden-topics/${topicId}/examples`, data),
    updateExample: (topicId: number, id: number, data: Partial<ForbiddenTopicExample>) =>
      api.put<unknown, ApiResponse<ForbiddenTopicExample>>(`/admin/forbidden-topics/${topicId}/examples/${id}`, data),
    deleteExample: (topicId: number, id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/forbidden-topics/${topicId}/examples/${id}`),
    detect: (userInput: string) =>
      api.post<unknown, ApiResponse<Record<string, unknown>>>('/admin/forbidden-topics/detect', { user_input: userInput }),
  },

  contacts: {
    list: () =>
      api.get<unknown, ApiResponse<ContactInfo[]>>('/admin/contacts'),
    create: (data: { type: string; value: string; icon?: string; sortOrder?: number }) =>
      api.post<unknown, ApiResponse<ContactInfo>>('/admin/contacts', data),
    update: (id: number, data: { type: string; value: string; icon?: string; sortOrder?: number }) =>
      api.put<unknown, ApiResponse<ContactInfo>>(`/admin/contacts/${id}`, data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/contacts/${id}`),
  },

  homeSections: {
    list: () => api.get<unknown, ApiResponse<HomeSection[]>>('/admin/home/sections'),
    get: (id: number) => api.get<unknown, ApiResponse<HomeSection>>(`/admin/home/sections/${id}`),
    create: (data: Partial<HomeSection>) => api.post<unknown, ApiResponse<HomeSection>>('/admin/home/sections', data),
    update: (id: number, data: Partial<HomeSection>) => api.put<unknown, ApiResponse<HomeSection>>(`/admin/home/sections/${id}`, data),
    delete: (id: number) => api.delete<unknown, ApiResponse<void>>(`/admin/home/sections/${id}`),
    reorder: (ids: number[]) => api.put<unknown, ApiResponse<void>>('/admin/home/sections/reorder', { ids }),
  },

  coreModules: {
    list: (params: { page?: number; size?: number; keyword?: string }) =>
      api.get<unknown, ApiResponse<PageResult<CoreModule>>>('/admin/core-modules', { params }),
    all: () =>
      api.get<unknown, ApiResponse<CoreModule[]>>('/admin/core-modules/all'),
    get: (id: number) =>
      api.get<unknown, ApiResponse<CoreModule>>(`/admin/core-modules/${id}`),
    create: (data: Partial<CoreModule>) =>
      api.post<unknown, ApiResponse<CoreModule>>('/admin/core-modules', data),
    update: (id: number, data: Partial<CoreModule>) =>
      api.put<unknown, ApiResponse<CoreModule>>(`/admin/core-modules/${id}`, data),
    delete: (id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/core-modules/${id}`),
    reorder: (ids: number[]) =>
      api.put<unknown, ApiResponse<void>>('/admin/core-modules/reorder', { ids }),
    batchStatus: (ids: number[], status: number) =>
      api.post<unknown, ApiResponse<void>>('/admin/core-modules/batch-status', { ids, status }),
  },

  content: {
    list: (moduleKey: string, params: { page?: number; size?: number; keyword?: string; categoryId?: number }) =>
      api.get<unknown, ApiResponse<PageResult<ContentItem>>>(`/admin/content/${moduleKey}`, { params }),
    get: (moduleKey: string, id: number) =>
      api.get<unknown, ApiResponse<ContentItem>>(`/admin/content/${moduleKey}/${id}`),
    create: (moduleKey: string, data: Partial<ContentItem>) =>
      api.post<unknown, ApiResponse<ContentItem>>(`/admin/content/${moduleKey}`, data),
    update: (moduleKey: string, id: number, data: Partial<ContentItem>) =>
      api.put<unknown, ApiResponse<ContentItem>>(`/admin/content/${moduleKey}/${id}`, data),
    delete: (moduleKey: string, id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/content/${moduleKey}/${id}`),
    batchDelete: (moduleKey: string, ids: number[]) =>
      api.post<unknown, ApiResponse<void>>(`/admin/content/${moduleKey}/batch-delete`, ids),
    batchStatus: (moduleKey: string, ids: number[], status: number) =>
      api.post<unknown, ApiResponse<void>>(`/admin/content/${moduleKey}/batch-status`, { ids, status }),
    move: (moduleKey: string, id: number, targetId: number, position: 'before' | 'after', categoryId?: number) =>
      api.put<unknown, ApiResponse<void>>(`/admin/content/${moduleKey}/${id}/move`, null, { params: { targetId, position, categoryId } }),
  },

  contentCategories: {
    list: (moduleKey: string) =>
      api.get<unknown, ApiResponse<ContentModuleCategory[]>>(`/admin/content/${moduleKey}/categories`),
    get: (moduleKey: string, id: number) =>
      api.get<unknown, ApiResponse<ContentModuleCategory>>(`/admin/content/${moduleKey}/categories/${id}`),
    create: (moduleKey: string, data: Partial<ContentModuleCategory>) =>
      api.post<unknown, ApiResponse<ContentModuleCategory>>(`/admin/content/${moduleKey}/categories`, data),
    update: (moduleKey: string, id: number, data: Partial<ContentModuleCategory>) =>
      api.put<unknown, ApiResponse<ContentModuleCategory>>(`/admin/content/${moduleKey}/categories/${id}`, data),
    delete: (moduleKey: string, id: number) =>
      api.delete<unknown, ApiResponse<void>>(`/admin/content/${moduleKey}/categories/${id}`),
    reorder: (moduleKey: string, ids: number[]) =>
      api.put<unknown, ApiResponse<void>>(`/admin/content/${moduleKey}/categories/reorder`, { ids }),
  },

  homeFooter: {
    get: () => api.get<unknown, ApiResponse<SystemConfig>>('/admin/home/footer'),
    save: (data: FooterConfig) => api.put<unknown, ApiResponse<SystemConfig>>('/admin/home/footer', data),
  },

  aboutSections: {
    list: () => api.get<unknown, ApiResponse<AboutSection[]>>('/admin/about/sections'),
    get: (id: number) => api.get<unknown, ApiResponse<AboutSection>>(`/admin/about/sections/${id}`),
    create: (data: Partial<AboutSection>) => api.post<unknown, ApiResponse<AboutSection>>('/admin/about/sections', data),
    update: (id: number, data: Partial<AboutSection>) => api.put<unknown, ApiResponse<AboutSection>>(`/admin/about/sections/${id}`, data),
    delete: (id: number) => api.delete<unknown, ApiResponse<void>>(`/admin/about/sections/${id}`),
    reorder: (ids: number[]) => api.put<unknown, ApiResponse<void>>('/admin/about/sections/reorder', { ids }),
  },

  ai: {
    getConversations: (params: { page?: number; size?: number }) =>
      aiService.sessions.list().then(r => ({ data: r, total: 0 })),
    getMessages: (sessionId: string) =>
      aiService.sessions.review(sessionId).then(r => r.messages),
    getConfig: () =>
      aiService.config.get(),
    updateConfig: (data: ConfigUpdateRequest) =>
      aiService.config.update(data),
    searchMemory: (keyword: string) =>
      aiService.memory.search(keyword, ''),
    clearMemory: () =>
      aiService.memory.clear(),
    getStats: (sessionId?: string) =>
      aiService.stats.get(sessionId),
    getTokenLogs: () =>
      aiService.stats.tokenLogs(),
    listModels: () =>
      aiService.models.list(),
    // Legacy extension path has no controller in this edition. Validate before consuming.
    getFacts: () =>
      api.get<unknown, unknown>('/admin/facts'),
    createFact: (data: Record<string, unknown>) =>
      api.post<unknown, unknown>('/admin/facts', data),
    updateFact: (id: number, data: Record<string, unknown>) =>
      api.put<unknown, unknown>(`/admin/facts/${id}`, data),
    deleteFact: (id: number) =>
      api.delete<unknown, unknown>(`/admin/facts/${id}`),
  },
};

export interface Analytics {
  uv: number; downloads: number; whitepapers: number; questions: number; canReadLeads: boolean;
  channels: { domain: string; ai: boolean; visits: number }[];
  pages: { path: string; visits: number; leads?: number }[];
}
