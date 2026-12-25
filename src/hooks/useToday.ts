"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { useAuth } from "@/contexts/AuthContext";
import { useCourses } from "@/hooks/useCourses";
import { useDocumentUpload } from "@/hooks/useDocumentUpload";
import { useFileDrop } from "@/hooks/useFileDrop";
import { useHUDStore } from "@/hooks/useHUD";
import { useReview } from "@/hooks/useReview";
import { ROUTES } from "@/lib/routes";
import { savedSessions, type SessionMeta } from "@/lib/study/sessions";
import { nearestExam } from "@/lib/study/courses";
import { reviewProgress } from "@/lib/study/today";

export interface Quest { quest_type?: string; description?: string; current_count?: number; target_count?: number; completed?: boolean | number }
const isDone = (q: Quest) => q.completed === true || q.completed === 1;

const firstName = (u: { full_name?: unknown; username?: unknown } | null) =>
  String(u?.full_name || u?.username || "").trim().split(/\s+/)[0] || "there";

/**
 * Everything Today shows and does, whichever look draws it (TodayView, or Lamplight's RoomToday): the day's review, where
 * you left off, quests, your hero, your courses, and adding files (the button, a drop anywhere, a paste).
 * Everything comes from data the app already loads; nothing here costs an AI call.
 */
export function useToday() {
  const { user } = useAuth();
  const router = useRouter();
  const stats = useReview((s) => s.stats);
  const hud = useHUDStore();
  // Study works inside courses: Today lists them, and a new PDF goes into the latest one.
  const { courses, loaded: coursesLoaded, error: coursesError, load: loadCourses } = useCourses();
  useEffect(() => { if (user) void loadCourses(); }, [user, loadCourses]);
  const latest = courses[0];
  const upload = useDocumentUpload(undefined, latest?.id);
  // A PDF dropped anywhere on Today, or pasted (Ctrl+V outside a text box), goes into the latest course, like the button
  const addFiles = async (files: File[]) => {
    if (!latest) { toast.info("Files go into a course. Create one first, then drop them in."); return; }
    const docs = await upload.uploadMany(files);
    if (docs.length === 1) router.push(ROUTES.studyTab("chat", undefined, docs[0].id));
    else if (docs.length > 1) router.push(ROUTES.studyTab("overview", undefined, latest.id));
  };
  const { dragging } = useFileDrop((files) => void addFiles(files), { enabled: !!user && coursesLoaded });
  const [session, setSession] = useState<({ id: string } & SessionMeta) | null>(null);

  // Saved sessions live in this browser (localStorage): read after mount so the server render matches.
  useEffect(() => {
    const last = savedSessions()[0];
    if (last) setSession({ id: last[0], ...last[1] });
  }, []);

  const quests = (hud.quests ?? []) as Quest[];
  const questsDone = quests.filter(isDone).length;
  const now = useMemo(() => new Date(), []);

  return {
    name: firstName(user), now, stats, review: reviewProgress(stats), hud,
    quests: quests.map((q) => ({ ...q, done: isDone(q) })), questsDone, questsLeft: quests.length - questsDone,
    xpPct: hud.xpToNext > 0 ? Math.min(100, Math.round((hud.xpInto / hud.xpToNext) * 100)) : 0,
    courses, coursesLoaded, coursesError, retryCourses: () => { void loadCourses(); }, latest, upload, addFiles, dragging, session,
    /** The course whose exam comes next, if any has a date still to come. */
    exam: nearestExam(courses, now),
    continueHref: session
      ? ROUTES.studyTab(session.type, session.id, session.doc)
      : latest ? ROUTES.studyTab("overview", undefined, latest.id) : null,
  };
}
