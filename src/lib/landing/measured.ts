// Numbers the landing page states that come from a measurement, not from the code, each with how it was taken. The
// spec table footnotes them; e2e/lite-mode.spec.ts takes the same measurement on every run and logs it, so a slower
// page shows up there before this file is out of date.

interface Measured { value: string; how: string }

export const MEASURED = {
  usable: {
    value: "5.3 s",
    how: "Time from the request until a tap on the hero's dock is answered, the median of 5 runs with Playwright on a Pixel 5 profile 360 px wide, with a 4x CPU slowdown and a slow 3G network (400 ms latency, 800 kbit/s down), on 24 December 2026.",
  },
  lcp: {
    value: "2.2 s",
    how: "Largest Contentful Paint in the same runs, the median, as the browser reports it.",
  },
} satisfies Record<string, Measured>;
