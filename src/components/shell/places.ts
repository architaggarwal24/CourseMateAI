import { BookOpen, Crown, Home, Repeat, ScrollText, Shield, Skull, Swords, UserCircle, type IconType } from "@/components/ui/icons";
import { areaOf, ROUTES } from "@/lib/routes";
import type { World } from "@/lib/worlds";

/** A place in a navigation bar. `due`: it carries the count of cards to review. `portal`: it leads into the other world. */
export interface Place { label: string; href: string; Icon: IconType; current: boolean; due?: boolean; portal?: World }

/** Study's five places, for the phone's tab bar and a room's dock. */
export function studyPlaces(pathname: string, tab: string | null, toHero: string): Place[] {
  const area = areaOf(pathname);
  return [
    { label: "Today", href: ROUTES.today, Icon: Home, current: pathname === ROUTES.today },
    { label: "Study", href: ROUTES.study, Icon: BookOpen, current: area === "study" && tab !== "review" },
    { label: "Review", href: ROUTES.studyTab("review"), Icon: Repeat, current: area === "study" && tab === "review", due: true },
    { label: "Hero", href: toHero, Icon: Shield, current: false, portal: "hero" },
    { label: "Me", href: ROUTES.account, Icon: UserCircle, current: area === "account" },
  ];
}

/** The icons of the Hero menu (HERO_MENU in lib/worlds.ts), by its items' ids. */
export const HERO_ICON: Record<string, IconType> = { arena: Swords, quests: ScrollText, bestiary: Skull, champion: Crown };
