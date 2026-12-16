package com.sinounion.config;

import com.sinounion.util.ModelConfigKeys;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import javax.annotation.PostConstruct;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;

@Slf4j
@Component
@org.springframework.context.annotation.Profile("!test")
public class DatabaseInitializer {

    private final JdbcTemplate jdbcTemplate;
    private final SqlSchemaBootstrap sqlSchemaBootstrap;

    public DatabaseInitializer(JdbcTemplate jdbcTemplate, SqlSchemaBootstrap sqlSchemaBootstrap) {
        this.jdbcTemplate = jdbcTemplate;
        this.sqlSchemaBootstrap = sqlSchemaBootstrap;
    }

    @PostConstruct
    public void init() {
        sqlSchemaBootstrap.bootstrap();
        seedModelConfigFromEnv();
    }

    /**
     * 首次启动时将当前环境中的模型配置写入 system_configs 表（仅缺失的行）。
     * 之后模型配置以数据库为准，后台修改不再写回 .env。
     */
    private void seedModelConfigFromEnv() {
        try {
            Map<String, String> envFile = readEnvFile();
            for (String key : ModelConfigKeys.DB_BACKED_KEYS) {
                Integer count = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM system_configs WHERE config_key = ?",
                        Integer.class, key);
                if (count != null && count > 0) {
                    continue;
                }
                String value = System.getProperty(key);
                if (value == null) {
                    value = envFile.get(key);
                }
                if (value == null) {
                    value = System.getenv(key);
                }
                if (value == null || value.trim().isEmpty()) {
                    continue;
                }
                jdbcTemplate.update(
                        "INSERT INTO system_configs (config_key, config_value, config_type, description) VALUES (?, ?, 'model', ?) ON CONFLICT (config_key) DO NOTHING",
                        key, value, ModelConfigKeys.DESCRIPTIONS.getOrDefault(key, "AI 模型配置"));
                log.info("Seeded model config {} into system_configs", key);
            }
        } catch (Exception e) {
            log.warn("Optional model defaults unavailable: {}", e.getClass().getSimpleName());
        }
    }

    private Map<String, String> readEnvFile() {
        String userDir = System.getProperty("user.dir");
        Path p = Paths.get(userDir, "..", ".env").normalize();
        if (!Files.exists(p)) {
            p = Paths.get(userDir, ".env").normalize();
        }
        Map<String, String> map = new HashMap<>();
        if (!Files.exists(p)) {
            return map;
        }
        try {
            for (String line : Files.readAllLines(p, StandardCharsets.UTF_8)) {
                String trimmed = line.trim();
                if (trimmed.isEmpty() || trimmed.startsWith("#")) continue;
                int eq = trimmed.indexOf('=');
                if (eq <= 0) continue;
                String key = trimmed.substring(0, eq).trim();
                String val = trimmed.substring(eq + 1).trim();
                if (!key.isEmpty()) map.put(key, val);
            }
        } catch (IOException ignored) {}
        return map;
    }
}
