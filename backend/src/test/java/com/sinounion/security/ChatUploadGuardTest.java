package com.sinounion.security;

import java.time.ZonedDateTime;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;

class ChatUploadGuardTest {
    @Test void shanghaiResetIsNextLocalMidnight() {
        ZonedDateTime before = ZonedDateTime.parse("2026-12-15T23:59:59+08:00[Asia/Shanghai]");
        assertEquals(before.toEpochSecond() + 1, ChatUploadGuard.expiry(before));
        assertEquals(before.toEpochSecond() + 86401, ChatUploadGuard.expiry(before.plusSeconds(1)));
    }
}
