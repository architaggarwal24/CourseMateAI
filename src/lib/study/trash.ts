// The Trash, from the browser (data-loss safety): deleted PDFs and courses wait 30 days before they go for good.
import { api, at } from "@/lib/api/client";

export interface TrashItem {
  id: string; kind: "document" | "course"; name: string; deleted_at: string; expires_at: string; days_left: number;
  pages?: number | null; courses?: number; documents?: number;
}
export interface TrashList { days: number; items: TrashItem[] }

export const fetchTrash = () => api.GET<TrashList>("/trash");
export const restoreItem = (id: string) => api.POST<{ ok: true; kind: "document" | "course"; id: string; name: string }>(at`/trash/${id}/restore`);
export const deleteForever = (id: string) => api.DELETE<{ ok: true }>(at`/trash/${id}`);
