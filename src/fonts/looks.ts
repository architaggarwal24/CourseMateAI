import localFont from "next/font/local";

/** Lamplight's one family (SIL OFL, LICENSE-Literata.txt). Never preloaded: only the room uses it, so only the room fetches it. */
export const literata = localFont({
  src: "./Literata-Variable.woff2",
  weight: "200 900",
  style: "normal",
  display: "swap",
  preload: false,
  variable: "--font-literata",
  fallback: ["Georgia", "serif"],
});
