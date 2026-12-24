// OpenNext turns the Next.js build into a Cloudflare Worker (Phase 4; docs/deploy-cloudflare.md).
import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

export default defineCloudflareConfig({
  // Pages are served as they were built (from the static assets), not rendered again on every visit: less CPU time a
  // request, and exactly the inline scripts whose hashes the page's Content-Security-Policy names (scripts/csp.mjs).
  // Nothing revalidates, so a read-only cache is enough.
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
