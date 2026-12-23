package com.sinounion.controller;

import com.sinounion.common.Result;
import com.sinounion.entity.SeoConfig;
import com.sinounion.service.PublicPageRenderer;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import javax.servlet.http.HttpServletRequest;
import java.io.IOException;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "SEO", description = "前台SEO配置接口")
@RestController
@RequestMapping("/seo")
@RequiredArgsConstructor
public class SeoController {

    private final com.sinounion.service.SeoPublication publication;

    private final com.sinounion.service.GeoDocuments geo;
    private final PublicPageRenderer renderer;

    @GetMapping(value = "/html/**", produces = "text/html;charset=UTF-8")
    public ResponseEntity<String> html(HttpServletRequest request,
            @RequestParam(required = false) String moduleKey, @RequestParam(required = false) String slug) {
        String path = request.getRequestURI().substring(request.getContextPath().length() + "/seo/html".length());
        try {
            String body = renderer.render(path, moduleKey, slug);
            if (body == null) return ResponseEntity.notFound().build();
            return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                    .header("X-Content-Type-Options", "nosniff").body(body);
        } catch (IOException missingTemplate) {
            // Let the gateway fall back to serving its own matching static file.
            return ResponseEntity.status(503).build();
        }
    }

    @GetMapping("/documents/{name:.+}")
    public org.springframework.http.ResponseEntity<String> document(@org.springframework.web.bind.annotation.PathVariable String name) {
        String body = geo.read(name);
        if (body == null) return org.springframework.http.ResponseEntity.notFound().build();
        return org.springframework.http.ResponseEntity.ok().cacheControl(org.springframework.http.CacheControl.noStore())
                .header("X-Content-Type-Options","nosniff")
                .header("Content-Security-Policy","default-src 'none'; sandbox")
                .header("Content-Type",name.endsWith(".xml")?"application/xml;charset=UTF-8":"text/plain;charset=UTF-8")
                .body(body);
    }

    @Operation(summary = "按URL获取SEO配置")
    @GetMapping
    public Result<SeoConfig> getSeoConfig(
            @RequestParam(required = false) String url,
            @RequestParam(required = false) Long pageId) {
        if (pageId!=null || url!=null) {
            for (SeoConfig c : publication.visible(false)) {
                if (pageId!=null ? pageId.equals(c.getPageId()) : url.trim().equals(c.getCanonicalUrl())) {
                    return Result.success(c);
                }
            }
        }
        return Result.success(null);
    }
}
