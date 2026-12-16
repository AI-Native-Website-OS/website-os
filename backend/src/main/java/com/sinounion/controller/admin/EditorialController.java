package com.sinounion.controller.admin;

import com.sinounion.common.BusinessException;
import com.sinounion.common.Result;
import com.sinounion.mapper.UserMapper;
import com.sinounion.service.ContentHistory;
import com.sinounion.service.EditorialVersions;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.util.HtmlUtils;

import javax.validation.Valid;
import javax.validation.constraints.*;
import java.util.*;

@RestController
@RequestMapping("/admin/editorial")
@RequiredArgsConstructor
public class EditorialController {
    private static final String KIND = "generated";
    private static final String READ = "hasAnyAuthority('content:generate','content:review')";
    private static final String REVIEW = "hasAuthority('content:review')";
    private static final String SOURCES = " FROM content_items i JOIN core_modules m ON m.module_key=i.module_key "
            + "WHERE i.status=1 AND i.deleted=0 AND m.status=1 AND m.deleted=0 AND (i.category_id IS NULL OR EXISTS "
            + "(SELECT 1 FROM content_categories c WHERE c.id=i.category_id AND c.module_key=i.module_key AND c.status=1 AND c.deleted=0))";
    private final EditorialVersions versions;
    private final JdbcTemplate jdbc;
    private final ContentHistory history;
    private final UserMapper users;

    private long actor() {
        return users.findByUsername(SecurityContextHolder.getContext().getAuthentication().getName()).getId();
    }

    @Data
    public static class Draft {
        @NotNull @Positive private Long sourceId;
        @NotBlank @Pattern(regexp="article|faq|case|outline|analysis") private String format;
        @NotBlank @Size(max=200) private String title;
        @NotBlank @Size(max=16000) private String body;
        @Size(max=50) private String module;
        @Positive private Long category;
        private UUID target;
    }

    @GetMapping
    @PreAuthorize(READ)
    public Result<Map<String,Object>> list() {
        Map<String,Object> response = new LinkedHashMap<>();
        response.put("versions",versions.list(KIND,actor()));
        response.put("sources",jdbc.queryForList("SELECT i.id,i.title,i.module_key AS module"+SOURCES+" ORDER BY i.id DESC"));
        response.put("destinations",jdbc.queryForList("SELECT m.module_key AS module,m.module_name AS label,c.id AS category,c.name "
                + "FROM core_modules m LEFT JOIN content_categories c ON c.module_key=m.module_key AND c.status=1 AND c.deleted=0 "
                + "WHERE m.status=1 AND m.deleted=0 AND (m.is_system=0 OR m.module_key IN ('products','articles','solutions','cases','resources')) ORDER BY m.sort_order,c.sort_order"));
        return Result.success(response);
    }

    private void validate(Draft d) {
        if (jdbc.queryForList("SELECT i.id"+SOURCES+" AND i.id=? FOR SHARE OF i,m",d.sourceId).isEmpty())
            throw new BusinessException(409,"原始资料未公开");
        if ("faq".equals(d.format)) {
            d.module=null;
            d.category=null;
        } else if (jdbc.queryForList("SELECT id FROM core_modules WHERE status=1 AND deleted=0 AND (is_system=0 OR module_key IN ('products','articles','solutions','cases','resources')) AND module_key=? FOR SHARE",d.module).isEmpty()
                || (d.category!=null && jdbc.queryForList("SELECT id FROM content_categories WHERE module_key=? AND id=? AND status=1 AND deleted=0 FOR SHARE",d.module,d.category).isEmpty()))
            throw new BusinessException(409,"请选择有效的栏目和分类");
        if (d.title.contains("<") || d.body.contains("<")) throw new BusinessException(400,"请提交纯文本");
    }

    @PostMapping
    @Transactional
    @PreAuthorize("hasAuthority('content:generate')")
    public Result<Long> save(@Valid @RequestBody Draft draft) {
        validate(draft);
        if (draft.target==null) draft.target=UUID.randomUUID();
        else if (jdbc.queryForList("SELECT id FROM editorial_versions WHERE kind=? AND target=? "
                + "AND payload::jsonb->>'format'=? AND coalesce(payload::jsonb->>'module','')=coalesce(?,'') LIMIT 1",
                KIND,draft.target.toString(),draft.format,draft.module).isEmpty())
            throw new BusinessException(409,"修订不得改变栏目或类型");
        return Result.success(versions.draft(KIND,draft.target.toString(),null,draft,actor(),false));
    }

    @PostMapping("/{id}/reject")
    @PreAuthorize(REVIEW)
    public Result<Void> reject(@PathVariable long id) {
        versions.reject(KIND,id,actor());
        return Result.success(null);
    }

    @PostMapping("/{id}/restore")
    @PreAuthorize(REVIEW)
    public Result<Long> restore(@PathVariable long id) {
        return Result.success(versions.restore(KIND,id,actor()));
    }

    @PostMapping("/{id}/publish")
    @Transactional
    @PreAuthorize(REVIEW)
    public Result<Long> publish(@PathVariable long id) {
        Draft d=versions.approve(KIND,id,actor(),Draft.class);
        validate(d);
        boolean faq="faq".equals(d.format);
        String key=d.target.toString();
        List<Long> ids=jdbc.queryForList("SELECT record_id FROM editorial_outputs WHERE target=? AND is_faq=? FOR UPDATE",Long.class,key,faq);
        long record;
        String html="<p>"+HtmlUtils.htmlEscape(d.body).replace("\n","<br>")+"</p>";
        String summary=d.body.substring(0,d.body.offsetByCodePoints(0,Math.min(180,d.body.codePointCount(0,d.body.length()))));
        if (ids.isEmpty()) {
            if (faq) record=jdbc.queryForObject("INSERT INTO faqs(question,answer,status) VALUES (?,?,1) RETURNING id",Long.class,d.title,d.body);
            else record=jdbc.queryForObject("INSERT INTO content_items(module_key,slug,category_id,title,summary,content,status,published_at) "
                    + "VALUES (?,?,?,?,?,?,1,now() AT TIME ZONE 'Asia/Shanghai') RETURNING id",
                    Long.class,d.module,"reviewed-"+key,d.category,d.title,summary,html);
            jdbc.update("INSERT INTO editorial_outputs(target,is_faq,record_id) VALUES (?,?,?)",key,faq,record);
        } else {
            record=ids.get(0);
            if (!faq) history.capture(record,true);
            int changed=faq ? jdbc.update("UPDATE faqs SET question=?,answer=?,status=1 WHERE id=? AND deleted=0",d.title,d.body,record)
                    : jdbc.update("UPDATE content_items SET title=?,summary=?,content=?,category_id=?,status=1,published_at=now() AT TIME ZONE 'Asia/Shanghai' "
                        + "WHERE id=? AND module_key=? AND deleted=0",d.title,summary,html,d.category,record,d.module);
            if (changed!=1) throw new BusinessException(409,"已删除的内容不能重新发布");
        }
        if (!faq) history.capture(record,false);
        return Result.success(record);
    }
}
