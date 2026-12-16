package com.sinounion.service;

import com.sinounion.vo.DashboardStatsVO;
import com.sinounion.common.PageResult;
import com.sinounion.vo.VisitVO;
import java.util.List;
import java.util.Map;

public interface StatsService {
    PageResult<VisitVO> visits(String username, int page, int size, String range);
    DashboardStatsVO getDashboardStats();
    void recordPageView(String pageType, Long pageId, Long userId, String pageUrl, String visitorId, String ipAddress, String userAgent, String referer, String country, String province, String city);
    void updatePageDuration(String visitorId, String pageUrl, Integer duration);
    Long getUserIdByUsername(String username);
    void recordBehavior(String visitorId, String behaviorType, String targetType, Long targetId, String metadata);

    List<Map<String, Object>> getWeeklyTrend();
    List<Map<String, Object>> getTrafficTrend30d();
    List<Map<String, Object>> getActivityTrend(String range);
    List<Map<String, Object>> getHourlyDistribution();
    List<Map<String, Object>> getHourlyDistributionYesterday();
    List<Map<String, Object>> getGeoDistribution(String scope, String source, String range, String username);
    long uniqueVisitors(String range, String username);
    Map<String, Object> analytics(String range, String username);
    List<Map<String, Object>> getPageTypeDistribution();
    List<Map<String, Object>> getPageUrlDistribution(String username);
    List<Map<String, Object>> getDailyViews();
    List<Map<String, Object>> getLeadSources();
    List<Map<String, Object>> getMonthlyLeadTrend();
    List<Map<String, Object>> getMonthlySubmissionTrend();
    List<Map<String, Object>> getWeeklyChatTrend();
    List<Map<String, Object>> getContentCategories();
    List<Map<String, Object>> getConversionFunnel();
    Map<String, Object> getLeadPipeline();
}
