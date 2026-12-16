package com.sinounion.service;

import com.sinounion.common.BusinessException;
import com.sinounion.entity.Lead;
import com.sinounion.entity.User;
import com.sinounion.mapper.UserMapper;
import com.sinounion.util.UploadPathResolver;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriUtils;

import javax.validation.constraints.NotBlank;
import javax.validation.constraints.Pattern;
import javax.validation.constraints.Size;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class PaperService {
    private final JdbcTemplate db;
    private final LeadService leads;
    private final UserMapper users;

    @Value("${upload.path}")
    private String uploadPath;

    private static final String SOURCE = " FROM content_items i JOIN content_categories c ON c.id=i.category_id " +
            "WHERE c.module_key='resources' AND i.module_key='resources' AND " +
            "(c.slug='shendu-ziliao' OR c.name='深度资料') AND NULLIF(TRIM(i.file_path),'') IS NOT NULL ";
    private static final String LIVE = SOURCE + "AND i.id=? AND i.status=1 AND i.deleted=0 AND c.status=1 AND c.deleted=0 " +
            "AND EXISTS (SELECT 1 FROM core_modules m WHERE m.module_key=i.module_key AND m.status=1 AND m.deleted=0)";

    @Data
    public static class Form {
        @NotBlank @Size(max=100) private String name;
        @NotBlank @Size(max=200) private String company;
        @NotBlank @Pattern(regexp="1[3-9][0-9]{9}") private String phone;
        @NotBlank @Size(max=100) private String jobTitle;
        @NotBlank @Size(max=200) private String interestArea;
        private boolean nested;
        private boolean preview;
    }

    private Long account(String username) {
        User user = users.findByUsername(username);
        if (user == null || !Integer.valueOf(1).equals(user.getStatus())) throw new BusinessException(403,"账号不可用");
        return user.getId();
    }

    private Map<String,Object> item(long id, boolean lock) {
        List<Map<String,Object>> rows = db.queryForList("SELECT i.file_path,i.title,i.slug,c.slug AS category" +
                LIVE + (lock ? " FOR UPDATE OF i" : ""), id);
        if (rows.isEmpty()) throw new BusinessException(404, "资料不可用");
        return rows.get(0);
    }

    private Path root() {
        return Paths.get(UploadPathResolver.resolve(uploadPath));
    }

    private Path path(String stored) {
        String relative = stored.trim().replace('\\','/').replaceFirst("^/?(?:api/)?(?:uploads|files)/", "");
        if (relative.startsWith("/") || relative.contains(":")) throw new BusinessException(404,"资料不可用");
        Path absolute = root().resolve(relative).normalize();
        if (!absolute.startsWith(root())) throw new BusinessException(404,"资料不可用");
        return absolute;
    }

    private File existing(Map<String,Object> row) {
        try {
            Path real = path((String) row.get("file_path")).toRealPath();
            if (real.startsWith(root()) && Files.isRegularFile(real) && Files.isReadable(real)) return real.toFile();
        } catch (IOException ignored) {
            // A missing upload must not create a claim.
        }
        throw new BusinessException(404,"资料文件不可用");
    }

    // Public static resources must never serve a protected upload, including an unpublished item.
    public boolean protectedFile(File file) throws IOException {
        Path actual = file.toPath().toRealPath();
        if (!actual.startsWith(root())) return true;
        for (String stored : db.queryForList("SELECT DISTINCT i.file_path" + SOURCE, String.class)) {
            try {
                Path resource = path(stored);
                if (actual.equals(resource) || (Files.exists(resource) && Files.isSameFile(actual, resource))) return true;
            } catch (BusinessException unsupported) {
                // External assets are not served by the local upload handler.
            }
        }
        return false;
    }

    private boolean granted(Long user, long id) {
        return Boolean.TRUE.equals(db.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM paper_claims WHERE user_id=? AND content_id=?)",Boolean.class,user,id));
    }

    public boolean status(String username, long id) {
        Long user = account(username);
        existing(item(id, false));
        return granted(user,id);
    }

    @Transactional
    public void claim(String username, long id, Form form, String ip, String[] location) {
        Long user = account(username);
        Map<String,Object> row = item(id, true);
        existing(row);
        if (granted(user,id)) return;
        Lead lead = new Lead();
        lead.setName(form.name.trim());
        lead.setCompany(form.company.trim());
        lead.setPhone(form.phone);
        lead.setJobTitle(form.jobTitle.trim());
        lead.setInterestArea(form.interestArea.trim());
        lead.setIpAddress(ip);
        lead.setCountry(location[0]);
        lead.setProvince(location[1]);
        lead.setCity(location[2]);
        lead.setStatus("new");
        lead.setSource("whitepaper");
        lead.setActionType(form.preview ? "preview" : "download");
        lead.setResourceTitle((String) row.get("title"));
        String slug = UriUtils.encode((String)row.get("slug"), StandardCharsets.UTF_8);
        String source = form.nested && row.get("category") != null
                ? "/list/category/detail/?moduleKey=resources&categorySlug=" +
                    UriUtils.encode((String)row.get("category"), StandardCharsets.UTF_8) + "&slug=" + slug
                : "/list/detail/?moduleKey=resources&slug=" + slug;
        lead.setSourcePage(source.length() <= 255 ? source : "/list/detail/?moduleKey=resources");
        leads.createLead(lead);
        db.update("INSERT INTO paper_claims(user_id,content_id,lead_id) VALUES (?,?,?)",user,id,lead.getId());
    }

    public File file(String username, long id) {
        if (!granted(account(username),id)) throw new BusinessException(403,"请先填写领取信息");
        return existing(item(id, false));
    }

    @Transactional
    public void downloaded(long id) {
        db.update("INSERT INTO user_behaviors(behavior_type,target_type,target_id,created_at) " +
                "VALUES ('download','whitepaper',?,now() AT TIME ZONE 'Asia/Shanghai')", id);
        db.update("UPDATE content_items SET download_count=coalesce(download_count,0)+1 WHERE id=?",id);
    }
}
