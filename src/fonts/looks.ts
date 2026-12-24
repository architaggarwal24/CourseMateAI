import localFont from "next/font/local";

// The rooms' typefaces (all SIL OFL, a LICENSE file each). Never preloaded: a browser fetches a family only when
// something on the page is set in it, so a room costs its own typeface and nobody else pays for it.

/** Lamplight's one family, and the public site's. Named on <html> for every page (app/layout.tsx), its fallback sized to match so little moves when it arrives. */
export const literata = localFont({
  src: "./Literata-Variable.woff2", weight: "200 900", style: "normal", display: "swap", preload: false, adjustFontFallback: "Times New Roman",
  variable: "--font-literata", fallback: ["Georgia", "serif"],
});
const schibsted = localFont({
  src: "./SchibstedGrotesk-latin-variable.woff2", weight: "400 900", style: "normal", display: "swap", preload: false,
  variable: "--font-schibsted", fallback: ["system-ui", "sans-serif"],
});
const typewriter = localFont({
  src: [{ path: "./IBMPlexMono-latin-400.woff2", weight: "400", style: "normal" }, { path: "./IBMPlexMono-latin-600.woff2", weight: "600", style: "normal" }],
  display: "swap", preload: false, variable: "--font-typewriter", fallback: ["ui-monospace", "monospace"],
});
const handwritten = localFont({
  src: [{ path: "./Kalam-latin-400.woff2", weight: "400", style: "normal" }, { path: "./Kalam-latin-700.woff2", weight: "700", style: "normal" }],
  display: "swap", preload: false, variable: "--font-handwritten", fallback: ["Segoe Print", "cursive"],
});

/** What else Custom can be written in, as the classes that name them (put on <html> by Dress.tsx). */
export const lookFonts = [schibsted, typewriter, handwritten].map((f) => f.variable);
