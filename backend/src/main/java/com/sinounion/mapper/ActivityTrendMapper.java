package com.sinounion.mapper;

import com.sinounion.service.ReportWindow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 访问趋势的活跃指标：线索 / 下载 / AI 对话。
 * 支持按天（近 N 天）与按小时（某一天）两种粒度。
 */
@Mapper
public interface ActivityTrendMapper {

    @Select("SELECT COUNT(*) AS downloads, COUNT(*) FILTER (WHERE target_type='whitepaper') AS whitepapers " +
            "FROM user_behaviors WHERE behavior_type='download' AND created_at >= #{window.start} AND created_at < #{window.end}")
    Map<String, Object> downloads(@Param("window") ReportWindow window);

    @Select("SELECT COUNT(*) FROM ai_message WHERE role='user' AND timestamp >= EXTRACT(EPOCH FROM " +
            "(#{window.start}::timestamp AT TIME ZONE 'Asia/Shanghai')) AND timestamp < EXTRACT(EPOCH FROM " +
            "(#{window.end}::timestamp AT TIME ZONE 'Asia/Shanghai'))")
    long questions(@Param("window") ReportWindow window);

    // ── 按天 ──────────────────────────────────────────────

    @Select("SELECT created_at::date AS d, COUNT(*) AS c FROM leads WHERE " + LeadMapper.OWNER_SCOPE + " AND created_at::date >= #{since} GROUP BY created_at::date ORDER BY d")
    List<Map<String, Object>> dailyLeads(@Param("since") LocalDate since, @Param("owner") Long owner);

    @Select("SELECT created_at::date AS d, COUNT(*) AS c FROM user_behaviors WHERE behavior_type = 'download' AND created_at::date >= #{since} GROUP BY created_at::date ORDER BY d")
    List<Map<String, Object>> dailyDownloads(@Param("since") LocalDate since);

    @Select("SELECT (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')::date AS d, COUNT(*) AS c FROM ai_message WHERE role = 'user' AND (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')::date >= #{since} GROUP BY (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')::date ORDER BY d")
    List<Map<String, Object>> dailyAiChats(@Param("since") LocalDate since);

    // ── 按小时 ────────────────────────────────────────────

    @Select("SELECT EXTRACT(HOUR FROM created_at) AS h, COUNT(*) AS c FROM leads WHERE " + LeadMapper.OWNER_SCOPE + " AND created_at::date = #{day} GROUP BY EXTRACT(HOUR FROM created_at) ORDER BY h")
    List<Map<String, Object>> hourlyLeads(@Param("day") LocalDate day, @Param("owner") Long owner);

    @Select("SELECT EXTRACT(HOUR FROM created_at) AS h, COUNT(*) AS c FROM user_behaviors WHERE behavior_type = 'download' AND created_at::date = #{day} GROUP BY EXTRACT(HOUR FROM created_at) ORDER BY h")
    List<Map<String, Object>> hourlyDownloads(@Param("day") LocalDate day);

    @Select("SELECT EXTRACT(HOUR FROM (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')) AS h, COUNT(*) AS c FROM ai_message WHERE role = 'user' AND (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')::date = #{day} GROUP BY EXTRACT(HOUR FROM (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')) ORDER BY h")
    List<Map<String, Object>> hourlyAiChats(@Param("day") LocalDate day);
}
