import { describe, expect, it, vi } from "vitest";
import { ensureSessionEnded } from "./logout";
import { HttpError } from "../http";

// A stand-in for the Drizzle calls ensureSessionEnded makes: select(...).from(...).where(...).get() and delete(...).where(...)
function fakeDb(opts: { row?: unknown; failSelect?: boolean; failDelete?: boolean }) {
  const deleted = vi.fn();
  const db = {
    select: () => ({ from: () => ({ where: () => ({ get: async () => { if (opts.failSelect) throw new Error("D1 down"); return opts.row; } }) }) }),
    delete: () => ({ where: async () => { if (opts.failDelete) throw new Error("D1 down"); deleted(); } }),
  };
  return { ctx: { db } as never, deleted };
}

describe("ensureSessionEnded (security run 10)", () => {
  it("does nothing without a token", async () => {
    const { ctx, deleted } = fakeDb({ row: { id: 1 } });
    await ensureSessionEnded(ctx, undefined);
    expect(deleted).not.toHaveBeenCalled();
  });
  it("leaves a session Better Auth already removed", async () => {
    const { ctx, deleted } = fakeDb({ row: undefined });
    await ensureSessionEnded(ctx, "t");
    expect(deleted).not.toHaveBeenCalled();
  });
  it("deletes a session that survived sign-out", async () => {
    const { ctx, deleted } = fakeDb({ row: { id: 1 } });
    await ensureSessionEnded(ctx, "t");
    expect(deleted).toHaveBeenCalledTimes(1);
  });
  it.each([{ failSelect: true }, { row: { id: 1 }, failDelete: true }])("reports a database failure as 503 (%o)", async (o) => {
    const { ctx } = fakeDb(o);
    await expect(ensureSessionEnded(ctx, "t")).rejects.toMatchObject({ status: 503, code: "logout_failed" });
    await expect(ensureSessionEnded(ctx, "t")).rejects.toBeInstanceOf(HttpError);
  });
});
