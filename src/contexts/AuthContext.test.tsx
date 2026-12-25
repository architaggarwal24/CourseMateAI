import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

// Sign out must end the server session before the screen says so (run 6 hardening).
const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn() }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), apiError: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/lib/api", async (orig) => ({ ...(await orig<typeof import("@/lib/api")>()), rawApi: api }));
vi.mock("@/lib/toast", async (orig) => ({ ...(await orig<typeof import("@/lib/toast")>()), toast: toasts }));

import { AuthProvider, useAuth } from "./AuthContext";

let auth: ReturnType<typeof useAuth>;
function Grab() { auth = useAuth(); return null; }
const assign = vi.fn();
const res = (status: number) => ({ response: new Response(null, { status }) });

beforeEach(() => {
  api.GET.mockResolvedValue({ data: undefined, response: new Response(null, { status: 401 }) });
  vi.stubGlobal("location", { ...window.location, assign });
  localStorage.setItem("cmai_session_chat", "x");
  localStorage.setItem("cmai_champion", "{}");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); localStorage.clear(); });

async function signOut() {
  render(<AuthProvider><Grab /></AuthProvider>);
  await act(async () => { await auth.logout(); });
}

describe("who is signed in", () => {
  const ada = { data: { user_id: 7, username: "ada" }, response: new Response(null, { status: 200 }) };
  const opened = async () => { await act(async () => { render(<AuthProvider><Grab /></AuthProvider>); }); };

  it("a server that is failing doesn't sign you out; its 401 does", async () => {
    api.GET.mockResolvedValue(ada);
    await opened();
    expect(auth.user?.username).toBe("ada");
    for (const failing of [() => api.GET.mockResolvedValue(res(503)), () => api.GET.mockResolvedValue(res(429)), () => api.GET.mockRejectedValue(new TypeError("offline"))]) {
      failing();
      await act(async () => { await auth.refresh(); });
      expect(auth.user?.username).toBe("ada");
      expect(auth.unreachable).toBe(true);
    }
    api.GET.mockResolvedValue(res(401));
    await act(async () => { await auth.refresh(); });
    expect([auth.user, auth.unreachable]).toEqual([null, false]);
  });

  it("on a first visit, a failing server is not a signed-out answer", async () => {
    api.GET.mockResolvedValue(res(500));
    await opened();
    expect([auth.user, auth.unreachable]).toEqual([null, true]);
  });
});

describe("logout", () => {
  it("clears the browser and goes home once the server ends the session", async () => {
    api.POST.mockResolvedValue(res(200));
    await signOut();
    expect(api.POST).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/");
    expect(localStorage.getItem("cmai_session_chat")).toBeNull();
    expect(localStorage.getItem("cmai_champion")).toBeNull();
  });

  it("treats 401 (no session left) as signed out", async () => {
    api.POST.mockResolvedValue(res(401));
    await signOut();
    expect(assign).toHaveBeenCalledWith("/");
  });

  it("tries a failed request once more", async () => {
    api.POST.mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(res(200));
    await signOut();
    expect(api.POST).toHaveBeenCalledTimes(2);
    expect(assign).toHaveBeenCalledWith("/");
  });

  it("clears nothing and says so when the server never answers", async () => {
    api.POST.mockResolvedValue(res(503));
    await signOut();
    expect(api.POST).toHaveBeenCalledTimes(2);
    expect(assign).not.toHaveBeenCalled();
    expect(localStorage.getItem("cmai_session_chat")).toBe("x");
    expect(toasts.error).toHaveBeenCalledWith(expect.stringMatching(/Couldn't sign you out/));
  });
});
