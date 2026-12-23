package com.sinounion.service;

import com.sinounion.common.BusinessException;
import com.sinounion.entity.SeoConfig;
import com.sinounion.entity.SeoFaq;
import com.sinounion.mapper.SeoConfigMapper;
import com.sinounion.mapper.SeoFaqMapper;
import com.sinounion.model.SyncProgress;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.BeanUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriUtils;
import java.util.*;

@Service
@RequiredArgsConstructor
public class SeoPublication {
    private final JdbcTemplate jdbc;
    private final SeoSyncService site;
    private final SiteConfigService brand;
    private final SeoConfigMapper configs;
    private final SeoFaqMapper questions;
    private final EditorialVersions versions;

    @Data
    public static class Page {
        private SeoConfig config;
        private List<SeoFaq> faqs = new ArrayList<>();
    }

    private static String key(SeoConfig c) {
        return c.getPageId()==null ? "page:"+c.getPageType() : "item:"+c.getPageId();
    }

    private static String param(String value) {
        return UriUtils.encode(value,"UTF-8");
    }

    public Map<String,SeoConfig> catalog() {
        String base = site.currentBaseUrl();
        Map<String,SeoConfig> pages = new LinkedHashMap<>();
        // The public root exists even on sites without a home navigation module.
        String name = brand.getFullName();
        if (name.isEmpty()) name = brand.getSiteName();
        add(pages,"home",null,base+"/",name.isEmpty() ? "首页" : name,brand.getSiteDescription());
        add(pages,"faq",null,base+"/faqs","常见问题",null);
        add(pages,"ai-facts",null,base+"/api/ai-facts/page","AI Facts",null);
        jdbc.query("SELECT module_key,coalesce(nullif(module_title,''),module_name),module_description "
                + "FROM core_modules WHERE status=1 AND deleted=0 ORDER BY sort_order,id", rs -> {
            String type=rs.getString(1);
            if (!"home".equals(type)) {
                add(pages,type,null,base+("about".equals(type) ? "/about" : "/list/category?moduleKey="+param(type)),
                        rs.getString(2),rs.getString(3));
            }
        });
        jdbc.query("SELECT i.module_key,i.id,i.slug,coalesce(nullif(i.seo_title,''),i.title),"
                + "coalesce(nullif(i.seo_description,''),i.summary) FROM content_items i "
                + "JOIN core_modules m ON m.module_key=i.module_key AND m.status=1 AND m.deleted=0 "
                + "LEFT JOIN content_categories c ON c.id=i.category_id AND c.module_key=i.module_key "
                + "WHERE i.status=1 AND i.deleted=0 AND i.slug IS NOT NULL AND "
                + "(i.category_id IS NULL OR (c.status=1 AND c.deleted=0)) ORDER BY i.id", rs -> {
            String type=rs.getString(1);
            add(pages,type,rs.getLong(2),base+"/list/detail?moduleKey="+param(type)+"&slug="+param(rs.getString(3)),
                    rs.getString(4),rs.getString(5));
        });
        return pages;
    }

    private static void add(Map<String,SeoConfig> pages,String type,Long id,String url,String title,String description) {
        SeoConfig c = new SeoConfig();
        c.setPageType(type); c.setPageId(id); c.setCanonicalUrl(url); c.setTitle(title);
        c.setDescription(description); c.setEnabled(1); c.setGeoOptional(0); c.setRobots("index,follow");
        pages.put(key(c),c);
    }

    public List<SeoConfig> visible(boolean indexedOnly) {
        Map<String,SeoConfig> pages=catalog();
        List<SeoConfig> result=new ArrayList<>();
        for (SeoConfig c : configs.selectList(new LambdaQueryWrapper<SeoConfig>()
                .orderByDesc(SeoConfig::getUpdatedAt,SeoConfig::getId))) {
            SeoConfig page=pages.get(key(c));
            if (page==null || !page.getPageType().equals(c.getPageType())) continue;
            pages.remove(key(c));
            if (!Integer.valueOf(1).equals(c.getEnabled())) continue;
            if (indexedOnly && c.getRobots()!=null && c.getRobots().toLowerCase(Locale.ROOT).contains("noindex")) continue;
            c.setCanonicalUrl(page.getCanonicalUrl());
            result.add(c);
        }
        // Only synthesize a missing homepage. Disabled and noindex rows already consumed the key.
        SeoConfig home=pages.get("page:home");
        if (home!=null && !"/".equals(home.getCanonicalUrl())) result.add(0,home);
        return result;
    }

    private Page read(SeoConfig c) {
        if (c==null) return null;
        Page page=new Page();
        page.setConfig(c);
        LambdaQueryWrapper<SeoFaq> query=new LambdaQueryWrapper<SeoFaq>().eq(SeoFaq::getPageType,c.getPageType());
        if (c.getPageId()==null) query.isNull(SeoFaq::getPageId);
        else query.eq(SeoFaq::getPageId,c.getPageId());
        page.setFaqs(questions.selectList(query.orderByAsc(SeoFaq::getSortOrder,SeoFaq::getId)));
        return page;
    }

    private Map<String,SeoConfig> existing() {
        Map<String,SeoConfig> rows=new HashMap<>();
        for (SeoConfig c : configs.selectList(new LambdaQueryWrapper<SeoConfig>()
                .orderByAsc(SeoConfig::getUpdatedAt,SeoConfig::getId))) rows.put(key(c),c);
        return rows;
    }

    @Transactional
    public void sync(long author,SyncProgress progress) {
        Map<String,SeoConfig> pages=catalog(), existing=existing();
        progress.start(pages.size());
        for (SeoConfig proposed:pages.values()) {
            String target=key(proposed);
            SeoConfig old=existing.get(target);
            progress.advance(proposed.getTitle());
            if (old!=null && Objects.equals(old.getCanonicalUrl(),proposed.getCanonicalUrl())
                    && Objects.equals(old.getPageType(),proposed.getPageType())
                    && Objects.equals(old.getTitle(),proposed.getTitle())
                    && Objects.equals(old.getDescription(),proposed.getDescription())) continue;
            Page before=read(old), next=new Page();
            if (old!=null) {
                // Existing editorial fields survive synchronization. Review all proposed identity changes.
                BeanUtils.copyProperties(old,proposed,"canonicalUrl","pageType","pageId");
                next.setFaqs(before.getFaqs());
                if ("home".equals(proposed.getPageType())) {
                    String title=brand.getFullName();
                    if (!title.isEmpty()) proposed.setTitle(title);
                    proposed.setDescription(brand.getSiteDescription());
                }
            }
            next.setConfig(proposed);
            if (versions.draft("seo",target,before,next,author,true)>0) progress.addSuccess();
        }
    }

    private void validate(Page page) {
        if (page==null || page.config==null) throw new BusinessException(400,"缺少页面");
        SeoConfig c=page.config, expected=catalog().get(key(c));
        // Only normalize the former public URL of this site. Keep all other canonical checks.
        if (expected!=null && "page:ai-facts".equals(key(c))
                && (site.currentBaseUrl()+"/ai-facts").equals(c.getCanonicalUrl()))
            c.setCanonicalUrl(expected.getCanonicalUrl());
        String image=c.getOgImage();
        if (site.currentBaseUrl().isEmpty() || expected==null || !expected.getPageType().equals(c.getPageType())
                || !expected.getCanonicalUrl().equals(c.getCanonicalUrl())
                || c.getTitle()==null || c.getTitle().trim().isEmpty() || c.getTitle().length()>200
                || c.getCanonicalUrl().length()>255 || !Arrays.asList(0,1).contains(c.getEnabled())
                || (image!=null && !image.isEmpty() && !image.matches("https://[^\\s]+|/[^/\\s][^\\s]*"))
                || (c.getRobots()!=null && !c.getRobots().matches("(?i)(no)?index(,\\s*(no)?follow)?"))
                || page.faqs==null || page.faqs.size()>100)
            throw new BusinessException(400,"请检查站点地址、页面状态、规范链接、标题、OG 图片与 Robots");
        for (SeoFaq f:page.faqs)
            if (f==null || f.getQuestion()==null || f.getQuestion().trim().isEmpty() || f.getQuestion().length()>500)
                throw new BusinessException(400,"FAQ 问题不能为空，最长 500 字");
    }

    @Transactional
    public long save(Page page,long author) {
        validate(page);
        String target=key(page.config);
        SeoConfig old=existing().get(target);
        page.config.setId(old==null?null:old.getId());
        return versions.draft("seo",target,read(old),page,author,false);
    }

    @Transactional
    public void publish(long id,long reviewer) {
        Page page=versions.approve("seo",id,reviewer,Page.class);
        SeoConfig c=page.config;
        // Old snapshots may point at an earlier site domain. Keep the current site identity.
        if (c.getRobots()==null || c.getRobots().trim().isEmpty()) c.setRobots("index,follow");
        SeoConfig expected=catalog().get(key(c));
        if (expected!=null && c.getCanonicalUrl()!=null && c.getCanonicalUrl().endsWith(
                expected.getCanonicalUrl().substring(site.currentBaseUrl().length())))
            c.setCanonicalUrl(expected.getCanonicalUrl());
        validate(page);
        SeoConfig old=existing().get(key(c));
        c.setCreatedAt(null); c.setUpdatedAt(null);
        if (old==null) { c.setId(null); configs.insert(c); }
        else {
            c.setId(old.getId());
            jdbc.update("UPDATE seo_configs SET page_type=?,title=?,description=?,keywords=?,canonical_url=?,"
                    + "og_title=?,og_description=?,og_image=?,og_type=?,geo_summary=?,robots=?,enabled=?,geo_optional=? WHERE id=?",
                    c.getPageType(),c.getTitle(),c.getDescription(),c.getKeywords(),c.getCanonicalUrl(),c.getOgTitle(),
                    c.getOgDescription(),c.getOgImage(),c.getOgType(),c.getGeoSummary(),c.getRobots(),c.getEnabled(),c.getGeoOptional(),c.getId());
        }
        jdbc.update("DELETE FROM seo_faqs WHERE page_type=? AND page_id IS NOT DISTINCT FROM ?",c.getPageType(),c.getPageId());
        int order=0;
        for (SeoFaq f:page.faqs) {
            f.setId(null); f.setPageType(c.getPageType()); f.setPageId(c.getPageId()); f.setSortOrder(order++);
            questions.insert(f);
        }
    }
}
