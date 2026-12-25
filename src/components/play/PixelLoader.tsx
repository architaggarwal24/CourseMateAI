import { Button } from "@/components/ui";
import { useHeroStore } from "@/hooks/useHero";

/**
 * The Hero world's loading line: four pixel blocks hopping in turn, then what is loading ("Lighting the forge").
 * Under reduced motion the blocks stand still. `onRetry`: it didn't come, and this asks again.
 */
export default function PixelLoader({ label, onRetry }: { label: string; onRetry?: () => void }) {
  if (onRetry) {
    return (
      <div className="px-loader" role="alert">
        <p className="m-0 text-sm text-fg-2">This page didn't load. Check your connection and try again.</p>
        <Button size="sm" onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  return (
    <div className="px-loader" role="status" aria-live="polite">
      <span className="px-loader__blocks" aria-hidden="true"><i /><i /><i /><i /></span>
      <span className="px-loader__text">{label}</span>
    </div>
  );
}

/** The same, for a page that waits for the shop (what you own, wear and can buy). */
export function ShopLoader({ label }: { label: string }) {
  const failed = useHeroStore((s) => s.failed), load = useHeroStore((s) => s.loadShop);
  return <PixelLoader label={label} onRetry={failed ? () => { void load(); } : undefined} />;
}
