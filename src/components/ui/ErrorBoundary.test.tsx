import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Boom({ error }: { error: Error }): never { throw error; }

describe("ErrorBoundary", () => {
  it("quiet: a decoration that fails to load disappears instead of taking the page down", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<div><p>the page</p><ErrorBoundary quiet><Boom error={new Error("Loading chunk 42 failed")} /></ErrorBoundary></div>);
    expect(screen.getByText("the page")).toBeTruthy();
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
  });

  it("a script that failed to download is fetched again by reloading the page, not by retrying the cached failure", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const e = new Error("Failed to fetch dynamically imported module: /_next/static/chunks/x.js");
    render(<ErrorBoundary><Boom error={e} /></ErrorBoundary>);
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(reload).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("any other error offers Try again, which renders the panel again", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let broken = true;
    const Panel = () => { if (broken) throw new Error("boom"); return <p>the panel</p>; };
    render(<ErrorBoundary><Panel /></ErrorBoundary>);
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("the panel")).toBeTruthy();
  });
});
