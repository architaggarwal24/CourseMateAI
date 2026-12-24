"use client";

import { useEffect } from "react";
import { useHUDStore } from "@/hooks/useHUD";
import { useReview } from "@/hooks/useReview";
import { useRevalidate } from "@/hooks/useRevalidate";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import ThemeScope from "@/components/ui/ThemeScope";
import { areaOf, ROUTES } from "@/lib/routes";
import { ErrorBoundary } from "./ErrorBoundary";
import NavSidebar from "./NavSidebar";
import PortalTransition from "./PortalTransition";
import FocusBar from "./FocusBar";
import { TERMS_VERSION } from "@/lib/legal";
import { useFocusMode } from "@/hooks/useFocusMode";
import { useInRoom, useLook } from "@/hooks/useLook";
import { applyLook, hasRoom, LOOK_EVENT } from "@/lib/look";
import { rememberPage } from "@/lib/worlds";
import BottomNav from "./BottomNav";
import CommandPalette from "./CommandPaletteLoader";
import dynamic from "next/dynamic";

// The Hero world's own frame (its panel with the champion and the chiptune, the pause menu, its music and nudges)
// loads only when you are in the Hero world: a Study page's script carries none of it (the Today speed pass).
const HeroSidebar = dynamic(() => import("./HeroSidebar"));
const PauseMenu = dynamic(() => import("./PauseMenu"), { ssr: false });
const HeroWorldFx = dynamic(() => import("./HeroWorldFx"), { ssr: false });
const HealthyNudge = dynamic(() => import("./HealthyNudge"), { ssr: false });
const LoreTip = dynamic(() => import("@/components/fx/LoreTip"), { ssr: false });
// What a room look puts around the screens it dresses (DESIGN.md): its clothes, desk, light and dock. Only for those who
// picked one, and only in the browser: the Current look downloads none of it and the Worker carries none of it.
const RoomFrame = dynamic(() => import("@/components/looks/room/RoomFrame"), { ssr: false });
// reward ceremonies and the Terms dialog: only ever shown after something happens, so they load after the page
const CoinRain = dynamic(() => import("@/components/fx/CoinRain"), { ssr: false });
const AchievementBanner = dynamic(() => import("@/components/fx/AchievementBanner"), { ssr: false });
const TermsGate = dynamic(() => import("@/components/legal/TermsGate"), { ssr: false });
// the level-up screen draws the champion (the pixel engine): loaded on its own, only for a signed-in player
const LevelUpCeremony = dynamic(() => import("@/components/fx/LevelUpCeremony"), { ssr: false });
// "you've been upgraded": a plan given by an admin, an invite code or a payment, shown once
const UpgradeCeremony = dynamic(() => import("@/components/fx/UpgradeCeremony"), { ssr: false });
import "./shell.css";
import "./worlds.css";

/** A room look that couldn't load (a lost connection): the app carries on in the Current look, for this visit. */
function BackToCurrent() {
  useEffect(() => { applyLook("current"); window.dispatchEvent(new CustomEvent(LOOK_EVENT, { detail: "current" })); }, []);
  return null;
}

/**
 * The frame around Study, Hero and Account: the sidebar on desktop (it collapses to an icon rail), a tab bar along the
 * bottom on phones, the screen in between. Two worlds (the two-worlds UI): Study and Account keep the Study frame
 * (light or dark, as chosen); the play pages are the Hero world, whose whole frame turns to Play - its own pixel
 * pause-menu panel (HeroSidebar), its own tab bar, the darker Ink - as if you stepped into another dimension.
 * It also keeps what the old home page kept for the whole session: the HUD refresh (and the review queue's due count).
 * ⌘K opens the command palette.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const { loading: authLoading, user, unreachable } = useAuth();
  const loadHud = useHUDStore((s) => s.load);
  const area = areaOf(usePathname());
  const play = area === "hero";
  const pathname = usePathname();
  // a room look dresses Study, Today and Account; in a `room` its dock takes the side panel's and the tab bar's place
  const roomy = hasRoom(pathname), dressed = useLook() !== "current" && roomy, today = pathname === ROUTES.today;
  const room = useInRoom() && dressed;
  // Study's focus mode (two worlds, Stage 6): only in Study; crossing into the Hero world ends it
  const focusOn = useFocusMode((s) => s.on) && !play && !(room && today);      // Today's room has its own clock: the dial on the desk
  useEffect(() => { if (play && useFocusMode.getState().on) useFocusMode.getState().exit(); }, [play]);
  // each world remembers the page you were on (the portal goes back there)
  useEffect(() => { rememberPage(play ? "hero" : "study", window.location.pathname + window.location.search); }, [pathname, play]);
  const router = useRouter();

  // The app needs an account: signed out (never signed in, logged out elsewhere, or the session expired), go to the
  // login page and come back here afterwards. The loading screen stays up meanwhile, so nothing flashes.
  // (Offline is not signed out: the screen shows what it can, and the login page waits for a real "no".)
  const signedOut = !authLoading && !user && !unreachable;
  useEffect(() => {
    if (signedOut) router.replace(ROUTES.loginNext(window.location.pathname + window.location.search));
  }, [signedOut, router]);

  // Starts GET /hud at once, alongside the sign-in check (AuthProvider reuses this request instead of asking again
  // after /auth/me answers). Coming in from the login page, a HUD loaded seconds ago is reused.
  useEffect(() => { void loadHud(); }, [loadHud]);

  // The review queue's due count (the Study badge): once signed in, and again when the user comes back to the tab or
  // the network comes back (the badge stays as it was meanwhile).
  // An account that still has to accept the current Terms sees only their dialog: the page behind it isn't rendered
  // until they're accepted, so nothing can be used while the dialog's code loads (audit run 18).
  const needsTerms = !!user && user.terms_version !== undefined && user.terms_version !== TERMS_VERSION;
  const signedIn = !!user && !needsTerms;           // (the server refuses everything else until they're accepted, too)
  const loadReview = () => { void useReview.getState().load(); };
  useEffect(() => { if (signedIn) loadReview(); }, [signedIn]);
  useRevalidate(loadReview, signedIn);

  return (
    <ThemeScope theme={play ? "play" : "study"}>
    <div className="app-shell" data-area={area ?? undefined} data-world={play ? "hero" : "study"} data-room={roomy ? (today ? "today" : "work") : undefined} data-focus={focusOn || undefined}>
      {focusOn && <FocusBar />}
      {dressed && <ErrorBoundary fallback={<BackToCurrent />}><RoomFrame room={room} scene={!today} /></ErrorBoundary>}
      {play ? <ErrorBoundary quiet><HeroSidebar /></ErrorBoundary> : !room && <NavSidebar />}
      <main id="main-content" tabIndex={-1} className="app-main" data-theme={play ? "play" : undefined}>
        {authLoading && !signedOut && !play ? (
          // Study: the page's shape while you're recognised (a heading and three cards), not a spinner in the middle
          <div className="app-skeleton" role="status" aria-busy="true">
            <span className="sr-only">Loading CourseMateAI…</span>
            <span className="app-skeleton__title" aria-hidden="true" />
            <span className="app-skeleton__line" aria-hidden="true" />
            <span className="app-skeleton__grid" aria-hidden="true"><span /><span /><span /></span>
          </div>
        ) : authLoading || signedOut ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="text-center app-loading" data-world={play ? "hero" : "study"}>
              <span className="app-loading__orb" aria-hidden="true" />
              <p className="text-fg-muted text-sm mt-5">{signedOut ? "Taking you to the login page…" : "Opening the Hero world…"}</p>
              {play && !signedOut && <LoreTip />}
            </div>
          </div>
        ) : needsTerms ? (
          <div className="app-skeleton" role="status" aria-label="Loading the Terms" aria-busy="true">
            <span className="app-skeleton__title" aria-hidden="true" />
            <span className="app-skeleton__line" aria-hidden="true" />
          </div>
        ) : children}
      </main>
      {!room && <BottomNav />}
      <CommandPalette />
      <PortalTransition world={play ? "hero" : "study"} />
      {/* the extras load on their own; one that fails to download is simply missing (audit run 18) */}
      <ErrorBoundary quiet>
        {play && user && <PauseMenu />}
        {play && <HeroWorldFx />}
        {play && user && <HealthyNudge />}
        {/* reward ceremonies, from anywhere in the app (Stage R3) */}
        <CoinRain />
        <AchievementBanner />
        {user && <LevelUpCeremony />}
        {user && <UpgradeCeremony />}
      </ErrorBoundary>
      {/* the Terms / Privacy Policy, accepted once (legal and trust pass): its code loads only for an account that
          still has to accept them */}
      {needsTerms && <TermsGate />}
    </div>
    </ThemeScope>
  );
}
