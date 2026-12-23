package com.sinounion.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.entity.ContentItem;
import com.sinounion.entity.SeoConfig;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;
import org.springframework.web.util.UriUtils;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;

import static com.sinounion.service.SeoText.clean;
import static com.sinounion.service.SeoText.first;

/** Add public, request-specific metadata to the exported Next.js shell, without executing CMS HTML. */
@Service
@RequiredArgsConstructor
public class PublicPageRenderer {
    private final SeoPublication publication;
    private final SeoSyncService site;
    private final SiteConfigService brand;
    private final ContentItemService content;
    private final ObjectMapper mapper;

    @Value("${app.frontend-dist-dir:../frontend/dist}")
    private String dist;

    public String render(String path, String module, String slug) throws IOException {
        String route = path.replaceFirst("/$", "");
        if (!route.matches("|/about|/faqs|/list/category|/list/detail|/list/category/detail")) return null;
        String shell = new String(Files.readAllBytes(Paths.get(dist, route.replaceFirst("^/", ""),
                "index.html")), StandardCharsets.UTF_8);
        String base = site.currentBaseUrl();
        if (base.isEmpty()) return shell;
        String url = base + (route.isEmpty() ? "/" : route);
        if (route.startsWith("/list/")) {
            if (module == null || module.isEmpty()) return shell;
            if (route.endsWith("/detail")) {
                if (slug == null || slug.isEmpty()) return shell;
                url = base + "/list/detail?moduleKey=" + UriUtils.encode(module, "UTF-8") + "&slug=" + UriUtils.encode(slug, "UTF-8");
            } else url += "?moduleKey=" + UriUtils.encode(module, "UTF-8");
        }
        List<SeoConfig> pages = publication.visible(false);
        for (SeoConfig page : pages) {
            if (!url.equals(page.getCanonicalUrl())) continue;
            ContentItem item = null;
            if (page.getPageId() != null) {
                item = content.getById(page.getPageId());
                if (item == null || !Integer.valueOf(1).equals(item.getStatus()) ||
                        !item.getModuleKey().equals(module) || !slug.equals(item.getSlug())) return shell;
            }
            return decorate(shell, page, item, base, pages);
        }
        // Never index a generic loading shell as a published page.
        return insert(shell, "<meta data-public-seo name=\"robots\" content=\"noindex,follow\"/>", "");
    }

    private String decorate(String shell, SeoConfig page, ContentItem item, String base, List<SeoConfig> pages) {
        Map<String,Object> config = brand.getPublicConfig();
        String name = first((String)config.get("siteName"), (String)config.get("siteFullName"));
        String title = clean(first(page.getTitle(), name));
        String description = clean(first(page.getDescription(), page.getGeoSummary(),
                item == null ? "" : item.getSummary(), (String)config.get("siteDescription")));
        if (description.isEmpty() && "home".equals(page.getPageType())) {
            StringBuilder topics = new StringBuilder();
            for (SeoConfig p : pages) {
                if (p.getPageId() == null && !p.getPageType().equals("home") && indexable(p)) {
                    topics.append(" · ").append(clean(p.getTitle()));
                }
            }
            description = title + topics;
        }
        description = first(description, title);
        String full = branded(title, name);
        String image = imageUrl(base, first(page.getOgImage(), item == null ? "" : item.getCoverImage(),
                (String)config.get("logo"), "/logo.png"));
        String url = page.getCanonicalUrl();
        String head = "<title>" + escape(full) + "</title>"
                + "<link data-public-seo rel=\"canonical\" href=\"" + escape(url) + "\"/>"
                + meta("robots", first(page.getRobots(), "index,follow"))
                + meta("description", description)
                + meta("keywords", clean(first(page.getKeywords(), title)))
                + meta("og:type", first(page.getOgType(), item == null ? "website" : "article"))
                + meta("og:title", branded(clean(first(page.getOgTitle(), title)), name))
                + meta("og:description", clean(first(page.getOgDescription(), description)))
                + meta("og:url", url) + meta("og:image", image) + meta("og:site_name", name)
                + meta("twitter:card", "summary_large_image") + meta("twitter:title", full)
                + meta("twitter:description", description) + meta("twitter:image", image);
        StringBuilder body = new StringBuilder("<article><h1>").append(escape(title)).append("</h1>");
        body.append("<p>").append(escape(description)).append("</p>");
        String summary = clean(page.getGeoSummary());
        if (!summary.isEmpty() && !summary.equals(description)) body.append("<p>").append(escape(summary)).append("</p>");
        if (item != null) {
            String text = SeoText.body(item, mapper);
            if (!text.isEmpty() && !text.equals(description)) body.append("<p>").append(escape(text)).append("</p>");
        } else {
            for (SeoConfig link : pages) {
                if (!indexable(link) || url.equals(link.getCanonicalUrl())) continue;
                boolean include = "home".equals(page.getPageType()) ? link.getPageId() == null :
                        link.getPageId() != null && link.getPageType().equals(page.getPageType());
                if (include) body.append("<p><a href=\"").append(escape(link.getCanonicalUrl()))
                        .append("\">").append(escape(clean(link.getTitle()))).append("</a></p>");
            }
        }
        return insert(shell, head, body.append("</article>").toString());
    }

    private static boolean indexable(SeoConfig page) {
        return !first(page.getRobots()).toLowerCase(java.util.Locale.ROOT).contains("noindex");
    }

    private static String imageUrl(String base, String image) {
        String path = image.replace('\\','/');
        if (path.matches("https://[^\\s]+")) return path;
        if (path.startsWith("//") || path.contains("://")) return base + "/logo.png";
        if (path.startsWith("/") && !path.startsWith("/uploads/")) return base + path;
        return base + "/api/uploads/" + path.replaceFirst("^/?(api/)?uploads/", "");
    }

    private static String branded(String title, String name) {
        return name.isEmpty() || title.contains(name) ? title : title + " - " + name;
    }

    private static String meta(String key, String value) {
        String attr = key.startsWith("og:") ? "property" : "name";
        return value.isEmpty() ? "" : "<meta data-public-seo " + attr + "=\"" + key + "\" content=\"" + escape(value) + "\"/>";
    }

    private static String escape(String text) {
        return HtmlUtils.htmlEscape(text, "UTF-8");
    }

    private static String insert(String shell, String head, String body) {
        int end = shell.indexOf("</head>");
        if (end < 0) return shell;
        String prefix = shell.substring(0,end)
                .replaceAll("(?is)<title>.*?</title>|<meta name=\"(description|keywords|robots|googlebot)\"[^>]*>", "");
        return prefix + head + shell.substring(end).replace("<noscript id=\"public-copy\"></noscript>",
                "<noscript id=\"public-copy\">" + body + "</noscript>");
    }
}
