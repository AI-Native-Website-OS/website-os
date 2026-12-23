package com.sinounion.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.entity.SystemConfig;
import com.sinounion.mapper.SystemConfigMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 品牌/站点设置服务：读取 system_configs.site_brand 并合并硬编码中性默认值。
 * 后台修改 site_brand 后运行时生效，SEO/GEO/llms 生成均读取本服务。
 */
@Service
@RequiredArgsConstructor
public class SiteConfigService {

    public static final String SITE_BRAND_KEY = "site_brand";

    private final SystemConfigMapper systemConfigMapper;
    private final ObjectMapper objectMapper;

    /** 硬编码中性默认品牌，DB 未配置或解析失败时兜底。 */
    public static Map<String, Object> defaultConfig() {
        Map<String, Object> defaults = new LinkedHashMap<>();
        defaults.put("siteName", "示例科技");
        defaults.put("siteFullName", "示例科技有限公司");
        defaults.put("siteDescription", "");
        defaults.put("copyright", "示例科技有限公司 版权所有");
        defaults.put("companyName", "示例科技有限公司");
        defaults.put("contactPhone", "010-00000000");
        defaults.put("contactEmail", "");
        defaults.put("icpNumber", "ICP备案号待配置");
        defaults.put("icpUrl", "https://beian.miit.gov.cn/#/Integrated/recordQuery");
        defaults.put("url", "");
        defaults.put("logo", "/logo.png");
        defaults.put("favicon", "/logo-lable.png");
        defaults.put("githubUrl", "");
        defaults.put("giteeUrl", "");
        defaults.put("docsUrl", "");
        defaults.put("pilotUrl", "");
        defaults.put("githubIcon", "github");
        defaults.put("giteeIcon", "gitee");
        defaults.put("docsIcon", "book");
        defaults.put("pilotIcon", "rocket");
        defaults.put("versionEnabled", false);
        return defaults;
    }

    public Map<String, Object> getSiteConfig() {
        Map<String, Object> config = defaultConfig();
        config.putAll(getDbConfig());
        return config;
    }

    /** Limit the anonymous response to public brand fields, including legacy link settings. */
    public Map<String, Object> getPublicConfig() {
        Map<String, Object> config = getSiteConfig();
        Map<String, Object> visible = defaultConfig();
        visible.replaceAll((key, fallback) -> {
            Object value = config.get(key);
            return fallback.getClass().isInstance(value) ? value : fallback;
        });
        visible.replaceAll((key, value) -> value instanceof String ? publicValue((String)value) : value);
        Object links = config.get("openLinks");
        if (links instanceof java.util.List) {
            java.util.List<Map<String, Object>> rows = new java.util.ArrayList<>();
            for (Object row : (java.util.List<?>) links) {
                if (!(row instanceof Map)) continue;
                Map<String, Object> link = new LinkedHashMap<>();
                for (String key : new String[]{"label", "url", "icon", "enabled"}) {
                    Object value = ((Map<?, ?>) row).get(key);
                    if (value instanceof String || value instanceof Boolean) link.put(key, value);
                }
                rows.add(link);
            }
            visible.put("openLinks", rows);
        }
        return visible;
    }

    /** 仅读取 DB 中 site_brand 已配置的键值（不含默认值）；未配置或解析失败返回空。 */
    private Map<String, Object> getDbConfig() {
        try {
            SystemConfig cfg = systemConfigMapper.findByKey(SITE_BRAND_KEY);
            if (cfg != null && StringUtils.hasText(cfg.getConfigValue())) {
                Map<String, Object> parsed = objectMapper.readValue(
                        cfg.getConfigValue(), new TypeReference<Map<String, Object>>() {});
                if (parsed != null) {
                    return parsed;
                }
            }
        } catch (Exception ignored) {
        }
        return new LinkedHashMap<>();
    }

    private String getDbString(String key) {
        Object value = getDbConfig().get(key);
        return value != null && StringUtils.hasText(value.toString()) ? value.toString().trim() : "";
    }

    /** SEO/GEO 面向的站点身份：仅取 DB 已配置值，未配置返回空，不注入占位文案。 */
    private static String publicValue(String value) {
        String text = value.trim();
        if ("示例科技".equals(text) || "示例科技有限公司".equals(text)
                || "示例科技有限公司 版权所有".equals(text) || "ICP备案号待配置".equals(text)
                || "010-00000000".equals(text) || "demo@example.com".equalsIgnoreCase(text)) return "";
        return text;
    }

    public String getSiteName() {
        return publicValue(getDbString("siteName"));
    }

    public String getFullName() {
        return publicValue(getDbString("siteFullName"));
    }

    public String getSiteDescription() {
        return getDbString("siteDescription");
    }

    public String getSiteUrl() {
        return getDbString("url");
    }

    /** 以下 getter 供管理后台/UI 使用，保留中性默认值。 */
    public String getCopyright() {
        return getString("copyright", "");
    }

    public String getCompanyName() {
        return getString("companyName", "");
    }

    /** Only use explicitly public contact fields, never account or lead data. */
    public Map<String,String> publicContacts() {
        Map<String,String> contacts = new LinkedHashMap<>();
        String phone = publicValue(getDbString("contactPhone"));
        String email = publicValue(getDbString("contactEmail"));
        SystemConfig footer = systemConfigMapper.findByKey("home_footer");
        if (footer != null && footer.getConfigValue() != null) {
            try {
                for (com.fasterxml.jackson.databind.JsonNode row : objectMapper.readTree(footer.getConfigValue()).path("extra")) {
                    String label = row.path("label").asText("").trim();
                    String value = publicValue(row.path("value").asText(""));
                    if (phone.isEmpty() && label.matches("电话|联系电话|服务热线|客服热线|咨询热线")) phone = value;
                    if (email.isEmpty() && label.matches("邮箱|联系邮箱|电子邮箱|电子邮件")) email = value;
                }
            } catch (java.io.IOException ignored) { /* malformed optional footer */ }
        }
        if (phone.matches("[+0-9()（） -]{5,40}")) contacts.put("电话", phone);
        if (email.matches("[^\\s@<>]+@[^\\s@<>]+\\.[^\\s@<>]+")) contacts.put("邮箱", email);
        return contacts;
    }

    private String getString(String key, String fallback) {
        Object value = getSiteConfig().get(key);
        return value != null && StringUtils.hasText(value.toString()) ? value.toString() : fallback;
    }
}
