package com.sinounion.common;

import com.sinounion.controller.ContentController;
import com.sinounion.controller.StatsController;
import com.sinounion.service.ContentItemService;
import java.time.format.DateTimeParseException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.hamcrest.Matchers.matchesPattern;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class GlobalExceptionHandlerTest {
    private final ContentItemService items = mock(ContentItemService.class);
    private final GlobalExceptionHandler advice = new GlobalExceptionHandler();
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(
            new ContentController(items, null), new StatsController(null, null, null))
            .setControllerAdvice(advice).build();

    @Test void storageErrorReturnsOnlyAnIncidentReference() throws Exception {
        when(items.getRelations("cases", "sample"))
                .thenThrow(new DataAccessResourceFailureException("fixture SQL /private/location"));
        mvc.perform(get("/content/relations?moduleKey=cases&slug=sample"))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value(500))
                .andExpect(jsonPath("$.message").value(matchesPattern("服务器内部错误（事件编号 [a-f0-9]{32}）")))
                .andExpect(jsonPath("$.data").isEmpty());
    }

    @Test void invalidInputsAreNotEchoed() throws Exception {
        mvc.perform(post("/stats/page-leave?visitorId=fixture&pageUrl=/&duration=invalid"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("请求参数无效"));
        mvc.perform(get("/content/relations"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(400));
        assertEquals("请求参数无效", advice.handleInvalidInput(
                new DateTimeParseException("date", "invalid", 0)).getMessage());
    }

    @Test void knownMissingItemPreservesBusinessCode() throws Exception {
        mvc.perform(get("/content/cases/absent"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value(404));
    }
}
