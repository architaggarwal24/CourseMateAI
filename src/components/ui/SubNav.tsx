"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, type MouseEvent } from "react";
import { motion } from "motion/react";
import { SPRING } from "@/lib/motion";
import type { IconType } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

export interface SubNavItem {
  href: string;
  label: string;
  /** When set, decides "current" itself (for tabs that differ by query string, not by path). */
  current?: boolean;
  /**
   * Tools with the same group sit together (Learn, Practice), named for screen readers (role="group"). Hick's law:
   * fewer things at a glance.
   */
  group?: string;
  /** A count shown beside the label (e.g. cards due), with its meaning for screen readers. */
  badge?: { count: number; label: string };
  /** An icon before the label (the Study tool bar shows it; at medium widths it is the whole button). */
  icon?: IconType;
}

const isCurrent = (pathname: string, item: SubNavItem) => item.current ?? pathname === item.href;

/** Link-based tabs for an area's sections. Each tab is a real URL, so deep links and refresh work. */
export default function SubNav({ label, items, className, onNavigate, variant = "tabs" }: {
  label: string;
  items: SubNavItem[];
  className?: string;
  /** "toolbar": the Study tool bar: one row, icons with labels, groups set apart by a thin rule and named
   *  for screen readers only. */
  variant?: "tabs" | "toolbar";
  /** Called on a plain click before the link is followed; call event.preventDefault() to stay (an unsaved-changes guard). */
  onNavigate?: (item: SubNavItem, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const pathname = usePathname();
  const barId = useId();
  // On a narrow screen the strip scrolls sideways: keep the current tab in view (Review and Exam sit at the end).
  const strip = useRef<HTMLElement>(null);
  const currentHref = items.find((i) => isCurrent(pathname, i))?.href;
  useEffect(() => {
    const nav = strip.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !el) return;
    // the box that scrolls (the strip itself, or its list), measured on screen: offsetLeft would count from whatever
    // positioned ancestor the strip sits in (a pinned bar, its padding), and miss the centre
    const center = () => {
      let box: HTMLElement | null = el.parentElement;
      while (box && box !== nav && box.scrollWidth <= box.clientWidth) box = box.parentElement;
      if (!box || box.scrollWidth <= box.clientWidth) return;
      const delta = el.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - el.offsetWidth) / 2;
      box.scrollTo?.({ left: box.scrollLeft + delta });
    };
    center();
    // a web font arriving late (the pixel font) widens the tabs: centre again once it has
    void document.fonts?.ready.then(center).catch(() => {});
    // and so does another look's typeface, whenever it comes
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(center);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [currentHref]);
  const toolbar = variant === "toolbar";
  const link = (item: SubNavItem) => (
    <Link
      key={item.href}
      href={item.href}
      className={toolbar ? "ui-tab ws-tool" : "ui-tab"}
      aria-current={isCurrent(pathname, item) ? "page" : undefined}
      onClick={onNavigate ? (e) => onNavigate(item, e) : undefined}
      data-tip={toolbar ? item.label : undefined}
    >
      {toolbar && item.icon && <item.icon size={16} aria-hidden="true" className="ws-tool__icon" />}
      {toolbar ? <span className="ws-tool__label">{item.label}</span> : item.label}
      {item.badge && item.badge.count > 0 && (
        <span className="ui-tab__badge"><span aria-hidden="true">{item.badge.count > 99 ? "99+" : item.badge.count}</span>
          <span className="sr-only">, {item.badge.label}</span></span>
      )}
      {isCurrent(pathname, item) && <motion.span layoutId={`${barId}-bar`} className="ui-tab__bar" transition={SPRING.indicator} aria-hidden="true" />}
    </Link>
  );

  if (toolbar) {
    const groups: { name: string; items: SubNavItem[] }[] = [];
    for (const item of items) {
      const last = groups.at(-1);
      if (last && last.name === (item.group ?? "")) last.items.push(item);
      else groups.push({ name: item.group ?? "", items: [item] });
    }
    return (
      <nav ref={strip} aria-label={label} className={cn("ws-toolstrip", className)}>
        {groups.map((g, gi) => (
          <div key={`${g.name}-${gi}`} role="group" aria-labelledby={g.name ? `${barId}-g${gi}` : undefined} className="ws-toolstrip__grp">
            {g.name && <span id={`${barId}-g${gi}`} className="sr-only">{g.name}</span>}
            <div className="ws-toolstrip__list">{g.items.map(link)}</div>
          </div>
        ))}
      </nav>
    );
  }

  return (
    <nav ref={strip} aria-label={label} className={cn("ui-tabs__list shrink-0", className)}>
      {items.map(link)}
    </nav>
  );
}
