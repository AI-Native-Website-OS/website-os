package com.sinounion.security;

import com.sinounion.common.BusinessException;
import com.sinounion.entity.User;
import com.sinounion.mapper.UserMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class LeadAccessTest {
    private final UserMapper users = mock(UserMapper.class);

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private LeadAccess as(String currentRole, String type, int status, String... permissions) {
        User user = new User();
        user.setId(42L);
        user.setRole(currentRole);
        user.setUserType(type);
        user.setStatus(status);
        when(users.findByUsername("test")).thenReturn(user);
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                "test", null, AuthorityUtils.createAuthorityList(permissions)));
        return new LeadAccess(users);
    }

    private void denied(LeadAccess access) {
        assertEquals(Long.valueOf(0), access.statsOwner());
        assertEquals(Integer.valueOf(403), assertThrows(BusinessException.class, access::owner).getCode());
    }

    @Test
    void accessRequiresActiveInternalIdentityAndMatchingCurrentRole() {
        denied(new LeadAccess(users));
        denied(as("SALES", "INTERNAL", 0, "ROLE_SALES", "lead:view"));
        denied(as("SALES", "EXTERNAL", 1, "ROLE_SALES", "lead:view"));
        denied(as("SUPER_ADMIN", "INTERNAL", 1, "ROLE_SALES", "lead:view"));
        denied(as("SALES", "INTERNAL", 1, "ROLE_SALES", "lead:assign"));
        denied(as("TECH", "INTERNAL", 1, "ROLE_TECH", "lead:view"));
    }

    @Test
    void onlyAdministratorCanAssignEvenWhenSalesHasFunctionPermission() {
        LeadAccess sales = as("SALES", "INTERNAL", 1, "ROLE_SALES", "lead:view", "lead:assign");
        assertEquals(Long.valueOf(42), sales.owner());
        assertThrows(BusinessException.class, sales::requireAdmin);
        LeadAccess admin = as("SUPER_ADMIN", "INTERNAL", 1, "ROLE_SUPER_ADMIN", "lead:view");
        assertNull(admin.owner());
        assertDoesNotThrow(admin::requireAdmin);
    }
}
