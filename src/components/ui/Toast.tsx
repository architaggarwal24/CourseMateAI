"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { currentToasts, subscribeToasts, toast, type ToastItem } from "@/lib/toast";
import { AlertCircle, CheckCircle2, Info, X } from "@/components/ui/icons";
import Typewriter from "@/components/fx/Typewriter";
import ThemeScope from "@/components/ui/ThemeScope";
import Button from "./Button";
import { ErrorActions } from "./ErrorState";

const EMPTY: ToastItem[] = [];
const ICONS: Record<ToastItem["kind"], ReactNode> = {
  success: <CheckCircle2 size={16} className="text-ink-green" />,
  error: <AlertCircle size={16} className="text-ink-red" />,
  info: <Info size={16} className="text-ink-blue" />,
};

function ToastView({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false);
  const duration = item.duration ?? (item.kind === "error" ? 6000 : 4000);

  useEffect(() => {
    if (paused || duration <= 0) return;
    const t = setTimeout(() => toast.dismiss(item.id), duration);
    return () => clearTimeout(t);
  }, [paused, duration, item.id]);

  return (
    <ThemeScope theme={item.theme}>
      <div
        role={item.kind === "error" ? "alert" : "status"}
        className={`ui-toast ui-toast--${item.kind}`}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <span className="ui-toast__icon" aria-hidden="true">{item.icon ?? ICONS[item.kind]}</span>
        <div className="ui-toast__main">
          {/* the Hero world speaks in dialogue boxes: the Scribe says it, typed out */}
          {item.theme === "play" && typeof item.message === "string"
            ? <div><span className="ui-toast__speaker">Scribe</span><Typewriter text={item.message} /></div>
            : <div>{item.message}</div>}
          {item.description && <div className="ui-toast__desc">{item.description}</div>}
          {item.failure && (
            <div className="ui-toast__action">
              <ErrorActions info={item.failure.info} onRetry={item.failure.onRetry} onDone={() => toast.dismiss(item.id)} />
            </div>
          )}
          {item.onUndo && <div className="ui-toast__action"><Button size="sm" variant="secondary" onClick={() => { toast.dismiss(item.id); item.onUndo!(); }}>Undo</Button></div>}
          {item.action && <div className="ui-toast__action">{item.action}</div>}
        </div>
        {duration > 0 && (
          <span
            className="ui-toast__timer" aria-hidden="true"
            style={{ animationDuration: `${duration}ms`, animationPlayState: paused ? "paused" : "running" }}
          />
        )}
        <Button variant="ghost" size="sm" icon className="ui-toast__close" aria-label="Dismiss notification" onClick={() => toast.dismiss(item.id)}>
          <X size={14} aria-hidden="true" />
        </Button>
      </div>
    </ThemeScope>
  );
}

/** Mount once, near the root. Draws the toasts raised with `toast.*` (lib/toast.ts). */
export function ToastHost() {
  const list = useSyncExternalStore(subscribeToasts, currentToasts, () => EMPTY);
  return (
    // Always mounted, so a screen reader is already listening when a toast arrives: errors are role="alert"
    // (assertive), everything else role="status" (polite). Closed toasts are removed from the page, not hidden.
    <section aria-label="Notifications" aria-live="polite" aria-relevant="additions text" className="ui-toasts">
      {list.map(item => <ToastView key={item.id} item={item} />)}
    </section>
  );
}
