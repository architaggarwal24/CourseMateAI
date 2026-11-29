"use client";

import { useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { AuthProvider } from "@/contexts/AuthContext";
import { ToastHost } from "@/components/ui/Toast";

/** True while <html> has the in-app "Reduce animations" class (Settings → Appearance), kept live as it is toggled. */
function useAppReduceAnimations() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const read = () => setOn(html.classList.contains("reduce-animations"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return on;
}

/**
 * The signed-in app's and the login page's providers: who is signed in, the toast host, and the animation settings.
 * Every motion/react animation follows the visitor's preference: the OS setting ("user"), or the app's own Reduce
 * animations switch ("always"). CSS animations follow both through globals.css. Public pages don't use any of this,
 * so they are not wrapped (the root layout runs only PageEffects).
 */
export function Providers({ children }: { children: React.ReactNode }) {
  const reduce = useAppReduceAnimations();
  return (
    <MotionConfig reducedMotion={reduce ? "always" : "user"}>
      <AuthProvider>
        <ToastHost />
        {children}
      </AuthProvider>
    </MotionConfig>
  );
}
