package com.sinounion.security;

import com.sinounion.utils.JwtUtils;
import com.sinounion.vo.LoginVO;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Duration;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class BrowserSessionTest {
    @Test
    void rejectMissingOrNonRefreshTokenBeforeRedis() {
        JwtUtils jwt = mock(JwtUtils.class);
        BrowserSession sessions = new BrowserSession(jwt, null);
        assertFalse(sessions.active(null));
        assertFalse(sessions.active("access"));
        when(jwt.getClaim("missing-id","type")).thenReturn("refresh");
        assertFalse(sessions.active("missing-id"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void registeredRefreshCanBeRevokedWithoutCookie() {
        JwtUtils jwt = mock(JwtUtils.class);
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String,String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(jwt.getClaim("sample","type")).thenReturn("refresh");
        when(jwt.getClaim("sample","jti")).thenReturn("id");
        BrowserSession sessions = new BrowserSession(jwt, redis);
        ReflectionTestUtils.setField(sessions,"lifetime",60000L);
        LoginVO result = new LoginVO();
        result.setRefreshToken("sample");
        MockHttpServletResponse response = new MockHttpServletResponse();
        sessions.issue(result,response);
        assertNull(response.getHeader("Set-Cookie"));
        assertEquals("no-store",response.getHeader("Cache-Control"));
        verify(values).set("auth:session:id","active", Duration.ofMinutes(1));
        when(redis.hasKey("auth:session:id")).thenReturn(true, false);
        assertTrue(sessions.active("sample"));
        sessions.close("sample");
        verify(redis).delete("auth:session:id");
        assertFalse(sessions.active("sample"));
    }
}
