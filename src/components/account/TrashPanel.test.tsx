import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// UX details #2: Restore takes the row away at once and puts it back if the server refuses.
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), apiError: vi.fn(), dismiss: vi.fn() }));
vi.mock("@/components/ui/Toast", async (orig) => ({ ...(await orig<typeof import("@/components/ui/Toast")>()), toast: toasts }));
const trash = vi.hoisted(() => ({ fetchTrash: vi.fn(), restoreItem: vi.fn(), deleteForever: vi.fn() }));
vi.mock("@/lib/study/trash", () => trash);

import TrashPanel from "./TrashPanel";

const item = { id: "d1", kind: "document", name: "Cell Biology.pdf", deleted_at: "2026-11-20T10:00:00Z", days_left: 20, pages: 12, courses: 1 };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("Trash: Restore is optimistic", () => {
  it("the row goes at once; on success it stays gone", async () => {
    trash.fetchTrash.mockResolvedValue({ items: [item], days: 30 });
    let finish!: () => void;
    trash.restoreItem.mockReturnValue(new Promise<void>((r) => { finish = r; }));
    render(<TrashPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /Restore/ }));
    await waitFor(() => expect(screen.queryByText("Cell Biology.pdf")).toBeNull());       // before the server answers
    await act(async () => { finish(); });
    expect(screen.queryByText("Cell Biology.pdf")).toBeNull();
    expect(toasts.success).toHaveBeenCalledWith("Cell Biology.pdf is back");
  });

  it("a refused restore puts the row back and says why", async () => {
    trash.fetchTrash.mockResolvedValue({ items: [item], days: 30 });
    let fail!: (e: Error) => void;
    trash.restoreItem.mockReturnValue(new Promise<void>((_, r) => { fail = r; }));
    render(<TrashPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /Restore/ }));
    await waitFor(() => expect(screen.queryByText("Cell Biology.pdf")).toBeNull());
    await act(async () => { fail(new Error("offline")); });
    expect(await screen.findByText("Cell Biology.pdf")).toBeTruthy();
    expect(toasts.apiError).toHaveBeenCalled();
  });
});
