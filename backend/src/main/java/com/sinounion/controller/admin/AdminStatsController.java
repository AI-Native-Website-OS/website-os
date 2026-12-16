package com.sinounion.controller.admin;

import com.sinounion.common.Result;
import com.sinounion.service.StatsService;
import com.sinounion.vo.DashboardStatsVO;
import com.sinounion.common.PageResult;
import com.sinounion.vo.VisitVO;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@Tag(name = "管理后台-数据统计", description = "数据统计接口")
@RestController
@RequestMapping("/admin/stats")
@RequiredArgsConstructor
public class AdminStatsController {

    private final StatsService statsService;

    @GetMapping("/visits")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<PageResult<VisitVO>> visits(@RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int size, @RequestParam(required = false) String range,
            java.security.Principal principal) {
        return Result.success(statsService.visits(principal.getName(), page, size, range));
    }

    @Operation(summary = "获取仪表盘统计数据")
    @GetMapping("/dashboard")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<DashboardStatsVO> getDashboardStats() {
        return Result.success(statsService.getDashboardStats());
    }

    @Operation(summary = "周流量趋势（近7天PV/UV）")
    @GetMapping("/chart/weekly-trend")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getWeeklyTrend() {
        return Result.success(statsService.getWeeklyTrend());
    }

    @Operation(summary = "流量趋势（近30天PV/UV）")
    @GetMapping("/chart/traffic-trend-30d")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getTrafficTrend30d() {
        return Result.success(statsService.getTrafficTrend30d());
    }

    @Operation(summary = "地域分布（省份/国家）")
    @GetMapping("/chart/geo-distribution")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getGeoDistribution(
            @RequestParam(defaultValue = "china") String scope,
            @RequestParam(defaultValue = "visit") String source,
            @RequestParam(defaultValue = "today") String range, java.security.Principal principal) {
        return Result.success(statsService.getGeoDistribution(scope, source, range, principal.getName()));
    }

    @GetMapping("/unique-visitors")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<Long> uniqueVisitors(@RequestParam String range, java.security.Principal principal) {
        return Result.success(statsService.uniqueVisitors(range, principal.getName()));
    }

    @GetMapping("/analytics")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<Map<String, Object>> analytics(@RequestParam(defaultValue = "today") String range,
                                                java.security.Principal principal) {
        return Result.success(statsService.analytics(range, principal.getName()));
    }

    @Operation(summary = "活跃趋势（线索/下载/AI对话）")
    @GetMapping("/chart/activity-trend")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getActivityTrend(@RequestParam(defaultValue = "7d") String range) {
        return Result.success(statsService.getActivityTrend(range));
    }

    @Operation(summary = "访问时段分布")
    @GetMapping("/chart/hourly-distribution")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getHourlyDistribution() {
        return Result.success(statsService.getHourlyDistribution());
    }

    @Operation(summary = "访问时段分布（昨日）")
    @GetMapping("/chart/hourly-distribution-yesterday")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getHourlyDistributionYesterday() {
        return Result.success(statsService.getHourlyDistributionYesterday());
    }

    @Operation(summary = "页面类型分布")
    @GetMapping("/chart/page-type-distribution")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getPageTypeDistribution() {
        return Result.success(statsService.getPageTypeDistribution());
    }

    @Operation(summary = "具体页面URL访问分布")
    @GetMapping("/chart/page-url-distribution")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getPageUrlDistribution(java.security.Principal principal) {
        return Result.success(statsService.getPageUrlDistribution(principal.getName()));
    }

    @Operation(summary = "每日浏览量（近7天）")
    @GetMapping("/chart/daily-views")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getDailyViews() {
        return Result.success(statsService.getDailyViews());
    }

    @Operation(summary = "线索来源分布")
    @GetMapping("/chart/lead-sources")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getLeadSources() {
        return Result.success(statsService.getLeadSources());
    }

    @Operation(summary = "月度线索趋势")
    @GetMapping("/chart/monthly-lead-trend")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getMonthlyLeadTrend() {
        return Result.success(statsService.getMonthlyLeadTrend());
    }

    @Operation(summary = "月度表单提交趋势")
    @GetMapping("/chart/monthly-submission-trend")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getMonthlySubmissionTrend() {
        return Result.success(statsService.getMonthlySubmissionTrend());
    }

    @Operation(summary = "周对话趋势（近7天）")
    @GetMapping("/chart/weekly-chat-trend")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getWeeklyChatTrend() {
        return Result.success(statsService.getWeeklyChatTrend());
    }

    @Operation(summary = "内容类别统计")
    @GetMapping("/chart/content-categories")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getContentCategories() {
        return Result.success(statsService.getContentCategories());
    }

    @Operation(summary = "转化漏斗")
    @GetMapping("/chart/conversion-funnel")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<List<Map<String, Object>>> getConversionFunnel() {
        return Result.success(statsService.getConversionFunnel());
    }

    @Operation(summary = "线索管道数据")
    @GetMapping("/chart/lead-pipeline")
    @PreAuthorize("hasAuthority('stats:view')")
    public Result<Map<String, Object>> getLeadPipeline() {
        return Result.success(statsService.getLeadPipeline());
    }
}
