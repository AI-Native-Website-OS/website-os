package com.sinounion.entity;

import com.baomidou.mybatisplus.annotation.*;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("leads")
public class Lead {

    @TableId(type = IdType.AUTO)
    private Long id;

    private String name;

    private String company;

    private String phone;

    private String email;

    private String source;

    private String sourcePage;

    @TableField(exist = false)
    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
    private String sourcePageTitle;

    @TableField(exist = false)
    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.WRITE_ONLY)
    private Long contentId;

    private String ipAddress;

    private String country;

    private String province;

    private String city;

    private String interestArea;

    @javax.validation.constraints.Size(max = 100)
    private String jobTitle;

    private String actionType;

    private String resourceTitle;

    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
    public String getGrade() {
        if (score == null) return null;
        return score >= 80 ? "高" : score >= 50 ? "中" : "低";
    }

    private String requirement;

    @TableField(exist = false)
    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.WRITE_ONLY)
    private Boolean summaryConfirmed;

    private String enterpriseType;

    private String businessDirection;

    private String projectRequirement;

    private String projectTimeline;

    private Integer score;

    private String status;

    private Long assignedTo;

    private String followUpNote;

    @TableField(fill = FieldFill.INSERT)
    private LocalDateTime createdAt;

    @TableField(fill = FieldFill.INSERT_UPDATE)
    private LocalDateTime updatedAt;
}
