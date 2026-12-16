package com.sinounion.config;

import com.sinounion.translation.LocaleInterceptor;
import com.sinounion.security.TrackingGuard;
import com.sinounion.util.UploadPathResolver;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.embedded.tomcat.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import javax.annotation.PostConstruct;

@Configuration
@RequiredArgsConstructor
public class WebMvcConfig implements WebMvcConfigurer {

    private final LocaleInterceptor localeInterceptor;
    private final TrackingGuard trackingGuard;
    private final com.sinounion.service.PaperService papers;

    @Value("${upload.path}")
    private String uploadPath;

    private String absoluteUploadPath;

    @PostConstruct
    public void init() {
        absoluteUploadPath = UploadPathResolver.resolve(uploadPath);
    }

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/uploads/**")
                .addResourceLocations("file:" + absoluteUploadPath + "/")
                .resourceChain(false).addResolver(new org.springframework.web.servlet.resource.PathResourceResolver() {
                    @Override
                    protected org.springframework.core.io.Resource getResource(String path,
                            org.springframework.core.io.Resource location) throws java.io.IOException {
                        org.springframework.core.io.Resource resource = super.getResource(path, location);
                        return resource != null && !papers.protectedFile(resource.getFile()) ? resource : null;
                    }
                });
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(trackingGuard).addPathPatterns("/stats/page-view", "/stats/behavior", "/stats/page-leave");
        registry.addInterceptor(localeInterceptor).addPathPatterns("/**");
    }

    /**
     * 补充 .md 的 MIME 映射：Tomcat 默认不识别该扩展名，
     * 静态资源处理器会回退为 application/octet-stream；此处注册后按 text/markdown 返回。
     */
    @Bean
    public WebServerFactoryCustomizer<TomcatServletWebServerFactory> uploadMimeTypeCustomizer() {
        return factory -> factory.addContextCustomizers(context -> {
            context.addMimeMapping("md", "text/markdown");
            context.addMimeMapping("markdown", "text/markdown");
        });
    }
}
