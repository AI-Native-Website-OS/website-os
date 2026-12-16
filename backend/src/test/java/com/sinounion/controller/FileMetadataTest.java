package com.sinounion.controller;

import com.sinounion.controller.admin.AdminConfigFileController;
import com.sinounion.controller.admin.AdminFileController;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class FileMetadataTest {
    @Test void onlyLogicalFileNamesLeaveTheServer(@TempDir Path base) throws Exception {
        AdminConfigFileController config = new AdminConfigFileController();
        Path file = base.resolve("application.yml");
        ReflectionTestUtils.setField(config, "configFilePath", file.toString());
        assertEquals("配置文件不存在", config.readConfigFile().getMessage());
        Files.write(file, new byte[0]);
        assertEquals("application.yml", config.readConfigFile().getData().get("path"));
        AdminFileController seo = new AdminFileController(null);
        ReflectionTestUtils.setField(seo, "frontendPublicDir", base.toString());
        Files.write(base.resolve("robots.txt"), new byte[0]);
        assertEquals("robots.txt", seo.readRobotsTxt().getData().get("path"));
    }
}
