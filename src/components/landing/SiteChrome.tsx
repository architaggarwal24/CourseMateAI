// The public site's header and footer (the landing page and the feature pages share them). Server-rendered.
import Link from "next/link";
import Logo from "@/components/brand/Logo";
import ButtonLink from "@/components/ui/ButtonLink";
import { ROUTES } from "@/lib/routes";
import "@/components/looks/room/tokens.css";
import "./night.css";

/**
 * Speculation rules (UX details, #7): on the public site, a link to another public page starts prerendering when the
 * pointer rests on it or it is pressed ("moderate"), so the next page appears at once. Next's <Link> already prefetches
 * the client-side routes; these cover the plain <a> links (the header's sections) and full-page loads. Only read-only
 * public pages: never the app, the API, the login page (its CAPTCHA) or anything that changes data. Browsers without
 * speculation rules ignore the script.
 */
export const SPECULATION_RULES = {
  prerender: [{
    where: { and: [
      { href_matches: ["/features", "/features/*", "/tools", "/tools/*", "/legal/*", "/cbse/*"] },
      { not: { href_matches: ["/*\\?*", "/api/*"] } },
      { not: { selector_matches: "[rel~=nofollow], [data-no-prerender]" } },
    ] },
    eagerness: "moderate",
  }],
} as const;

/** `links`: the header's section links (the landing page jumps within itself; other pages link back to it). */
export function SiteHeader({ links }: { links: { href: string; label: string }[] }) {
  return (
    <header className="landing-nav">
      <script type="speculationrules" dangerouslySetInnerHTML={{ __html: JSON.stringify(SPECULATION_RULES) }} />
      <Link href="/" className="landing-nav__brand" aria-label="CourseMateAI home"><Logo size={28} /></Link>
      <nav aria-label="Sections" className="landing-nav__links">
        {links.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}
      </nav>
      <div className="landing-nav__cta">
        <ButtonLink href={ROUTES.login} variant="ghost" size="sm">Log in</ButtonLink>
        <ButtonLink href={ROUTES.signup} variant="primary" size="sm">Start free</ButtonLink>
      </div>
    </header>
  );
}

/** Links shown in the header away from the landing page, in the landing page's own order. */
export const SITE_LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#game", label: "The game" },
  { href: "/features", label: "Features" },
  { href: "/tools", label: "Free tools" },
  { href: "/#plans", label: "Plans" },
];

/**
 * The footer: the wordmark set edge to edge, then one line of small links. No link columns: the feature and tool
 * pages are listed on their hubs, which the line links to.
 */
export function SiteFooter() {
  return (
    <footer className="landing-foot">
      <p className="landing-foot__mark" aria-hidden="true">CourseMateAI</p>
      <ul className="landing-foot__line" aria-label="Site">
        <li><Link href="/features">Features</Link></li>
        <li><Link href="/tools">Free tools</Link></li>
        <li><Link href="/legal/terms">Terms</Link></li>
        <li><Link href="/legal/privacy">Privacy</Link></li>
        <li><Link href="/legal/refunds">Refunds</Link></li>
        <li>© {new Date().getFullYear()} CourseMateAI</li>
      </ul>
    </footer>
  );
}
