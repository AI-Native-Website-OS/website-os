package com.sinounion.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sinounion.entity.ContentItem;
import org.springframework.web.util.HtmlUtils;

import java.io.IOException;

/** Text only. Callers must escape it for the destination format. */
final class SeoText {
    private SeoText() {}

    static String clean(String value) {
        if (value == null) return "";
        return HtmlUtils.htmlUnescape(value.replaceAll("(?is)<(script|style)\\b[^>]*>.*?</\\1\\s*>", " ")
                .replaceAll("<[^<>]*>", " "))
                .replaceAll("(?m)^\\s{0,3}#{1,6}\\s+", "")
                .replace("**", "").replace('\u00a0',' ').replaceAll("\\s+", " ").trim();
    }

    static String first(String... values) {
        for (String value : values) {
            if (value != null && !value.trim().isEmpty()) return value.trim();
        }
        return "";
    }

    static String body(ContentItem item, ObjectMapper mapper) {
        StringBuilder text = new StringBuilder();
        if (item.getExtraData() != null) {
            try {
                JsonNode root = mapper.readTree(item.getExtraData());
                if (root.path("sections").isArray()) {
                    for (JsonNode section : root.path("sections")) appendSection(text, section);
                } else appendSection(text, root);
            } catch (IOException ignored) { /* use legacy content */ }
        }
        return first(text.toString(), clean(item.getContent()), clean(item.getSummary()));
    }

    private static void appendSection(StringBuilder text, JsonNode section) {
        String type = section.path("sectionType").asText();
        if (!type.matches("rich_text|image_text|list|timeline|module|carousel")) return;
        JsonNode data = section.path("data");
        appendFields(text, data);
        for (String key : new String[]{"items","groups","timeline"}) {
            for (JsonNode row : data.path(key)) appendFields(text, row);
        }
    }

    private static void appendFields(StringBuilder text, JsonNode data) {
        for (String key : new String[]{"title","subtitle","description","content"}) {
            String line = clean(data.path(key).asText(""));
            if (!line.isEmpty()) text.append(line).append('\n');
        }
    }
}
