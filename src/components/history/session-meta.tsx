import { HelpCircle, Layers, MessageSquare, FileText } from "@/components/ui/icons";
import type { ReactNode } from "react";
import { STUDY_TOOLS, type StudyTool } from "@/lib/study/sessions";

/** A saved session's icon, by its tool. */
export const TOOL_ICON: Record<StudyTool, (size: number) => ReactNode> = {
  chat: (s) => <MessageSquare size={s} aria-hidden="true" />,
  quiz: (s) => <HelpCircle size={s} aria-hidden="true" />,
  notes: (s) => <FileText size={s} aria-hidden="true" />,
  flashcards: (s) => <Layers size={s} aria-hidden="true" />,
};

/** History's filter: everything, or one tool. */
export type HistoryFilter = "all" | StudyTool;
export const HISTORY_FILTERS = [["all", "All"], ...Object.entries(STUDY_TOOLS)] as [HistoryFilter, string][];

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/**
 * A date a person can place at a glance: "Today, 8:11 PM", "Yesterday, 8:11 PM", "Oct 12, 8:11 PM" (and the year
 * when it is not this one). `full` is the unabbreviated form for a tooltip.
 */
/** Dates are written the same way everywhere ("Sep 2, 9:00 AM"), whatever the machine's regional settings: the UI is
 * English, and a list should not change shape between a laptop in Delhi and one in Denver. */
const LOCALE = "en-US";

export function formatWhen(iso: string, now: Date = new Date()): { text: string; full: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { text: "Unknown date", full: "Unknown date" };
  const time = date.toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  const day = sameDay(date, now) ? "Today"
    : sameDay(date, yesterday) ? "Yesterday"
    : date.toLocaleDateString(LOCALE, date.getFullYear() === now.getFullYear()
        ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
  return { text: `${day}, ${time}`, full: date.toLocaleString(LOCALE, { dateStyle: "full", timeStyle: "short" }) };
}
