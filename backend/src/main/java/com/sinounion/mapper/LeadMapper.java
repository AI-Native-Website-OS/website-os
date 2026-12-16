package com.sinounion.mapper;

import com.sinounion.service.ReportWindow;
import static com.sinounion.service.ReportWindow.SQL_TODAY;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.sinounion.entity.Lead;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import java.util.List;
import java.util.Map;

@Mapper
public interface LeadMapper extends BaseMapper<Lead> {

    @Select("SELECT * FROM leads WHERE phone = #{phone} AND source = #{source}")
    Lead findByPhoneAndSource(String phone, String source);

    @Select("SELECT * FROM leads WHERE email = #{email} AND source = #{source}")
    Lead findByEmailAndSource(String email, String source);

    @Select("SELECT * FROM leads WHERE source_page = #{sourcePage} AND status = 'new' " +
            "AND (ip_address = NULLIF(#{ip},'') OR phone = NULLIF(#{phone},'') OR email = NULLIF(#{email},'')) LIMIT 1")
    Lead findDuplicateBySourcePageUnhandled(String sourcePage, String ip, String phone, String email);

    @Select("SELECT title FROM content_items WHERE id=#{id} AND status=1 AND deleted=0 FOR UPDATE")
    String lockPublishedTitle(@Param("id") Long id);

    @Select("SELECT * FROM leads WHERE phone = #{phone}")
    List<Lead> findByPhone(String phone);

    @Select("SELECT * FROM leads WHERE email = #{email}")
    List<Lead> findByEmail(String email);

    String OWNER_SCOPE = "(CAST(#{owner} AS BIGINT) IS NULL OR (#{owner} > 0 AND assigned_to = #{owner}))";

    @Select("SELECT COUNT(*) FROM leads WHERE " + OWNER_SCOPE + " AND created_at::date = " + SQL_TODAY)
    Integer countTodayLeads(@Param("owner") Long owner);

    @Select("SELECT COUNT(*) FROM leads WHERE " + OWNER_SCOPE + " AND created_at::date = " + SQL_TODAY + " - INTERVAL '1 day'")
    Integer countYesterdayLeads(@Param("owner") Long owner);

    @Select("SELECT COALESCE(source, '未知') as name, COUNT(*) as value FROM leads WHERE " + OWNER_SCOPE + " GROUP BY source ORDER BY value DESC")
    List<Map<String, Object>> findLeadSources(@Param("owner") Long owner);

    @Select("SELECT CASE WHEN LOWER(TRIM(country)) NOT IN ('','中国','cn','china','中国大陆','中华人民共和国') THEN '境外' ELSE COALESCE(NULLIF(TRIM(province), ''),'未知') END AS name, COUNT(*) AS value FROM leads WHERE " + OWNER_SCOPE + " AND created_at >= #{window.start} AND created_at < #{window.end} GROUP BY 1 ORDER BY value DESC, name")
    List<Map<String, Object>> geoDistributionByProvince(@Param("window") ReportWindow window, @Param("owner") Long owner);

    @Select("SELECT COALESCE(NULLIF(TRIM(country), ''),'未知') AS name, COUNT(*) AS value FROM leads WHERE " + OWNER_SCOPE + " AND created_at >= #{window.start} AND created_at < #{window.end} GROUP BY 1 ORDER BY value DESC, name")
    List<Map<String, Object>> geoDistributionByCountry(@Param("window") ReportWindow window, @Param("owner") Long owner);

    @Select("SELECT source_page AS path, COUNT(*) AS n FROM leads WHERE " + OWNER_SCOPE + " AND created_at >= #{window.start} AND created_at < #{window.end} GROUP BY 1")
    List<Map<String, Object>> pageTotals(@Param("window") ReportWindow window, @Param("owner") Long owner);

    @Select("SELECT TO_CHAR(created_at, 'YYYY-MM') as month, COUNT(*) as leads FROM leads WHERE " + OWNER_SCOPE + " AND created_at >= " + SQL_TODAY + " - INTERVAL '5 months' GROUP BY TO_CHAR(created_at, 'YYYY-MM') ORDER BY month")
    List<Map<String, Object>> findMonthlyLeadTrend(@Param("owner") Long owner);

    @Select("SELECT phone FROM leads WHERE " + OWNER_SCOPE + " AND phone IS NOT NULL AND TRIM(phone) != '' GROUP BY phone HAVING COUNT(*) > 1 ORDER BY phone")
    List<String> findDuplicatePhones(@Param("owner") Long owner);

    @Select("SELECT name FROM leads WHERE " + OWNER_SCOPE + " AND name IS NOT NULL AND TRIM(name) != '' GROUP BY name HAVING COUNT(*) > 1 ORDER BY name")
    List<String> findDuplicateNames(@Param("owner") Long owner);

    @Select("SELECT company FROM leads WHERE " + OWNER_SCOPE + " AND company IS NOT NULL AND TRIM(company) != '' GROUP BY company HAVING COUNT(*) > 1 ORDER BY company")
    List<String> findDuplicateCompanies(@Param("owner") Long owner);
}
