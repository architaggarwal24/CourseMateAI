/** @vitest-environment node */
// An exam date on a course (docs/research-notes.md): it is saved with the course, and in the two weeks before it
// Review also brings up the course's cards that would otherwise not come back until after the exam.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as coursesRoute from "@/app/api/v1/courses/route";
import * as course from "@/app/api/v1/courses/[id]/route";
import * as reviewQueue from "@/app/api/v1/review/queue/route";
import { requestContext, requireUser } from "../context";
import { setEnvForTests } from "../env";
import { fakeMailer, json } from "../test/auth-helpers";
import { localPlatform, type LocalPlatform } from "../test/platform";
import { params, person, uploadPdf } from "../test/flows";
import { countQueries } from "../test/queries";
import { grade, queue, statsFor, upsertItem } from "./review";
import { serverTest } from "../test/server";

let p: LocalPlatform;
let mail: ReturnType<typeof fakeMailer>;
const PAGES = [{ page: 1, text: "Mitochondria make ATP through cellular respiration, which uses glucose and oxygen and releases carbon dioxide." }];
const DAY = 86_400_000;
const NOW = new Date("2027-03-10T09:00:00Z");
const date = (daysFromNow: number) => new Date(NOW.getTime() + daysFromNow * DAY).toISOString().slice(0, 10);
const at = (daysFromNow: number) => new Date(NOW.getTime() + daysFromNow * DAY).toISOString().replace(/\.\d{3}Z$/, "Z");

const world = serverTest();
beforeEach(async () => {
  ({ p, mail } = world);
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => { vi.useRealTimers(); });

type Person = Awaited<ReturnType<typeof person>>;
const put = (b: Person, id: string, body: unknown) => course.PUT(b.request(`/api/v1/courses/${id}`, { method: "PUT", body }), params({ id }));

describe("a course's exam date", () => {
  it("is saved with the course, cleared with null, and only a real date from today to two years on is taken", async () => {
    const b = await person(mail, "owner@example.com", "boss");
    const doc = await uploadPdf(b, "Bio.pdf", PAGES);
    const made = await json(await coursesRoute.POST(b.request("/api/v1/courses", { body: { name: "Biology", document_ids: [doc], exam_date: date(30) } })));
    expect(made.exam_date).toBe(date(30));

    expect((await json(await put(b, made.id, { exam_date: date(12) }))).exam_date).toBe(date(12));
    expect((await json(await put(b, made.id, { name: "Biology 101" }))).exam_date).toBe(date(12));          // another change leaves it
    expect((await json(await coursesRoute.GET(b.request("/api/v1/courses")))).courses[0]).toMatchObject({ name: "Biology 101", exam_date: date(12) });

    for (const bad of ["soon", "2027-02-30", "2027-3-1", 20270312, date(-2), date(800), "2027-03-12T10:00:00Z"]) {
      const res = await put(b, made.id, { exam_date: bad });
      expect(res.status, String(bad)).toBe(400);
      expect((await json(res)).error).toMatchObject({ code: "invalid_input", details: { field: "exam_date" } });
    }
    expect((await json(await course.GET(b.request(`/api/v1/courses/${made.id}`), params({ id: made.id })))).exam_date).toBe(date(12));

    expect((await json(await put(b, made.id, { exam_date: null }))).exam_date).toBeNull();
    expect((await json(await put(b, made.id, { exam_date: date(0) }))).exam_date).toBe(date(0));           // today is fine
    expect((await json(await put(b, made.id, { exam_date: "" }))).exam_date).toBeNull();

    const other = await person(mail, "other@example.com", "other");
    expect((await put(other, made.id, { exam_date: date(5) })).status).toBe(404);                              // not their course
  });

  it("an exam that has passed does not stop the course being edited: the editor sends the date it was given", async () => {
    const b = await person(mail, "owner@example.com", "boss");
    const doc = await uploadPdf(b, "Bio.pdf", PAGES);
    const made = await json(await coursesRoute.POST(b.request("/api/v1/courses", { body: { name: "Biology", document_ids: [doc], exam_date: date(1) } })));
    vi.setSystemTime(new Date(NOW.getTime() + 4 * DAY));                                                       // three days after the exam
    const renamed = await put(b, made.id, { name: "Biology, term 2", exam_date: date(1) });
    expect(renamed.status).toBe(200);
    expect(await json(renamed)).toMatchObject({ name: "Biology, term 2", exam_date: date(1) });
    expect((await put(b, made.id, { exam_date: date(2) })).status).toBe(400);                                  // a new date still has to be ahead
  });
});

describe("Review, in the two weeks before an exam", () => {
  async function setUp(examInDays: number | null) {
    const b = await person(mail, "owner@example.com", "boss");
    const inCourse = await uploadPdf(b, "Bio.pdf", PAGES);
    const outside = await uploadPdf(b, "Chem.pdf", [{ page: 1, text: "Acids donate protons and bases accept them; a buffer resists a change in pH when either is added." }]);
    const c = await json(await coursesRoute.POST(b.request("/api/v1/courses", { body: { name: "Biology", document_ids: [inCourse], ...(examInDays === null ? {} : { exam_date: date(examInDays) }) } })));
    const ctx = await requestContext(b.request("/api/v1/review/stats"));
    const user = (await ctx.env.DB.prepare("SELECT id FROM user WHERE email = ?").bind("owner@example.com").first<{ id: number }>())!;
    const hash = async (id: string) => (await ctx.env.DB.prepare("SELECT file_hash FROM documents WHERE id = ?").bind(id).first<{ file_hash: string }>())!.file_hash;
    /** A card already learned: last seen `seenDaysAgo` ago, next due in `dueInDays`. */
    const learned = async (docHash: string, front: string, dueInDays: number, seenDaysAgo = 30) => {
      const id = (await upsertItem(ctx, user.id, docHash, { front, back: "An answer", source: "quiz" }, NOW))!;
      await ctx.env.DB.prepare("UPDATE review_items SET reps = 3, state = 2, stability = 40, difficulty = 5, scheduled_days = 40, elapsed_days = 20, due = ?, last_review = ? WHERE id = ?")
        .bind(at(dueInDays), at(-seenDaysAgo), id).run();
      return id;
    };
    const me = await requireUser(b.request("/api/v1/review/stats"), ctx);
    return { b, c, ctx, me, user: user.id, bio: await hash(inCourse), chem: await hash(outside), learned };
  }
  const fronts = (items: { front: string }[]) => items.map((i) => i.front);

  it("brings up the course's cards that would come back after the exam, a fair share a day, and marks them", async () => {
    const s = await setUp(9);                                                    // ten days of study left, counting today
    for (let i = 1; i <= 25; i++) await s.learned(s.bio, `After the exam ${String(i).padStart(2, "0")}`, 12 + i);
    await s.learned(s.bio, "Before the exam anyway", 4);
    await s.learned(`course:${s.c.id}`, "A card on the whole course", 40);
    await s.learned(s.chem, "Another subject", 40);

    const items = await queue(s.ctx, s.me, { now: NOW, limit: 50 });
    expect(items).toHaveLength(3);                                                // 26 would wait past the exam; a tenth of them today
    expect(items.every((i) => i.early)).toBe(true);
    expect(fronts(items)).toEqual(["After the exam 01", "After the exam 02", "After the exam 03"]);          // the soonest due first
    expect(fronts(items)).not.toContain("Another subject");
    expect(await statsFor(s.ctx, s.me)).toMatchObject({ due: 3, exam_ahead: 3, review: 0 });

    // through the route, narrowed to the course: the same cards
    const viaRoute = await json(await reviewQueue.GET(s.b.request(`/api/v1/review/queue?session_id=${s.c.id}&limit=50`)));
    expect(viaRoute.items).toHaveLength(3);
    expect(viaRoute.items[0]).toMatchObject({ front: "After the exam 01", early: true });
    expect(viaRoute.stats.exam_ahead).toBe(3);
  });

  it("a card seen once in those two weeks is not brought up again; today's share shrinks as it is done", async () => {
    const s = await setUp(9);
    for (let i = 1; i <= 20; i++) await s.learned(s.bio, `After the exam ${String(i).padStart(2, "0")}`, 12 + i);
    const first = await queue(s.ctx, s.me, { now: NOW, limit: 50 });
    expect(first).toHaveLength(2);                                                // 20 over ten days
    await grade(s.ctx, s.user, first[0].id, 3, { now: NOW });
    const second = await queue(s.ctx, s.me, { now: NOW, limit: 50 });
    expect(fronts(second)).toEqual(["After the exam 02"]);                        // one of today's two is done
    await grade(s.ctx, s.user, second[0].id, 3, { now: NOW });
    expect(await queue(s.ctx, s.me, { now: NOW, limit: 50 })).toHaveLength(0);  // today's share is done
    const tomorrow = new Date(NOW.getTime() + DAY);
    const next = await queue(s.ctx, s.me, { now: tomorrow, limit: 50 });
    expect(fronts(next)).toEqual(["After the exam 03", "After the exam 04"]);     // 18 left over nine days
    expect(fronts(next)).not.toContain("After the exam 01");
  });

  it("the day's ordinary reviews and new cards do not use up the share: only the cards brought forward count", async () => {
    const s = await setUp(9);
    for (let i = 1; i <= 20; i++) await s.learned(s.bio, `After the exam ${String(i).padStart(2, "0")}`, 12 + i);
    for (let i = 1; i <= 3; i++) await s.learned(s.bio, `Due today ${i}`, -1);
    await upsertItem(s.ctx, s.user, s.bio, { front: "Brand new", back: "An answer", source: "quiz" }, NOW);
    // Review hands out what is due first, so by the time the student reaches the early cards these are already done
    for (const front of ["Due today 1", "Due today 2", "Due today 3", "Brand new"]) {
      const next = (await queue(s.ctx, s.me, { now: NOW, limit: 50 })).find((i) => i.front === front)!;
      await grade(s.ctx, s.user, next.id, 3, { now: NOW });
    }
    const left = (await queue(s.ctx, s.me, { now: NOW, limit: 50 })).filter((i) => i.early);
    expect(fronts(left)).toEqual(["After the exam 01", "After the exam 02"]);     // still 20 over ten days
    expect((await statsFor(s.ctx, s.me)).exam_ahead).toBe(2);
  });

  // A request may make only so many database queries (Cloudflare's D1 limits), so the work must not
  // grow with the number of courses that happen to have an exam in the same fortnight.
  it("costs the same number of database round trips with six exams near as with one", async () => {
    const s = await setUp(9);
    for (let i = 1; i <= 6; i++) await s.learned(`course:${s.c.id}`, `After the exam ${i}`, 12 + i);   // course cards, like the five below
    const q = countQueries(p.env.DB);
    setEnvForTests({ ...p.env, DB: q.db });
    const ctx = await requestContext(s.b.request("/api/v1/review/stats"));
    const trips = async () => {
      q.reset();
      const stats = await statsFor(ctx, s.me);
      const forStats = q.count();
      q.reset();
      const items = await queue(ctx, s.me, { now: NOW, limit: 50 });
      return { forStats, forQueue: q.count(), early: items.filter((i) => i.early).length, ahead: stats.exam_ahead };
    };
    const one = await trips();
    expect(one).toMatchObject({ early: 1, ahead: 1 });                             // 6 over ten days
    for (let i = 0; i < 5; i++) {
      const c = await json(await coursesRoute.POST(s.b.request("/api/v1/courses", { body: { name: `Course ${i}`, exam_date: date(2 + i) } })));
      await s.learned(`course:${c.id}`, `Course ${i}'s card`, 40);
    }
    const six = await trips();
    expect(six).toMatchObject({ early: 6, ahead: 6 });                             // and one from each of the others
    expect({ forStats: six.forStats, forQueue: six.forQueue }).toEqual({ forStats: one.forStats, forQueue: one.forQueue });
  });

  it("on the exam day everything left comes up; cards due first, new cards last", async () => {
    const s = await setUp(0);
    for (let i = 1; i <= 4; i++) await s.learned(s.bio, `After the exam ${i}`, 5 + i);
    await s.learned(s.bio, "Due today", -1);
    await upsertItem(s.ctx, s.user, s.bio, { front: "Brand new", back: "An answer", source: "quiz" }, NOW);
    const items = await queue(s.ctx, s.me, { now: NOW, limit: 50 });
    expect(fronts(items)).toEqual(["Due today", "After the exam 1", "After the exam 2", "After the exam 3", "After the exam 4", "Brand new"]);
    expect(items.map((i) => !!i.early)).toEqual([false, true, true, true, true, false]);
  });

  it("does nothing more than two weeks out, after the exam, or with no date", async () => {
    for (const days of [15, null]) {
      const s = await setUp(days);
      await s.learned(s.bio, "After the exam", 40);
      expect(await queue(s.ctx, s.me, { now: NOW, limit: 50 })).toHaveLength(0);
      expect((await statsFor(s.ctx, s.me)).exam_ahead).toBe(0);
      await p.dispose(); p = await localPlatform(); setEnvForTests(p.env);
    }
    const s = await setUp(3);
    await s.learned(s.bio, "After the exam", 40);
    const later = new Date(NOW.getTime() + 4 * DAY);                              // the day after the exam
    expect(await queue(s.ctx, s.me, { now: later, limit: 50 })).toHaveLength(0);
  });
});
