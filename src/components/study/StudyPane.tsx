import type { ReactNode } from "react";

const WIDTH = { reading: "max-w-[72ch]", wide: "max-w-[84ch]", map: "max-w-[1180px]" } as const;

/** A Study tool's screen: its title band, and below it the part that scrolls (focusable, so a keyboard can scroll it
 *  on a small screen even when it holds no control). `label` names that part. */
export default function StudyPane({ toolbar, label, width = "reading", className = "", children }: {
  toolbar: ReactNode; label: string; width?: keyof typeof WIDTH; className?: string; children: ReactNode;
}) {
  return (
    <div className="ws-pane flex flex-col h-full overflow-hidden">
      {toolbar}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-8" tabIndex={0} role="region" aria-label={label}>
        <div className={`mx-auto w-full ${WIDTH[width]} ${className}`.trim()}>{children}</div>
      </div>
    </div>
  );
}
