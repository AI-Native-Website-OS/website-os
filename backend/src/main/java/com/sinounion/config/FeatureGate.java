package com.sinounion.config;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Properties;
import java.util.Set;

/** Build capabilities. A feature still requires its own user and resource checks. */
@Component
public final class FeatureGate {
    private final Set<String> enabled;

    public FeatureGate() throws IOException {
        Properties manifest = new Properties();
        try (InputStream input = new ClassPathResource("community-features.properties").getInputStream()) {
            manifest.load(input);
        }
        Set<String> features = new HashSet<>(Arrays.asList(manifest.getProperty("features", "").split(",")));
        Set<String> supported = new HashSet<>(Arrays.asList(
                "site", "cms", "leads", "analytics", "ai-consultant", "knowledge", "seo", "geo"));
        if (!"community".equals(manifest.getProperty("edition"))
                || !"1".equals(manifest.getProperty("contract")) || !features.equals(supported)) {
            throw new IllegalStateException("Invalid community feature manifest");
        }
        enabled = Collections.unmodifiableSet(features);
    }

    public boolean isEnabled(String feature) {
        return enabled.contains(feature);
    }
}
