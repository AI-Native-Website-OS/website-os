package com.sinounion.controller;

import com.sinounion.common.Result;
import com.sinounion.mapper.UserMapper;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.HtmlUtils;

import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
public class FactController {
    private final JdbcTemplate jdbc;
    private final UserMapper users;
    private static final String FIELDS = "id,category,title,body,source,"
            + "to_char(updated_at AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI') AS updated";
    private static final String PUBLISHED = " FROM ai_facts WHERE published_at IS NOT NULL "
            + "AND reviewer_id IS NOT NULL ORDER BY published_at DESC,id DESC";

    @Data
    public static class Draft {
        private Long id;
        private Integer revision;
        private String category;
        private String title;
        private String body;
        private String source;
    }

    private long actor(Authentication auth) {
        return users.findByUsername(auth.getName()).getId();
    }

    private boolean valid(String value, int max) {
        return value != null && !value.trim().isEmpty() && value.length() <= max;
    }

    private boolean validSource(String source) {
        if (!valid(source, 1024)) return false;
        try {
            URI uri = URI.create(source);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null;
        } catch (IllegalArgumentException invalid) {
            return false;
        }
    }

    @GetMapping("/admin/ai-facts")
    @PreAuthorize("hasAnyAuthority('facts:edit','facts:review')")
    public Result<?> list(Authentication auth) {
        return Result.success(jdbc.queryForList("SELECT " + FIELDS
                + ",revision,author_id=? AS mine,published_at IS NOT NULL AS published "
                + "FROM ai_facts ORDER BY updated_at DESC,id DESC", actor(auth)));
    }

    @PostMapping("/admin/ai-facts")
    @PreAuthorize("hasAuthority('facts:edit')")
    public Result<?> save(Authentication auth, @RequestBody Draft draft) {
        if (!Arrays.asList("公司事实","产品矩阵","应用场景","联系方式").contains(draft.category)
                || !valid(draft.title,120) || !valid(draft.body,3000) || !validSource(draft.source)) {
            return Result.error(400,"请填写分类、标题、事实和有效的 HTTPS 来源");
        }
        if (draft.id == null) {
            return Result.success(jdbc.queryForObject("INSERT INTO ai_facts(category,title,body,source,author_id) "
                    + "VALUES (?,?,?,?,?) RETURNING id", Long.class, draft.category, draft.title.trim(),
                    draft.body.trim(), draft.source, actor(auth)));
        }
        int changed = jdbc.update("UPDATE ai_facts SET category=?,title=?,body=?,source=?,author_id=?,"
                + "updated_at=now(),published_at=NULL,reviewer_id=NULL,revision=revision+1 WHERE id=? AND revision=?",
                draft.category,draft.title.trim(),draft.body.trim(),draft.source,actor(auth),draft.id,draft.revision);
        return changed == 1 ? Result.success(draft.id) : Result.error(409,"记录已变化，请刷新后重试");
    }

    @PostMapping("/admin/ai-facts/{id}/publish")
    @PreAuthorize("hasAuthority('facts:review')")
    public Result<?> publish(Authentication auth, @PathVariable long id, @RequestBody Draft draft) {
        long user = actor(auth);
        int changed = jdbc.update("UPDATE ai_facts SET reviewer_id=?,published_at=now(),revision=revision+1 "
                + "WHERE id=? AND revision=? AND published_at IS NULL",user,id,draft.revision);
        return changed == 1 ? Result.success() : Result.error(409,"记录已发布或已变化，请核对最新版本");
    }

    @PostMapping("/admin/ai-facts/{id}/withdraw")
    @PreAuthorize("hasAuthority('facts:review')")
    public Result<?> withdraw(@PathVariable long id, @RequestBody Draft draft) {
        int changed = jdbc.update("UPDATE ai_facts SET published_at=NULL,revision=revision+1 "
                + "WHERE id=? AND revision=? AND published_at IS NOT NULL",id,draft.revision);
        return changed == 1 ? Result.success() : Result.error(409,"记录已变化，请刷新后重试");
    }

    @GetMapping("/ai-facts")
    public Result<?> facts() {
        return Result.success(jdbc.queryForList("SELECT " + FIELDS + PUBLISHED));
    }

    private String html(Object value) {
        return HtmlUtils.htmlEscape(value.toString(), "UTF-8");
    }

    @GetMapping(value="/ai-facts/page",produces="text/html;charset=UTF-8")
    public ResponseEntity<String> page() {
        List<Map<String,Object>> facts = jdbc.queryForList("SELECT " + FIELDS + PUBLISHED);
        StringBuilder page = new StringBuilder("<!doctype html><html lang=\"zh-CN\"><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>AI Facts · 公开事实</title>"
                + "<style>body{margin:auto;max-width:48rem;padding:3rem 6%;color:#172335;font:1rem/1.8 system-ui}"
                + "a{color:#145b92;text-underline-offset:4px}article{border-top:1px solid #dce2ea;padding:2rem 0;"
                + "overflow-wrap:anywhere}article:target{border-color:#145b92}small{color:#53627a}h1{margin:2rem 0}"
                + "h2{margin:.4rem 0;font-size:1.35rem}p{white-space:pre-line}</style></head><body>"
                + "<a href=\"/\">← 官网首页</a><main><h1>AI Facts · 公开事实</h1>");
        if (facts.isEmpty()) page.append("<p>暂无已发布事实</p>");
        for (Map<String,Object> row : facts) {
            String anchor = "fact-" + row.get("id");
            page.append("<article id=\"").append(anchor).append("\"><small>").append(html(row.get("category")))
                .append(" · 更新于 ").append(html(row.get("updated"))).append("（北京时间）</small><h2>")
                .append(html(row.get("title"))).append("</h2><p>").append(html(row.get("body")))
                .append("</p><a rel=\"noreferrer\" href=\"").append(html(row.get("source")))
                .append("\">查看来源</a>　<a href=\"#").append(anchor).append("\">引用此条</a></article>");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(page.append("</main></body></html>").toString());
    }
}
