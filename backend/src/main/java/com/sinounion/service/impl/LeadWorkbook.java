package com.sinounion.service.impl;

import com.sinounion.entity.Lead;
import com.sinounion.entity.LeadActivity;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;
import javax.servlet.http.HttpServletResponse;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import java.net.URLEncoder;
import java.time.format.DateTimeFormatter;

/** Renders an already authorized selection. No data mapper or role lookup here. */
final class LeadWorkbook {
    private LeadWorkbook() {}

    static void write(List<Lead> leads, Function<List<Long>, List<LeadActivity>> historyFor,
                      HttpServletResponse response) {
        try (Workbook workbook = new XSSFWorkbook()) {
            Sheet sheet = workbook.createSheet("线索数据");

            CellStyle headerStyle = workbook.createCellStyle();
            Font headerFont = workbook.createFont();
            headerFont.setBold(true);
            headerStyle.setFont(headerFont);
            setBorder(headerStyle, BorderStyle.THIN);
            headerStyle.setFillForegroundColor(IndexedColors.GREY_50_PERCENT.getIndex());
            headerStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            headerFont.setColor(IndexedColors.BLACK.getIndex());

            CellStyle oddStyle = workbook.createCellStyle();
            setBorder(oddStyle, BorderStyle.THIN);

            CellStyle evenStyle = workbook.createCellStyle();
            setBorder(evenStyle, BorderStyle.THIN);
            evenStyle.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
            evenStyle.setFillPattern(FillPatternType.SOLID_FOREGROUND);

            Row headerRow = sheet.createRow(0);
            String[] headers = {"姓名", "公司", "手机", "邮箱", "来源", "来源页面", "IP", "国家", "省份", "城市", "关注领域", "需求描述", "企业类型", "业务方向", "项目需求", "项目时间线", "评分", "状态", "跟进备注", "创建时间", "更新时间", "职位", "行动类型", "资料名称", "等级", "负责人编号", "线索编号"};
            for (int i = 0; i < headers.length; i++) {
                Cell cell = headerRow.createCell(i);
                cell.setCellValue(headers[i]);
                cell.setCellStyle(headerStyle);
            }

            int rowNum = 1;
            for (Lead lead : leads) {
                Row row = sheet.createRow(rowNum);
                CellStyle dataStyle = rowNum % 2 == 0 ? evenStyle : oddStyle;
                row.createCell(0).setCellValue(lead.getName());
                row.createCell(1).setCellValue(lead.getCompany() != null ? lead.getCompany() : "");
                row.createCell(2).setCellValue(lead.getPhone());
                row.createCell(3).setCellValue(lead.getEmail() != null ? lead.getEmail() : "");
                row.createCell(4).setCellValue(lead.getSource() != null ? lead.getSource() : "");
                row.createCell(5).setCellValue(lead.getSourcePageTitle() != null ? lead.getSourcePageTitle() : "");
                row.createCell(6).setCellValue(lead.getIpAddress() != null ? lead.getIpAddress() : "");
                row.createCell(7).setCellValue(lead.getCountry() != null ? lead.getCountry() : "");
                row.createCell(8).setCellValue(lead.getProvince() != null ? lead.getProvince() : "");
                row.createCell(9).setCellValue(lead.getCity() != null ? lead.getCity() : "");
                row.createCell(10).setCellValue(lead.getInterestArea() != null ? lead.getInterestArea() : "");
                row.createCell(11).setCellValue(lead.getRequirement() != null ? lead.getRequirement() : "");
                row.createCell(12).setCellValue(lead.getEnterpriseType() != null ? lead.getEnterpriseType() : "");
                row.createCell(13).setCellValue(lead.getBusinessDirection() != null ? lead.getBusinessDirection() : "");
                row.createCell(14).setCellValue(lead.getProjectRequirement() != null ? lead.getProjectRequirement() : "");
                row.createCell(15).setCellValue(lead.getProjectTimeline() != null ? lead.getProjectTimeline() : "");
                row.createCell(16).setCellValue(lead.getScore() != null ? lead.getScore() : 0);
                row.createCell(17).setCellValue(statusToChinese(lead.getStatus()));
                row.createCell(18).setCellValue(lead.getFollowUpNote() != null ? lead.getFollowUpNote() : "");
                row.createCell(19).setCellValue(lead.getCreatedAt() != null ? lead.getCreatedAt().toString() : "");
                row.createCell(20).setCellValue(lead.getUpdatedAt() != null ? lead.getUpdatedAt().toString() : "");
                row.createCell(21).setCellValue(lead.getJobTitle());
                row.createCell(22).setCellValue(lead.getActionType());
                row.createCell(23).setCellValue(lead.getResourceTitle());
                row.createCell(24).setCellValue(lead.getGrade());
                row.createCell(25).setCellValue(lead.getAssignedTo() == null ? "" : lead.getAssignedTo().toString());
                row.createCell(26).setCellValue(lead.getId().toString());
                for (int i = 0; i < headers.length; i++) {
                    row.getCell(i).setCellStyle(dataStyle);
                }
                rowNum++;
            }

            Sheet history = workbook.createSheet("跟进记录");
            Row columns = history.createRow(0);
            String[] fields = {"线索编号", "操作人编号", "跟进时间", "类型", "内容"};
            for (int i = 0; i < fields.length; i++) columns.createCell(i).setCellValue(fields[i]);
            int next = 1;
            for (int offset = 0; offset < leads.size(); offset += 500) {
                List<Long> selected = leads.subList(offset, Math.min(offset + 500, leads.size()))
                        .stream().map(Lead::getId).collect(Collectors.toList());
                for (LeadActivity log : historyFor.apply(selected)) {
                    Row row = history.createRow(next++);
                    row.createCell(0).setCellValue(log.getLeadId().toString());
                    row.createCell(1).setCellValue(Objects.toString(log.getOperatorId(), ""));
                    row.createCell(2).setCellValue(Objects.toString(log.getCreatedAt(), ""));
                    row.createCell(3).setCellValue(log.getActivityType());
                    row.createCell(4).setCellValue(log.getContent());
                }
            }

            String fileName = URLEncoder.encode("leads_" + LocalDate.now().format(DateTimeFormatter.ofPattern("yyyyMMdd")) + ".xlsx", "UTF-8");
            response.setContentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
            response.setHeader("Content-Disposition", "attachment; filename*=UTF-8''" + fileName);
            workbook.write(response.getOutputStream());

        } catch (Exception e) {
            throw new RuntimeException("导出线索失败", e);
        }
    }

    private static String statusToChinese(String status) {
        if (status == null) return "";
        switch (status) {
            case "new": return "待跟进";
            case "contacted": return "已联系";
            case "qualified": return "有意向";
            case "quoted": return "已报价";
            case "closed": return "已成交";
            case "invalid": return "无效线索";
            default: return status;
        }
    }

    private static void setBorder(CellStyle style, BorderStyle border) {
        style.setBorderTop(border);
        style.setBorderBottom(border);
        style.setBorderLeft(border);
        style.setBorderRight(border);
    }

}
