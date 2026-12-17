package com.sinounion.vo;

import com.sinounion.entity.PageView;
import lombok.Getter;

import java.net.URI;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;

/** No account, device or visitor identifiers on the traffic list, including historical rows. */
@Getter
public class VisitVO {
    private Long id;
    private String pageUrl;
    private String pageTitle;
    private String referer;
    private String refererTitle;
    private LocalDateTime visitTime;
    private boolean signedIn;
    private Integer duration;
    private String ipAddress;
    private String country;
    private String province;
    private String city;

    public VisitVO(PageView view) {
        id = view.getId();
        pageUrl = publicPath(view.getPageUrl());
        referer = source(view.getReferer());
        visitTime = view.getVisitTime();
        signedIn = view.getUserId() != null;
        duration = view.getDuration();
        ipAddress = view.getIpAddress();
        country = view.getCountry();
        province = view.getProvince();
        city = view.getCity();
    }

    public void applyPageTitles(Map<String, String> titles) {
        pageTitle = titles.get(pageUrl);
        refererTitle = titles.get(referer);
    }

    public static String publicPath(String raw) {
        if (raw == null || !raw.startsWith("/") || raw.startsWith("//")) return "/";
        try {
            URI uri = URI.create(raw);
            String path = uri.getRawPath();
            if (path.length() > 255) return "/";
            if (uri.getRawQuery() == null) return path;
            String query = Arrays.stream(uri.getRawQuery().split("&"))
                    .filter(s -> s.matches("(moduleKey|categorySlug|categoryId|slug|page|locale)=[a-zA-Z0-9._~%\\p{L}\\p{N}-]+"))
                    .collect(Collectors.joining("&"));
            return query.isEmpty() || path.length() + query.length() >= 255 ? path : path + "?" + query;
        } catch (IllegalArgumentException ex) {
            return "/";
        }
    }

    public static String source(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        if (raw.startsWith("/")) return publicPath(raw);
        try {
            URI uri = URI.create(raw);
            if (uri.getHost() == null || !("https".equalsIgnoreCase(uri.getScheme())
                    || "http".equalsIgnoreCase(uri.getScheme()))) return "";
            String origin = uri.getScheme() + "://" + uri.getHost() + (uri.getPort() < 0 ? "" : ":" + uri.getPort());
            return origin.length() <= 255 ? origin : "";
        } catch (IllegalArgumentException ex) {
            return "";
        }
    }
}
