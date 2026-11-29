"use client";

import { useEffect } from "react";
import { initMonitoring } from "@/lib/monitoring";
import { startPwa } from "@/lib/pwa";
import { applyThemePref, watchSystemMode } from "@/lib/theme";

/**
 * What every page needs once, public or signed in: error monitoring (when a DSN is configured), the installable app,
 * and light / dark kept on the saved choice (following the device while the choice is System). It renders nothing
 * and imports nothing heavy, so the public pages stay light (src/test/public-bundle.test.ts).
 */
export function PageEffects() {
  useEffect(() => { void initMonitoring(); startPwa(); }, []);
  useEffect(() => { applyThemePref(); return watchSystemMode(); }, []);
  return null;
}
