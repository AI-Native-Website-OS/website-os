package com.sinounion.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.common.Result;
import com.sinounion.util.ClientIpResolver;
import com.sinounion.util.WebUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.security.web.util.matcher.IpAddressMatcher;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import javax.servlet.FilterChain;
import javax.servlet.ServletException;
import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Component
@Order(-110)
public class ChatUploadGuard extends OncePerRequestFilter {
    private static final String SOURCE = ChatUploadGuard.class.getName() + ".source";
    private static final DefaultRedisScript<Long> ATTEMPT = new DefaultRedisScript<>(
            "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n", Long.class);
    private static final DefaultRedisScript<Long> RESERVE = new DefaultRedisScript<>(
            "local n=tonumber(ARGV[1]); " +
            "for i=1,2 do if tonumber(redis.call('GET',KEYS[i]) or 0)+n>tonumber(ARGV[i+1]) then return 0 end end; " +
            "for i=1,2 do redis.call('INCRBY',KEYS[i],n); redis.call('EXPIREAT',KEYS[i],ARGV[4]) end; return 1", Long.class);
    private static final DefaultRedisScript<Long> REFUND = new DefaultRedisScript<>(
            "for i=1,2 do if tonumber(redis.call('GET',KEYS[i]) or 0)>=tonumber(ARGV[1]) then " +
            "redis.call('DECRBY',KEYS[i],ARGV[1]) end end; return 1", Long.class);

    private final StringRedisTemplate redis;
    private final ClientIpResolver ips;
    private final ObjectMapper json;
    private final List<IpAddressMatcher> proxies;
    @Value("${CHAT_UPLOAD_MINUTE_LIMIT:10}") private int minuteLimit;
    @Value("${CHAT_UPLOAD_IP_DAILY_BYTES:104857600}") private long sourceLimit;
    @Value("${CHAT_UPLOAD_SITE_DAILY_BYTES:2147483648}") private long siteLimit;

    public ChatUploadGuard(StringRedisTemplate redis, ClientIpResolver ips, ObjectMapper json,
                           @Value("${CHAT_UPLOAD_TRUSTED_PROXIES:}") String networks) {
        this.redis = redis;
        this.ips = ips;
        this.json = json;
        this.proxies = Arrays.stream(networks.split(",")).map(String::trim)
                .filter(s -> !s.isEmpty()).map(IpAddressMatcher::new).collect(Collectors.toList());
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest req) {
        return !"POST".equals(req.getMethod()) || !req.getServletPath().matches("/upload/chat_temp/?");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws IOException, ServletException {
        String peer = req.getRemoteAddr();
        String ip = proxies.stream().anyMatch(m -> m.matches(peer)) ? ips.resolve(req) : WebUtils.normalizeClientIp(peer);
        String id = digest(String.valueOf(ip));
        try {
            Long n = redis.execute(ATTEMPT, Collections.singletonList("chat-upload:minute:" + id));
            if (n == null || n > minuteLimit) {
                res.setHeader("Retry-After", "60");
                refuse(res, n == null ? 503 : 429);
                return;
            }
        } catch (DataAccessException unavailable) {
            refuse(res, 503);
            return;
        }
        req.setAttribute(SOURCE, id);
        chain.doFilter(req, res);
    }

    private void refuse(HttpServletResponse res, int status) throws IOException {
        res.setStatus(status);
        res.setContentType("application/json;charset=UTF-8");
        json.writeValue(res.getOutputStream(), Result.error(status, "upload_limit_unavailable"));
    }

    public List<String> reserve(HttpServletRequest req, long bytes) {
        String id = (String) req.getAttribute(SOURCE);
        if (id == null) return null;
        ZonedDateTime now = ZonedDateTime.now(ZoneId.of("Asia/Shanghai"));
        String prefix = "chat-upload:{" + now.toLocalDate() + "}:";
        List<String> keys = Arrays.asList(prefix + id, prefix + "site");
        Long result = redis.execute(RESERVE, keys, String.valueOf(bytes), String.valueOf(sourceLimit),
                String.valueOf(siteLimit), String.valueOf(expiry(now)));
        return Long.valueOf(1L).equals(result) ? keys : null;
    }

    static long expiry(ZonedDateTime now) {
        return now.toLocalDate().plusDays(1).atStartOfDay(now.getZone()).toEpochSecond();
    }

    public void refund(List<String> keys, long bytes) {
        redis.execute(REFUND, keys, Long.toString(bytes));
    }

    private static String digest(String value) {
        try {
            return Base64.getUrlEncoder().withoutPadding().encodeToString(
                    MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
