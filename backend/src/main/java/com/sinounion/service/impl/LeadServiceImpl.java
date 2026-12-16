package com.sinounion.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.sinounion.common.BusinessException;
import com.sinounion.entity.Lead;
import com.sinounion.entity.User;
import com.sinounion.mapper.UserMapper;
import com.sinounion.security.LeadAccess;
import java.util.Collections;
import com.sinounion.entity.LeadActivity;
import com.sinounion.mapper.LeadActivityMapper;
import com.sinounion.mapper.LeadMapper;
import com.sinounion.service.LeadService;
import com.sinounion.vo.DuplicateGroupVO;
import com.sinounion.vo.LeadFilterOptionsVO;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.servlet.http.HttpServletResponse;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class LeadServiceImpl implements LeadService {

    private final LeadMapper leadMapper;
    private final LeadActivityMapper activityMapper;
    private final LeadAccess access;
    private final UserMapper users;

    private QueryWrapper<Lead> filterScope() {
        Long owner = access.owner();
        return new QueryWrapper<Lead>().eq(owner != null, "assigned_to", owner);
    }

    // All writers take the same row locks in ascending order. A mixed batch never partly succeeds.
    private void lockVisible(List<Long> ids) {
        if (ids == null || ids.isEmpty() || ids.contains(null)) throw new BusinessException(400, "请选择线索");
        List<Lead> rows = leadMapper.selectList(access.scope().select(Lead::getId)
                .in(Lead::getId, ids).orderByAsc(Lead::getId).last("FOR UPDATE"));
        if (rows.size() != ids.size()) throw new BusinessException(404, "线索不存在或不可访问");
    }

    @Override
    public Lead createLead(Lead lead) {
        if (lead.getScore() == null || lead.getScore() == 0) {
            lead.setScore(LeadScoreCalculator.calculateScore(lead));
        }
        leadMapper.insert(lead);
        return lead;
    }

    @Override
    @Transactional
    public Lead updateLead(Long id, Lead lead) {
        lockVisible(Collections.singletonList(id));
        if (lead.getAssignedTo() != null && !lead.getAssignedTo().equals(getLeadById(id).getAssignedTo())) {
            throw new BusinessException(403, "请使用分配操作");
        }
        lead.setAssignedTo(null);
        lead.setActionType(null);
        lead.setResourceTitle(null);
        lead.setCreatedAt(null);
        lead.setId(id);
        lead.setScore(LeadScoreCalculator.calculateScore(lead));
        leadMapper.updateById(lead);
        return getLeadById(id);
    }

    @Override
    public Lead getLeadById(Long id) {
        Lead row = leadMapper.selectOne(access.scope().eq(Lead::getId, id));
        if (row == null) throw new BusinessException(404, "线索不存在或不可访问");
        return row;
    }

    @Override
    public Lead getLeadByPhoneAndSource(String phone, String source) {
        return leadMapper.findByPhoneAndSource(phone, source);
    }

    @Override
    public Lead getLeadByEmailAndSource(String email, String source) {
        return leadMapper.findByEmailAndSource(email, source);
    }

    @Override
    public String lockPublishedTitle(Long id) {
        String title = leadMapper.lockPublishedTitle(id);
        if (title == null) throw new BusinessException(404, "内容不可用");
        return title;
    }

    @Override
    public Lead getLeadBySourcePageUnhandled(String sourcePage, String ip, String phone, String email) {
        return leadMapper.findDuplicateBySourcePageUnhandled(sourcePage, ip, phone, email);
    }

    @Override
    public Page<Lead> getLeads(int page, int size, String status, String keyword, String sortBy, String sortOrder,
                               String startDate, String endDate, String name, String company, String phone,
                               String sourcePage, String ipAddress, String location) {
        LambdaQueryWrapper<Lead> wrapper = access.scope();
        if (hasText(status)) {
            wrapper.eq(Lead::getStatus, status);
        }
        if (hasText(keyword)) {
            String kw = keyword.trim();
            wrapper.and(w -> w.like(Lead::getName, kw)
                    .or().like(Lead::getCompany, kw)
                    .or().like(Lead::getPhone, kw)
                    .or().like(Lead::getStatus, kw)
                    .or().apply("CAST(created_at AS TEXT) LIKE {0}", "%" + kw + "%")
                    .or().like(Lead::getSourcePage, kw)
                    .or().like(Lead::getIpAddress, kw)
                    .or().like(Lead::getCountry, kw)
                    .or().like(Lead::getProvince, kw)
                    .or().like(Lead::getCity, kw));
        }
        if (hasText(name)) {
            wrapper.eq(Lead::getName, name.trim());
        }
        if (hasText(company)) {
            wrapper.eq(Lead::getCompany, company.trim());
        }
        if (hasText(phone)) {
            wrapper.eq(Lead::getPhone, phone.trim());
        }
        if (hasText(sourcePage)) {
            wrapper.eq(Lead::getSourcePage, sourcePage.trim());
        }
        if (hasText(ipAddress)) {
            wrapper.eq(Lead::getIpAddress, ipAddress.trim());
        }
        if (hasText(location)) {
            String loc = location.trim();
            String[] parts = loc.split("\\s+", 3);
            if (parts.length == 3) {
                wrapper.and(w -> w.eq(Lead::getCountry, parts[0]).eq(Lead::getProvince, parts[1]).eq(Lead::getCity, parts[2]));
            } else if (parts.length == 2) {
                wrapper.and(w -> w.eq(Lead::getProvince, parts[0]).eq(Lead::getCity, parts[1]));
            } else {
                wrapper.and(w -> w.eq(Lead::getCountry, parts[0]).or().eq(Lead::getProvince, parts[0]).or().eq(Lead::getCity, parts[0]));
            }
        }
        if (hasText(startDate)) {
            wrapper.ge(Lead::getCreatedAt, LocalDate.parse(startDate).atStartOfDay());
        }
        if (hasText(endDate)) {
            wrapper.lt(Lead::getCreatedAt, LocalDate.parse(endDate).plusDays(1).atStartOfDay());
        }
        if (sortBy != null && !sortBy.isEmpty()) {
            boolean asc = !"desc".equalsIgnoreCase(sortOrder);
            if ("name".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getName);
            else if ("company".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getCompany);
            else if ("phone".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getPhone);
            else if ("source".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getSource);
            else if ("score".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getScore);
            else if ("status".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getStatus);
            else if ("createdAt".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getCreatedAt);
            else wrapper.orderByDesc(Lead::getCreatedAt);
        } else {
            wrapper.orderByDesc(Lead::getCreatedAt);
        }
        wrapper.orderByDesc(Lead::getId);
        return leadMapper.selectPage(new Page<>(page, size), wrapper);
    }

    @Override
    public LeadFilterOptionsVO getFilterOptions() {
        LeadFilterOptionsVO vo = new LeadFilterOptionsVO();
        vo.setNames(distinctValues("name"));
        vo.setCompanies(distinctValues("company"));
        vo.setPhones(distinctValues("phone"));
        vo.setSourcePages(distinctValues("source_page"));
        vo.setIps(distinctValues("ip_address"));
        vo.setLocations(distinctLocations());
        return vo;
    }

    private List<String> distinctValues(String column) {
        return leadMapper.selectObjs(filterScope()
                .select("DISTINCT " + column)
                .isNotNull(column)
                .orderByAsc(column))
                .stream()
                .filter(Objects::nonNull)
                .map(String::valueOf)
                .filter(s -> !s.trim().isEmpty())
                .collect(Collectors.toList());
    }

    private List<String> distinctLocations() {
        return leadMapper.selectObjs(filterScope()
                .select("DISTINCT TRIM(CONCAT_WS(' ', country, province, city)) AS location")
                .apply("(country IS NOT NULL OR province IS NOT NULL OR city IS NOT NULL)")
                .orderByAsc("location"))
                .stream()
                .filter(Objects::nonNull)
                .map(String::valueOf)
                .filter(s -> !s.trim().isEmpty())
                .collect(Collectors.toList());
    }

    private boolean hasText(String s) {
        return s != null && !s.trim().isEmpty();
    }

    @Override
    @Transactional
    public void assignLead(Long leadId, Long userId) {
        access.requireAdmin();
        User target = users.selectById(userId);
        if (target == null || !Integer.valueOf(1).equals(target.getStatus())
                || !"INTERNAL".equals(target.getUserType()) || !"SALES".equals(target.getRole())) {
            throw new BusinessException(400, "请选择在用销售账号");
        }
        lockVisible(Collections.singletonList(leadId));
        Lead lead = getLeadById(leadId);
        lead.setAssignedTo(userId);
        lead.setStatus("contacted");
        leadMapper.updateById(lead);
    }

    @Override
    @Transactional
    public void updateLeadStatus(Long leadId, String status) {
        lockVisible(Collections.singletonList(leadId));
        Lead lead = getLeadById(leadId);
        lead.setStatus(status);
        leadMapper.updateById(lead);
    }

    @Override
    @Transactional
    public void deleteLead(Long id) {
        lockVisible(Collections.singletonList(id));
        leadMapper.deleteById(id);
    }

    @Override
    @Transactional
    public void batchUpdateStatus(List<Long> ids, String status) {
        lockVisible(ids);
        Lead update = new Lead();
        update.setStatus(status);
        LambdaQueryWrapper<Lead> wrapper = access.scope();
        wrapper.in(Lead::getId, ids);
        leadMapper.update(update, wrapper);
    }

    @Override
    @Transactional
    public void batchDelete(List<Long> ids) {
        lockVisible(ids);
        leadMapper.deleteBatchIds(ids);
    }

    @Override
    @Transactional
    public void addLeadActivity(Long leadId, LeadActivity activity) {
        lockVisible(Collections.singletonList(leadId));
        if (!hasText(activity.getContent()) || activity.getContent().length() > 2000) {
            throw new BusinessException(400, "请填写 1 至 2000 字的跟进内容");
        }
        activity.setContent(activity.getContent().trim());
        if (!hasText(activity.getActivityType())) activity.setActivityType("note");
        activity.setId(null);
        activity.setCreatedAt(null);
        activity.setOperatorId(access.actorId());
        activity.setLeadId(leadId);
        if (activityMapper.insert(activity) != 1) {
            throw new BusinessException(500, "跟进记录保存失败");
        }
        // Only first contact advances the stage. Keep ownership and later stages intact.
        Lead change = new Lead();
        change.setStatus("contacted");
        leadMapper.update(change, access.scope().eq(Lead::getId, leadId).eq(Lead::getStatus, "new"));
    }

    @Override
    @Transactional
    public List<LeadActivity> getLeadActivities(Long leadId) {
        lockVisible(Collections.singletonList(leadId));
        return activityMapper.findByLeadId(leadId);
    }

    @Override
    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public void exportLeads(String ids, String status, String startDate, String endDate, String keyword, String sortBy, String sortOrder, HttpServletResponse response) {
        access.owner();
        LambdaQueryWrapper<Lead> wrapper = access.scope();
        if (ids != null && !ids.isEmpty()) {
            List<Long> idList = Arrays.stream(ids.split(","))
                    .map(String::trim)
                    .map(Long::parseLong)
                    .collect(Collectors.toList());
            wrapper.in(Lead::getId, idList);
        }
        if (status != null && !status.isEmpty()) {
            wrapper.eq(Lead::getStatus, status);
        }
        if (keyword != null && !keyword.isEmpty()) {
            wrapper.and(w -> w.like(Lead::getName, keyword)
                .or().like(Lead::getCompany, keyword)
                .or().like(Lead::getPhone, keyword)
                .or().like(Lead::getEmail, keyword)
                .or().like(Lead::getIpAddress, keyword)
                .or().like(Lead::getCountry, keyword)
                .or().like(Lead::getCity, keyword));
        }
        if (startDate != null && !startDate.isEmpty()) {
            wrapper.ge(Lead::getCreatedAt, LocalDate.parse(startDate).atStartOfDay());
        }
        if (endDate != null && !endDate.isEmpty()) {
            wrapper.lt(Lead::getCreatedAt, LocalDate.parse(endDate).plusDays(1).atStartOfDay());
        }
        if (sortBy != null && !sortBy.isEmpty()) {
            boolean asc = !"desc".equalsIgnoreCase(sortOrder);
            if ("name".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getName);
            else if ("company".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getCompany);
            else if ("phone".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getPhone);
            else if ("source".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getSource);
            else if ("score".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getScore);
            else if ("status".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getStatus);
            else if ("createdAt".equals(sortBy)) wrapper.orderBy(true, asc, Lead::getCreatedAt);
        }
        if (!hasText(sortBy)) wrapper.orderByDesc(Lead::getCreatedAt);
        wrapper.orderByDesc(Lead::getId);
        List<Lead> leads = leadMapper.selectList(wrapper);

        LeadWorkbook.write(leads, idsForPage -> activityMapper.selectList(new LambdaQueryWrapper<LeadActivity>()
                        .in(LeadActivity::getLeadId, idsForPage)
                        .orderByDesc(LeadActivity::getCreatedAt, LeadActivity::getId)), response);
    }

    @Override
    @Transactional
    public Lead createLeadFromVisitor(String visitorId, String sourcePage, String interestArea, String metadata) {
        // Check if we already have a lead with this visitorId (stored in metadata or requirement field)
        LambdaQueryWrapper<Lead> existingQuery = new LambdaQueryWrapper<Lead>()
                .eq(Lead::getSource, "page_click")
                .apply("split_part(requirement, '|', 1) = {0}", "visitorId:" + visitorId)
                .orderByDesc(Lead::getId).last("LIMIT 1 FOR UPDATE");
        Lead existing = leadMapper.selectOne(existingQuery);
        if (existing != null) {
            // Update existing lead with latest interest area and page
            if (interestArea != null && !interestArea.isEmpty()) {
                existing.setInterestArea(interestArea);
            }
            existing.setScore(existing.getScore() != null ? Math.min(existing.getScore() + 2, 100) : 15);
            leadMapper.updateById(existing);
            return existing;
        }

        Lead lead = new Lead();
        lead.setActionType("page_click");
        lead.setSource("page_click");
        lead.setSourcePage(sourcePage);
        lead.setInterestArea(interestArea);
        lead.setRequirement("visitorId:" + visitorId + (metadata != null ? "|" + metadata : ""));
        lead.setStatus("new");
        lead.setScore(LeadScoreCalculator.calculateScore(lead));
        leadMapper.insert(lead);
        return lead;
    }

    @Override
    @Transactional
    public void updateLeadIp(Long id, String ipAddress, String country, String province, String city) {
        if (id == null) return;
        Lead lead = leadMapper.selectOne(new LambdaQueryWrapper<Lead>().eq(Lead::getId, id).last("FOR UPDATE"));
        if (lead == null) return;
        if (lead.getIpAddress() == null || lead.getIpAddress().isEmpty()) {
            lead.setIpAddress(ipAddress);
        }
        if (lead.getCountry() == null || lead.getCountry().isEmpty()) {
            lead.setCountry(country);
        }
        if (lead.getProvince() == null || lead.getProvince().isEmpty()) {
            lead.setProvince(province);
        }
        if (lead.getCity() == null || lead.getCity().isEmpty()) {
            lead.setCity(city);
        }
        leadMapper.updateById(lead);
    }

    @Override
    public List<DuplicateGroupVO> getDuplicateGroups(String condition) {
        List<String> keys;
        if ("phone".equals(condition)) {
            keys = leadMapper.findDuplicatePhones(access.owner());
        } else if ("name".equals(condition)) {
            keys = leadMapper.findDuplicateNames(access.owner());
        } else if ("company".equals(condition)) {
            keys = leadMapper.findDuplicateCompanies(access.owner());
        } else {
            throw new BusinessException(400, "无效的查重条件");
        }

        List<DuplicateGroupVO> groups = new ArrayList<>();
        for (String key : keys) {
            if (groups.size() >= 100) break;
            LambdaQueryWrapper<Lead> wrapper = access.scope();
            if ("phone".equals(condition)) wrapper.eq(Lead::getPhone, key);
            else if ("name".equals(condition)) wrapper.eq(Lead::getName, key);
            else wrapper.eq(Lead::getCompany, key);
            wrapper.orderByAsc(Lead::getCreatedAt).last("LIMIT 50");
            List<Lead> leads = leadMapper.selectList(wrapper);
            if (leads.size() < 2) continue;
            DuplicateGroupVO group = new DuplicateGroupVO();
            group.setKey(key);
            group.setLeads(leads);
            groups.add(group);
        }
        return groups;
    }

    @Override
    @Transactional
    public Lead mergeLeads(Long primaryId, List<Long> mergedIds, String condition, Long operatorId) {
        if (primaryId == null) throw new BusinessException(400, "主线索不能为空");
        if (mergedIds == null || mergedIds.isEmpty()) throw new BusinessException(400, "请至少选择一条要合并的线索");
        if (mergedIds.contains(primaryId)) throw new BusinessException(400, "主线索不能包含在合并列表中");

        List<Long> batch = new ArrayList<>(mergedIds);
        batch.add(primaryId);
        lockVisible(batch);
        Lead primary = leadMapper.selectById(primaryId);
        if (primary == null) throw new BusinessException(400, "主线索不存在");

        List<Lead> merged = leadMapper.selectBatchIds(mergedIds);
        if (merged.size() != mergedIds.size()) throw new BusinessException(400, "存在不存在的线索");

        activityMapper.migrateToLead(primaryId, mergedIds);

        merged.sort(Comparator.comparing(Lead::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())));
        for (Lead m : merged) {
            if (isBlank(primary.getName())) primary.setName(m.getName());
            if (isBlank(primary.getCompany())) primary.setCompany(m.getCompany());
            if (isBlank(primary.getPhone())) primary.setPhone(m.getPhone());
            if (isBlank(primary.getEmail())) primary.setEmail(m.getEmail());
            if (isBlank(primary.getSource())) primary.setSource(m.getSource());
            if (isBlank(primary.getSourcePage())) primary.setSourcePage(m.getSourcePage());
            if (isBlank(primary.getIpAddress())) primary.setIpAddress(m.getIpAddress());
            if (isBlank(primary.getCountry())) primary.setCountry(m.getCountry());
            if (isBlank(primary.getProvince())) primary.setProvince(m.getProvince());
            if (isBlank(primary.getCity())) primary.setCity(m.getCity());
            if (isBlank(primary.getJobTitle())) primary.setJobTitle(m.getJobTitle());
            if (isBlank(primary.getResourceTitle())) primary.setResourceTitle(m.getResourceTitle());
            if (isBlank(primary.getActionType())) primary.setActionType(m.getActionType());
            if (isBlank(primary.getInterestArea())) primary.setInterestArea(m.getInterestArea());
            if (isBlank(primary.getRequirement())) primary.setRequirement(m.getRequirement());
            if (isBlank(primary.getEnterpriseType())) primary.setEnterpriseType(m.getEnterpriseType());
            if (isBlank(primary.getBusinessDirection())) primary.setBusinessDirection(m.getBusinessDirection());
            if (isBlank(primary.getProjectRequirement())) primary.setProjectRequirement(m.getProjectRequirement());
            if (isBlank(primary.getProjectTimeline())) primary.setProjectTimeline(m.getProjectTimeline());
            if (isBlank(primary.getFollowUpNote())) primary.setFollowUpNote(m.getFollowUpNote());
        }

        int maxScore = primary.getScore() != null ? primary.getScore() : 0;
        for (Lead m : merged) {
            maxScore = Math.max(maxScore, m.getScore() != null ? m.getScore() : 0);
        }
        primary.setScore(maxScore);

        leadMapper.updateById(primary);

        LeadActivity act = new LeadActivity();
        act.setLeadId(primaryId);
        act.setActivityType("note");
        act.setContent("系统合并：合并来源线索 " + mergedIds.size() + " 条（ID: "
                + mergedIds.stream().map(String::valueOf).collect(Collectors.joining(", "))
                + "），合并条件：" + conditionLabel(condition));
        act.setOperatorId(operatorId);
        activityMapper.insert(act);

        leadMapper.deleteBatchIds(mergedIds);
        return leadMapper.selectById(primaryId);
    }

    private boolean isBlank(String s) {
        return s == null || s.trim().isEmpty();
    }

    private String conditionLabel(String condition) {
        if ("phone".equals(condition)) return "手机号相同";
        if ("name".equals(condition)) return "姓名相同";
        if ("company".equals(condition)) return "公司相同";
        return "手动合并";
    }
}
