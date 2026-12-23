package com.sinounion.controller.admin;

import com.sinounion.common.Result;
import com.sinounion.service.GeoDocuments;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/** Legacy read-only aliases. All writes go through versioned /admin/seo/geo-files. */
@RestController
@RequiredArgsConstructor
@RequestMapping("/admin/system/files")
@PreAuthorize("hasAuthority('seo:view')")
public class AdminFileController {
    private final GeoDocuments documents;

    @GetMapping("/llms-txt")
    public Result<Map<String, String>> readLlmsTxt() {
        return readFile("llms.txt");
    }

    @GetMapping("/llms-full-txt")
    public Result<Map<String, String>> readLlmsFullTxt() {
        return readFile("llms-full.txt");
    }

    @GetMapping("/robots-txt")
    public Result<Map<String, String>> readRobotsTxt() {
        return readFile("robots.txt");
    }

    @GetMapping("/sitemap-xml")
    public Result<Map<String, String>> readSitemapXml() {
        return readFile("sitemap.xml");
    }

    private Result<Map<String, String>> readFile(String name) {
        Map<String, String> data = new LinkedHashMap<>();
        data.put("content", documents.read(name));
        data.put("path", name);
        return Result.success(data);
    }
}
