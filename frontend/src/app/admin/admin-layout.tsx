'use client';
import { t as buttonLabel } from '@/i18n/translate';

import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import {
  LayoutDashboard, FileText, BookOpen,
  Users, Bot, Settings, LogOut, Menu, X,
  FileCheck, ChevronDown, HelpCircle, Shield,
  Database, MessageSquare, Terminal,
  Sliders, Ban, UserCog, KeyRound,
  Home, Info, Megaphone
} from 'lucide-react';
import { cn, getImageUrl } from '@/lib/utils';
import { useSiteConfig } from '@/hooks/useSiteConfig';
import Avatar from '@/components/Avatar';
import NotificationBell from '@/components/NotificationBell';
import { LeadDetailProvider } from './leads/LeadDetail';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { useI18n } from '@/i18n/I18nProvider';
import { t as tStatic } from '@/i18n/translate';


interface NavLink {
  name: string;
  i18nKey: string;
  href: string;
  icon: any;
  permission: string | null;
}

type NavItem =
  | { type: 'link'; name: string; i18nKey: string; icon: any; permission: string | null; href: string }
  | { type: 'group'; name: string; i18nKey: string; icon: any; permission: null; children: NavLink[] };

const menuTemplate: NavItem[] = [
  { type: 'link', name: tStatic('admin.dashboard'), i18nKey: 'admin.dashboard', href: '/admin', icon: LayoutDashboard, permission: 'stats:view' },
  { type: 'link', name: tStatic('admin.ui.stats.trafficTitle'), i18nKey: 'admin.ui.stats.trafficTitle', href: '/admin/stats/traffic', icon: LayoutDashboard, permission: 'stats:view' },
  {
    type: 'group',
    name: tStatic('admin.content'),
    i18nKey: 'admin.content',
    icon: FileText,
    permission: null,
    children: [
      { name: tStatic('admin.homeManage'), i18nKey: 'admin.homeManage', href: '/admin/home', icon: Home, permission: 'home_section:view' },
      { name: tStatic('admin.aboutManage'), i18nKey: 'admin.aboutManage', href: '/admin/about', icon: Info, permission: 'about_section:view' },
      { name: tStatic('admin.modulesManage'), i18nKey: 'admin.modulesManage', href: '/admin/modules', icon: Database, permission: 'core_module:view' },
      { name: tStatic('admin.faqManage'), i18nKey: 'admin.faqManage', href: '/admin/faqs', icon: HelpCircle, permission: 'page:config:view' },
      { name: tStatic('admin.versionManage'), i18nKey: 'admin.versionManage', href: '/admin/ai-website', icon: FileCheck, permission: 'page:config:view' },
    ],
  },
  {
    type: 'group',
    name: tStatic('admin.aiManage'),
    i18nKey: 'admin.aiManage',
    icon: Bot,
    permission: null,
    children: [
      { name: tStatic('admin.knowledgeBase'), i18nKey: 'admin.knowledgeBase', href: '/admin/ai/knowledge', icon: BookOpen, permission: 'ai:knowledge:view' },
      { name: tStatic('admin.memorySystem'), i18nKey: 'admin.memorySystem', href: '/admin/ai/memory', icon: Database, permission: 'ai:knowledge:view' },
      { name: tStatic('admin.chatRecords'), i18nKey: 'admin.chatRecords', href: '/admin/ai/chats', icon: MessageSquare, permission: 'ai:chat:view' },
      { name: tStatic('admin.promptConfig'), i18nKey: 'admin.promptConfig', href: '/admin/ai/prompts', icon: Terminal, permission: 'ai:config:edit' },
      { name: tStatic('admin.modelConfig'), i18nKey: 'admin.modelConfig', href: '/admin/ai/model-config', icon: Sliders, permission: 'ai:config:edit' },
    ],
  },
  {
    type: 'group',
    name: tStatic('admin.leadMarketing'),
    i18nKey: 'admin.leadMarketing',
    icon: Megaphone,
    permission: null,
    children: [
      { name: tStatic('admin.leadManage'), i18nKey: 'admin.leadManage', href: '/admin/leads', icon: Users, permission: 'lead:view' },
      { name: tStatic('admin.seoConfig'), i18nKey: 'admin.seoConfig', href: '/admin/seo', icon: FileText, permission: 'seo:view' },
    ],
  },
  {
    type: 'group',
    name: tStatic('admin.system'),
    i18nKey: 'admin.system',
    icon: Settings,
    permission: null,
    children: [
      { name: tStatic('admin.accountManage'), i18nKey: 'admin.accountManage', href: '/admin/users', icon: UserCog, permission: 'user:view' },
      { name: tStatic('admin.roleManage'), i18nKey: 'admin.roleManage', href: '/admin/roles', icon: Shield, permission: 'user:view' },
      { name: tStatic('admin.permissionManage'), i18nKey: 'admin.permissionManage', href: '/admin/permissions', icon: KeyRound, permission: 'user:view' },
      { name: tStatic('admin.systemConfig'), i18nKey: 'admin.systemConfig', href: '/admin/settings', icon: Sliders, permission: 'user:view' },
      { name: tStatic('admin.apiDocs'), i18nKey: 'admin.apiDocs', href: '/admin/api-docs', icon: Terminal, permission: 'system:api-docs:view' },
    ],
  },
];

function isActiveLink(href: string, pathname: string): boolean {
  const path = pathname.replace(/\/$/, '');
  if (path === '/admin/content') return href === '/admin/modules';
  return href === '/admin' ? path === href : path === href || path.startsWith(href + '/');
}

const TITLE_KEYS: Array<[string, string]> = [
  ['/admin/ai/knowledge', 'admin.knowledgeBase'],
  ['/admin/ai/memory', 'admin.memorySystem'],
  ['/admin/ai/chats', 'admin.chatRecords'],
  ['/admin/ai/prompts', 'admin.promptConfig'],
  ['/admin/ai/model-config', 'admin.modelConfig'],
  ['/admin/ai', 'admin.aiManage'],
  ['/admin/home', 'admin.homeManage'],
  ['/admin/modules', 'admin.modulesManage'],
  ['/admin/about', 'admin.aboutManage'],
  ['/admin/content', 'admin.content'],
  ['/admin/faqs', 'admin.faqManage'],
  ['/admin/leads', 'admin.leadManage'],
  ['/admin/seo', 'admin.seoConfig'],
  ['/admin/users', 'admin.accountManage'],
  ['/admin/roles', 'admin.roleManage'],
  ['/admin/permissions', 'admin.permissionManage'],
  ['/admin/settings', 'admin.systemConfig'],
  ['/admin/ai-website', 'admin.versionManage'],
  ['/admin/api-docs', 'admin.apiDocs'],
  ['/admin/stats', 'admin.dashboard'],
];

function titleKeyForPath(pathname: string): string {
  let best = '';
  let key = '';
  for (const [path, k] of TITLE_KEYS) {
    if ((pathname === path || pathname.startsWith(path + '/')) && path.length > best.length) {
      best = path;
      key = k;
    }
  }
  return key || 'admin.dashboard';
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, hasPermission, loading, restoreFailed, retrySession } = useAuth();
  const { t } = useI18n();
  const { siteConfig } = useSiteConfig();

  const menuItems = useMemo<NavItem[]>(() => menuTemplate.map(item =>
    item.type === 'group'
      ? {
          ...item,
          name: t(item.i18nKey),
          children: item.children.map(child => ({ ...child, name: t(child.i18nKey) })),
        }
      : { ...item, name: t(item.i18nKey) }
  ), [t]);

  const [expandedGroup, setExpandedGroup] = useState<string | null>(() => {
    for (const item of menuItems) {
      if (item.type === 'group') {
        for (const child of item.children) {
          if (isActiveLink(child.href, pathname)) return item.name;
        }
      }
    }
    const firstGroup = menuItems.find(i => i.type === 'group');
    return firstGroup ? firstGroup.name : null;
  });

  useEffect(() => {
    for (const item of menuItems) {
      if (item.type === 'group') {
        for (const child of item.children) {
          if (isActiveLink(child.href, pathname)) {
            setExpandedGroup(item.name);
            return;
          }
        }
      }
    }
  }, [pathname, menuItems]);

  useEffect(() => {
    document.title = t(titleKeyForPath(pathname));
  }, [pathname, t]);

  const toggleGroup = (groupName: string) => {
    setExpandedGroup(prev => prev === groupName ? null : groupName);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#fafafa]">
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-white">
          <div className="animate-spin rounded-full h-5 w-5 border-[1.5px] border-gray-300 border-t-gray-900"></div>
        </div>
      </div>
    );
  }

  if (!user && restoreFailed) {
    return (
      <div role="alert" className="min-h-screen flex flex-col items-center justify-center gap-3 text-sm">
        <p>{t('libUi.auth.restoreFailed')}</p>
        <button type="button" className="underline" onClick={retrySession}>{t('publicComp.retry')}</button>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="text-center">
          <h1 className="text-lg font-semibold text-gray-900 mb-2">{t('admin.noPermission')}</h1>
          <p className="text-sm text-gray-500 mb-4">{t('admin.noPermissionDesc')}</p>
          <Link href="/" className="text-sm text-gray-900 underline underline-offset-2">{t('admin.backHome')}</Link>
        </div>
      </div>
    );
  }

  if (user.userType !== 'INTERNAL') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="text-center">
          <h1 className="text-lg font-semibold text-gray-900 mb-2">{t('admin.noPermission')}</h1>
          <p className="text-sm text-gray-500 mb-4">{t('admin.noPermissionDesc')}</p>
          <Link href="/" className="text-sm text-gray-900 underline underline-offset-2">{t('admin.backHome')}</Link>
        </div>
      </div>
    );
  }

  const canReadLeads = user.role === 'SUPER_ADMIN' || (user.role === 'SALES' && hasPermission('lead:view'));
  const filteredItems: NavItem[] = menuItems
    .map(item => {
      if (item.type === 'group') {
        return {
          ...item,
          children: item.children.filter(
            child =>
              (child.href !== '/admin/leads' || ['SUPER_ADMIN', 'SALES'].includes(user.role)) &&
              (!child.permission || hasPermission(child.permission) || user.role === 'SUPER_ADMIN') &&
              !(child.i18nKey === 'admin.versionManage' && siteConfig.versionEnabled === false)
          ),
        };
      }
      return item;
    })
    .filter(item => {
      if (item.type === 'group') return item.children.length > 0;
      return !item.permission || hasPermission(item.permission) || user.role === 'SUPER_ADMIN';
    });

  const handleLogout = async () => {
    if (await logout()) router.push('/');
  };

  return (
    <LeadDetailProvider key={user.id} readable={canReadLeads}>
      <div className={cn('fixed inset-0 z-40 lg:hidden', sidebarOpen ? 'block' : 'hidden')}>
        <div className="fixed inset-0 bg-black/30" onClick={() => setSidebarOpen(false)} />
      </div>

      <aside className={cn(
        'fixed top-0 left-0 z-50 h-full w-60 bg-white border-r border-gray-100 transform transition-transform duration-200 lg:translate-x-0',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full'
      )}>
        <div className="flex items-center justify-between h-14 px-5 border-b border-gray-100">
          <Link href="/" className="flex items-center">
            <img src={getImageUrl(siteConfig.logo) || '/logo.png'} alt={siteConfig.siteName || 'logo'} className="h-9 w-auto" />
          </Link>
          <button aria-label={buttonLabel('publicComp.close')} className="lg:hidden -mr-1 p-1 rounded hover:bg-gray-100 transition-colors" onClick={() => setSidebarOpen(false)}>
            <X className="w-4 h-4 text-gray-500" />
          </button>
        </div>

        <nav className="p-3 space-y-0.5 overflow-y-auto h-[calc(100vh-7rem)]">
          {filteredItems.map((item) => {
            if (item.type === 'link') {
              const isActive = isActiveLink(item.href, pathname);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    'flex items-center gap-2.5 px-2.5 py-1.5 text-sm font-medium transition-all duration-150',
                    isActive
                      ? 'text-gray-900 bg-gray-100'
                      : 'text-gray-500 hover:text-gray-800 hover:bg-gray-50'
                  )}
                >
                  <item.icon className="w-4 h-4" strokeWidth={isActive ? 2 : 1.5} />
                  {item.name}
                </Link>
              );
            }
            const isExpanded = expandedGroup === item.name;
            return (
              <div key={item.name}>
                <button
                  onClick={() => toggleGroup(item.name)}
                  className="flex items-center gap-2.5 px-2.5 py-1.5 text-sm font-medium text-gray-500 hover:text-gray-800 hover:bg-gray-50 w-full transition-all duration-150"
                >
                  <item.icon className="w-4 h-4" strokeWidth={1.5} />
                  <span className="flex-1 text-left">{item.name}</span>
                  <ChevronDown className={cn('w-3.5 h-3.5 text-gray-400 transition-transform duration-150', isExpanded && 'rotate-180')} />
                </button>
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key="submenu"
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.15, ease: 'easeInOut' }}
                      className="overflow-hidden"
                    >
                      <div className="ml-3 mt-0.5 space-y-0.5 pb-0.5 border-l border-gray-100 pl-3">
                        {item.children.map((child) => {
                          const isActive = isActiveLink(child.href, pathname);
                          return (
                            <Link
                              key={child.href}
                              href={child.href}
                              aria-current={isActive ? 'page' : undefined}
                              onClick={() => setSidebarOpen(false)}
                              className={cn(
                                'flex items-center gap-2.5 px-2.5 py-1.5 text-sm font-medium transition-all duration-150',
                                isActive
                                  ? 'text-gray-900'
                                  : 'text-gray-500 hover:text-gray-800'
                              )}
                            >
                              <child.icon className="w-3.5 h-3.5" strokeWidth={isActive ? 2 : 1.5} />
                              {child.name}
                            </Link>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 h-14 bg-[#fafafa] border-b border-gray-100 flex items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <button aria-label={buttonLabel('publicComp.openMenu')} className="lg:hidden -ml-1 p-1.5 rounded hover:bg-gray-100 transition-colors" onClick={() => setSidebarOpen(true)}>
              <Menu className="w-4 h-4 text-gray-500" />
            </button>
            <div className="hidden lg:flex items-center">
              <span className="text-xs text-gray-300 select-none">/</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <LanguageSwitcher />
            {canReadLeads && <NotificationBell />}
            <div className="relative group">
              <button className="p-1 rounded-md hover:bg-gray-100 transition-colors">
                <Avatar username={user.realName || user.username || t('common.guest')} avatar={user.avatar} size={28} />
              </button>
              <div className="absolute right-0 top-full mt-1.5 w-48 bg-white border border-gray-100 rounded-lg shadow-sm opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150 z-50">
                <div className="px-3.5 py-2.5 border-b border-gray-50">
                  <p className="text-sm font-medium text-gray-900 truncate">{user.realName || user.username || t('common.guest')}</p>
                  <p className="text-xs text-gray-400 truncate mt-0.5">{user.email || user.phone || ''}</p>
                </div>
                <div className="p-1">
                  <Link href="/admin" className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded transition-colors">
                    <LayoutDashboard className="w-3.5 h-3.5" />
                    {t('admin.dashboard')}
                  </Link>
                  <button onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-1.5 text-sm text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded transition-colors">
                    <LogOut className="w-3.5 h-3.5" />
                    {t('common.logout')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="px-6 pt-5 pb-8">
          {children}
        </main>
      </div>
    </LeadDetailProvider>
  );
}
