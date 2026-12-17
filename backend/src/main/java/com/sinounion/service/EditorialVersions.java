package com.sinounion.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.common.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.util.List;
import java.util.Map;

/** Immutable snapshots. The caller applies the exact reviewed payload in the same transaction. */
@Service
@RequiredArgsConstructor
public class EditorialVersions {
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;

    private long current(String kind, String target) {
        jdbc.execute("SELECT pg_advisory_xact_lock(2100900)");
        return jdbc.queryForObject("SELECT coalesce(max(id),0) FROM editorial_versions "
                + "WHERE kind=? AND target=? AND published_at IS NOT NULL", Long.class,kind,target);
    }

    private String encode(Object value) {
        try { return json.writeValueAsString(value); }
        catch (JsonProcessingException ex) { throw new IllegalArgumentException("Invalid version",ex); }
    }

    @Transactional
    public long draft(String kind, String target, Object previous, Object next, long author, boolean automatic) {
        long base = current(kind,target);
        if (base == 0 && previous != null) {
            base = jdbc.queryForObject("INSERT INTO editorial_versions(kind,target,payload,author_id,published_at) "
                    + "VALUES (?,?,?,0,now()) RETURNING id",Long.class,kind,target,encode(previous));
        }
        if (automatic && Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM editorial_versions "
                + "WHERE kind=? AND target=? AND based_on=? AND reviewer_id IS NULL AND published_at IS NULL)",Boolean.class,kind,target,base))) {
            return 0;
        }
        return jdbc.queryForObject("INSERT INTO editorial_versions(kind,target,payload,author_id,based_on) "
                + "VALUES (?,?,?,?,?) RETURNING id",Long.class,kind,target,encode(next),author,base);
    }

    public List<Map<String,Object>> list(String kind, long user) {
        return jdbc.queryForList("SELECT id,target,payload,author_id=? AS mine,published_at IS NOT NULL AS published,"
                + "to_char(created_at AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI') AS created,"
                + "reviewer_id IS NOT NULL AND published_at IS NULL AS rejected,"
                + "reviewer_id IS NULL AND based_on=coalesce(max(id) FILTER(WHERE published_at IS NOT NULL) OVER (PARTITION BY target),0) AS pending "
                + "FROM editorial_versions WHERE kind=? ORDER BY id DESC",user,kind);
    }

    @Transactional(propagation=Propagation.MANDATORY)
    public <T> T approve(String kind, long id, long user, Class<T> type) {
        Map<String,Object> row = find(kind,id);
        long base = current(kind,row.get("target").toString());
        int changed = jdbc.update("UPDATE editorial_versions SET reviewer_id=?,published_at=now() "
                + "WHERE id=? AND kind=? AND (kind IN ('seo','generated') OR author_id<>?) AND based_on=? AND reviewer_id IS NULL AND published_at IS NULL",user,id,kind,user,base);
        if (changed != 1) throw new BusinessException(409,"当前版本不可审核，请检查权限与版本状态");
        return decode(row,type);
    }

    @Transactional
    public void reject(String kind,long id,long user) {
        Map<String,Object> row=find(kind,id);
        long base=current(kind,row.get("target").toString());
        int changed=jdbc.update("UPDATE editorial_versions SET reviewer_id=? WHERE id=? AND kind=? AND (kind IN ('seo','generated') OR author_id<>?) "
                + "AND based_on=? AND reviewer_id IS NULL AND published_at IS NULL",user,id,kind,user,base);
        if (changed!=1) throw new BusinessException(409,"不可审核当前版本");
    }

    private Map<String,Object> find(String kind,long id) {
        List<Map<String,Object>> rows = jdbc.queryForList("SELECT * FROM editorial_versions WHERE id=? AND kind=?",id,kind);
        if (rows.isEmpty()) throw new BusinessException(404,"版本不存在");
        return rows.get(0);
    }

    private <T> T decode(Map<String,Object> row,Class<T> type) {
        try { return json.readValue(row.get("payload").toString(),type); }
        catch (IOException ex) { throw new IllegalStateException("Cannot read saved version",ex); }
    }

    @Transactional
    public long restore(String kind, long id, long user) {
        Map<String,Object> row = find(kind,id);
        if (row.get("published_at")==null) throw new BusinessException(400,"只能从历史发布版本发起回滚");
        return draft(kind,row.get("target").toString(),null,decode(row,Object.class),user,false);
    }
}
