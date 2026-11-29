"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { liteFor, readLitePref, setLitePref, weakDevice, type LitePref } from "@/lib/lite";

const OPTIONS: { value: LitePref; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

/**
 * Settings -> App: Lite mode (src/lib/lite.ts). Auto turns it on for a weak device, Save-Data or a slow connection;
 * On and Off decide for this browser. Applies at once, like the theme.
 */
export default function LiteSwitch() {
  const [pref, setPref] = useState<LitePref>("auto");
  const [weak, setWeak] = useState(false);
  useEffect(() => { setPref(readLitePref()); setWeak(weakDevice()); }, []);
  const choose = (value: LitePref) => { setPref(value); setLitePref(value); };
  const on = liteFor(pref, weak);
  return (
    <div>
      <div className="flex gap-2 mt-1" role="group" aria-label="Lite mode">
        {OPTIONS.map((o) => (
          <Button key={o.value} pressed={pref === o.value} className="flex-1"
            onClick={() => choose(o.value)}>{o.label}</Button>
        ))}
      </div>
      <p className="ui-field__hint" aria-live="polite">
        {pref === "auto" ? (weak ? "On for this device: it looks low on memory or data, or the connection is slow." : "Off for this device: it has room to spare.")
          : on ? "On." : "Off."}
        {" "}Lite mode stops decorative animation (the Hero scene, sprite fidgets, coin rain) so the app stays quick. Everything still works.
      </p>
    </div>
  );
}
