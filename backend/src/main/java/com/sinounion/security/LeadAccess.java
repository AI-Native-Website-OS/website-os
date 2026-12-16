package com.sinounion.security;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.sinounion.common.BusinessException;
import com.sinounion.entity.Lead;
import com.sinounion.entity.User;
import com.sinounion.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.context.annotation.RequestScope;

/** A role never grants a missing function permission. Resolve ownership once per request. */
@Component
@RequestScope
@RequiredArgsConstructor
public class LeadAccess {
    private final UserMapper users;
    private User actor;

    private User actor() {
        if (actor != null) return actor;
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()
                || auth.getAuthorities().stream().noneMatch(a -> "lead:view".equals(a.getAuthority()))) return null;
        User user = users.findByUsername(auth.getName());
        if (user == null || !Integer.valueOf(1).equals(user.getStatus()) || !"INTERNAL".equals(user.getUserType())) return null;
        if (auth.getAuthorities().stream().noneMatch(a -> ("ROLE_" + user.getRole()).equals(a.getAuthority()))) return null;
        actor = user;
        return user;
    }

    // Mixed dashboards keep unrelated statistics. Null means all, zero means no leads.
    public Long statsOwner() {
        User user = actor();
        if (user == null) return 0L;
        if ("SUPER_ADMIN".equals(user.getRole())) return null;
        if ("SALES".equals(user.getRole()) && user.getId() > 0) return user.getId();
        return 0L;
    }

    public Long owner() {
        Long owner = statsOwner();
        if (Long.valueOf(0).equals(owner)) throw new BusinessException(403, "无权访问线索");
        return owner;
    }

    public Long actorId() {
        owner();
        return actor().getId();
    }

    public void requireAdmin() {
        if (owner() != null) throw new BusinessException(403, "仅超级管理员可分配线索");
    }

    public LambdaQueryWrapper<Lead> scope() {
        Long owner = owner();
        return new LambdaQueryWrapper<Lead>().eq(owner != null, Lead::getAssignedTo, owner);
    }

    public LambdaQueryWrapper<Lead> statsScope() {
        Long owner = statsOwner();
        if (Long.valueOf(0).equals(owner)) return new LambdaQueryWrapper<Lead>().apply("1 = 0");
        return new LambdaQueryWrapper<Lead>().eq(owner != null, Lead::getAssignedTo, owner);
    }
}
