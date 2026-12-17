package com.sinounion.controller;

import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.dao.DataAccessException;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import javax.servlet.http.HttpServletRequest;

@RestController
public class ReadinessController {
    private final ApplicationAvailability availability;
    private final JdbcTemplate jdbc;

    public ReadinessController(ApplicationAvailability availability, JdbcTemplate jdbc) {
        this.availability = availability;
        this.jdbc = jdbc;
    }

    @GetMapping("/ready")
    public ResponseEntity<Void> ready(HttpServletRequest request) {
        String peer = request.getRemoteAddr();
        if (!"127.0.0.1".equals(peer) && !"0:0:0:0:0:0:0:1".equals(peer) && !"::1".equals(peer)) {
            return ResponseEntity.notFound().build();
        }
        if (availability.getReadinessState() == ReadinessState.ACCEPTING_TRAFFIC) {
            try {
                Integer count = jdbc.queryForObject("SELECT count(DISTINCT version) FROM website_schema_history "
                        + "WHERE version IN ('2.1.0-01','2.1.0-02','2.1.0-03','2.1.0-04','2.1.0-05','2.1.0-06','2.1.0-07','2.1.0-08','2.1.0-09','2.1.0-10','2.1.0-11','2.1.0-12','2.1.0-13','2.1.0-14')", Integer.class);
                if (Integer.valueOf(14).equals(count)) return ResponseEntity.ok().build();
            } catch (DataAccessException unavailable) {
                // No database diagnostics in the probe response.
            }
        }
        return ResponseEntity.status(503).build();
    }
}
