package com.sinounion.service.impl;

import com.sinounion.entity.Lead;
import java.io.ByteArrayInputStream;
import java.util.Collections;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import static org.junit.jupiter.api.Assertions.*;

class LeadWorkbookTest {
    @Test void exportsOnlyRowsProvidedByCaller() throws Exception {
        Lead lead = new Lead();
        lead.setId(17L);
        lead.setScore(80);
        MockHttpServletResponse out = new MockHttpServletResponse();
        LeadWorkbook.write(Collections.singletonList(lead), ids -> {
            assertEquals(Collections.singletonList(17L), ids);
            return Collections.emptyList();
        }, out);
        try (XSSFWorkbook book = new XSSFWorkbook(new ByteArrayInputStream(out.getContentAsByteArray()))) {
            assertEquals(2, book.getNumberOfSheets());
            assertEquals("17", book.getSheetAt(0).getRow(1).getCell(26).getStringCellValue());
            assertEquals("高", book.getSheetAt(0).getRow(1).getCell(24).getStringCellValue());
            assertEquals(0, book.getSheetAt(1).getLastRowNum());
        }
    }
}
