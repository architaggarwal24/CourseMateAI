import { fightTime } from "@/lib/game/format";
import type { LeaderboardEntry } from "@/lib/arena/types";

/** The top five of a leaderboard. `topics`: a board over every topic names each fight's. */
export default function BoardRows({ entries, topics = false }: { entries: LeaderboardEntry[]; topics?: boolean }) {
  return entries.slice(0, 5).map((e) => (
    <li key={`${e.rank}-${e.username}`} className="arena-board__row" data-me={e.is_me ? "true" : undefined}>
      <span>{e.rank}.</span><span className="arena-board__name">{e.username}{topics && e.topic ? <span className="text-fg-muted">, {e.topic}</span> : null}</span>
      <span className="arena-board__grade pixel-font">{e.grade}</span><span>{e.accuracy}%</span><span>{fightTime(e.time)}</span>
    </li>
  ));
}
