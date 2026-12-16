'use client';

import { usePathname } from 'next/navigation';
import { routeMetadata } from '@/lib/page-meta';
import { useI18n } from '@/i18n/I18nProvider';
import { zh, en } from '@/i18n/parts/pageTitles';
import { useEffect, useRef } from 'react';
import { useSiteConfig } from '@/hooks/useSiteConfig';
import { toSiteIdentity } from '@/lib/seo';

/**
 * 全局标签页标题后缀：运行时从站点配置读取「站点名称」，
 * 将 document.title 统一补齐为「页面名 - 站点名」。
 * 后台页面（未使用 SeoHead）也生效；站点名为占位名或未配置时保持原样。
 */
export default function SiteTitle() {
  const route = usePathname()?.replace(/\/$/, '') || '/';
  const { locale } = useI18n();
  useEffect(() => {
    if (locale !== 'en') return;
    const base = routeMetadata(route);
    const localized = routeMetadata(route, locale);
    if (!base || !localized) return;
    // Only replace the static default, keeping site-specific SEO and content titles intact.
    if (document.title === base.title) document.title = localized.title;
    if (document.title === base.title + ' - ' + zh.website) document.title = localized.title + ' - ' + en.website;
    const description = document.querySelector<HTMLMetaElement>('meta[name=description]');
    if (description && localized.description && description.content === base.description) {
      description.content = localized.description;
    }
  }, [route, locale]);
  const { siteConfig } = useSiteConfig();
  const prevNameRef = useRef('');

  useEffect(() => {
    const name = toSiteIdentity(siteConfig).name;
    if (!name) return;

    const suffix = ` - ${name}`;
    const apply = () => {
      let base = document.title;
      const prev = prevNameRef.current;
      if (prev && prev !== name && base.endsWith(` - ${prev}`)) {
        base = base.slice(0, -(` - ${prev}`).length);
      }
      if (!base || base.includes(name) || base.endsWith(suffix)) {
        prevNameRef.current = name;
        return;
      }
      document.title = `${base}${suffix}`;
      prevNameRef.current = name;
    };

    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    return () => observer.disconnect();
  }, [siteConfig]);

  return null;
}