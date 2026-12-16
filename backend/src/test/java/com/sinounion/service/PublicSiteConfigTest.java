package com.sinounion.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.entity.SystemConfig;
import com.sinounion.mapper.SystemConfigMapper;
import org.junit.jupiter.api.Test;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PublicSiteConfigTest {
    @Test void emailHasNoAccountFallbackAndPrivateKeysStayInternal() {
        SystemConfigMapper mapper = mock(SystemConfigMapper.class);
        SiteConfigService site = new SiteConfigService(mapper, new ObjectMapper());
        assertEquals("", site.getPublicConfig().get("contactEmail"));
        SystemConfig source = new SystemConfig();
        source.setConfigValue("{\"contactEmail\":\"team@example.test\",\"adminEmail\":\"staff@example.test\","
                + "\"openLinks\":[{\"label\":\"Docs\",\"url\":\"/docs\",\"userEmail\":\"staff@example.test\"}]}");
        when(mapper.findByKey("site_brand")).thenReturn(source);
        Map<String, Object> visible = site.getPublicConfig();
        assertEquals("team@example.test", visible.get("contactEmail"));
        assertTrue(visible.toString().contains("Docs"));
        assertFalse(visible.toString().contains("staff@example.test"));
        assertTrue(site.getSiteConfig().containsKey("adminEmail"));
        source.setConfigValue("{\"contactEmail\":\"demo@example.com\"}");
        assertEquals("", site.getPublicConfig().get("contactEmail"));
    }
}
