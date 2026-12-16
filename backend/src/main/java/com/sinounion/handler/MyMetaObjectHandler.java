package com.sinounion.handler;

import com.baomidou.mybatisplus.core.handlers.MetaObjectHandler;
import org.apache.ibatis.reflection.MetaObject;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import com.sinounion.entity.*;
import com.sinounion.service.ReportWindow;

@Component
public class MyMetaObjectHandler implements MetaObjectHandler {

    private LocalDateTime timestamp(MetaObject metaObject) {
        Object record = metaObject.getOriginalObject();
        if (record instanceof Lead || record instanceof LeadActivity || record instanceof PageView || record instanceof UserBehavior
                || record instanceof ContactSubmission) return LocalDateTime.now(ReportWindow.ZONE);
        return LocalDateTime.now();
    }

    @Override
    public void insertFill(MetaObject metaObject) {
        this.strictInsertFill(metaObject, "visitTime", LocalDateTime.class, timestamp(metaObject));
        this.strictInsertFill(metaObject, "createdAt", LocalDateTime.class, timestamp(metaObject));
        this.strictInsertFill(metaObject, "updatedAt", LocalDateTime.class, timestamp(metaObject));
    }

    @Override
    public void updateFill(MetaObject metaObject) {
        this.strictUpdateFill(metaObject, "updatedAt", LocalDateTime.class, timestamp(metaObject));
    }
}
