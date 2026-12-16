package com.sinounion.service;

import com.sinounion.vo.VisitVO;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class VisitProjectionTest {
    @Test
    void onlyPublicNavigationFieldsSurvive() {
        assertEquals("/list/detail/?moduleKey=cases&slug=%E6%A1%88",
                VisitVO.publicPath("/list/detail/?moduleKey=cases&private=omit&slug=%E6%A1%88#contact"));
        assertEquals("/", VisitVO.publicPath("//other.example.test/"));
        assertEquals("/list", VisitVO.publicPath("/list?slug=" + new String(new char[300]).replace((char) 0, 'a')));
        assertEquals("/", VisitVO.publicPath(null));
    }

    @Test
    void onlyOriginOrSanitizedPreviousPageIsReported() {
        assertEquals("https://example.test:444", VisitVO.source("https://user@example.test:444/path?private=omit"));
        assertEquals("/home", VisitVO.source("/home?private=omit"));
        assertEquals("", VisitVO.source("not a URL"));
    }
}
