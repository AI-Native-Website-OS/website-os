package com.sinounion.security;

import com.sinounion.utils.JwtUtils;
import com.sinounion.vo.LoginVO;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import javax.servlet.http.HttpServletResponse;
import java.time.Duration;

@Component
@RequiredArgsConstructor
public class BrowserSession {
    public static final String COOKIE = "__Secure-sino-refresh";
    private final JwtUtils jwt;
    private final StringRedisTemplate redis;

    @Value("${jwt.refresh-expiration:604800000}")
    private long lifetime;

    private String sessionKey(String token) {
        if (token == null || !"refresh".equals(jwt.getClaim(token, "type"))) return null;
        String id = jwt.getClaim(token, "jti");
        return id == null ? null : "auth:session:" + id;
    }

    public void issue(LoginVO result, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        String key = sessionKey(result.getRefreshToken());
        if (key == null) throw new IllegalStateException("Invalid refresh session");
        redis.opsForValue().set(key, "active", Duration.ofMillis(lifetime));
    }

    public boolean active(String token) {
        String key = sessionKey(token);
        return key != null && Boolean.TRUE.equals(redis.hasKey(key));
    }

    public void close(String token) {
        String key = sessionKey(token);
        if (key != null) redis.delete(key);
    }
}
