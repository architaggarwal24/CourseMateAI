// @vitest-environment node
// The script rules of the Content-Security-Policy (scripts/csp.mjs): written into the build, one set for each page.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addPolicies, BASE, inlineHashes, keepPages, PAGE_CACHE, policy, REDIRECT_ONLY, SCRIPT_HOSTS } from "../../scripts/csp.mjs";
import { CHECKOUT_SRC } from "@/lib/account/billing";

const root = join(__dirname, "../..");
const sha = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
let dir = "";
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ""; });

function build(pages: Record<string, string>, routes: string[]) {
  dir = mkdtempSync(join(tmpdir(), "csp-"));
  for (const [name, html] of Object.entries(pages)) { const p = join(dir, ".next/server/app", name); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, html); }
  writeFileSync(join(dir, ".next/routes-manifest.json"), JSON.stringify({ headers: [{ source: "/:path*", regex: "^.*$", headers: [{ key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: BASE }] }] }));
  writeFileSync(join(dir, ".next/app-path-routes-manifest.json"), JSON.stringify(Object.fromEntries(routes.map((r) => [r, r]))));
  return () => JSON.parse(readFileSync(join(dir, ".next/routes-manifest.json"), "utf8")).headers as { source: string; regex: string; headers: { key: string; value: string }[] }[];
}

describe("script rules", () => {
  it("names each inline script by its hash; files and JSON-LD need none", () => {
    expect(inlineHashes(`<script>a()</script><script src="/x.js"></script><script type="application/ld+json">{"a":1}</script><script id="b">b()</script><script>a()</script>`)).toEqual([sha("a()"), sha("b()")]);
  });
  it("lets nothing inline in without a hash, no handlers in attributes, and scripts only from here and the two services we use", () => {
    const p = policy([sha("a()")]);
    expect(p.replace("https://*.razorpay.com", "")).not.toMatch(/unsafe|\*|http:/);   // the one wildcard: Razorpay's checkout loads its parts from several of its own addresses
    expect(p).toContain("script-src-attr 'none'");
    expect(p.startsWith(BASE)).toBe(true);
    expect(SCRIPT_HOSTS).toEqual(["https://challenges.cloudflare.com", "https://*.razorpay.com"]);
    expect(new URL(CHECKOUT_SRC).hostname).toMatch(/\.razorpay\.com$/);
    expect(readFileSync(join(root, "next.config.ts"), "utf8")).toContain(BASE);
  });
  it("each page gets its own rule after the site-wide one; anything else gets the 404 page's; twice is the same as once", () => {
    const read = build({ "index.html": "<script>home</script>", "features/ai-tutor.html": "<script>tutor</script>", "_not-found.html": "<script>lost</script>" }, ["/page", "/features/[slug]/page", "/(app)/hero/page", "/api/x/route"]);
    expect(addPolicies(dir)).toBe(2);
    expect(addPolicies(dir)).toBe(2);
    const h = read();
    const rule = (source: string) => h.find((x) => x.source === source)!;
    expect(h[0].source).toBe("/:path*");                              // first: a later rule for the same header wins
    expect(h.map((x) => x.source).sort()).toEqual(["/", "/:path*", "/features/ai-tutor"]);
    expect(h[0].headers[0]).toEqual({ key: "X-Frame-Options", value: "DENY" });
    expect(h[0].headers[1].value).toContain(sha("lost"));
    expect(rule("/").headers[0].value).toContain(sha("home"));
    expect(new RegExp(rule("/features/ai-tutor").regex).test("/features/ai-tutor")).toBe(true);
    expect(new RegExp(rule("/features/ai-tutor").regex).test("/features/ai-tutor-2")).toBe(false);
  });
  it("stops the build when a page is no longer prerendered (its scripts could not be named)", () => {
    build({ "_not-found.html": "<script>lost</script>" }, ["/study/page"]);
    expect(() => addPolicies(dir)).toThrow(/\/study is not prerendered/);
    expect(REDIRECT_ONLY).toEqual(["/hero"]);
  });
  it("the pages are served as built, never rendered again with other scripts", () => {
    expect(readFileSync(join(root, "open-next.config.ts"), "utf8")).toMatch(/incrementalCache: staticAssetsIncrementalCache/);
    expect(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts.build).toMatch(/^next build && .*node scripts\/csp\.mjs$/);   // the rules are written last, into the finished build
  });
  it("cf:build puts the built pages where the Worker looks for them, and everything that deploys builds with it", () => {
    dir = mkdtempSync(join(tmpdir(), "csp-"));
    expect(() => keepPages(dir)).toThrow(/no built pages/);
    mkdirSync(join(dir, ".open-next/cache/b1"), { recursive: true }); writeFileSync(join(dir, ".open-next/cache/b1/index.cache"), "page");
    keepPages(dir);
    expect(readFileSync(join(dir, ".open-next/assets", PAGE_CACHE, "b1/index.cache"), "utf8")).toBe("page");
    expect(readFileSync(join(root, "node_modules/@opennextjs/cloudflare/dist/api/overrides/incremental-cache/static-assets-incremental-cache.js"), "utf8")).toContain(`"${PAGE_CACHE}"`);
    const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(scripts["cf:build"]).toBe("opennextjs-cloudflare build && node scripts/csp.mjs --pages");
    for (const name of ["cf:preview", "cf:deploy", "cf:deploy:staging"]) expect(scripts[name], name).toMatch(/^npm run cf:build && /);
    expect(readFileSync(join(root, ".github/workflows/ci.yml"), "utf8")).toMatch(/run: npm run cf:build\r?\n/);
  });
});
