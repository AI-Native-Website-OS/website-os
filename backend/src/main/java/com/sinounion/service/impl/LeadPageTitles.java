package com.sinounion.service.impl;

import com.sinounion.entity.Lead;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.util.UriComponents;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Resolve display names for authorized leads and analytics rows without rewriting paths. */
@Component
@RequiredArgsConstructor
class LeadPageTitles {
    private final JdbcTemplate db;
    private static final int BATCH = 500;

    void populate(List<Lead> leads) {
        Map<String, String> titles = resolve(leads.stream().map(Lead::getSourcePage).collect(Collectors.toSet()));
        leads.forEach(lead -> lead.setSourcePageTitle(titles.get(lead.getSourcePage())));
    }

    Map<String, String> resolve(Collection<String> sources) {
        Map<String, String> titles = new LinkedHashMap<>();
        List<String[]> lookups = new ArrayList<>();
        for (String source : sources) {
            if (!StringUtils.hasText(source) || titles.containsKey(source)) continue;
            titles.put(source, parse(source, lookups));
        }
        for (int i = 0; i < lookups.size(); i += BATCH) {
            lookup(lookups.subList(i, Math.min(i + BATCH, lookups.size())), titles);
        }
        return titles;
    }

    private String parse(String source, List<String[]> lookups) {
        String value = source.trim();
        if ("detail".equalsIgnoreCase(value)) return "详情页";
        // Older submissions stored the title itself, including slashes and trailing numbers.
        if (!value.startsWith("/") && !value.startsWith("https://") && !value.startsWith("http://")) return source;
        String fallback = "未知页面";
        try {
            UriComponents uri = UriComponentsBuilder.fromUriString(value).build();
            String path = String.join("/", uri.getPathSegments());
            switch (path) {
                case "": return "首页";
                case "about": return "关于我们";
                case "faqs": return "常见问题";
                case "version": return "版本介绍";
                case "login": return "登录";
                case "register": return "注册";
                case "user-center": return "用户中心";
                case "api/ai-facts/page":
                case "ai-facts": return "AI Facts";
                case "detail":
                case "list/detail":
                case "list/category/detail":
                    fallback = "详情页";
                    break;
                case "list/category":
                case "list":
                    fallback = "列表页";
                    break;
                default: return fallback;
            }
            MultiValueMap<String, String> query = uri.getQueryParams();
            String module = parameter(query, "moduleKey");
            if (module == null) return fallback;
            if (path.endsWith("detail")) {
                String slug = parameter(query, "slug");
                if (slug != null) lookups.add(new String[]{source, module, slug, null, null});
            } else {
                String category = parameter(query, "categorySlug");
                String id = category == null ? parameter(query, "categoryId") : null;
                lookups.add(new String[]{source, module, null, category, id});
            }
        } catch (IllegalArgumentException ignored) {
            // Malformed historical URLs must not prevent listing or exporting other leads.
        }
        return fallback;
    }

    private static String parameter(MultiValueMap<String, String> query, String name) {
        String raw = query.getFirst(name);
        if (!StringUtils.hasText(raw)) return null;
        String decoded = UriUtils.decode(raw, StandardCharsets.UTF_8);
        return decoded.indexOf('\0') < 0 ? decoded : null;
    }

    private void lookup(List<String[]> rows, Map<String, String> titles) {
        // Bind every value. Match module and slug together, even for nested detail URLs.
        String values = String.join(",", Collections.nCopies(rows.size(), "(?,?,?,?,?)"));
        String sql = "SELECT p.source, CASE WHEN p.slug IS NOT NULL THEN i.title " +
                "ELSE COALESCE(c.name, NULLIF(TRIM(m.module_title),''), m.module_name) END AS title " +
                "FROM (VALUES " + values + ") AS p(source, module_key, slug, category_slug, category_id) " +
                "JOIN core_modules m ON m.module_key=p.module_key AND m.status=1 AND m.deleted=0 " +
                "LEFT JOIN content_items i ON i.module_key=m.module_key AND i.slug=p.slug AND i.status=1 AND i.deleted=0 " +
                "LEFT JOIN content_categories c ON c.module_key=m.module_key AND c.status=1 AND c.deleted=0 " +
                "AND (c.slug=p.category_slug OR c.id::text=p.category_id " +
                "OR (COALESCE(c.slug,'')='' AND c.id::text=p.category_slug))";
        db.query(sql, ps -> {
            int index = 1;
            for (String[] row : rows) {
                for (String value : row) ps.setString(index++, value);
            }
        }, rs -> {
            String title = rs.getString("title");
            if (StringUtils.hasText(title)) titles.put(rs.getString("source"), title);
        });
    }
}
