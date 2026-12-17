package com.sinounion.vo;

import lombok.Data;

import java.util.List;
import java.util.Map;

@Data
public class LeadFilterOptionsVO {
    private List<String> names;
    private List<String> companies;
    private List<String> phones;
    private List<String> sourcePages;
    private Map<String, String> sourcePageTitles;
    private List<String> ips;
    private List<String> locations;
}
