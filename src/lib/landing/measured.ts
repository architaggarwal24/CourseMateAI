// Numbers the landing page states that come from a measurement, not from the code, each with how it was taken. The
// spec table footnotes them; e2e/lite-mode.spec.ts takes the same measurement on every run and logs it, so a slower
// page shows up there before this file is out of date.

export interface Measured { value: string; what: string; how: string }

export const MEASURED = {
  usable: {
    value: "5.3 s",
    what: "Landing page ready to use on a slow phone",
    how: "Time from the request until a tap on the hero's dock is answered, the median of 5 runs with Playwright on a Pixel 5 profile 360 px wide, with a 4x CPU slowdown and a slow 3G network (400 ms latency, 800 kbit/s down), on 24 December 2026.",
  },
  lcp: {
    value: "2.2 s",
    what: "Largest paint on the same phone",
    how: "Largest Contentful Paint in the same runs, the median, as the browser reports it.",
  },
} satisfies Record<string, Measured>;
