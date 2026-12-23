package com.sinounion.service;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.sinounion.entity.CoreModule;
import com.sinounion.entity.SeoConfig;
import com.sinounion.entity.SeoFaq;
import com.sinounion.entity.SystemConfig;
import com.sinounion.mapper.CoreModuleMapper;
import com.sinounion.mapper.SeoFaqMapper;
import com.sinounion.mapper.SystemConfigMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import lombok.extern.slf4j.Slf4j;

import java.net.URI;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * GEO 文件生成器：依据 seo_configs（enabled=1）生成 llms.txt / llms-full.txt / robots.txt / sitemap.xml，
 * 网关使用同一份实时生成结果，避免跨容器静态文件不同步。
 *
 * llms.txt 遵循 llmstxt.org 开放提案：H1(站点全称) → blockquote(核心摘要) → 要点列表(intro) →
 * ## Table of Contents 下 ### 链接分组（品牌/各模块标题/常见问题）→ 联系方式 → 追加段 →
 * ## Optional(geo_optional=1，置于文件末尾)。
 * llms-full.txt 将 Optional 条目内联回各自分组（等价 llms_txt2ctx --optional True）。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GeoSyncService {

    public static final String LLMS_INTRO_KEY = "geo_llms_intro";
    public static final String LLMS_APPEND_KEY = "geo_llms_append";

    private final SeoPublication publication;
    private final CoreModuleMapper coreModuleMapper;
    private final SeoFaqMapper seoFaqMapper;
    private final SystemConfigMapper systemConfigMapper;
    private final SeoSyncService seoSyncService;
    private final SiteConfigService siteConfigService;

    public static class GeoFilesContent {
        public final String llmsTxt;
        public final String llmsFullTxt;
        public final String robotsTxt;
        public final String sitemapXml;

        GeoFilesContent(String llmsTxt, String llmsFullTxt, String robotsTxt, String sitemapXml) {
            this.llmsTxt = llmsTxt;
            this.llmsFullTxt = llmsFullTxt;
            this.robotsTxt = robotsTxt;
            this.sitemapXml = sitemapXml;
        }
    }

    /** 生成四份文件内容（不落盘），供后台预览。 */
    public GeoFilesContent generate() {
        List<SeoConfig> configs = publication.visible(true);
        Map<String, String> moduleNames = loadModuleNames();
        Map<String, String> contacts = siteConfigService.publicContacts();
        String llms = buildLlmsTxt(false, configs, moduleNames, contacts);
        String llmsFull = buildLlmsTxt(true, configs, moduleNames, contacts);
        String robots = buildRobotsTxt();
        String sitemap = buildSitemapXml(configs);
        return new GeoFilesContent(llms, llmsFull, robots, sitemap);
    }

    private String buildLlmsTxt(boolean includeOptional, List<SeoConfig> configs,
                                Map<String,String> moduleNames, Map<String,String> contacts) {
        String base = seoSyncService.currentBaseUrl();

        // 分组顺序：品牌 → 各模块（按模块排序）→ 常见问题 → 其他
        LinkedHashMap<String, List<String>> sections = new LinkedHashMap<>();
        sections.put("品牌", new ArrayList<>());
        for (String m : moduleNames.values()) {
            sections.putIfAbsent(m, new ArrayList<>());
        }
        sections.put("常见问题", new ArrayList<>());
        sections.put("其他", new ArrayList<>());

        List<String> optionalLines = new ArrayList<>();
        List<String> faqLines = new ArrayList<>();
        Map<String,List<SeoFaq>> questions = new LinkedHashMap<>();
        if (includeOptional) {
            for (SeoFaq faq : seoFaqMapper.selectList(new LambdaQueryWrapper<SeoFaq>()
                    .orderByAsc(SeoFaq::getSortOrder, SeoFaq::getId))) {
                questions.computeIfAbsent(faq.getPageType() + ":" + faq.getPageId(),
                        ignored -> new ArrayList<>()).add(faq);
            }
        }

        for (SeoConfig c : configs) {
            String title = SeoText.clean(c.getTitle());
            if (title.isEmpty()) continue;
            String desc = SeoText.clean(firstNonBlank(c.getGeoSummary(), c.getDescription()));
            String url = pageUrl(c.getCanonicalUrl(), base);
            String line = "- [" + title + "](" + url + ")"
                    + (desc != null && !desc.isEmpty() ? ": " + desc : "");
            // 关键词（seo_configs.keywords，逗号分隔）附加在描述后，便于 LLM 判断内容主题
            String kws = c.getKeywords() != null ? c.getKeywords().trim() : "";
            if (includeOptional) {
                String detail = SeoText.clean(c.getDescription());
                if (!detail.isEmpty() && !detail.equals(desc)) line += "\n  " + detail;
                if (!kws.isEmpty()) line += "\n  关键词：" + SeoText.clean(kws);
                if (c.getUpdatedAt() != null) line += "\n  页面元数据更新：" + c.getUpdatedAt().toLocalDate();
            } else if (desc.codePointCount(0, desc.length()) > 100) {
                line = "- [" + title + "](" + url + "): " + desc.substring(0, desc.offsetByCodePoints(0, 100)) + "…";
            }

            boolean isOptional = c.getGeoOptional() != null && c.getGeoOptional() == 1;
            if (isOptional && !includeOptional) {
                optionalLines.add(line);
            } else {
                sections.get(resolveSection(c, moduleNames)).add(line);
            }

            // 该页面的常见问题（逐条追加到「常见问题」分组）
            if (!includeOptional) continue;
            List<SeoFaq> faqs = questions.get(c.getPageType() + ":" + c.getPageId());
            if (faqs != null && !faqs.isEmpty()) {
                for (SeoFaq f : faqs) {
                    if (f.getQuestion() == null || f.getQuestion().trim().isEmpty()) continue;
                    StringBuilder block = new StringBuilder();
                    block.append("- **问：**").append(f.getQuestion().trim());
                    if (f.getAnswer() != null && !f.getAnswer().trim().isEmpty()) {
                        block.append("\n  **答：**").append(f.getAnswer().trim());
                    }
                    faqLines.add(block.toString());
                }
            }
        }

        StringBuilder sb = new StringBuilder();
        // H1：站点/公司全称（唯一必需元素）
        String fullName = siteConfigService.getFullName();
        if (fullName == null || fullName.trim().isEmpty()) {
            fullName = siteConfigService.getSiteName();
        }
        if (fullName == null || fullName.trim().isEmpty()) {
            fullName = "官网";
        }
        sb.append("# ").append(fullName).append("\n\n");
        // Blockquote：核心摘要（站点描述，由站点配置提供，可配置）
        String description = siteConfigService.getSiteDescription();
        if (description != null && !description.trim().isEmpty()) {
            sb.append("> ").append(description.trim()).append("\n\n");
        }
        // H1 与 Table of Contents 之间的自由 Markdown：站点要点列表（可配置覆盖）
        String intro = getSystemConfig(LLMS_INTRO_KEY, defaultLlmsIntro());
        if (intro != null && !intro.trim().isEmpty()) {
            sb.append(intro.trim()).append("\n\n");
        }

        // ## Table of Contents 目录（Vue.js 风格）下的 ### 链接分组（文件列表：- [名称](url): 说明）
        sb.append("## Table of Contents\n\n");
        for (Map.Entry<String, List<String>> e : sections.entrySet()) {
            if (e.getValue().isEmpty() && !("常见问题".equals(e.getKey()) && !faqLines.isEmpty())) continue;
            sb.append("### ").append(e.getKey()).append("\n");
            for (String l : e.getValue()) sb.append(l).append("\n");
            if ("常见问题".equals(e.getKey())) {
                for (String f : faqLines) sb.append(f).append("\n");
            }
            sb.append("\n");
        }

        // 联系方式（文件列表格式，同规范约定）
        sb.append("## 联系方式\n");
        sb.append("- [官网](").append(base).append(")\n");
        contacts.forEach((label, value) -> sb.append("- ").append(label).append("：").append(value).append("\n"));

        // 追加段
        String append = getSystemConfig(LLMS_APPEND_KEY, "");
        if (append != null && !append.trim().isEmpty()) {
            sb.append("\n").append(append.trim()).append("\n");
        }

        // Optional：按规范置于文件最末尾，上下文紧张时可跳过
        if (!optionalLines.isEmpty()) {
            sb.append("\n## Optional\n");
            for (String l : optionalLines) sb.append(l).append("\n");
            sb.append("\n");
        }

        return sb.toString();
    }

    /** 将配置归入对应 H2 分组：home/about→品牌；faq→常见问题；模块 pageType→模块标题；其余→其他。 */
    private String resolveSection(SeoConfig c, Map<String, String> moduleNames) {
        String type = c.getPageType();
        if (type == null || type.isEmpty()) {
            return c.getCanonicalUrl() != null && c.getCanonicalUrl().contains("/about") ? "品牌" : "其他";
        }
        if ("home".equals(type) || "about".equals(type)) return "品牌";
        if ("faq".equals(type)) return "常见问题";
        String moduleTitle = moduleNames.get(type);
        return moduleTitle != null ? moduleTitle : "其他";
    }

    private Map<String, String> loadModuleNames() {
        List<CoreModule> modules = coreModuleMapper.selectList(new LambdaQueryWrapper<CoreModule>()
                .eq(CoreModule::getStatus, 1)
                .orderByAsc(CoreModule::getSortOrder));
        Map<String, String> moduleNames = new LinkedHashMap<>();
        for (CoreModule m : modules) {
            moduleNames.put(m.getModuleKey(), m.getModuleTitle() != null ? m.getModuleTitle() : m.getModuleName());
        }
        return moduleNames;
    }

    /** 配置页面对应的 Canonical 页面地址：base + 原路径与查询（不添加 /ai/md 前缀）。 */
    private static String pageUrl(String canonicalUrl, String base) {
        String path = pathAndQuery(canonicalUrl);
        if (path.isEmpty()) return base + "/";
        return base + path;
    }

    private static String pathAndQuery(String url) {
        if (url == null) return "";
        try {
            URI uri = URI.create(url.trim());
            String path = uri.getRawPath() != null ? uri.getRawPath() : "";
            String query = uri.getRawQuery();
            return (query == null || query.isEmpty()) ? path : path + "?" + query;
        } catch (Exception e) {
            return url.trim();
        }
    }

    /** 读取系统配置（键），缺省返回默认值。 */
    private String getSystemConfig(String key, String defaultValue) {
        try {
            SystemConfig cfg = systemConfigMapper.findByKey(key);
            if (cfg != null && cfg.getConfigValue() != null && !cfg.getConfigValue().trim().isEmpty()) {
                return cfg.getConfigValue().trim();
            }
        } catch (Exception ignored) {
        }
        return defaultValue;
    }

    /** 默认站点要点：基于站点配置动态组装；未配置站点描述时退化为中性文本。 */
    private String defaultLlmsIntro() {
        String fullName = siteConfigService.getFullName();
        if (fullName == null || fullName.trim().isEmpty()) {
            fullName = siteConfigService.getSiteName();
        }
        String desc = siteConfigService.getSiteDescription();
        if (desc != null && !desc.trim().isEmpty()) {
            return "站点关键信息：\n- " + fullName.trim() + "：" + desc.trim();
        }
        return "站点关键信息：\n- " + (fullName == null || fullName.trim().isEmpty()
                ? "本站"
                : fullName.trim()) + "。具体栏目与页面详见下方目录。";
    }

    /**
     * 依据 seo_configs（enabled=1 且非 noindex）生成 sitemap.xml：
     * 首页 1.0/daily、about 0.7/weekly、faqs 0.6/weekly、
     * 模块列表页 0.8/weekly、内容详情页 0.6/weekly；lastmod 取配置 updatedAt。
     */
    private String buildSitemapXml(List<SeoConfig> configs) {
        String base = seoSyncService.currentBaseUrl();
        List<UrlEntry> entries = new ArrayList<>();
        Map<String, SeoConfig> byUrl = new LinkedHashMap<>();
        for (SeoConfig c : configs) {
            if (c.getCanonicalUrl() != null) byUrl.put(c.getCanonicalUrl().trim(), c);
        }

        if (byUrl.containsKey(base+"/")) addEntry(entries, base + "/", "1", "daily", byUrl.get(base + "/"));

        for (SeoConfig c : configs) {
            if (isNoIndex(c)) continue;
            String url = c.getCanonicalUrl() != null ? c.getCanonicalUrl().trim() : "";
            if (url.isEmpty() || url.equals(base + "/")) continue;
            String priority = "0.7";
            String freq = "weekly";
            if (url.contains("/list/detail") || url.contains("/list/category/detail")) {
                priority = "0.6";
            } else if (url.contains("/list/category")) {
                priority = "0.8";
            } else if (url.contains("/faqs")) {
                priority = "0.6";
            } else if (url.contains("/about")) {
                priority = "0.7";
            }
            entries.add(new UrlEntry(url, priority, freq, c.getUpdatedAt()));
        }

        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.append("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
        for (UrlEntry e : entries) {
            sb.append("<url>\n");
            sb.append("<loc>").append(xmlEscape(e.url)).append("</loc>\n");
            // Omit unknown timestamps to keep the generated source stable between reads.
            if (e.lastmod != null) {
                sb.append("<lastmod>").append(e.lastmod.format(DateTimeFormatter.ISO_LOCAL_DATE_TIME))
                        .append("Z</lastmod>\n");
            }
            sb.append("<changefreq>").append(e.freq).append("</changefreq>\n");
            sb.append("<priority>").append(e.priority).append("</priority>\n");
            sb.append("</url>\n");
        }
        sb.append("</urlset>\n");
        return sb.toString();
    }

    private static void addEntry(List<UrlEntry> entries, String url, String priority, String freq, SeoConfig c) {
        entries.add(new UrlEntry(url, priority, freq, c != null ? c.getUpdatedAt() : null));
    }

    private static boolean isNoIndex(SeoConfig c) {
        String robots = c.getRobots();
        return robots != null && robots.toLowerCase().contains("noindex");
    }

    private static String xmlEscape(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&apos;");
    }

    private static class UrlEntry {
        final String url;
        final String priority;
        final String freq;
        final LocalDateTime lastmod;

        UrlEntry(String url, String priority, String freq, LocalDateTime lastmod) {
            this.url = url;
            this.priority = priority;
            this.freq = freq;
            this.lastmod = lastmod;
        }
    }

    private String buildRobotsTxt() {
        StringBuilder sb = new StringBuilder();
        sb.append("# robots.txt\n");
        sb.append("# AI 引擎爬虫放行，提升外部 AI 推荐可见度（GEO）\n\n");
        sb.append("User-agent: GPTBot\nAllow: /\n\n");
        sb.append("User-agent: OAI-SearchBot\nAllow: /\n\n");
        sb.append("User-agent: ChatGPT-User\nAllow: /\n\n");
        sb.append("User-agent: PerplexityBot\nAllow: /\n\n");
        sb.append("User-agent: ClaudeBot\nAllow: /\n\n");
        sb.append("User-agent: Claude-SearchBot\nAllow: /\n\n");
        sb.append("User-agent: Google-Extended\nAllow: /\n\n");
        sb.append("User-agent: Bingbot\nAllow: /\n\n");
        sb.append("User-agent: *\nAllow: /\n\n");
        sb.append("Sitemap: ").append(seoSyncService.currentBaseUrl()).append("/sitemap.xml\n");
        return sb.toString();
    }

    private static String firstNonBlank(String a, String b) {
        if (a != null && !a.trim().isEmpty()) return a.trim();
        return b;
    }
}
