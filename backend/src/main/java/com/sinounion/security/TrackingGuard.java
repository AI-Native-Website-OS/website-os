package com.sinounion.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.common.Result;
import com.sinounion.util.ClientIpResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.ModelAndView;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Collections;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

@Component
@RequiredArgsConstructor
public class TrackingGuard implements HandlerInterceptor {
    private static final String KEY = TrackingGuard.class.getName() + ".key";
    private static final String TOKEN = TrackingGuard.class.getName() + ".token";
    private static final DefaultRedisScript<Long> COUNT = new DefaultRedisScript<>(
            "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n", Long.class);
    private static final DefaultRedisScript<Long> FINISH = new DefaultRedisScript<>(
            "if redis.call('GET',KEYS[1])~=ARGV[1] then return 0 end; " +
            "if ARGV[2]=='ok' then redis.call('SET',KEYS[1],'done','EX',86400) " +
            "else redis.call('DEL',KEYS[1]) end; return 1", Long.class);

    private final StringRedisTemplate redis;
    private final ClientIpResolver resolver;
    private final ObjectMapper json;

    @Value("${STATS_EVENTS_PER_MINUTE:240}")
    private int limit;

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        if (!"POST".equals(request.getMethod()) || !(handler instanceof HandlerMethod)) return true;
        String visitor = request.getParameter("visitorId");
        String event = request.getParameter("eventId");
        if (visitor == null || visitor.trim().isEmpty() || visitor.length() > 100
                || (event != null && !event.matches("[A-Za-z0-9_-]{1,80}"))) {
            return reply(response, 400, "invalid_event");
        }
        try {
            String counter = "tracking:ip:" + hash(String.valueOf(resolver.resolve(request)));
            Long n = redis.execute(COUNT, Collections.singletonList(counter));
            if (n == null) return reply(response, 503, "tracking_unavailable");
            if (n > limit) {
                response.setHeader("Retry-After", "60");
                return reply(response, 429, "tracking_limited");
            }
            if (event == null) return true; // Existing clients have no replay identifier.
            String kind = ((HandlerMethod) handler).getMethod().getName();
            String key = "tracking:event:" + hash(kind + ":" + visitor + ":" + event);
            String token = UUID.randomUUID().toString();
            if (!Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(key, token, 90, TimeUnit.SECONDS))) {
                return "done".equals(redis.opsForValue().get(key))
                        ? reply(response, 200, "duplicate") : reply(response, 409, "event_pending");
            }
            request.setAttribute(KEY, key);
            request.setAttribute(TOKEN, token);
            return true;
        } catch (DataAccessException unavailable) {
            return reply(response, 503, "tracking_unavailable");
        }
    }

    @Override
    public void postHandle(HttpServletRequest req, HttpServletResponse res, Object handler, ModelAndView view) {
        finish(req, res.getStatus() < 400);
    }

    @Override
    public void afterCompletion(HttpServletRequest req, HttpServletResponse res, Object handler, Exception ex) {
        // Argument binding and persistence exceptions skip postHandle.
        finish(req, false);
    }

    private void finish(HttpServletRequest req, boolean saved) {
        String key = (String) req.getAttribute(KEY);
        if (key == null) return;
        req.removeAttribute(KEY);
        redis.execute(FINISH, Collections.singletonList(key), req.getAttribute(TOKEN), saved ? "ok" : "retry");
    }

    private boolean reply(HttpServletResponse response, int code, String text) throws IOException {
        response.setStatus(code);
        response.setContentType("application/json;charset=UTF-8");
        json.writeValue(response.getOutputStream(), code == 200 ? Result.success(text, null) : Result.error(code, text));
        return false;
    }

    private String hash(String raw) {
        try {
            return Base64.getUrlEncoder().withoutPadding().encodeToString(
                    MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException unavailable) {
            throw new IllegalStateException(unavailable);
        }
    }
}
