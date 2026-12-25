"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Trash2, Search, X, RotateCcw } from "@/components/ui/icons";
import { Button, EmptyState, Input, Tabs } from "@/components/ui";
import { ROUTES } from "@/lib/routes";
import { STUDY_TOOLS, loadSession, type StudyTool } from "@/lib/study/sessions";
import { HISTORY_FILTERS, TOOL_ICON, formatWhen, type HistoryFilter } from "./session-meta";
import { useSavedSessions } from "@/hooks/useSavedSessions";

function getMessageCount(sessionId: string, type: StudyTool): number {
  if (type !== "chat") return 0;
  const messages = loadSession<{ role: string }[]>(sessionId);
  return Array.isArray(messages) ? messages.filter((m) => m.role === "user").length : 0;
}

/** Every saved study session of this browser. Opening one goes back to its tool, on the course or PDF it was made on. */
export default function HistoryView() {
  const router = useRouter();
  const [tab, setTab] = useState<HistoryFilter>("all");
  const [search, setSearch] = useState("");
  const { sessions: visible, remove: handleDelete, reload } = useSavedSessions();
  const filtered = visible.filter(([, m]) => {
    const typeMatch = tab === "all" || m.type === tab;
    const q = search.toLowerCase();
    const textMatch = !q || (m.preview || "").toLowerCase().includes(q) || (m.title || "").toLowerCase().includes(q);
    return typeMatch && textMatch;
  });

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* the account pages' frame: the same left edge, title and lead as Profile, Settings and Trash */}
      <div className="shrink-0 px-4 pt-4 pb-3 sm:px-6 sm:pt-6">
        <div className="mx-auto w-full max-w-[61rem] space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h1 className="acct-title">Session history</h1>
            <span className="text-xs text-fg-muted">{visible.length} {visible.length === 1 ? "session" : "sessions"}</span>
          </div>
          <Input
            aria-label="Search sessions"
            placeholder="Search sessions…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leading={<Search size={14} aria-hidden="true" />}
            trailing={search ? (
              <Button size="sm" variant="ghost" icon onClick={() => setSearch("")} aria-label="Clear search"><X size={13} /></Button>
            ) : undefined}
          />
        </div>
      </div>

      <div className="shrink-0 px-4 sm:px-6">
        <div className="mx-auto w-full max-w-[61rem]">
          <Tabs
            label="History filter"
            value={tab}
            onChange={(id) => setTab(id as HistoryFilter)}
            tabs={HISTORY_FILTERS.map(([id, label]) => ({ id, label: id === "all" ? label : `${label} ${visible.filter(([, m]) => m.type === id).length}` }))}
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 sm:px-6">
        <div className="mx-auto w-full max-w-[61rem]">
          {filtered.length === 0 ? (
            <EmptyState
              icon={<Clock size={32} />}
              title={search ? "No sessions match your search" : "No sessions yet"}
              description={search ? "Try a different search term." : "Sessions are saved automatically as you study."}
            />
          ) : (
            <ul aria-label="Sessions" className="m-0 list-none space-y-2 p-0">
              {filtered.map(([id, meta]) => {
                const label = STUDY_TOOLS[meta.type];
                const msgCount = getMessageCount(id, meta.type);
                const when = formatWhen(meta.updated);
                return (
                  <li key={id} className={`review-item !p-0 group relative transition-[opacity,transform] duration-300 hover:-translate-y-0.5`}>
                    <button type="button" onClick={() => router.push(ROUTES.studyTab(meta.type, id, meta.doc))}
                            className="flex w-full items-start gap-4 rounded-[var(--radius-lg)] px-4 py-3 pr-24 text-left">
                      <span className="ws-doc__icon mt-0.5">
                        {TOOL_ICON[meta.type](16)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-medium text-fg">{label}</span>
                          {meta.title && <span className="truncate text-sm text-fg-muted">{meta.title}</span>}
                        </span>
                        <span className="mt-1 block text-sm leading-[1.5] text-fg-2 line-clamp-2">{meta.preview || "Empty session"}</span>
                        <span className="mt-1.5 flex items-center gap-3 text-xs text-fg-muted">
                          <time dateTime={meta.updated} title={when.full}>{when.text}</time>
                          {msgCount > 0 && <span>{msgCount} {msgCount === 1 ? "message" : "messages"}</span>}
                        </span>
                      </span>
                    </button>
                    <span className="absolute right-3 top-3 flex items-center gap-1">
                      <Button size="sm" variant="ghost" icon onClick={() => handleDelete(id)}
                              aria-label={`Delete ${label.toLowerCase()} session`} title="Delete session">
                        <Trash2 size={14} />
                      </Button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {visible.length > 0 && (
        <div className="ws-bar !mb-0">
          <div className="mx-auto flex w-full max-w-[61rem] items-center justify-between">
            <span className="text-xs text-fg-muted">{filtered.length} of {visible.length} sessions</span>
            <Button size="sm" variant="ghost" onClick={reload}><RotateCcw size={12} aria-hidden="true" />Refresh</Button>
          </div>
        </div>
      )}
    </div>
  );
}
