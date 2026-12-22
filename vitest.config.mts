import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Test files at once: at most 8, and never more than half the machine. Every server test file also starts its own local
// Cloudflare runtime (workerd), so Vitest's default (one per thread, less one: 23 on the owner's PC) ran out of room:
// tests timed out and the local database refused queries, in tests whose code was fine. Fewer at once is also quicker.
const WORKERS = Math.max(1, Math.min(8, Math.floor(availableParallelism() / 2)));

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "next/font/local": fileURLToPath(new URL("./src/test/next-font-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/node-uploads.ts", "./src/test/setup-timeouts.ts"],
    // Room before a test is called stuck. The server tests boot a local Workers runtime and walk whole flows; on a
    // laptop that is busy with something else they can take 3x longer than usual (15 s, then 30 s, were too tight on Windows).
    testTimeout: 60_000,
    maxWorkers: WORKERS,
    // The same room for the steps around a test: a server file's first beforeEach starts that runtime (10 s by default).
    hookTimeout: 60_000,
  },
});
