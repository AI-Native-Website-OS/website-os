package com.sinounion.service;

import com.sinounion.mapper.SystemConfigMapper;
import com.sinounion.entity.SystemConfig;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.net.URI;

@Service
@RequiredArgsConstructor
public class SeoSyncService {
    private final SystemConfigMapper systemConfigMapper;
    private final SiteConfigService siteConfigService;

    public String currentBaseUrl() {
        String base = normalizeBase(siteConfigService.getSiteUrl());
        if (base != null) return base;
        SystemConfig legacy = systemConfigMapper.findByKey("seo_site_url");
        base = normalizeBase(legacy == null ? null : legacy.getConfigValue());
        return base == null ? "" : base;
    }

    static String normalizeBase(String raw) {
        if (raw == null) return null;
        try {
            URI url = URI.create(raw.trim());
            if (url.getHost() == null || url.getUserInfo() != null || url.getQuery() != null
                    || url.getFragment() != null || !url.getPath().matches("/*")
                    || !("https".equals(url.getScheme()) || "http".equals(url.getScheme()))) return null;
            return url.getScheme() + "://" + url.getRawAuthority();
        } catch (IllegalArgumentException badUrl) { return null; }
    }
}
