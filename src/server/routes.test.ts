/** @vitest-environment node */
// The Worker's account, plan and admin routes end to end on a local D1 (Stage 4.1).
import { TERMS_VERSION } from "@/lib/legal";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as authRoute from "@/app/api/auth/[...all]/route";
import * as me from "@/app/api/v1/auth/me/route";
import * as config from "@/app/api/v1/auth/config/route";
import * as logout from "@/app/api/v1/auth/logout/route";
import * as checkUsername from "@/app/api/v1/auth/check-username/route";
import * as updateProfile from "@/app/api/v1/auth/update-profile/route";
import * as deleteAccount from "@/app/api/v1/auth/delete-account/route";
import * as plans from "@/app/api/v1/plans/route";
import * as entitlements from "@/app/api/v1/entitlements/route";
import * as usage from "@/app/api/v1/account/usage/route";
import * as redeem from "@/app/api/v1/account/redeem/route";
import * as adminUsers from "@/app/api/v1/admin/users/route";
import * as adminPlan from "@/app/api/v1/admin/users/[id]/plan/route";
import * as adminRole from "@/app/api/v1/admin/users/[id]/role/route";
import * as adminBan from "@/app/api/v1/admin/users/[id]/ban/route";
import * as adminGrant from "@/app/api/v1/admin/users/[id]/grant/route";
import * as adminInvites from "@/app/api/v1/admin/invites/route";
import * as adminInvite from "@/app/api/v1/admin/invites/[code]/route";
import * as hudRoute from "@/app/api/v1/hud/route";
import * as planNotice from "@/app/api/v1/account/plan-notice/route";
import { setMailerForTests } from "./context";
import { setEnvForTests } from "./env";
import { Browser, fakeMailer, json, SETTINGS } from "./test/auth-helpers";
import { localPlatform, type LocalPlatform } from "./test/platform";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
let ip = 10;

beforeEach(async () => {
  p = await localPlatform();
  setEnvForTests(p.env);
  mail = fakeMailer(true);
  setMailerForTests(mail);
  for (const [k, v] of Object.entries(SETTINGS)) vi.stubEnv(k, v as string);
}, 60_000);
afterEach(async () => {
  setEnvForTests(null);
  setMailerForTests(null);
  vi.unstubAllEnvs();
  await p?.dispose();
});

const params = <T,>(v: T) => ({ params: Promise.resolve(v) });

/** Sign up and verify through the real handler: a signed-in browser. */
async function person(email: string, username: string): Promise<Browser> {
  const b = new Browser(`198.51.100.${ip++}`);
  const r = await authRoute.POST(b.request("/api/auth/sign-up/email", { body: { email, password: "correct-horse-1", name: username.toUpperCase(), username, termsVersion: TERMS_VERSION } }));
  expect(r.status).toBe(200);
  // verifying proves the mailbox only (security audit run 1): then sign in with the password
  await authRoute.POST(b.request("/api/auth/email-otp/verify-email", { body: { email, otp: mail.lastCode(email), password: "correct-horse-1" } }));
  b.keep(await authRoute.POST(b.request("/api/auth/sign-in/email", { body: { email, password: "correct-horse-1" } })));
  return b;
}
async function idOf(b: Browser): Promise<number> {
  return (await json(await me.GET(b.request("/api/v1/auth/me")))).user_id;
}

describe("/auth/me and friends", () => {
  it("me is 401 signed out, and the account with its plan signed in", async () => {
    expect((await me.GET(new Browser().request("/api/v1/auth/me"))).status).toBe(401);
    const b = await person("asha@example.com", "asha");
    const body = await json(await me.GET(b.request("/api/v1/auth/me")));
    expect(body).toMatchObject({ email: "asha@example.com", username: "asha", full_name: "ASHA", email_verified: true,
      is_admin: false, is_owner: false, tier: "apprentice", has_password: true, two_factor_enabled: false, sign_in_providers: [] });
    expect(typeof body.user_id).toBe("number");
  });

  it("config says how sign-in works here", async () => {
    expect(await json(await config.GET(new Browser().request("/api/v1/auth/config"))))
      .toEqual({ google: false, github: false, email_delivery: true, verification_required: true, invite_only: false, turnstile_site_key: null });
    vi.stubEnv("GOOGLE_CLIENT_ID", "id"); vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret");
    vi.stubEnv("GITHUB_CLIENT_ID", "gh"); vi.stubEnv("GITHUB_CLIENT_SECRET", "gh-secret");
    expect(await json(await config.GET(new Browser().request("/api/v1/auth/config")))).toMatchObject({ google: true, github: true });
    vi.stubEnv("GITHUB_CLIENT_SECRET", "");                                      // no secret: off
    expect((await json(await config.GET(new Browser().request("/api/v1/auth/config")))).github).toBe(false);
    vi.stubEnv("TURNSTILE_SITE_KEY", "site-key");                                // the bot check needs both keys
    expect((await json(await config.GET(new Browser().request("/api/v1/auth/config")))).turnstile_site_key).toBeNull();
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-key");
    expect((await json(await config.GET(new Browser().request("/api/v1/auth/config")))).turnstile_site_key).toBe("site-key");
  });

  it("logout ends the session", async () => {
    const b = await person("l@example.com", "leaver");
    b.keep(await logout.POST(b.request("/api/v1/auth/logout", { method: "POST" })));
    expect((await me.GET(b.request("/api/v1/auth/me"))).status).toBe(401);
  });

  it("logout leaves no session row behind (security run 10)", async () => {
    const b = await person("r@example.com", "rowgone");
    const n = async () => Number((await p.env.DB.prepare("SELECT count(*) AS n FROM session").first<{ n: number }>())!.n);
    expect(await n()).toBeGreaterThan(0);
    b.keep(await logout.POST(b.request("/api/v1/auth/logout", { method: "POST" })));
    expect(await n()).toBe(0);
  });

  it("check-username answers taken, free and malformed", async () => {
    await person("a@example.com", "taken_name");
    const ask = async (name: string) => json(await checkUsername.GET(new Browser().request(`/api/v1/auth/check-username?username=${encodeURIComponent(name)}`)));
    expect(await ask("Taken_Name")).toMatchObject({ available: false, reason: null });
    expect(await ask("free.one")).toMatchObject({ available: true });
    expect((await ask("x")).reason).toMatch(/at least 3/);
  });

  it("refuses changes from another site", async () => {
    const b = await person("o@example.com", "origin");
    const res = await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { full_name: "X" }, headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
  });
});

describe("update-profile and delete-account", () => {
  it("changes the name and username, refusing a taken one", async () => {
    await person("other@example.com", "other");
    const b = await person("me@example.com", "mine");
    const ok = await json(await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { full_name: "Meera K", username: "meera" } })));
    expect(ok.user).toMatchObject({ full_name: "Meera K", username: "meera" });
    const taken = await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { username: "OTHER" } }));
    expect(taken.status).toBe(409);
    expect((await json(taken)).error.details.field).toBe("username");
  });

  it("a new password needs the current one", async () => {
    const b = await person("pw@example.com", "pwuser");
    expect((await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { new_password: "another-pass-9" } }))).status).toBe(400);
    const ok = await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { new_password: "another-pass-9", current_password: "correct-horse-1" } }));
    expect(ok.status).toBe(200);
    const signIn = await authRoute.POST(new Browser("198.51.100.200").request("/api/auth/sign-in/email", { body: { email: "pw@example.com", password: "another-pass-9" } }));
    expect(signIn.status).toBe(200);
  });

  it("a new email needs the password and is verified again", async () => {
    const b = await person("old@example.com", "mover");
    const wrong = await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { email: "new@example.com", current_password: "nope-nope-1" } }));
    expect((await json(wrong)).error.details.field).toBe("current_password");
    const ok = await json(await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { email: "New@Example.com", current_password: "correct-horse-1" } })));
    expect(ok).toMatchObject({ email_verification_sent: true, user: { email: "new@example.com", email_verified: false } });
    expect(mail.sent.at(-1)?.to).toBe("new@example.com");
  });

  it("a new email unlinks Google and GitHub and signs other devices out (audit run 2)", async () => {
    const b = await person("linked@example.com", "linked");
    const other = new Browser(`198.51.100.${ip++}`);
    other.keep(await authRoute.POST(other.request("/api/auth/sign-in/email", { body: { email: "linked@example.com", password: "correct-horse-1" } })));
    expect((await me.GET(other.request("/api/v1/auth/me"))).status).toBe(200);
    const id = await p.env.DB.prepare("SELECT id FROM user WHERE email = 'linked@example.com'").first<number>("id");
    await p.env.DB.prepare("INSERT INTO account (account_id, provider_id, user_id, created_at, updated_at) VALUES ('g-1', 'google', ?, 0, 0)").bind(id).run();
    const ok = await updateProfile.POST(b.request("/api/v1/auth/update-profile", { body: { email: "moved@example.com", current_password: "correct-horse-1" } }));
    expect(ok.status).toBe(200);
    expect(await p.env.DB.prepare("SELECT provider_id FROM account WHERE user_id = ? ORDER BY provider_id").bind(id).all().then((r) => r.results.map((x) => x.provider_id))).toEqual(["credential"]);
    expect((await me.GET(b.request("/api/v1/auth/me"))).status).toBe(200);           // this device stays signed in
    expect((await me.GET(other.request("/api/v1/auth/me"))).status).toBe(401);       // the other one doesn't
  });

  it("deletes the account with the password, but never the owner's", async () => {
    const b = await person("bye@example.com", "bye");
    expect((await deleteAccount.DELETE(b.request("/api/v1/auth/delete-account", { method: "DELETE", body: { password: "wrong-wrong-1", confirm: "DELETE" } }))).status).toBe(400);
    const ok = b.keep(await deleteAccount.DELETE(b.request("/api/v1/auth/delete-account", { method: "DELETE", body: { password: "correct-horse-1", confirm: "DELETE" } })));
    expect(ok.status).toBe(200);
    expect((await me.GET(b.request("/api/v1/auth/me"))).status).toBe(401);
    expect(await p.env.DB.prepare("SELECT COUNT(*) AS n FROM user WHERE email = 'bye@example.com'").first("n")).toBe(0);

    const owner = await person("owner@example.com", "boss");
    const refused = await deleteAccount.DELETE(owner.request("/api/v1/auth/delete-account", { method: "DELETE", body: { password: "correct-horse-1" } }));
    expect((await json(refused)).error.code).toBe("owner_account");
  });
});

describe("plans", () => {
  it("lists the four plans in INR without a login", async () => {
    const body = await json(await plans.GET(new Browser().request("/api/v1/plans")));
    expect(body.plans.map((x: { tier: string }) => x.tier)).toEqual(["apprentice", "scholar", "sage", "archmage"]);
    expect(body.plans[1]).toMatchObject({ price_month: 149, price_year: 1490, currency: "INR" });
  });

  it("everyone starts on Free; the owner is always on Archmage", async () => {
    const b = await person("free@example.com", "free");
    expect((await json(await usage.GET(b.request("/api/v1/account/usage"))))).toMatchObject({ tier: "apprentice", source: "default" });
    expect((await json(await entitlements.GET(b.request("/api/v1/entitlements")))).features.exam_mode.enabled).toBe(false);
    const owner = await person("owner@example.com", "boss");
    expect((await json(await usage.GET(owner.request("/api/v1/account/usage"))))).toMatchObject({ tier: "archmage", source: "owner" });
    expect((await json(await me.GET(owner.request("/api/v1/auth/me"))))).toMatchObject({ is_owner: true, is_admin: true });
  });
});

describe("admin", () => {
  it("is for admins only", async () => {
    const b = await person("nobody@example.com", "nobody");
    expect((await adminUsers.GET(b.request("/api/v1/admin/users"))).status).toBe(403);
    expect((await adminUsers.GET(new Browser().request("/api/v1/admin/users"))).status).toBe(401);
  });

  it("the owner finds a user and gives them any plan, for some days or for good, and back to Free", async () => {
    const owner = await person("owner@example.com", "boss");
    const student = await person("student@example.com", "student");
    const sid = await idOf(student);
    const found = await json(await adminUsers.GET(owner.request("/api/v1/admin/users?q=STUD")));
    expect(found.total).toBe(1);
    expect(found.users[0]).toMatchObject({ user_id: sid, tier: "apprentice", plan: null });

    const sage = await json(await adminPlan.PUT(owner.request(`/api/v1/admin/users/${sid}/plan`, { method: "PUT", body: { tier: "sage", days: 30 } }), params({ id: String(sid) })));
    expect(sage).toMatchObject({ tier: "sage", plan: { tier: "sage", source: "admin" } });
    expect(new Date(sage.plan.expires_at).getTime() - Date.now()).toBeGreaterThan(29 * 86_400_000);
    expect((await json(await usage.GET(student.request("/api/v1/account/usage"))))).toMatchObject({ tier: "sage", source: "admin" });

    const forever = await json(await adminPlan.PUT(owner.request(`/api/v1/admin/users/${sid}/plan`, { method: "PUT", body: { tier: "archmage", days: null } }), params({ id: String(sid) })));
    expect(forever.plan).toMatchObject({ tier: "archmage", expires_at: null });

    const free = await json(await adminPlan.DELETE(owner.request(`/api/v1/admin/users/${sid}/plan`, { method: "DELETE" }), params({ id: String(sid) })));
    expect(free).toMatchObject({ tier: "apprentice", plan: null });
  });

  it("only the owner makes admins, and an admin can manage plans but not the owner", async () => {
    const owner = await person("owner@example.com", "boss");
    const helper = await person("helper@example.com", "helper");
    const hid = await idOf(helper);
    const oid = await idOf(owner);
    expect((await json(await adminRole.PUT(owner.request(`/api/v1/admin/users/${hid}/role`, { method: "PUT", body: { role: "admin" } }), params({ id: String(hid) })))).role).toBe("admin");
    expect((await json(await me.GET(helper.request("/api/v1/auth/me")))).is_admin).toBe(true);

    const s = await person("s2@example.com", "second");
    const s2 = await idOf(s);
    expect((await adminPlan.PUT(helper.request(`/api/v1/admin/users/${s2}/plan`, { method: "PUT", body: { tier: "scholar", days: 7 } }), params({ id: String(s2) }))).status).toBe(200);
    expect((await adminRole.PUT(helper.request(`/api/v1/admin/users/${s2}/role`, { method: "PUT", body: { role: "admin" } }), params({ id: String(s2) }))).status).toBe(403);
    expect((await adminBan.POST(helper.request(`/api/v1/admin/users/${oid}/ban`, { body: {} }), params({ id: String(oid) }))).status).toBe(400);
    expect((await adminRole.PUT(owner.request(`/api/v1/admin/users/${oid}/role`, { method: "PUT", body: { role: "user" } }), params({ id: String(oid) }))).status).toBe(400);
  });

  it("only the owner lifts a ban on an admin, as only the owner places one (security audit run 1)", async () => {
    const owner = await person("owner@example.com", "boss");
    const a = await person("adm-a@example.com", "adma");
    const b = await person("adm-b@example.com", "admb");
    const aid = await idOf(a), bid = await idOf(b);
    for (const id of [aid, bid]) await adminRole.PUT(owner.request(`/api/v1/admin/users/${id}/role`, { method: "PUT", body: { role: "admin" } }), params({ id: String(id) }));
    expect((await adminBan.POST(owner.request(`/api/v1/admin/users/${bid}/ban`, { body: {} }), params({ id: String(bid) }))).status).toBe(200);
    const lift = await adminBan.DELETE(a.request(`/api/v1/admin/users/${bid}/ban`, { method: "DELETE" }), params({ id: String(bid) }));
    expect(lift.status).toBe(403);
    expect((await json(lift)).error.code).toBe("owner_only");
    expect((await adminBan.DELETE(owner.request(`/api/v1/admin/users/${bid}/ban`, { method: "DELETE" }), params({ id: String(bid) }))).status).toBe(200);
  });

  it("only the owner changes another admin's plan (security audit run 2)", async () => {
    const owner = await person("owner@example.com", "boss");
    const a = await person("adm-c@example.com", "admc");
    const b = await person("adm-d@example.com", "admd");
    const aid = await idOf(a), bid = await idOf(b);
    for (const id of [aid, bid]) await adminRole.PUT(owner.request(`/api/v1/admin/users/${id}/role`, { method: "PUT", body: { role: "admin" } }), params({ id: String(id) }));
    const plan = (who: Browser) => adminPlan.PUT(who.request(`/api/v1/admin/users/${bid}/plan`, { method: "PUT", body: { tier: "scholar", days: 7 } }), params({ id: String(bid) }));
    const refused = await plan(a);
    expect(refused.status).toBe(403);
    expect((await json(refused)).error.code).toBe("owner_only");
    expect((await plan(owner)).status).toBe(200);
  });

  it("the owner gives anyone XP and coins (themselves too), takes them away down to zero; admins can't", async () => {
    const owner = await person("owner@example.com", "boss");
    const student = await person("lucky@example.com", "lucky");
    const sid = await idOf(student), oid = await idOf(owner);
    const grant = (who: Browser, id: number, body: Record<string, unknown>) =>
      adminGrant.POST(who.request(`/api/v1/admin/users/${id}/grant`, { body }), params({ id: String(id) }));
    const g = await json(await grant(owner, sid, { xp: 1200, coins: 500, reason: "beta tester" }));
    expect(g).toMatchObject({ user_id: sid, granted: { xp: 1200, coins: 500, reason: "beta tester" }, game: { total_xp: 1200, coins: 500 } });
    expect(g.game.level).toBeGreaterThan(1);
    expect((await json(await grant(owner, oid, { coins: 99999 }))).game.coins).toBe(99999);
    // taking away: never below zero
    expect((await json(await grant(owner, sid, { coins: -2000 }))).granted.coins).toBe(-500);
    expect(await p.env.DB.prepare("SELECT coins FROM user_progress WHERE user_id = ?").bind(sid).first("coins")).toBe(0);
    expect((await json(await grant(owner, sid, { xp: 1.5 }))).error.code).toBe("invalid_amount");
    expect((await json(await grant(owner, sid, {}))).error.code).toBe("invalid_amount");
    expect((await json(await grant(owner, sid, { xp: 2_000_000 }))).error.details.field).toBe("xp");
    const helper = await person("helper2@example.com", "helper2");
    const hid = await idOf(helper);
    await adminRole.PUT(owner.request(`/api/v1/admin/users/${hid}/role`, { method: "PUT", body: { role: "admin" } }), params({ id: String(hid) }));
    expect((await json(await grant(helper, hid, { xp: 10 }))).error.code).toBe("owner_only");
    const list = await json(await adminUsers.GET(owner.request("/api/v1/admin/users?q=lucky")));
    expect(list.users[0].game).toMatchObject({ total_xp: 1200, coins: 0 });
    // "Set exactly": fixes a slip of a zero; the difference is recorded like a grant, an empty one stays as it is
    await grant(owner, sid, { coins: 101_400 });
    const set = await json(await grant(owner, sid, { coins: 10_000, xp: null, mode: "set", reason: "typo" }));
    expect(set).toMatchObject({ granted: { coins: -91_400, xp: 0, mode: "set" }, game: { coins: 10_000, total_xp: 1200 } });
    const lower = await json(await grant(owner, sid, { xp: 0, mode: "set" }));
    expect(lower.game).toMatchObject({ total_xp: 0, level: 1, coins: 10_000 });                   // the level follows the XP
    expect((await json(await grant(owner, sid, { coins: 10_000, mode: "set" }))).error.message).toMatch(/already their amounts/);
    expect((await json(await grant(owner, sid, { coins: -5, mode: "set" }))).error.details.field).toBe("coins");
    expect((await json(await grant(owner, sid, { coins: 5, mode: "swap" }))).error.details.field).toBe("mode");
    expect((await json(await grant(helper, sid, { coins: 5, mode: "set" }))).error.code).toBe("owner_only");
    const events = await p.env.DB.prepare("SELECT coins AS c FROM reward_events WHERE user_id = ?").bind(sid).all<{ c: number }>();
    expect(events.results.reduce((n, e) => n + e.c, 0)).toBe(10_000);                               // the history still adds up
  });

  it("a ban signs the person out everywhere and keeps them out until lifted", async () => {
    const owner = await person("owner@example.com", "boss");
    const bad = await person("bad@example.com", "bad");
    const bid = await idOf(bad);
    const banned = await json(await adminBan.POST(owner.request(`/api/v1/admin/users/${bid}/ban`, { body: { reason: "spam", days: 7 } }), params({ id: String(bid) })));
    expect(banned).toMatchObject({ banned: true, ban_reason: "spam" });
    expect((await me.GET(bad.request("/api/v1/auth/me"))).status).toBe(401);
    const again = await authRoute.POST(new Browser("198.51.100.250").request("/api/auth/sign-in/email", { body: { email: "bad@example.com", password: "correct-horse-1" } }));
    expect(again.status).toBe(403);
    await adminBan.DELETE(owner.request(`/api/v1/admin/users/${bid}/ban`, { method: "DELETE" }), params({ id: String(bid) }));
    const back = await authRoute.POST(new Browser("198.51.100.251").request("/api/auth/sign-in/email", { body: { email: "bad@example.com", password: "correct-horse-1" } }));
    expect(back.status).toBe(200);
  });
});

describe("invite codes", () => {
  it("one person's parallel redeems use one use of a shared code, so the rest stay for others (security audit run 1)", async () => {
    const owner = await person("owner@example.com", "boss");
    await adminInvites.POST(owner.request("/api/v1/admin/invites", { body: { tier: "scholar", days: 30, max_uses: 4, code: "class-code" } }));
    const alice = await person("alice@example.com", "alice");
    const tries = await Promise.all(Array.from({ length: 4 }, () => redeem.POST(alice.request("/api/v1/account/redeem", { body: { code: "CLASS-CODE" } }))));
    expect(tries.filter((r) => r.status === 200)).toHaveLength(1);
    const row = await p.env.DB.prepare("SELECT uses FROM invite_codes WHERE code = 'CLASS-CODE'").first<{ uses: number }>();
    expect(row?.uses).toBe(1);
    const bob = await person("bob@example.com", "bob");
    expect((await redeem.POST(bob.request("/api/v1/account/redeem", { body: { code: "CLASS-CODE" } }))).status).toBe(200);
  });

  it("the admin makes a code, a student redeems it once, and it can be revoked", async () => {
    const owner = await person("owner@example.com", "boss");
    const made = await json(await adminInvites.POST(owner.request("/api/v1/admin/invites", { body: { tier: "sage", days: 30, max_uses: 2, code: "beta-sage" } })));
    expect(made).toMatchObject({ code: "BETA-SAGE", tier: "sage", uses: 0, usable: true });

    const s = await person("s@example.com", "redeemer");
    const r = await json(await redeem.POST(s.request("/api/v1/account/redeem", { body: { code: " beta-sage " } })));
    expect(r).toMatchObject({ tier: "sage", source: "invite" });
    const twice = await redeem.POST(s.request("/api/v1/account/redeem", { body: { code: "BETA-SAGE" } }));
    expect((await json(twice)).error).toMatchObject({ code: "invite_invalid", message: "You've already used this invite code." });

    const list = await json(await adminInvites.GET(owner.request("/api/v1/admin/invites")));
    expect(list.invites[0]).toMatchObject({ code: "BETA-SAGE", uses: 1 });
    expect((await adminInvite.DELETE(owner.request("/api/v1/admin/invites/BETA-SAGE", { method: "DELETE" }), params({ code: "BETA-SAGE" }))).status).toBe(200);
    const late = await person("late@example.com", "late");
    expect((await redeem.POST(late.request("/api/v1/account/redeem", { body: { code: "BETA-SAGE" } }))).status).toBe(400);
  });

  it("never lowers a plan, and redeeming is rate limited", async () => {
    const owner = await person("owner@example.com", "boss");
    await adminInvites.POST(owner.request("/api/v1/admin/invites", { body: { tier: "scholar", max_uses: 5, code: "LOW-CODE" } }));
    const s = await person("high@example.com", "high");
    const sid = await idOf(s);
    await adminPlan.PUT(owner.request(`/api/v1/admin/users/${sid}/plan`, { method: "PUT", body: { tier: "sage" } }), params({ id: String(sid) }));
    const low = await json(await redeem.POST(s.request("/api/v1/account/redeem", { body: { code: "LOW-CODE" } })));
    expect(low.error.message).toMatch(/already on Sage/);
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await redeem.POST(s.request("/api/v1/account/redeem", { body: { code: "NOPE-NOPE" } }))).status);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("you've been upgraded (plan notices)", () => {
  const notice = async (b: Browser) => (await json(await hudRoute.GET(b.request("/api/v1/hud")))).plan_notice;
  const seen = (b: Browser, id: number) => planNotice.POST(b.request("/api/v1/account/plan-notice", { body: { id } }));
  const grant = (owner: Browser, sid: number, body: Record<string, unknown>) =>
    adminPlan.PUT(owner.request(`/api/v1/admin/users/${sid}/plan`, { method: "PUT", body }), params({ id: String(sid) }));

  it("an admin grant leaves one notice, with the note, what's new and who it's from, shown once everywhere", async () => {
    const owner = await person("owner@example.com", "boss");
    const s = await person("lucky@example.com", "lucky");
    const sid = await idOf(s);
    expect(await notice(s)).toBeNull();
    const r = await json(await grant(owner, sid, { tier: "sage", days: 30, note: "  Thanks   for testing!  " }));
    expect(r.notice).toEqual({ kind: "upgrade" });
    const n = await notice(s);
    expect(n).toMatchObject({
      kind: "upgrade", tier: "sage", tier_name: "Sage", from_tier: "apprentice", source: "admin", note: "Thanks for testing!",
      from_name: "BOSS",
    });
    expect(n.unlocked.map((u: { feature: string }) => u.feature)).toEqual(["review_queue", "exam_mode", "concept_map", "pdf_viewer"]);
    expect(n.gains).toContainEqual({ key: "documents", from: 3, to: 50 });
    expect(n.expires_at).toMatch(/Z$/);
    // the light GET says the same; once seen, it's gone on every device
    expect((await json(await planNotice.GET(s.request("/api/v1/account/plan-notice")))).plan_notice.id).toBe(n.id);
    expect((await seen(s, n.id)).status).toBe(200);
    expect(await notice(s)).toBeNull();
    // someone else can't mark it (their own notices only), and a bad id is a 400
    expect((await seen(s, 0)).status).toBe(400);
  });

  it("more days on the same plan is an extension; a lower plan or Free is nothing", async () => {
    const owner = await person("owner@example.com", "boss");
    const s = await person("ext@example.com", "ext");
    const sid = await idOf(s);
    await grant(owner, sid, { tier: "scholar", days: 7 });
    await seen(s, (await notice(s)).id);
    await grant(owner, sid, { tier: "scholar", days: 60 });
    expect(await notice(s)).toMatchObject({ kind: "extend", tier: "scholar", from_tier: "scholar", unlocked: [], gains: [] });
    await seen(s, (await notice(s)).id);
    expect((await json(await grant(owner, sid, { tier: "scholar", days: 3 }))).notice).toBeNull();      // shorter
    await adminPlan.DELETE(owner.request(`/api/v1/admin/users/${sid}/plan`, { method: "DELETE" }), params({ id: String(sid) }));
    expect(await notice(s)).toBeNull();
  });

  it("quick corrections fold into one window, and a grant taken back before it's seen shows nothing", async () => {
    const owner = await person("owner@example.com", "boss");
    const s = await person("fold@example.com", "fold");
    const sid = await idOf(s);
    await grant(owner, sid, { tier: "archmage", note: "Welcome aboard" });
    await grant(owner, sid, { tier: "scholar", days: 30 });                       // oops, meant Scholar
    expect(await notice(s)).toMatchObject({ kind: "upgrade", tier: "scholar", from_tier: "apprentice", note: "Welcome aboard" });
    await adminPlan.DELETE(owner.request(`/api/v1/admin/users/${sid}/plan`, { method: "DELETE" }), params({ id: String(sid) }));
    expect(await notice(s)).toBeNull();
  });

  it("an invite code leaves a notice too, and so does adding its days to the same plan", async () => {
    const owner = await person("owner@example.com", "boss");
    await adminInvites.POST(owner.request("/api/v1/admin/invites", { body: { tier: "scholar", days: 14, max_uses: 5, code: "FRIENDS-1" } }));
    await adminInvites.POST(owner.request("/api/v1/admin/invites", { body: { tier: "scholar", days: 14, max_uses: 5, code: "FRIENDS-2" } }));
    const s = await person("inv@example.com", "inv");
    await redeem.POST(s.request("/api/v1/account/redeem", { body: { code: "FRIENDS-1" } }));
    const n = await notice(s);
    expect(n).toMatchObject({ kind: "upgrade", tier: "scholar", source: "invite", note: null, from_name: null });
    await seen(s, n.id);
    await redeem.POST(s.request("/api/v1/account/redeem", { body: { code: "FRIENDS-2" } }));
    expect(await notice(s)).toMatchObject({ kind: "extend", source: "invite" });
  });
});
