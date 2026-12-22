"use client";

import { lazy, Suspense, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import "./champion.css";

// The pixel engine, the champion's skins and its pet (ChampionAvatarArt) load after the page is up: none of it is
// needed for a page's first paint, and on a slow phone it was a large share of the script every app page waited for
// (the Today speed pass). Until it arrives, the frame holds its place at the same size, so nothing moves.
const Art = lazy(() => import("./ChampionAvatarArt"));

const subscribe = () => () => {};
/** False in the server render and the first client render (they must match), true once the page is running. */
const useMounted = () => useSyncExternalStore(subscribe, () => true, () => false);

export interface ChampionAvatarProps {
  size?: number; withPet?: boolean;
  /** Include the item being tried on (shop / Champion tab). */
  preview?: boolean;
  label?: string; className?: string;
}

/**
 * The player's avatar everywhere a face is shown (sidebar menu, Hero header, profile): the pixel champion's head
 * and shoulders in a round frame, wearing its skins. `withPet` adds the pet idling beside the frame.
 *
 * Accessibility: decorative by default (the menu / header say who it is in words). Pass `label` when the picture
 * is the only thing naming the champion.
 */
export default function ChampionAvatar(props: ChampionAvatarProps) {
  const mounted = useMounted();
  const frame = (
    <span className={cn("champ-avatar", props.className)} data-loading="" aria-hidden={props.label ? undefined : true}
      role={props.label ? "img" : undefined} aria-label={props.label} style={{ "--champ-size": `${props.size ?? 48}px` } as React.CSSProperties}>
      <span className="champ-avatar__face" />
    </span>
  );
  // if the picture's code can't be fetched, the empty frame stays: a face is never worth breaking the page for
  return mounted ? <ErrorBoundary fallback={frame}><Suspense fallback={frame}><Art {...props} /></Suspense></ErrorBoundary> : frame;
}
