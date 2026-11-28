"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, type IconType } from "@/components/ui/icons";
import Modal from "@/components/ui/Modal";
import type { SubNavItem } from "./SubNav";

/**
 * Phones (Stage 4): the Study tools in a bottom sheet instead of a strip that scrolls sideways. The bar shows one
 * button, the open tool's icon and name; it opens the sheet with every tool, grouped (Course, Learn, Practice), each a
 * real link with a 48px row. Picking one closes the sheet. (From md up the tool bar, SubNav variant="toolbar", shows
 * them all instead.)
 */
export default function ToolSheet({ items, label = "Study tools" }: { items: SubNavItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const current = items.find((i) => i.current) ?? items[0];
  const due = items.reduce((n, i) => n + (i.badge?.count ?? 0), 0);
  const groups: { name: string; items: SubNavItem[] }[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.name === (item.group ?? "")) last.items.push(item);
    else groups.push({ name: item.group ?? "", items: [item] });
  }
  const Icon: IconType | undefined = current?.icon;
  return (
    <>
      <button type="button" className="ws-sheet-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {Icon && <Icon size={16} aria-hidden="true" />}
        <span className="ws-sheet-btn__label">{current?.label ?? "Tools"}</span>
        <span className="sr-only">: change tool</span>
        {due > 0 && !current?.badge && <span className="ws-sheet-btn__dot" aria-hidden="true" />}
        <ChevronDown size={14} aria-hidden="true" className="ws-sheet-btn__chev" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={label} className="ws-sheet">
        <nav aria-label={label} className="ws-sheet__nav">
          {groups.map((g, gi) => (
            <div key={`${g.name}-${gi}`} role="group" aria-label={g.name || undefined} className="ws-sheet__grp">
              {g.name && <p className="ws-sheet__cap" aria-hidden="true">{g.name}</p>}
              <ul role="list" className="ws-sheet__list">
                {g.items.map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link href={item.href} className="ws-sheet__link" aria-current={item.current ? "page" : undefined} onClick={() => setOpen(false)}>
                        {ItemIcon && <ItemIcon size={18} aria-hidden="true" className="ws-sheet__icon" />}
                        <span className="ws-sheet__label">{item.label}</span>
                        {item.badge && item.badge.count > 0 && (
                          <span className="ui-tab__badge"><span aria-hidden="true">{item.badge.count > 99 ? "99+" : item.badge.count}</span>
                            <span className="sr-only">, {item.badge.label}</span></span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </Modal>
    </>
  );
}
