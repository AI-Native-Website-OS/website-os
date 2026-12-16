package com.sinounion.security;

import com.sinounion.utils.JwtUtils;
import com.sinounion.vo.LoginVO;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

import org.springframework.web.util.WebUtils;

import javax.servlet.http.Cookie;
import javax.servlet.http.HttpServletRequest;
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

    @Value("${sino.preview.loopback-cookie:false}")
    private boolean previewCookie;

    // Chrome 137 accepts Secure cookies on HTTP loopback, but rejects the __Secure- prefix.
    private String cookieName(HttpServletRequest request) {
        String host = request.getServerName();
        String origin = request.getHeader("Origin");
        if (previewCookie && browserRequest(request) && !request.isSecure()
                && ("127.0.0.1".equals(host) || "localhost".equals(host))
                && origin != null && origin.matches("http://" + java.util.regex.Pattern.quote(host) + "(:[0-9]{1,5})?")) {
            return "sino-preview-refresh";
        }
        return COOKIE;
    }

    public String read(HttpServletRequest request) {
        Cookie cookie = WebUtils.getCookie(request, cookieName(request));
        return cookie == null ? null : cookie.getValue();
    }

    public boolean browserRequest(HttpServletRequest request) {
        String site = request.getHeader("Sec-Fetch-Site");
        return "browser".equals(request.getHeader("X-Sino-Session"))
                && ("same-origin".equals(site) || (site == null && request.getHeader("Origin") == null));
    }

    private String sessionKey(String token) {
        if (token == null || !"refresh".equals(jwt.getClaim(token, "type"))) return null;
        String id = jwt.getClaim(token, "jti");
        return id == null ? null : "auth:session:" + id;
    }

    public void issue(LoginVO result, HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        if (!browserRequest(request)) return;
        String token = result.getRefreshToken();
        String key = sessionKey(token);
        if (key == null) throw new IllegalStateException("Invalid refresh session");
        redis.opsForValue().set(key, "active", Duration.ofMillis(lifetime));
        cookie(request, response, token, lifetime / 1000);
    }

    public boolean active(String token) {
        String key = sessionKey(token);
        return key != null && Boolean.TRUE.equals(redis.hasKey(key));
    }

    public void close(HttpServletRequest request, HttpServletResponse response) {
        String token = read(request);
        cookie(request, response, "", 0);
        String key = sessionKey(token);
        if (key != null) redis.delete(key);
    }

    private void cookie(HttpServletRequest request, HttpServletResponse response, String value, long seconds) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(cookieName(request), value)
                .path("/api/auth").maxAge(seconds).secure(true).httpOnly(true).sameSite("Strict").build().toString());
    }
}
