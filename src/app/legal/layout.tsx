import Link from "next/link";
import { SITE_LINKS, SiteFooter, SiteHeader } from "@/components/landing/SiteChrome";
import "@/components/landing/landing.css";
import "./legal.css";

// The public policy pages: Terms, Privacy, Refunds. No sign-in needed. They wear the public site's header and footer
// (Stage 9), with a small switcher between the three policies above the text.
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="landing night">
      <SiteHeader links={SITE_LINKS} />
      <main id="main-content" tabIndex={-1} className="legal outline-none sheet">
        <nav className="legal__nav" aria-label="Policies">
          <Link href="/legal/terms">Terms</Link>
          <Link href="/legal/privacy">Privacy</Link>
          <Link href="/legal/refunds">Refunds</Link>
        </nav>
        <article className="legal__body">{children}</article>
      </main>
      <SiteFooter />
    </div>
  );
}
