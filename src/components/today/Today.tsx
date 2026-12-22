"use client";

import dynamic from "next/dynamic";
import { useLook } from "@/hooks/useLook";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import TodayView from "./TodayView";

// Lamplight's room (DESIGN.md) loads only for those who picked it, and only in the browser: the Current look downloads
// none of it and the Worker carries none of it. The wall and desk are painted meanwhile (shell.css, .app-shell[data-room]).
const RoomToday = dynamic(() => import("@/components/looks/room/RoomToday"), { ssr: false });

/** Today, in the student's look. */
export default function Today() {
  return useLook() === "lamplight" ? <ErrorBoundary fallback={<TodayView />}><RoomToday /></ErrorBoundary> : <TodayView />;
}
