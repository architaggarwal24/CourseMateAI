"use client";

import { AlertCircle } from "@/components/ui/icons";
import { describeError, type ErrorInfo } from "@/lib/api/error-actions";
import { ROUTES } from "@/lib/routes";
import { useCountdown } from "@/hooks/useClock";
import Button from "./Button";
import ButtonLink from "./ButtonLink";
import Card from "./Card";

export interface ErrorActionsProps {
  info: ErrorInfo;
  /** What "Retry" does. Without it a retryable error shows no button (there is nothing to re-run). */
  onRetry?: () => void;
  /** Called after any of the buttons was used (a toast closes itself). */
  onDone?: () => void;
}

/** The one button an error offers: See plans / Retry (after the countdown) / Re-upload / Log in. */
export function ErrorActions({ info, onRetry, onDone }: ErrorActionsProps) {
  const left = useCountdown(info.retryAfter);
  const { action } = info;
  if (!action) return null;

  switch (action.kind) {
    case "login":
    case "plans":
      return <ButtonLink href={action.href!} size="sm" onClick={onDone}>{action.label}</ButtonLink>;
    case "reupload":
      return <ButtonLink href={ROUTES.study} size="sm" onClick={onDone}>{action.label}</ButtonLink>;
    case "retry": {
      const waiting = info.retryAfter !== null && left > 0;
      if (!onRetry) {
        return waiting ? <span className="ui-error__wait">Try again in {left}s</span> : null;
      }
      return (
        <Button size="sm" disabled={waiting} onClick={() => { onDone?.(); onRetry(); }}>
          {waiting ? `Retry in ${left}s` : action.label}
        </Button>
      );
    }
  }
}

export interface ErrorStateProps {
  /** Whatever was caught. ApiError -> its message and the button for its code; anything else -> "couldn't reach the server" + Retry. */
  error: unknown;
  onRetry?: () => void;
}

/** The inline error: a calm card with the message and the right button. The toast twin is `toast.apiError()`. */
export default function ErrorState({ error, onRetry }: ErrorStateProps) {
  const info = describeError(error);
  return (
    <Card tone="danger" pad="sm" role="alert" data-error-code={info.code} className="ui-error">
      <div className="ui-error__row">
        <AlertCircle size={18} className="ui-error__icon" aria-hidden="true" />
        <p className="ui-error__message">{info.message}</p>
        <div className="ui-error__actions">
          <ErrorActions info={info} onRetry={onRetry} />
        </div>
      </div>
    </Card>
  );
}
