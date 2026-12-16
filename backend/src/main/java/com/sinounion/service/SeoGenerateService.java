package com.sinounion.service;

import cn.hutool.http.HttpRequest;
import cn.hutool.http.HttpResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;


/** Invalidate the AI catalog after reviewed publication. */
@Slf4j
@Service
@RequiredArgsConstructor
public class SeoGenerateService {

    @Value("${ai.service.url}")
    private String aiServiceUrl;

    private final AiRequestSigner aiRequestSigner;

    @javax.annotation.PostConstruct
    public void init() {
        if (aiServiceUrl != null) {
            aiServiceUrl = aiServiceUrl.trim();
        }
    }

    /** 通知 AI 顾问清除内容目录缓存，使 SEO/GEO 词库变更立即生效（失败仅告警）。 */
    public void notifyAiCatalogReload() {
        try {
            HttpRequest request = HttpRequest.post(aiServiceUrl + "/ai/catalog/reload")
                    .timeout(15000);
            aiRequestSigner.sign(request);
            HttpResponse response = request.execute();
            if (response.getStatus() != 200) {
                log.warn("AI catalog reload HTTP {}: {}", response.getStatus(), response.body());
            }
        } catch (Exception e) {
            log.warn("AI catalog reload call failed: {}", e.getMessage());
        }
    }
}