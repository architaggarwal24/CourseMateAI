import { create } from "zustand";
import { api, rawApi } from "./client";
import { sharedRequest } from "./shared";
import { toast } from "@/lib/toast";

interface ServerView<V> {
  /** The server's last answer. */
  view: V | null;
  /** The first load didn't come: the screen offers to try again. */
  failed: boolean;
  load: (force?: boolean) => Promise<void>;
}
/** Send one change; the answer is the new view. A refusal is said in a toast, and `retry` is its Retry button. */
type Send = (method: "POST" | "PUT", path: string, body: unknown, retry: () => void) => Promise<boolean>;

/** A store for something the server decides completely: it keeps the last answer and sends the player's changes. */
export function serverView<V, A extends object>(path: string, actions: (send: Send, self: () => A) => A) {
  const request = sharedRequest();
  return create<ServerView<V> & A>()((set, get) => {
    const show = (view: V) => set({ view } as Partial<ServerView<V> & A>);
    const send: Send = async (method, to, body, retry) => {
      try { show(await api[method]<V>(to, { body })); return true; }
      catch (e) { toast.apiError(e, { onRetry: retry }); return false; }
    };
    return {
      view: null,
      failed: false,
      load: (force) => {
        if (get().view && !force) return Promise.resolve();
        return request.ask(async () => {
          set({ failed: false } as Partial<ServerView<V> & A>);
          const { data } = await rawApi.GET<V>(path).catch(() => ({ data: undefined }));             // offline: keep what we had
          if (data) show(data); else set({ failed: true } as Partial<ServerView<V> & A>);
        });
      },
      ...actions(send, get),
    };
  });
}
