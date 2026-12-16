package com.sinounion.service;

import com.sinounion.common.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class ContentHistory {
    private final JdbcTemplate jdbc;
    private static final String FIELDS =
            "title,slug,category_id,group_name,summary,content,cover_image,cover_scale,file_path,file_name,"
            + "file_size,sort_order,status,is_top,scheduled_at,published_at,author,source,require_form,"
            + "seo_title,seo_description,extra_data";

    @Transactional(propagation=Propagation.MANDATORY)
    public void capture(long id,boolean baseline) {
        Authentication session=SecurityContextHolder.getContext().getAuthentication();
        String username=session==null ? null : session.getName();
        jdbc.update("INSERT INTO editorial_versions(kind,target,payload,author_id) "
                + "SELECT 'cms',?,row_to_json(item)::text,coalesce((SELECT id FROM users WHERE username=?),0) "
                + "FROM (SELECT "+FIELDS+" FROM content_items WHERE id=? AND deleted=0 FOR UPDATE) item "
                + "WHERE NOT ? OR NOT EXISTS (SELECT 1 FROM editorial_versions WHERE kind='cms' AND target=?)",
                Long.toString(id),username,id,baseline,Long.toString(id));
    }

    public List<Map<String,Object>> history(String module,long id) {
        return jdbc.queryForList("SELECT v.id,v.payload,to_char(v.created_at AT TIME ZONE 'Asia/Shanghai',"
                + "'YYYY-MM-DD HH24:MI:SS') AS created FROM editorial_versions v "
                + "JOIN content_items i ON v.target=i.id::text WHERE v.kind='cms' AND i.module_key=? "
                + "AND i.id=? AND i.deleted=0 ORDER BY v.id DESC",module,id);
    }

    @Transactional(propagation=Propagation.MANDATORY)
    public void restore(String module,long id,long version,long expected) {
        if (jdbc.queryForList("SELECT id FROM content_items WHERE module_key=? AND id=? AND deleted=0 FOR UPDATE",
                module,id).isEmpty()) throw new BusinessException(404,"内容不存在");
        int count=jdbc.update("UPDATE content_items i SET ("+FIELDS+")=(SELECT "+FIELDS.replace(",status,",",0,")
                .replace(",scheduled_at,",",NULL::timestamp,")+" FROM json_populate_record(NULL::content_items,v.payload::json)) "
                + "FROM editorial_versions v WHERE v.kind='cms' AND v.target=i.id::text AND i.id=? AND i.module_key=? "
                + "AND v.id=? AND ?=(SELECT max(id) FROM editorial_versions WHERE kind='cms' AND target=v.target)",
                id,module,version,expected);
        if (count!=1) throw new BusinessException(409,"版本不匹配，请刷新后重试");
        capture(id,false);
    }
}
