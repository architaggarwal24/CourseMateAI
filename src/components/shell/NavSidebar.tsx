"use client";

import { Suspense, useEffect, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { BookOpen, GraduationCap, Home, Repeat, Search, type IconType } from "@/components/ui/icons";
import UserMenu from "@/components/shell/UserMenu";
import Logo from "@/components/brand/Logo";
import { dueBadge, useReview } from "@/hooks/useReview";
import { useCourses } from "@/hooks/useCourses";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { isSidebarCollapsed, SIDEBAR_EVENT, toggleSidebar } from "@/lib/sidebar";
import { ROUTES } from "@/lib/routes";
import ReviewBadge from "./ReviewBadge";
import { openCommandPalette } from "./CommandPaletteLoader";
import PortalLink from "./PortalLink";
import InsightMeter from "./InsightMeter";
import { useFocusMode } from "@/hooks/useFocusMode";
import { Hourglass as Timer } from "@/components/ui/icons";
import { useHUDStore } from "@/hooks/useHUD";
import { Flame } from "@/components/ui/icons";

/** The light bridge (two worlds, Stage 5): your level, streak and Insight, small, over the portal to the Hero world. */
function HeroChip() {
  const level = useHUDStore((s) => s.level);
  const streak = useHUDStore((s) => s.streakDays);
  return (
    <div className="side__hero-chip" data-testid="study-hero-chip">
      <p className="side__hero-line"><span>Lv {level}</span><span className="side__hero-streak"><Flame size={12} aria-hidden="true" />{streak}<span className="sr-only">-day streak</span></span></p>
      <InsightMeter compact />
    </div>
  );
}

const subscribe = (cb: () => void) => { window.addEventListener(SIDEBAR_EVENT, cb); return () => window.removeEventListener(SIDEBAR_EVENT, cb); };
/** Collapsed or not (on <html data-sidebar>, set before first paint); the server renders it expanded. */
export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(subscribe, isSidebarCollapsed, () => false);
}

interface Item { label: string; href: string; Icon: IconType; current: boolean; extra?: ReactNode }

function NavLink({ label, href, Icon, current, extra }: Item) {
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className="side__link" data-tip={label}>
      <Icon size={18} aria-hidden="true" className="side__icon" />
      <span className="side__label">{label}</span>
      {extra}
    </Link>
  );
}

function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div role="group" aria-labelledby={id} className="side__group">
      <p id={id} className="side__heading">{title}</p>
      {children}
    </div>
  );
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

/** Ctrl+B (Cmd+B) collapses / expands the side panel, in either world. */
export function useSidebarShortcut() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "b" || typing(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      e.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/**
 * The Study world's rail (Stage 4; hidden below md, where phones get BottomNav): one 64px column of icons. Search
 * (Ctrl K) on top, then Today, Study, Review (with its due count), Mock exam and Focus mode, the portal into the Hero
 * world, and you at the bottom. Every link keeps its name for screen readers and shows it as a tooltip on hover and
 * focus. Courses and PDFs are picked in the workspace's tool bar (the switcher on the course's name), so the rail
 * stays the same on every screen. (The Hero world has a panel of its own: HeroSidebar.)
 */
export default function NavSidebar() {
  // The tab lives in the query string; while a page is prerendered there is none yet (useSearchParams suspends).
  return <Suspense fallback={<Sidebar tab={null} doc={null} />}><WithQuery /></Suspense>;
}
function WithQuery() {
  const params = useSearchParams();
  return <Sidebar tab={params.get("tab")} doc={params.get("doc")} />;
}

function Sidebar({ tab, doc }: { tab: string | null; doc: string | null }) {
  const pathname = usePathname();
  const paletteKey = useShortcutLabel(["mod", "K"]);
  const due = useReview((s) => dueBadge(s.stats));
  const { courses } = useCourses();

  useSidebarShortcut();                                         // Ctrl+B still folds the Hero panel

  const inStudy = pathname === ROUTES.study;
  const study: Item[] = [
    { label: "Today", href: ROUTES.today, Icon: Home, current: pathname === ROUTES.today },
    { label: "Study", href: ROUTES.study, Icon: BookOpen, current: inStudy && tab !== "review" && tab !== "exam" && !(tab === "overview" && courses.some((c) => c.id === doc)) },
    { label: "Review", href: ROUTES.studyTab("review"), Icon: Repeat, current: inStudy && tab === "review", extra: <ReviewBadge due={due} /> },
    { label: "Mock exam", href: ROUTES.studyTab("exam"), Icon: GraduationCap, current: inStudy && tab === "exam" },
  ];

  return (
    <aside className="side" data-rail="">
      <div className="side__top">
        <Link href={ROUTES.today} className="side__brand" aria-label="CourseMateAI, go to Today"><Logo size={24} /></Link>
      </div>

      <button type="button" className="side__search" onClick={openCommandPalette} data-tip={`Search (${paletteKey})`}>
        <Search size={16} aria-hidden="true" />
        <span className="side__label">Go to…</span>
        <kbd className="kbd side__kbd">{paletteKey}</kbd>
      </button>

      <nav aria-label="Main" className="side__nav">
        <Group id="side-study" title="Study">
          {study.map((i) => <NavLink key={i.label} {...i} />)}
          <button type="button" className="side__link side__focus" onClick={() => useFocusMode.getState().start()} data-tip="Focus mode">
            <Timer size={18} aria-hidden="true" className="side__icon" /><span className="side__label">Focus mode</span>
          </button>
        </Group>
      </nav>

      <HeroChip />
      <PortalLink to="hero" className="side__portal" rail />

      <div className="side__foot">
        <UserMenu />
      </div>
    </aside>
  );
}
