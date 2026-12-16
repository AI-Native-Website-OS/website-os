package com.sinounion.controller;

import com.sinounion.common.Result;
import com.sinounion.security.ChatUploadGuard;
import org.springframework.http.ResponseEntity;
import org.springframework.dao.DataAccessException;
import javax.servlet.http.HttpServletRequest;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import com.sinounion.util.UploadPathResolver;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import javax.annotation.PostConstruct;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Tag(name = "聊天文件上传", description = "AI对话文件临时上传")
@RestController
@RequestMapping("/upload/chat_temp")
public class ChatUploadController {

    @Value("${upload.path}")
    private String uploadPath;

    private String absoluteUploadPath;
    private final ChatUploadGuard quota;

    public ChatUploadController(ChatUploadGuard quota) {
        this.quota = quota;
    }

    @Value("${CHAT_UPLOAD_FILE_BYTES:20971520}")
    private long fileLimit;

    @PostConstruct
    public void init() {
        absoluteUploadPath = UploadPathResolver.resolve(uploadPath);
    }

    @Value("${upload.allowed-types}")
    private String allowedTypesConfig;

    @Operation(summary = "上传聊天文件")
    @PostMapping
    public ResponseEntity<Result<Map<String, String>>> upload(@RequestParam("file") MultipartFile file,
                                                               HttpServletRequest request) {
        if (file.isEmpty()) return error(400, "文件不能为空");
        long bytes = file.getSize();
        if (bytes > fileLimit) return error(413, "文件超过大小限制");
        List<String> allowed = Arrays.asList(allowedTypesConfig.split(","));
        String mime = detectMimeType(file);
        if (mime == null || !allowed.contains(mime)) return error(400, "不支持的文件类型");
        List<String> reservation;
        try {
            reservation = quota.reserve(request, bytes);
        } catch (DataAccessException unavailable) {
            return error(503, "暂时无法检查上传额度");
        }
        if (reservation == null) return error(429, "上传额度已用完");
        String name = UUID.randomUUID() + suffix(mime);
        Path target = Paths.get(absoluteUploadPath, "temp", name);
        try {
            Files.createDirectories(target.getParent());
            file.transferTo(target.toFile());
        } catch (IOException | RuntimeException failed) {
            try {
                Files.deleteIfExists(target);
            } catch (IOException cleanup) {
                // The temporary directory sweeper will retry removal.
            } finally {
                quota.refund(reservation, bytes);
            }
            return error(500, "保存文件失败");
        }
        Map<String, String> result = new HashMap<>();
        result.put("url", "/uploads/temp/" + name);
        result.put("name", file.getOriginalFilename());
        return ResponseEntity.ok(Result.success(result));
    }

    private ResponseEntity<Result<Map<String, String>>> error(int code, String message) {
        return ResponseEntity.status(code).body(Result.error(code, message));
    }

    private String suffix(String mime) {
        switch (mime) {
            case "image/jpeg": return ".jpg";
            case "image/png": return ".png";
            case "image/gif": return ".gif";
            case "image/webp": return ".webp";
            case "application/pdf": return ".pdf";
            case "application/msword": return ".doc";
            case "text/plain": return ".txt";
            case "text/markdown": return ".md";
            default: return ".docx";
        }
    }

    private String detectMimeType(MultipartFile file) {
        try (InputStream is = file.getInputStream()) {
            byte[] header = new byte[12];
            int read = is.read(header, 0, 12);
            if (read < 4) return null;

            if (header[0] == (byte)0xFF && header[1] == (byte)0xD8) return "image/jpeg";
            if (header[0] == (byte)0x89 && header[1] == (byte)0x50 && header[2] == (byte)0x4E && header[3] == (byte)0x47) return "image/png";
            if (header[0] == (byte)0x47 && header[1] == (byte)0x49 && header[2] == (byte)0x46) return "image/gif";
            if (header[0] == (byte)0x25 && header[1] == (byte)0x50 && header[2] == (byte)0x44 && header[3] == (byte)0x46) return "application/pdf";
            if (header[0] == (byte)0xD0 && header[1] == (byte)0xCF && header[2] == (byte)0x11 && header[3] == (byte)0xE0) return "application/msword";
            if (header[0] == (byte)0x50 && header[1] == (byte)0x4B && header[2] == (byte)0x03 && header[3] == (byte)0x04) {
                String name = file.getOriginalFilename();
                if (name != null) {
                    String lower = name.toLowerCase();
                    if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
                }
                return "application/zip";
            }
            if (header[0] == (byte)0xEF && header[1] == (byte)0xBB && header[2] == (byte)0xBF) return "text/plain";
            String textSample = new String(header, java.nio.charset.StandardCharsets.UTF_8).trim();
            if (textSample.length() > 0 && !textSample.contains("\u0000")) {
                String name = file.getOriginalFilename();
                if (name != null) {
                    String lower = name.toLowerCase();
                    if (lower.endsWith(".md")) return "text/markdown";
                    if (lower.endsWith(".txt")) return "text/plain";
                }
            }
        } catch (IOException e) {
            return null;
        }
        return null;
    }
}
