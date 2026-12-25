// The notifications waiting to be shown. Anything may raise one: toast.success("Saved"), toast.error(...),
// toast.info(...), toast.apiError(err). The kit draws them (components/ui/Toast.tsx, <ToastHost /> near the root).
import type { ReactNode } from "react";
import { describeError, type ErrorInfo } from "@/lib/api/error-actions";

type ToastKind = "success" | "error" | "info";

export interface ToastOptions {
  /** Replaces the default status icon (an emoji, usually). */
  icon?: ReactNode;
  /** A second, quieter line. */
  description?: ReactNode;
  /** Milliseconds before it goes away. Default 4000 (errors 6000). 0 keeps it until dismissed. */
  duration?: number;
  action?: ReactNode;
  /** An Undo button under the message, and what it does. */
  onUndo?: () => void;
}

interface ApiErrorToastOptions {
  /** What "Retry" does. Without it a retryable error shows no button. */
  onRetry?: () => void;
  /** Shown instead of the default text when the error isn't an ApiError (never the raw browser message). */
  fallbackMessage?: string;
}

export interface ToastItem extends ToastOptions {
  id: number;
  kind: ToastKind;
  message: ReactNode;
  /** The world of the screen that raised it. */
  theme: "study" | "play";
  /** A failed request whose error code calls for a button (Retry, Re-upload, Log in, ...). */
  failure?: { info: ErrorInfo; onRetry?: () => void };
}

const MAX_VISIBLE = 5;
let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const subscribeToasts = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const currentToasts = () => items;

// A toast takes the theme of the screen that raised it: a Play screen is on the page while it fires -> Play look.
const currentTheme = (): ToastItem["theme"] =>
  typeof document !== "undefined" && document.querySelector('[data-theme="play"]') ? "play" : "study";

function push(kind: ToastKind, message: ReactNode, options: ToastOptions & Pick<ToastItem, "failure"> = {}): number {
  const id = nextId++;
  items = [...items, { ...options, id, kind, message, theme: currentTheme() }].slice(-MAX_VISIBLE);
  emit();
  return id;
}

function dismiss(id?: number) {
  items = id === undefined ? [] : items.filter((t) => t.id !== id);
  emit();
}

/**
 * The toast for a failed request: the server's message plus the button its error code calls for
 * (Open Settings / usage link / Retry / Re-upload / Log in / Retry after the Retry-After countdown).
 * The inline twin is <ErrorState>; both read lib/api/error-actions.ts.
 */
function apiError(err: unknown, options: ApiErrorToastOptions = {}): number {
  const info = describeError(err, options.fallbackMessage);
  const needsTime = info.retryAfter !== null ? (info.retryAfter + 4) * 1000 : 0;
  // A plain Retry with nothing to re-run (and no countdown to show) has no button.
  const hasButton = !!info.action && !(info.action.kind === "retry" && !options.onRetry && info.retryAfter === null);
  return push("error", info.message, {
    // An actionable error stays long enough to be used (a rate limit: until its countdown has finished).
    duration: hasButton ? Math.max(10000, needsTime) : undefined,
    failure: hasButton ? { info, onRetry: options.onRetry } : undefined,
  });
}

export const toast = {
  success: (message: ReactNode, options?: ToastOptions) => push("success", message, options),
  error: (message: ReactNode, options?: ToastOptions) => push("error", message, options),
  info: (message: ReactNode, options?: ToastOptions) => push("info", message, options),
  apiError,
  dismiss,
};
