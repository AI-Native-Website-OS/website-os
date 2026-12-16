package com.sinounion.service;

import com.sinounion.common.BusinessException;
import lombok.Getter;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;

/** Business dates for timestamp-without-time-zone columns. */
@Getter
public final class ReportWindow {
    public static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    public static final String SQL_TODAY = "(NOW() AT TIME ZONE 'Asia/Shanghai')::date";
    private final LocalDateTime start;
    private final LocalDateTime end;

    private ReportWindow(LocalDate start, LocalDate end) {
        this.start = start.atStartOfDay();
        this.end = end.atStartOfDay();
    }

    public static ReportWindow of(String range) {
        LocalDate day = LocalDate.now(ZONE);
        switch (range) {
            case "today": return new ReportWindow(day, day.plusDays(1));
            case "yesterday": return new ReportWindow(day.minusDays(1), day);
            case "7d": return new ReportWindow(day.minusDays(6), day.plusDays(1));
            case "30d": return new ReportWindow(day.minusDays(29), day.plusDays(1));
            default: throw new BusinessException(400, "无效的统计范围");
        }
    }
}
