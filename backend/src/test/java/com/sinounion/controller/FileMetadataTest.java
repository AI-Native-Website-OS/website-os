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
        com.sinounion.service.GeoDocuments docs = org.mockito.Mockito.mock(com.sinounion.service.GeoDocuments.class);
        org.mockito.Mockito.when(docs.read("robots.txt")).thenReturn("User-agent: *");
        AdminFileController seo = new AdminFileController(docs);
        assertEquals("User-agent: *", seo.readRobotsTxt().getData().get("content"));
        assertEquals("robots.txt", seo.readRobotsTxt().getData().get("path"));
    }
}
