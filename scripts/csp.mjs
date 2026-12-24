// Runs after `next build` (npm run build): writes the script rules of the Content-Security-Policy into the build.
//
// Next puts a few inline scripts in every page (the theme script, the page's own data). They can't carry a nonce: the
// pages are prerendered once, and a nonce has to be new for every visit. So each page's header names the SHA-256 of
// exactly the inline scripts that page was built with, and the browser refuses any other: a script injected into the page
// doesn't run. Next and OpenNext both read these headers from .next/routes-manifest.json (next.config.ts headers()).
// https://nextjs.org/docs/app/guides/content-security-policy
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Scripts from elsewhere: the bot check on login (lib/auth/captcha.ts) and Razorpay's checkout (lib/account/billing.ts),
 * whose own script fetches more from other razorpay.com addresses (their docs ask for the whole domain).
 */
export const SCRIPT_HOSTS = ["https://challenges.cloudflare.com", "https://*.razorpay.com"];
/** What next.config.ts already says; kept, with the script rules after it. */
export const BASE = "frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

/** The hashes of the inline scripts in a page, in the order they stand. JSON-LD is data, not a script: the policy leaves it alone. */
export function inlineHashes(html) {
  const out = new Set();
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!body || /\bsrc\s*=/i.test(attrs) || /type\s*=\s*["']?application\/(?:ld\+)?json/i.test(attrs)) continue;
    out.add(`'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`);
  }
  return [...out];
}

export const policy = (hashes) => `${BASE}; script-src 'self' ${[...hashes, ...SCRIPT_HOSTS].join(" ")}; script-src-attr 'none'; worker-src 'self' blob:`;

const escape = (s) => s.replace(/[|\\{}()[\]^$+*?.-]/g, "\\$&");
/** A header rule for one path, as Next writes them in routes-manifest.json. */
const rule = (source, value) => ({ source, headers: [{ key: "Content-Security-Policy", value }], regex: source === "/" ? "^/(?:/)?$" : `^${escape(source)}(?:/)?$` });

function pages(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) pages(p, out); else if (name.endsWith(".html")) out.push(p);
  }
  return out;
}

export function addPolicies(root) {
  const app = join(root, ".next/server/app"), file = join(root, ".next/routes-manifest.json");
  if (!existsSync(app) || !existsSync(file)) throw new Error("csp: no build found in .next (run next build first)");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  const html = new Map(pages(app).map((p) => ["/" + relative(app, p).split(sep).join("/").replace(/\.html$/, "").replace(/^index$/, ""), readFileSync(p, "utf8")]));
  const missing = html.get("/_not-found");
  if (!missing) throw new Error("csp: the build has no 404 page");
  // every page the server renders itself (none today, apart from redirects) would need a rule of its own: stop here
  // rather than send out a page whose own scripts are refused
  const dynamic = Object.keys(JSON.parse(readFileSync(join(root, ".next/app-path-routes-manifest.json"), "utf8"))).filter((p) => p.endsWith("/page")).map((p) => p.replace(/\/\([^)]+\)/g, "").replace(/\/page$/, "") || "/")
    .filter((p) => !html.has(p) && !/\[/.test(p) && !REDIRECT_ONLY.includes(p));
  if (dynamic.length) throw new Error(`csp: ${dynamic.join(", ")} is not prerendered, so its inline scripts have no hash. Make it static, or give it a nonce.`);

  const rest = manifest.headers.filter((h) => !h.csp);
  const first = rest.findIndex((h) => h.source === "/:path*");
  for (const h of rest[first].headers) if (h.key === "Content-Security-Policy") h.value = policy(inlineHashes(missing));   // anything else answers with the 404 page
  html.delete("/_not-found"); html.delete("/_global-error");
  const rules = [...html].map(([path, body]) => ({ ...rule(path, policy(inlineHashes(body))), csp: true }));
  manifest.headers = [...rest, ...rules];
  writeFileSync(file, JSON.stringify(manifest));
  return rules.length;
}
/** Pages that only redirect (no HTML of their own). */
export const REDIRECT_ONLY = ["/hero"];

/** Where the Worker looks for the built pages among its static files (OpenNext's static-assets cache, CACHE_DIR). */
export const PAGE_CACHE = "cdn-cgi/_next_cache";
/**
 * After `opennextjs-cloudflare build` (`node scripts/csp.mjs --pages`, part of npm run cf:build): puts the built pages
 * among the static files. OpenNext does it only in its own deploy and preview commands; done here, a plain `wrangler
 * deploy` or `versions upload` carries them too. Without them the Worker would render every page again, with inline
 * scripts that no policy names.
 */
export function keepPages(root) {
  const from = join(root, ".open-next/cache");
  if (!existsSync(from)) throw new Error("csp: no built pages in .open-next/cache (run opennextjs-cloudflare build first)");
  cpSync(from, join(root, ".open-next/assets", PAGE_CACHE), { recursive: true });
}

/**
 * After a deploy (`node scripts/csp.mjs --live https://…`): does every page on the live site name its own scripts? A
 * page rendered again on the server instead of served as built would have other ones, and the browser would refuse them.
 */
export async function checkLive(origin, paths = ["/", "/login", "/features", "/tools", "/legal/terms", "/today", "/study", "/account/settings", "/quests", "/offline"]) {
  const bad = [];
  for (const path of paths) {
    const r = await fetch(new URL(path, origin)), csp = r.headers.get("content-security-policy") ?? "", hashes = inlineHashes(await r.text());
    if (!hashes.length || !hashes.every((h) => csp.includes(h))) bad.push(path);
  }
  return bad;
}

const live = process.argv.indexOf("--live");
if (live > 0) {
  const bad = await checkLive(process.argv[live + 1]);
  if (bad.length) { console.error(`csp: these live pages don't name their own scripts, so the browser refuses them: ${bad.join(", ")}`); process.exit(1); }
  console.log("csp: every live page checked names its own scripts");
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (process.argv.includes("--pages")) { keepPages(root); console.log("csp: the built pages are among the Worker's static files"); }
  else console.log(`csp: script rules written for ${addPolicies(root)} pages`);
}
