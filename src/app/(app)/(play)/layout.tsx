// The play pages: Quests, Arena, Bestiary and Champion with its tabs. (The frame, AppShell, puts them in the Play theme.)
export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return <div className="flex-1 min-h-0 flex flex-col text-fg">{children}</div>;
}
