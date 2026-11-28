"use client";
// Where Cloudflare's bot check may show itself in a form (lib/auth/captcha.ts). Empty unless Cloudflare wants a
// click, which is rare; then the widget appears here, above the form's button.
import { useEffect, useRef } from "react";
import { setCaptchaSlot } from "@/lib/auth/captcha";

export function TurnstileSlot() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setCaptchaSlot(ref.current);
    return () => setCaptchaSlot(null);
  }, []);
  return <div ref={ref} className="captcha-slot" aria-live="polite" />;
}
