package com.sinounion.controller.admin;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.sinounion.common.Result;
import com.sinounion.dto.SeoDetailDTO;
import com.sinounion.entity.ContentItem;
import com.sinounion.entity.CoreModule;
import com.sinounion.entity.SeoConfig;
import com.sinounion.entity.SeoFaq;
import com.sinounion.entity.SeoKeyword;
import com.sinounion.entity.SystemConfig;
import com.sinounion.mapper.SeoConfigMapper;
import com.sinounion.mapper.SeoFaqMapper;
import com.sinounion.mapper.SeoKeywordMapper;
import com.sinounion.model.SyncProgress;
import com.sinounion.service.GeoDocuments;
import com.sinounion.service.SeoGenerateService;
import com.sinounion.service.SyncProgressTracker;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Collectors;

@Slf4j
@Tag(name = "管理后台-SEO管理", description = "SEO配置接口")
@RestController
@RequestMapping("/admin/seo")
@RequiredArgsConstructor
public class AdminSeoController {

    private final SeoConfigMapper seoConfigMapper;
    private final SeoKeywordMapper seoKeywordMapper;
    private final SeoFaqMapper seoFaqMapper;
    private final com.sinounion.service.SeoPublication publication;
    private final com.sinounion.service.EditorialVersions versions;
    private final com.sinounion.mapper.UserMapper users;

    private long actor() {
        return users.findByUsername(org.springframework.security.core.context.SecurityContextHolder
                .getContext().getAuthentication().getName()).getId();
    }
    private final GeoDocuments documents;
    private final SeoGenerateService seoGenerateService;
    private final SyncProgressTracker progressTracker;

    private final ExecutorService syncExecutor = Executors.newSingleThreadExecutor();

    @Operation(summary = "获取SEO配置列表")
    @GetMapping
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<List<SeoConfig>> getSeoConfigs() {
        List<SeoConfig> list = seoConfigMapper.selectList(new LambdaQueryWrapper<SeoConfig>()
                .orderByAsc(SeoConfig::getId));
        return Result.success(list);
    }

    @Operation(summary = "获取可选页面列表（静态页/模块列表页/内容详情页）")
    @GetMapping("/pages")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<List<Map<String, Object>>> getPageOptions(@RequestParam(required = false) String origin) {
        List<Map<String,Object>> options=new ArrayList<>();
        for (SeoConfig page:publication.catalog().values()) {
            Map<String,Object> row=new LinkedHashMap<>();
            row.put("pageId",page.getPageId());
            row.put("type",page.getPageType());
            row.put("title",page.getTitle());
            row.put("label",page.getTitle()+"（"+page.getPageType()+"）");
            row.put("url",page.getCanonicalUrl());
            options.add(row);
        }
        return Result.success(options);
    }

    @Operation(summary = "一键同步差异到草稿，保留已发布版本")
    @PostMapping("/sync")
    @PreAuthorize("hasAuthority('seo:edit')")
    public Result<Map<String,Object>> syncAll() {
        long author = actor();
        SyncProgress sp = progressTracker.create("seo_geo_sync");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("taskId", sp.getTaskId());
        result.put("status", "started");

        syncExecutor.submit(() -> {
            try {
                publication.sync(author,sp);
                sp.complete();
            } catch (Exception e) {
                sp.error("同步失败，请联系管理员检查服务日志");
                log.error("SEO/GEO sync failed: {}", e.getClass().getSimpleName());
            }
        });

        return Result.success(result);
    }

    @Operation(summary = "查询SEO/GEO同步进度")
    @GetMapping("/sync-progress/{taskId}")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<SyncProgress> getSyncProgress(@PathVariable String taskId) {
        SyncProgress sp = progressTracker.get(taskId);
        if (sp == null) {
            return Result.error("任务不存在或已过期");
        }
        return Result.success(sp);
    }

    @Operation(summary = "获取SEO配置详情")
    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<SeoConfig> getSeoConfig(@PathVariable Long id) {
        return Result.success(seoConfigMapper.selectById(id));
    }

    @Operation(summary = "获取SEO配置完整详情（含关键词与FAQ）")
    @GetMapping("/{id}/detail")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<SeoDetailDTO> getSeoDetail(@PathVariable Long id) {
        SeoConfig config = seoConfigMapper.selectById(id);
        if (config == null) {
            return Result.success(null);
        }
        SeoDetailDTO dto = new SeoDetailDTO();
        dto.setId(config.getId());
        dto.setPageType(config.getPageType());
        dto.setPageId(config.getPageId());
        dto.setTitle(config.getTitle());
        dto.setDescription(config.getDescription());
        dto.setKeywords(config.getKeywords());
        dto.setCanonicalUrl(config.getCanonicalUrl());
        dto.setOgTitle(config.getOgTitle());
        dto.setOgDescription(config.getOgDescription());
        dto.setOgImage(config.getOgImage());
        dto.setRobots(config.getRobots());
        dto.setOgType(config.getOgType());
        dto.setGeoSummary(config.getGeoSummary());
        dto.setEnabled(config.getEnabled());
        dto.setGeoOptional(config.getGeoOptional());

        List<SeoKeyword> keywords = seoKeywordMapper.selectList(new LambdaQueryWrapper<SeoKeyword>()
                .eq(SeoKeyword::getPageType, config.getPageType())
                .eq(config.getPageId()!=null,SeoKeyword::getPageId,config.getPageId())
                .isNull(config.getPageId()==null,SeoKeyword::getPageId)
                .orderByAsc(SeoKeyword::getSortOrder));
        dto.setKeywordsList(keywords.stream().map(k -> {
            SeoDetailDTO.SeoKeywordItem item = new SeoDetailDTO.SeoKeywordItem();
            item.setId(k.getId());
            item.setKeyword(k.getKeyword());
            item.setCategory(k.getCategory());
            item.setIntentNote(k.getIntentNote());
            item.setSortOrder(k.getSortOrder());
            return item;
        }).collect(Collectors.toList()));

        List<SeoFaq> faqs = seoFaqMapper.selectList(new LambdaQueryWrapper<SeoFaq>()
                .eq(SeoFaq::getPageType, config.getPageType())
                .eq(config.getPageId()!=null,SeoFaq::getPageId,config.getPageId())
                .isNull(config.getPageId()==null,SeoFaq::getPageId)
                .orderByAsc(SeoFaq::getSortOrder));
        dto.setFaqs(faqs.stream().map(f -> {
            SeoDetailDTO.SeoFaqItem item = new SeoDetailDTO.SeoFaqItem();
            item.setId(f.getId());
            item.setQuestion(f.getQuestion());
            item.setAnswer(f.getAnswer());
            item.setSortOrder(f.getSortOrder());
            return item;
        }).collect(Collectors.toList()));

        return Result.success(dto);
    }

    @GetMapping("/versions")
    @PreAuthorize("hasAuthority('seo:view') and hasAnyAuthority('seo:edit','seo:review')")
    public Result<?> history() {
        return Result.success(versions.list("seo",actor()));
    }

    @PostMapping("/drafts")
    @PreAuthorize("hasAuthority('seo:edit')")
    public Result<?> draft(@RequestBody com.sinounion.service.SeoPublication.Page page) {
        return Result.success(publication.save(page,actor()));
    }

    @PostMapping("/versions/{id}/publish")
    @PreAuthorize("hasAuthority('seo:review')")
    public Result<?> publish(@PathVariable long id) {
        publication.publish(id,actor());
        seoGenerateService.notifyAiCatalogReload();
        return Result.success();
    }

    @PostMapping("/versions/{id}/reject")
    @PreAuthorize("hasAuthority('seo:review')")
    public Result<?> reject(@PathVariable long id) {
        versions.reject("seo",id,actor());
        return Result.success();
    }

    @PostMapping("/versions/{id}/restore")
    @PreAuthorize("hasAuthority('seo:edit')")
    public Result<?> restore(@PathVariable long id) {
        return Result.success(versions.restore("seo",id,actor()));
    }

    @GetMapping("/geo-files")
    @PreAuthorize("hasAuthority('seo:view')")
    public Result<?> previewGeoFiles() {
        return Result.success(documents.preview());
    }

    @PostMapping("/geo-files")
    @PreAuthorize("hasAuthority('seo:view') and hasAuthority('seo:edit') and hasAuthority('seo:review')")
    public Result<?> publishGeoFiles(@RequestBody Map<String, GeoDocuments.Change> changes) {
        return Result.success(documents.publish(changes, actor()));
    }
}
