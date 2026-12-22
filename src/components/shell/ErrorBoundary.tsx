"use client";

import { AlertTriangle } from "@/components/ui/icons";
import React from "react";
import Button from "@/components/ui/Button";
import { reportError } from "@/lib/monitoring";

interface Props {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  /** A decoration (a ceremony, the Hero panel's extras): if it fails, it simply isn't there (audit run 18). */
  quiet?: boolean;
}

/** A script that failed to download (offline, or a deploy replaced it). React keeps the failed import, so trying
 *  again in place fails the same way: the page has to load again. */
export const isChunkError = (e: unknown) =>
  e instanceof Error && /ChunkLoadError|Loading (?:CSS )?chunk|dynamically imported module|Importing a module script failed/i.test(`${e.name} ${e.message}`);

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[ErrorBoundary] Caught error:", error, info);
    reportError(error, { componentStack: info.componentStack ?? "" });
  }

  render() {
    if (this.state.hasError) {
      if (this.props.quiet) return null;
      if (this.props.fallback) return <>{this.props.fallback}</>;
      if (isChunkError(this.state.error)) {
        return (
          <div className="flex flex-col items-center justify-center p-6 text-center gap-3">
            <AlertTriangle size={24} aria-hidden="true" className="text-ink-red" />
            <p className="text-sm text-fg-muted">Part of the app didn&apos;t load. Check the connection, then reload.</p>
            <Button size="sm" onClick={() => window.location.reload()}>Reload</Button>
          </div>
        );
      }
      return (
        <div className="flex flex-col items-center justify-center p-6 text-center gap-3">
          <AlertTriangle size={24} aria-hidden="true" className="text-ink-red" />
          <p className="text-sm text-fg-muted">Something went wrong in this panel.</p>
          <Button size="sm" onClick={() => this.setState({ hasError: false, error: null })}>
            Try again
          </Button>
        </div>
      );
    }
    return <>{this.props.children}</>;
  }
}