package com.sinounion.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.entity.ContentItem;
import com.sinounion.entity.SeoConfig;
import com.sinounion.entity.SystemConfig;
import com.sinounion.mapper.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PublicSeoTest {
    private final SystemConfigMapper settings = mock(SystemConfigMapper.class);
    private final SiteConfigService site = new SiteConfigService(settings, new ObjectMapper());
    private final SeoSyncService base = new SeoSyncService(settings, site);
    private final SeoConfigMapper configs = mock(SeoConfigMapper.class);
    private final SeoFaqMapper questions = mock(SeoFaqMapper.class);
    private final SeoPublication publication = new SeoPublication(mock(JdbcTemplate.class), base, site, configs, questions, null);

    PublicSeoTest() {
        config("site_brand", "{\"siteName\":\"测试品牌\",\"url\":\"https://site.test/\",\"contactPhone\":\"010-00000000\"}");
    }

    private void config(String key, String value) {
        SystemConfig row = new SystemConfig();
        row.setConfigValue(value);
        when(settings.findByKey(key)).thenReturn(row);
    }

    @Test void rootDoesNotRequireNavigationAndCannotOverrideEditorialExclusions() {
        List<SeoConfig> pages = publication.visible(true);
        assertEquals(1, pages.size());
        SeoConfig home = pages.get(0);
        assertEquals("https://site.test/", home.getCanonicalUrl());
        assertEquals("测试品牌", home.getTitle());
        when(configs.selectList(any())).thenReturn(Collections.singletonList(home));
        assertEquals(1, publication.visible(true).size());
        home.setRobots("NOINDEX,follow");
        assertTrue(publication.visible(true).isEmpty());
        assertEquals(1, publication.visible(false).size());
        home.setEnabled(0);
        assertTrue(publication.visible(false).isEmpty());
    }

    @Test void mapAndDocumentsUsePublicContactsAndStableContent() {
        config("home_footer", "{\"extra\":[{\"label\":\"电话\",\"value\":\"400-111-2222\"},"
                + "{\"label\":\"邮箱\",\"value\":\"team@site.test\"}]}");
        SeoConfig home = publication.catalog().get("page:home");
        home.setDescription("## 内容\n**简介**");
        home.setGeoSummary("摘要");
        home.setKeywords("关键词");
        when(configs.selectList(any())).thenReturn(Collections.singletonList(home));
        GeoSyncService generator = new GeoSyncService(publication, mock(CoreModuleMapper.class), questions, settings, base, site);
        GeoSyncService.GeoFilesContent files = generator.generate();
        assertTrue(files.sitemapXml.contains("<loc>https://site.test/</loc>"));
        assertEquals(files.sitemapXml, generator.generate().sitemapXml);
        assertTrue(files.robotsTxt.contains("Sitemap: https://site.test/sitemap.xml"));
        assertTrue(files.llmsTxt.contains("400-111-2222"));
        assertTrue(files.llmsTxt.contains("team@site.test"));
        assertFalse(files.llmsTxt.contains("010-00000000"));
        assertFalse(files.llmsTxt.contains("内容 简介"));
        assertTrue(files.llmsFullTxt.contains("内容 简介"));
        assertTrue(files.llmsFullTxt.contains("关键词"));
        assertEquals("", site.getPublicConfig().get("companyName"));
    }

    @Test void htmlIsPerPageAndEscapedWithoutCountingViews(@TempDir Path dist) throws Exception {
        String template = "<html><head><title>旧标题</title><meta name=\"robots\" content=\"index\"/>"
                + "<meta name=\"googlebot\" content=\"index\"/></head><body><main>"
                + "<noscript id=\"public-copy\"></noscript><script>start()</script></main></body></html>";
        Files.createDirectories(dist.resolve("list/detail"));
        Files.write(dist.resolve("list/detail/index.html"), template.getBytes(StandardCharsets.UTF_8));
        Files.write(dist.resolve("index.html"), template.getBytes(StandardCharsets.UTF_8));
        SeoPublication visible = mock(SeoPublication.class);
        ContentItemService items = mock(ContentItemService.class);
        PublicPageRenderer renderer = new PublicPageRenderer(visible, base, site, items, new ObjectMapper());
        ReflectionTestUtils.setField(renderer, "dist", dist.toString());
        SeoConfig page = new SeoConfig();
        page.setTitle("产品 \"A\" & B");
        page.setPageType("products");
        page.setPageId(42L);
        page.setCanonicalUrl("https://site.test/list/detail?moduleKey=products&slug=demo");
        page.setRobots("noindex,follow");
        page.setOgTitle("自定义卡片");
        page.setDescription("页面摘要");
        page.setGeoSummary("已发布 GEO 概述");
        ContentItem item = new ContentItem();
        item.setStatus(1);
        item.setSlug("demo");
        item.setModuleKey("products");
        item.setCoverImage("/uploads/image/demo.png");
        item.setExtraData("{\"sections\":[{\"sectionType\":\"rich_text\",\"data\":{\"content\":\"正文&lt;/noscript&gt;&lt;script&gt;bad()\"}}]}");
        when(items.getById(42L)).thenReturn(item);
        SeoConfig home = publication.catalog().get("page:home");
        when(visible.visible(false)).thenReturn(Arrays.asList(home, page));
        String html = renderer.render("/list/detail/", "products", "demo");
        assertTrue(html.contains("产品 &quot;A&quot; &amp; B"));
        assertFalse(html.contains("旧标题"));
        assertFalse(html.contains("googlebot"));
        assertTrue(html.contains("noindex,follow"));
        assertTrue(html.contains("moduleKey=products&amp;slug=demo"));
        assertTrue(html.contains("自定义卡片"));
        assertTrue(html.contains("https://site.test/api/uploads/image/demo.png"));
        assertTrue(html.contains("已发布 GEO 概述"));
        assertTrue(html.contains("正文&lt;/noscript&gt;"));
        assertFalse(html.contains("<script>bad"));
        assertTrue(html.contains("<script>start()"));
        assertFalse(renderer.render("/list/detail", "products", "other").contains("正文"));
        assertTrue(renderer.render("/", null, null).contains("测试品牌"));
        com.sinounion.controller.SeoController controller =
                new com.sinounion.controller.SeoController(visible, null, renderer);
        org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup(controller).build()
                .perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/seo/html/")
                        .contextPath("/api"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .string(org.hamcrest.Matchers.containsString("测试品牌")));
        assertNull(renderer.render("/../admin", null, null));
        item.setStatus(0);
        assertFalse(renderer.render("/list/detail", "products", "demo").contains("正文"));
        verify(items, never()).incrementView(anyLong());
    }
}
