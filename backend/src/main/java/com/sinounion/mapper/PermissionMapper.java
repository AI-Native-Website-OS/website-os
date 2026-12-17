package com.sinounion.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.sinounion.entity.Permission;
import lombok.Data;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface PermissionMapper extends BaseMapper<Permission> {

    @Select("SELECT p.* FROM permissions p INNER JOIN role_permissions rp ON p.id = rp.permission_id WHERE rp.role = #{role} AND p.code != 'lead:assign'")
    List<Permission> findByRole(String role);

    @Data
    class Grant {
        private String role;
        private String code;
    }

    @Select({"<script>",
            "SELECT rp.role, p.code FROM permissions p INNER JOIN role_permissions rp ON p.id = rp.permission_id",
            "WHERE p.code != 'lead:assign' AND rp.role IN",
            "<foreach collection='roles' item='role' open='(' separator=',' close=')'>#{role}</foreach>",
            "ORDER BY rp.role, p.id",
            "</script>"})
    List<Grant> findGrants(@Param("roles") List<String> roles);

    @Select("SELECT * FROM permissions WHERE code != 'lead:assign' ORDER BY module, code")
    List<Permission> findAll();
}
