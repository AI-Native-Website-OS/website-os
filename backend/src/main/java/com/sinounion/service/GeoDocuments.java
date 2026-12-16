package com.sinounion.service;

import com.sinounion.common.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import java.io.StringReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class GeoDocuments {
    private final GeoSyncService generator;
    private final SeoSyncService seo;
    private final JdbcTemplate jdbc;

    public static class Change {
        public String version;
        public String body;
        public boolean automatic;
    }

    public static class FileState {
        public final String generated;
        public final String version;
        public final String manual;
        public final boolean active;

        FileState(String generated, long id, String source, String manual) {
            this.generated = generated;
            String hash = digest(generated);
            this.version = id + "-" + hash;
            this.manual = manual;
            this.active = manual != null && hash.equals(source);
        }

        String current() {
            return active ? manual : generated;
        }
    }

    private static String digest(String value) {
        try {
            byte[] bytes = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    private Map<String,FileState> states() {
        GeoSyncService.GeoFilesContent files = generator.generate();
        Map<String,String> generated = new LinkedHashMap<>();
        generated.put("llmsTxt", files.llmsTxt);
        generated.put("llmsFullTxt", files.llmsFullTxt);
        generated.put("robotsTxt", files.robotsTxt);
        generated.put("sitemapXml", files.sitemapXml);
        Map<String,FileState> states = new LinkedHashMap<>();
        generated.forEach((key, body) -> states.put(key, new FileState(body, 0, null, null)));
        jdbc.query("SELECT DISTINCT ON (file_key) file_key,id,source_hash,body "
                + "FROM geo_document_versions ORDER BY file_key,id DESC", rs -> {
            String key = rs.getString(1);
            states.put(key, new FileState(generated.get(key), rs.getLong(2), rs.getString(3), rs.getString(4)));
        });
        return states;
    }

    public String read(String name) {
        switch (name) {
            case "llms.txt": return states().get("llmsTxt").current();
            case "llms-full.txt": return states().get("llmsFullTxt").current();
            case "robots.txt": return states().get("robotsTxt").current();
            case "sitemap.xml": return states().get("sitemapXml").current();
            default: return null;
        }
    }

    public Map<String,Object> preview() {
        Map<String,FileState> files = states();
        Map<String,Object> result = new LinkedHashMap<>();
        files.forEach((key, file) -> result.put(key, file.current()));
        result.put("versions", files);
        return result;
    }

    @Transactional
    public Map<String,Object> publish(Map<String,Change> changes, long user) {
        if (changes.isEmpty() || changes.size() > 4) throw invalid();
        // Serialize with SEO publication, then compare only the submitted files.
        jdbc.execute("SELECT pg_advisory_xact_lock(2100900)");
        Map<String,FileState> files = states();
        changes.forEach((key, change) -> {
            FileState file = files.get(key);
            if (file == null || change == null || change.automatic != (change.body == null)) throw invalid();
            if (!file.version.equals(change.version)) {
                throw new BusinessException(409,"文件已更新，请刷新后重新核对");
            }
            if (!change.automatic) {
                String body = change.body;
                if (body.trim().isEmpty() || body.indexOf('\0') >= 0 ||
                        body.getBytes(StandardCharsets.UTF_8).length > 1024 * 1024) throw invalid();
                if ("sitemapXml".equals(key)) validateSitemap(body);
            }
            jdbc.update("INSERT INTO geo_document_versions(file_key,source_hash,body,publisher_id) VALUES (?,?,?,?)",
                    key,digest(file.generated),change.body,user);
        });
        return preview();
    }

    private static BusinessException invalid() {
        return new BusinessException(400,"请检查文件内容、长度或站点地图格式");
    }

    private void validateSitemap(String xml) {
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        String base = seo.currentBaseUrl();
        try {
            XMLStreamReader reader = factory.createXMLStreamReader(new StringReader(xml));
            try {
                int depth = 0;
                boolean hasLocation = false;
                while (reader.hasNext()) {
                    int event = reader.next();
                    if (event == XMLStreamConstants.DTD || event == XMLStreamConstants.PROCESSING_INSTRUCTION) throw invalid();
                    if (event == XMLStreamConstants.END_ELEMENT) {
                        if (depth == 2 && !hasLocation) throw invalid();
                        depth--;
                    } else if (event == XMLStreamConstants.START_ELEMENT) {
                        String tag = reader.getLocalName();
                        if (!"http://www.sitemaps.org/schemas/sitemap/0.9".equals(reader.getNamespaceURI())) throw invalid();
                        depth++;
                        if (depth == 1 && "urlset".equals(tag)) continue;
                        if (depth == 2 && "url".equals(tag)) {
                            hasLocation = false;
                            continue;
                        }
                        if (depth != 3 || !tag.matches("loc|lastmod|changefreq|priority")) throw invalid();
                        String text = reader.getElementText().trim();
                        depth--;
                        if ("loc".equals(tag)) {
                            if (hasLocation || base.isEmpty() || !text.startsWith(base + "/")
                                    || URI.create(text).getFragment() != null) throw invalid();
                            hasLocation = true;
                        }
                    } else if (reader.isCharacters() && !reader.isWhiteSpace()) throw invalid();
                }
            } finally {
                reader.close();
            }
        } catch (XMLStreamException | IllegalArgumentException ex) {
            throw invalid();
        }
    }
}
