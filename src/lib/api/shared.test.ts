import { describe, expect, it } from "vitest";
import { sharedRequest } from "./shared";

const later = () => { let done!: () => void; const p = new Promise<void>((r) => { done = r; }); return { p, done }; };

describe("sharedRequest", () => {
  it("shares a request that is running, and asks again once it has finished", async () => {
    const r = sharedRequest(); let sent = 0; const wait = later();
    const send = async () => { sent++; await wait.p; };
    const both = [r.ask(send), r.ask(send)];
    wait.done(); await Promise.all(both);
    expect(sent).toBe(1);
    await r.ask(send);
    expect(sent).toBe(2);
  });

  it("asked fresh while one runs: exactly one more request follows it, however many ask", async () => {
    const r = sharedRequest(); let sent = 0; const wait = later();
    const send = async () => { sent++; await wait.p; };
    const all = [r.ask(send), r.ask(send, { fresh: true }), r.ask(send, { fresh: true })];
    expect(sent).toBe(1);
    wait.done(); await Promise.all(all);
    expect(sent).toBe(2);
  });
});
