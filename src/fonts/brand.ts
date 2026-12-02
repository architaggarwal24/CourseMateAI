import localFont from "next/font/local";

// The Ink fonts, self-hosted (SIL OFL; see LICENSE-Onest.txt, LICENSE-BricolageGrotesque.txt) so the build never needs
// the network. They define --font-onest / --font-wordmark on <html> (see styles/tokens.css). One family, Onest, sets
// both text and headings (the product-page pass: one type family across the page); the logo keeps its wordmark.

/** The interface and reading face. */
export const onest = localFont({
  src: "./Onest-Variable.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-onest",
});

/**
 * The logo's wordmark keeps its own face: Bricolage Grotesque, cut down to the 11 letters of "CourseMateAI" (4 KB),
 * so the logo stays as it was.
 */
export const wordmark = localFont({
  src: "./BricolageGrotesque-wordmark.woff2",
  weight: "200 800",
  style: "normal",
  display: "swap",
  variable: "--font-wordmark",
  fallback: ["Onest", "system-ui", "sans-serif"],
});
