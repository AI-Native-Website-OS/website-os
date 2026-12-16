package com.sinounion.controller;

import com.sinounion.common.Result;
import com.sinounion.entity.Lead;
import com.sinounion.entity.User;
import com.sinounion.mapper.UserMapper;
import com.sinounion.service.LeadService;
import com.sinounion.util.ClientIpResolver;
import com.sinounion.util.IpLocationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import javax.validation.Valid;

/**
 * 前台公开线索接口：仅保留访客提交线索所需的最小写入能力。
 * 线索的查询、状态更新、指派、跟进记录等管理操作统一由 {@link com.sinounion.controller.admin.AdminLeadController}
 * 在 /admin/leads 下提供并做权限校验，避免匿名用户读写全部线索。
 */
@Tag(name = "线索管理", description = "前台线索提交接口")
@RestController
@RequestMapping("/leads")
@RequiredArgsConstructor
public class LeadController {

    private final LeadService leadService;
    private final IpLocationService ipLocationService;
    private final UserMapper userMapper;
    private final ClientIpResolver clientIpResolver;

    @Operation(summary = "创建线索")
    @PostMapping
    @org.springframework.transaction.annotation.Transactional
    public Result<Lead> createLead(@Valid @RequestBody Lead lead, HttpServletRequest request, Authentication authentication) {
        if ("ai_chat".equals(lead.getSource())) {
            if (!Boolean.TRUE.equals(lead.getSummaryConfirmed()) ||
                    !StringUtils.hasText(lead.getRequirement()) || lead.getRequirement().length() > 1500 ||
                    !StringUtils.hasText(lead.getName()) || !StringUtils.hasText(lead.getPhone())) {
                return Result.error(400, "advisor_summary_required");
            }
            lead.setRequirement(lead.getRequirement().trim());
        }
        lead.setId(null);
        lead.setActionType("consultation");
        lead.setResourceTitle(null);
        lead.setAssignedTo(null);
        lead.setStatus("new");
        lead.setFollowUpNote(null);
        lead.setCreatedAt(null);
        lead.setUpdatedAt(null);
        lead.setScore(null);
        enrichClientIp(lead, request);
        // 登录用户联系信息以账号为准，忽略前端传值，避免更换姓名/公司/手机/邮箱绕过防重复提交
        applyAuthenticatedIdentity(lead, authentication);
        String previousTitle = null;
        if ("content-cta".equals(lead.getSource()) && lead.getContentId() != null) {
            previousTitle = leadService.lockPublishedTitle(lead.getContentId());
            lead.setSourcePage(com.sinounion.vo.VisitVO.publicPath(lead.getSourcePage()));
        }
        boolean hasSourcePage = lead.getSourcePage() != null && !lead.getSourcePage().isEmpty();
        if (hasSourcePage) {
            // 同一详情页已提交且后台未处理（status=new）时禁止重复提交：IP/手机/邮箱任一命中即拦截，
            // 避免仅更换姓名/公司/手机/邮箱绕过；后台处理后状态不再为 new，即可重新提交
            Lead existing = leadService.getLeadBySourcePageUnhandled(
                    lead.getSourcePage(), nonLoopbackIp(lead.getIpAddress()), lead.getPhone(), lead.getEmail());
            if (existing == null && previousTitle != null) {
                existing = leadService.getLeadBySourcePageUnhandled(
                        previousTitle, nonLoopbackIp(lead.getIpAddress()), lead.getPhone(), lead.getEmail());
            }
            if (existing != null) {
                return Result.error(400, "duplicate_submission");
            }
        } else {
            if (lead.getPhone() != null && !lead.getPhone().isEmpty()) {
                Lead existing = leadService.getLeadByPhoneAndSource(lead.getPhone(), lead.getSource());
                if (existing != null) {
                    return Result.error(400, "duplicate_submission");
                }
            }
            if (lead.getEmail() != null && !lead.getEmail().isEmpty()) {
                Lead existing = leadService.getLeadByEmailAndSource(lead.getEmail(), lead.getSource());
                if (existing != null) {
                    return Result.error(400, "duplicate_submission");
                }
            }
        }
        return Result.success(leadService.createLead(lead));
    }

    @Operation(summary = "从访客行为创建线索")
    @PostMapping("/from-visitor")
    public Result<Void> createLeadFromVisitor(
            @RequestParam String visitorId,
            @RequestParam(required = false) String sourcePage,
            @RequestParam(required = false) String interestArea,
            @RequestParam(required = false) String metadata,
            HttpServletRequest request) {
        Lead lead = leadService.createLeadFromVisitor(visitorId, sourcePage, interestArea, metadata);
        if (lead.getIpAddress() == null || lead.getIpAddress().isEmpty()) {
            enrichClientIp(lead, request);
            leadService.updateLeadIp(lead.getId(), lead.getIpAddress(), lead.getCountry(), lead.getProvince(), lead.getCity());
        }
        return Result.success();
    }

    /**
     * 从服务端请求中提取真实客户端 IP，并解析归属地（与页面浏览复用同一 ClientIpResolver）。
     * 不信任前端传值，避免伪造。
     */
    private void enrichClientIp(Lead lead, HttpServletRequest request) {
        String ip = clientIpResolver.resolve(request);
        lead.setIpAddress(ip);
        String[] location = ipLocationService.lookupClient(ip);
        lead.setCountry(location[0]);
        lead.setProvince(location[1]);
        lead.setCity(location[2]);
    }

    /**
     * 已登录用户提交线索时，姓名/公司/手机/邮箱一律以账号信息为准，
     * 防止恶意用户通过修改表单字段绕过防重复提交。
     */
    private void applyAuthenticatedIdentity(Lead lead, Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) return;
        Object principal = authentication.getPrincipal();
        if (!(principal instanceof org.springframework.security.core.userdetails.User)) return;
        String username = ((org.springframework.security.core.userdetails.User) principal).getUsername();
        User user = userMapper.findByUsername(username);
        if (user == null) return;
        if (StringUtils.hasText(user.getRealName())) lead.setName(user.getRealName());
        if (StringUtils.hasText(user.getCompanyName())) lead.setCompany(user.getCompanyName());
        if (StringUtils.hasText(user.getPhone())) lead.setPhone(user.getPhone());
        if (StringUtils.hasText(user.getEmail())) lead.setEmail(user.getEmail());
    }

    /**
     * 回环地址（本机/本地开发环境）不代表真实访客，排除其参与 IP 去重，
     * 避免本地开发时所有请求共享 127.0.0.1 导致同页线索互相拦截。
     */
    private String nonLoopbackIp(String ip) {
        if (ip == null) return null;
        if (ip.startsWith("127.") || "::1".equals(ip) || "0:0:0:0:0:0:0:1".equals(ip)) return null;
        return ip;
    }
}
