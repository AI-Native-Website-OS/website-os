package com.sinounion.config;

import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StreamUtils;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Java owns schema creation and upgrades. The lock spans the entire transaction. */
@Component
public class SqlSchemaBootstrap {

    private static final String SCRIPT_LOCATION = "sinounion.sql";

    /** 匹配 CREATE TABLE [IF NOT EXISTS] <name> ( ，表名不区分大小写，支持可选双引号。 */
    private static final Pattern CREATE_TABLE_PATTERN = Pattern.compile(
            "(?is)^\\s*CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?\"?([A-Za-z_][A-Za-z0-9_]*)\"?\\s*\\(");

    private final JdbcTemplate jdbcTemplate;

    public SqlSchemaBootstrap(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Transactional
    public void bootstrap() {
        jdbcTemplate.execute("SELECT pg_advisory_xact_lock(2100001)");
        jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS website_schema_history ("
                + "version VARCHAR(64) PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())");
        List<String> statements;
        try {
            statements = splitStatements(loadScript());
        } catch (IOException e) {
            throw new IllegalStateException("Cannot read " + SCRIPT_LOCATION, e);
        }

        boolean firstRun = !tableExists("users") && !tableExists("system_secrets")
                && !tableExists("system_configs");
        // The extension precedes vector columns. Indexes and comments need all legacy columns first.
        for (String statement : statements) {
            if (parseCreateTable(statement) != null || isExtension(statement)) {
                jdbcTemplate.execute(statement);
            }
        }
        ensureColumns(statements);
        Integer vectors = jdbcTemplate.queryForObject("SELECT count(*) FROM information_schema.columns "
                + "WHERE table_schema='public' AND table_name IN ('knowledge_chunks','forbidden_topic_examples') "
                + "AND column_name='embedding' AND udt_name='vector'", Integer.class);
        if (!Integer.valueOf(2).equals(vectors)) {
            throw new IllegalStateException("Incompatible embedding type. Review the vector migration before startup.");
        }
        for (String statement : statements) {
            if (parseCreateTable(statement) == null && !isInsert(statement) && !isExtension(statement)) {
                jdbcTemplate.execute(statement);
            }
        }
        recordVersion("2.1.0-01");
        if (!hasVersion("2.1.0-02")) {
            int upgraded = 0;
            for (String statement : statements) {
                if (!isInsert(statement)) continue;
                boolean upgrade = statement.contains("-- upgrade-seed: 2.1.0-02");
                if (upgrade) upgraded++;
                if (firstRun || upgrade) jdbcTemplate.execute(statement);
            }
            if (upgraded != 2) throw new IllegalStateException("Missing or ambiguous 2.1.0-02 seeds");
            jdbcTemplate.update("INSERT INTO knowledge_bases (name, description) "
                    + "SELECT '网站内容', '同步的产品、方案、案例、文章等网站内容' "
                    + "WHERE NOT EXISTS (SELECT 1 FROM knowledge_bases) ON CONFLICT DO NOTHING");
            recordVersion("2.1.0-02");
        }
        jdbcTemplate.execute("SELECT job_title, action_type, resource_title FROM leads WHERE false");
        recordVersion("2.1.0-03");
        recordVersion("2.1.0-04");
        recordVersion("2.1.0-05");
        jdbcTemplate.execute("SELECT processing_status, question_id FROM ai_message WHERE false");
        recordVersion("2.1.0-06");
        jdbcTemplate.execute("SELECT site_code, group_name, public_enabled FROM knowledge_bases WHERE false");
        recordVersion("2.1.0-07");
        if (!hasVersion("2.1.0-08")) {
            jdbcTemplate.update("INSERT INTO permissions (code, name, module, description) VALUES "
                    + "('facts:edit','编辑事实','seo','起草或修订 AI Facts'),"
                    + "('facts:review','审核事实','seo','审核发布或撤回 AI Facts') ON CONFLICT (code) DO NOTHING");
            recordVersion("2.1.0-08");
        }
        if (!hasVersion("2.1.0-09")) {
            jdbcTemplate.update("INSERT INTO permissions (code,name,module,description) VALUES "
                    + "('seo:review','审核 SEO/GEO','seo','审核发布或回退页面元数据') ON CONFLICT (code) DO NOTHING");
            recordVersion("2.1.0-09");
        }
        jdbcTemplate.execute("SELECT decision FROM ai_message WHERE false");
        recordVersion("2.1.0-10");
        if (!hasVersion("2.1.0-11")) {
            jdbcTemplate.update("INSERT INTO permissions(code,name,module,description) VALUES "
                    + "('content:generate','生成稿件','content','生成和提交待审稿件'),"
                    + "('content:review','审核稿件','content','发布、驳回或发起回滚') ON CONFLICT (code) DO NOTHING");
        }
        recordVersion("2.1.0-11");
        if (!hasVersion("2.1.0-12")) {
            jdbcTemplate.execute("ALTER TABLE ai_facts DROP CONSTRAINT IF EXISTS separate_fact_review, "
                    + "DROP CONSTRAINT IF EXISTS published_fact_review, ADD CONSTRAINT published_fact_review "
                    + "CHECK (published_at IS NULL OR reviewer_id IS NOT NULL)");
            jdbcTemplate.execute("ALTER TABLE editorial_versions DROP CONSTRAINT IF EXISTS independent_review, "
                    + "ADD CONSTRAINT independent_review CHECK (kind = 'seo' OR reviewer_id IS NULL OR reviewer_id <> author_id)");
            recordVersion("2.1.0-12");
        }
        recordVersion("2.1.0-13");
        if (!hasVersion("2.1.0-14")) {
            jdbcTemplate.execute("ALTER TABLE editorial_versions DROP CONSTRAINT IF EXISTS independent_review, "
                    + "ADD CONSTRAINT independent_review CHECK (kind IN ('seo','generated') "
                    + "OR reviewer_id IS NULL OR reviewer_id <> author_id)");
            recordVersion("2.1.0-14");
        }
        jdbcTemplate.update("INSERT INTO role_permissions (role, permission_id) "
                + "SELECT 'SUPER_ADMIN', id FROM permissions ON CONFLICT (role, permission_id) DO NOTHING");
    }

    private boolean hasVersion(String version) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM website_schema_history WHERE version=?)", Boolean.class, version));
    }

    private void recordVersion(String version) {
        jdbcTemplate.update("INSERT INTO website_schema_history(version) VALUES (?) ON CONFLICT DO NOTHING", version);
    }

    /** 对脚本中每个 CREATE TABLE，为已存在表补齐缺失的列。 */
    private void ensureColumns(List<String> statements) {
        Map<String, Set<String>> existingColumns = loadColumns();
        Set<String> primaryKeys = new HashSet<>(jdbcTemplate.queryForList(
                "SELECT k.table_name || '.' || k.column_name FROM information_schema.key_column_usage k "
                + "JOIN information_schema.table_constraints c USING (constraint_catalog, constraint_schema, "
                + "constraint_name, table_schema, table_name) WHERE c.constraint_type='PRIMARY KEY' "
                + "AND k.table_schema='public'", String.class));
        for (String stmt : statements) {
            CreateTable ct = parseCreateTable(stmt);
            if (ct == null) continue;
            Set<String> cols = existingColumns.get(ct.table);
            for (ColumnDef col : ct.columns) {
                if (col.primaryKey && !primaryKeys.contains(ct.table + "." + col.name)) {
                    throw new IllegalStateException("Missing required primary key: " + ct.table + "." + col.name);
                }
                if (cols != null && cols.contains(col.name)) continue;
                if (col.definition.isEmpty()) continue;
                String sql = "ALTER TABLE " + ct.table + " ADD COLUMN IF NOT EXISTS " + col.name + " " + col.definition;
                jdbcTemplate.execute(sql);
            }
        }
    }

    private Map<String, Set<String>> loadColumns() {
        Map<String, Set<String>> columns = new HashMap<>();
        jdbcTemplate.query("SELECT table_name, column_name FROM information_schema.columns "
                + "WHERE table_schema = 'public'", rs -> {
            columns.computeIfAbsent(rs.getString(1), key -> new HashSet<>()).add(rs.getString(2));
        });
        return columns;
    }

    private static boolean isExtension(String statement) {
        return stripComments(statement).trim().toUpperCase(Locale.ROOT).startsWith("CREATE EXTENSION ");
    }

    private boolean tableExists(String table) {
        return Boolean.TRUE.equals(jdbcTemplate.queryForObject(
                "SELECT to_regclass(?) IS NOT NULL", Boolean.class, "public." + table));
    }

    private String loadScript() throws IOException {
        ClassPathResource resource = new ClassPathResource(SCRIPT_LOCATION);
        try (InputStream in = resource.getInputStream()) {
            return StreamUtils.copyToString(in, StandardCharsets.UTF_8);
        }
    }

    // ────────────────────────── SQL 解析（无副作用，便于单测） ──────────────────────────

    /** 将整段脚本按顶层分号切分为语句；正确处理注释、字符串、双引号标识符与 $$/$tag$ 块。 */
    static List<String> splitStatements(String script) {
        List<String> statements = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        int n = script.length();
        int i = 0;
        while (i < n) {
            char c = script.charAt(i);

            if (c == '-' && i + 1 < n && script.charAt(i + 1) == '-') {
                int end = script.indexOf('\n', i);
                end = end < 0 ? n : end;
                current.append(script, i, end);
                i = end;
                continue;
            }
            if (c == '/' && i + 1 < n && script.charAt(i + 1) == '*') {
                int end = script.indexOf("*/", i + 2);
                end = end < 0 ? n : end + 2;
                current.append(script, i, end);
                i = end;
                continue;
            }
            if (c == '\'' || c == '"') {
                int end = skipQuoted(script, i, c);
                current.append(script, i, end);
                i = end;
                continue;
            }
            if (c == '$') {
                int end = skipDollar(script, i);
                if (end > i) {
                    current.append(script, i, end);
                    i = end;
                    continue;
                }
            }
            if (c == ';') {
                addStatement(statements, current.toString());
                current.setLength(0);
                i++;
                continue;
            }
            current.append(c);
            i++;
        }
        addStatement(statements, current.toString());
        return statements;
    }

    private static void addStatement(List<String> out, String raw) {
        String stmt = raw.trim();
        if (!stmt.isEmpty() && !stripComments(stmt).trim().isEmpty()) {
            out.add(stmt);
        }
    }

    /** 语句首关键字是否为 INSERT（忽略前置注释）。 */
    static boolean isInsert(String stmt) {
        return "INSERT".equalsIgnoreCase(firstKeyword(stmt));
    }

    private static String firstKeyword(String stmt) {
        String s = stripComments(stmt);
        int i = 0;
        int n = s.length();
        while (i < n && !Character.isLetter(s.charAt(i))) i++;
        int j = i;
        while (j < n && Character.isLetter(s.charAt(j))) j++;
        return s.substring(i, j);
    }

    /** 去除行注释与块注释（用于分类/解析；语句执行时保留原始文本）。 */
    static String stripComments(String sql) {
        StringBuilder sb = new StringBuilder();
        int n = sql.length();
        int i = 0;
        while (i < n) {
            char c = sql.charAt(i);
            if (c == '-' && i + 1 < n && sql.charAt(i + 1) == '-') {
                int end = sql.indexOf('\n', i);
                i = end < 0 ? n : end;
                sb.append('\n');
                continue;
            }
            if (c == '/' && i + 1 < n && sql.charAt(i + 1) == '*') {
                int end = sql.indexOf("*/", i + 2);
                i = end < 0 ? n : end + 2;
                continue;
            }
            sb.append(c);
            i++;
        }
        return sb.toString();
    }

    /** 解析 CREATE TABLE 语句；非 CREATE TABLE 返回 null。 */
    static CreateTable parseCreateTable(String stmt) {
        String clean = stripComments(stmt).trim();
        Matcher m = CREATE_TABLE_PATTERN.matcher(clean);
        if (!m.find()) return null;
        String table = m.group(1).toLowerCase(Locale.ROOT);
        int openIdx = clean.indexOf('(', m.start());
        if (openIdx < 0) return null;
        int closeIdx = matchingParenEnd(clean, openIdx);
        if (closeIdx < 0) return null;
        String body = clean.substring(openIdx + 1, closeIdx);

        List<ColumnDef> columns = new ArrayList<>();
        for (String part : splitTopLevelCommas(body)) {
            String p = part.trim();
            if (p.isEmpty()) continue;
            String upper = p.toUpperCase(Locale.ROOT);
            if (upper.startsWith("CONSTRAINT") || upper.startsWith("PRIMARY")
                    || upper.startsWith("UNIQUE") || upper.startsWith("FOREIGN")
                    || upper.startsWith("CHECK") || upper.startsWith("EXCLUDE")) {
                continue;
            }
            int ws = firstWhitespace(p);
            String name = (ws < 0 ? p : p.substring(0, ws)).replace("\"", "").toLowerCase(Locale.ROOT);
            String definition = ws < 0 ? "" : p.substring(ws + 1).trim();
            boolean primaryKey = definition.toUpperCase(Locale.ROOT).contains("PRIMARY KEY");
            columns.add(new ColumnDef(name, definition, primaryKey));
        }
        return new CreateTable(table, columns);
    }

    private static int firstWhitespace(String s) {
        for (int i = 0; i < s.length(); i++) {
            if (Character.isWhitespace(s.charAt(i))) return i;
        }
        return -1;
    }

    /** 找到与 openIdx 处 '(' 匹配的 ')' 的下标。 */
    private static int matchingParenEnd(String s, int openIdx) {
        int depth = 0;
        int i = openIdx;
        int n = s.length();
        while (i < n) {
            char c = s.charAt(i);
            if (c == '\'' || c == '"') {
                i = skipQuoted(s, i, c);
                continue;
            }
            if (c == '$') {
                int end = skipDollar(s, i);
                if (end > i) {
                    i = end;
                    continue;
                }
            }
            if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
                if (depth == 0) return i;
            }
            i++;
        }
        return -1;
    }

    /** 按顶层逗号切分（忽略括号内、字符串内、$$ 块内的逗号）。 */
    private static List<String> splitTopLevelCommas(String body) {
        List<String> parts = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        int depth = 0;
        int i = 0;
        int n = body.length();
        while (i < n) {
            char c = body.charAt(i);
            if (c == '\'' || c == '"') {
                int end = skipQuoted(body, i, c);
                cur.append(body, i, end);
                i = end;
                continue;
            }
            if (c == '$') {
                int end = skipDollar(body, i);
                if (end > i) {
                    cur.append(body, i, end);
                    i = end;
                    continue;
                }
            }
            if (c == '(') {
                depth++;
            } else if (c == ')') {
                depth--;
            } else if (c == ',' && depth == 0) {
                parts.add(cur.toString());
                cur.setLength(0);
                i++;
                continue;
            }
            cur.append(c);
            i++;
        }
        parts.add(cur.toString());
        return parts;
    }

    /** 跳过带引号文本（'' 或 "" 转义），返回结束引号后的下标。 */
    private static int skipQuoted(String s, int start, char quote) {
        int j = start + 1;
        int n = s.length();
        while (j < n) {
            if (s.charAt(j) == quote) {
                if (j + 1 < n && s.charAt(j + 1) == quote) {
                    j += 2;
                    continue;
                }
                return j + 1;
            }
            j++;
        }
        return n;
    }

    /** 若 start 处是 $$/$tag$ 起始，返回其结束下标；否则返回 -1。 */
    private static int skipDollar(String s, int start) {
        int tagEnd = dollarTagEnd(s, start);
        if (tagEnd <= start) return -1;
        String tag = s.substring(start, tagEnd);
        int close = s.indexOf(tag, tagEnd);
        return close < 0 ? s.length() : close + tag.length();
    }

    /** 识别 start 处的 $...$ 起始标签，返回标签结束（闭合 $ 之后）下标；非标签返回 -1。 */
    private static int dollarTagEnd(String s, int start) {
        int j = start + 1;
        int n = s.length();
        while (j < n) {
            char c = s.charAt(j);
            if (c == '$') return j + 1;
            if (Character.isLetterOrDigit(c) || c == '_') {
                j++;
                continue;
            }
            return -1;
        }
        return -1;
    }

    static final class CreateTable {
        final String table;
        final List<ColumnDef> columns;

        CreateTable(String table, List<ColumnDef> columns) {
            this.table = table;
            this.columns = columns;
        }
    }

    static final class ColumnDef {
        final String name;
        final String definition;
        final boolean primaryKey;

        ColumnDef(String name, String definition, boolean primaryKey) {
            this.name = name;
            this.definition = definition;
            this.primaryKey = primaryKey;
        }
    }
}
