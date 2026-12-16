package com.sinounion.controller.admin;

import com.sinounion.common.Result;
import com.sinounion.service.SiteConfigService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import javax.validation.Valid;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;

@Tag(name = "管理后台-SEO文件", description = "llms.txt / llms-full.txt / robots.txt / sitemap.xml 在线编辑")
@RestController
@RequestMapping("/admin/system/files")
public class AdminFileController {

    @Value("${app.frontend-public-dir}")
    private String frontendPublicDir;

    @Value("${app.frontend-dist-dir:../frontend/dist}")
    private String frontendDistDir;

    private final SiteConfigService siteConfigService;

    public AdminFileController(SiteConfigService siteConfigService) {
        this.siteConfigService = siteConfigService;
    }

    private String llmsFallback() {
        String fullName = siteConfigService.getFullName();
        if (fullName == null || fullName.trim().isEmpty()) {
            fullName = siteConfigService.getSiteName();
        }
        if (fullName == null || fullName.trim().isEmpty()) {
            fullName = "官网";
        }
        return "# " + fullName.trim() + "\n";
    }

    private Path resolvePath(String dirStr, String filename) {
        Path dir = Paths.get(dirStr);
        if (!dir.isAbsolute()) {
            dir = Paths.get(System.getProperty("user.dir"), dirStr);
        }
        return dir.resolve(filename);
    }

    @Operation(summary = "读取 llms.txt")
    @GetMapping("/llms-txt")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<Map<String, String>> readLlmsTxt() {
        return readFile("llms.txt", llmsFallback());
    }


    @Operation(summary = "读取 llms-full.txt")
    @GetMapping("/llms-full-txt")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<Map<String, String>> readLlmsFullTxt() {
        return readFile("llms-full.txt", llmsFallback());
    }


    @Operation(summary = "读取 robots.txt")
    @GetMapping("/robots-txt")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<Map<String, String>> readRobotsTxt() {
        return readFile("robots.txt", "# robots.txt\n");
    }


    @Operation(summary = "读取 sitemap.xml")
    @GetMapping("/sitemap-xml")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<Map<String, String>> readSitemapXml() {
        return readFile("sitemap.xml", "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\"></urlset>\n");
    }


    private Result<Map<String, String>> readFile(String filename, String defaultContent) {
        try {
            Path path = resolvePath(frontendPublicDir, filename);
            String content;
            if (Files.exists(path)) {
                content = new String(Files.readAllBytes(path), StandardCharsets.UTF_8);
                if (content.startsWith("\uFEFF")) content = content.substring(1);
            } else {
                content = defaultContent;
            }
            Map<String, String> data = new HashMap<>();
            data.put("content", content);
            data.put("path", path.getFileName().toString());
            return Result.success(data);
        } catch (IOException e) {
            return Result.error("读取文件失败");
        }
    }

}
