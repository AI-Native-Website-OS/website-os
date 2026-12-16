package com.sinounion.mapper;

import static com.sinounion.service.ReportWindow.SQL_TODAY;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

/**
 * AI 会话/消息统计（表由 Python AI 服务管理，与后端共用同一 PostgreSQL）。
 */
@Mapper
public interface AiChatMapper {

    @Select("SELECT COUNT(*) FROM ai_message WHERE role = 'user' AND (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')::date = " + SQL_TODAY)
    Integer countTodayUserMessages();

    @Select("SELECT COUNT(*) FROM ai_message WHERE role = 'user' AND (to_timestamp(timestamp) AT TIME ZONE 'Asia/Shanghai')::date = " + SQL_TODAY + " - INTERVAL '1 day'")
    Integer countYesterdayUserMessages();
}
