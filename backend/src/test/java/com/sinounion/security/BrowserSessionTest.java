package com.sinounion.security;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import javax.servlet.http.Cookie;
import static org.junit.jupiter.api.Assertions.*;

class BrowserSessionTest {
    @Test
    void previewCookieIsOptInSameOriginAndLoopbackOnly() {
        BrowserSession sessions = new BrowserSession(null, null);
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.setServerName("127.0.0.1");
        request.addHeader("Origin", "http://127.0.0.1:3200");
        request.addHeader("Sec-Fetch-Site", "same-origin");
        request.addHeader("X-Sino-Session", "browser");
        request.setCookies(new Cookie("__Secure-sino-refresh", "regular"), new Cookie("sino-preview-refresh", "preview"));
        assertEquals("regular", sessions.read(request));
        ReflectionTestUtils.setField(sessions, "previewCookie", true);
        assertEquals("preview", sessions.read(request));
        MockHttpServletResponse response = new MockHttpServletResponse();
        request.setCookies();
        sessions.close(request, response);
        String expiry = response.getHeader("Set-Cookie");
        assertTrue(expiry.startsWith("sino-preview-refresh="));
        for (String part : new String[]{"Secure", "HttpOnly", "SameSite=Strict", "Path=/api/auth", "Max-Age=0"}) {
            assertTrue(expiry.contains(part));
        }
        request.setCookies(new Cookie("__Secure-sino-refresh", "regular"), new Cookie("sino-preview-refresh", "preview"));
        request.setServerName("example.test");
        assertEquals("regular", sessions.read(request));
        request.setServerName("127.0.0.1");
        request.removeHeader("Origin");
        request.addHeader("Origin","https://127.0.0.1:3200");
        assertEquals("regular", sessions.read(request));
        request.removeHeader("Origin");
        request.addHeader("Origin","http://127.0.0.1.evil.test");
        assertEquals("regular", sessions.read(request));
    }
}
