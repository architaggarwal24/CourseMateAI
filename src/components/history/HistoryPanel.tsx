"use client";

import { useState } from "react";
import { Clock, Trash2, X, Plus } from "@/components/ui/icons";
import { Button, EmptyState, Tabs } from "@/components/ui";
import { useRouter } from "next/navigation";
import { ROUTES } from "@/lib/routes";
import { STUDY_TOOLS, type SessionMeta, type StudyTool } from "@/lib/study/sessions";
import { HISTORY_FILTERS, TOOL_ICON, formatWhen, type HistoryFilter } from "./session-meta";
import { useSavedSessions } from "@/hooks/useSavedSessions";

/** The saved sessions beside a study tool. One of this tool's, on this course or PDF, opens here (`onSelect`); any other
 *  opens in its own tool, on what it was made on. */
export default function HistoryPanel({ tool, documentId, onSelect, onNew, onClose }: {
  tool: StudyTool; documentId?: string; onSelect: (sessionId: string) => void; onNew: () => void; onClose: () => void;
}) {
  const router = useRouter();
  const open = (id: string, meta: SessionMeta) => {
    if (meta.type === tool && (!meta.doc || meta.doc === documentId)) onSelect(id);
    else router.push(ROUTES.studyTab(meta.type, id, meta.doc ?? documentId));
  };
  const [tab, setTab] = useState<HistoryFilter>(tool);
  const { sessions: visible, remove: handleDelete } = useSavedSessions();
  const filtered = tab === "all" ? visible : visible.filter(([, m]) => m.type === tab);

  return (
    <aside aria-label="History" className="history-drawer">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[color:var(--color-border)]">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-fg">
          <Clock size={16} className="text-fg-muted" aria-hidden="true" />History
        </h2>
        <div className="flex items-center gap-1">
          <Button size="sm" onClick={onNew}><Plus size={14} aria-hidden="true" />New</Button>
          <Button size="sm" variant="ghost" icon onClick={onClose} aria-label="Close history"><X size={16} /></Button>
        </div>
      </div>

      <Tabs
        label="History filter"
        value={tab}
        onChange={(id) => setTab(id as HistoryFilter)}
        className="px-2 [&_.ui-tab]:px-2.5 [&_.ui-tab]:text-xs"
        tabs={HISTORY_FILTERS.map(([id, label]) => ({ id, label }))}
      />

      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <EmptyState icon={<Clock size={28} />} title="No history yet" description="Sessions are saved automatically as you study." />
        ) : (
          <ul className="m-0 list-none p-0">
            {filtered.map(([id, meta]) => {
              const label = STUDY_TOOLS[meta.type];
              const when = formatWhen(meta.updated);
              return (
                <li key={id} className="history-item group relative border-b border-[color:var(--color-border)] last:border-0">
                  <button type="button" onClick={() => open(id, meta)}
                          className="block w-full px-4 py-3 pr-11 text-left">
                    <span className="flex items-center gap-2 text-xs text-fg-muted">
                      <span className="text-fg-2">{TOOL_ICON[meta.type](14)}</span>
                      <span className="font-medium text-fg-2">{label}</span>
                      <time dateTime={meta.updated} title={when.full}>{when.text}</time>
                    </span>
                    <span className="mt-1.5 block text-sm leading-[1.5] text-fg line-clamp-2">
                      {meta.preview || "Empty session"}
                    </span>
                    {meta.title && <span className="mt-0.5 block text-xs text-fg-muted truncate">{meta.title}</span>}
                  </button>
                  <Button size="sm" variant="ghost" icon onClick={() => handleDelete(id)}
                          aria-label={`Delete ${label.toLowerCase()} session`} title="Delete session"
                          className="absolute right-2 top-2">
                    <Trash2 size={14} />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
