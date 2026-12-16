package com.sinounion.config;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class FeatureGateTest {
    @Test
    void requiresPackagedCapabilitiesAndDeniesUnrecognisedKeys() throws Exception {
        FeatureGate gate = new FeatureGate();
        for (String name : new String[]{"site", "cms", "leads", "analytics", "ai-consultant", "knowledge", "seo", "geo"}) {
            assertTrue(gate.isEnabled(name));
        }
        assertFalse(gate.isEnabled(null));
        assertFalse(gate.isEnabled("unknown"));
        assertFalse(gate.isEnabled("billing"));
        assertFalse(gate.isEnabled("multi-tenant"));
    }
}
