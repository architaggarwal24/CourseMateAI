import PixelSprite from "@/components/pixel/PixelSprite";
import type { EMOTES } from "@/lib/arena/emotes";
import type { HeroDef } from "@/lib/pixel/heroes";
import type { Pet } from "@/lib/pixel/pets";
import "./emotes.css";

/** The champion acting out an emote: the pose, its bubble, the sparkles. Without one it stands victorious. Give it a new
 *  `key` to play it again. */
export default function EmoteStage({ hero, pet, emote, label }: { hero: HeroDef; pet?: Pet | null; emote?: (typeof EMOTES)[string] | null; label: string }) {
  return (
    <div className="emote__stage" data-motion={emote?.motion}>
      {emote && <p className="emote__bubble pixel-font" role="status">{emote.bubble}</p>}
      {emote?.sparkle && <span className="emote__sparkles" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}</span>}
      <PixelSprite hero={hero} pet={pet} anim={emote?.anim ?? "win"} label={label} className="emote__sprite" />
    </div>
  );
}
