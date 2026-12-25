// One-off cleanup: files later stages replaced or removed. Unzipping updates cannot delete files,
// so run this once from the repo root:   node scripts/remove-old-files.mjs
// Safe to run again: missing files are skipped.
// The list: every file a hand-over deletes or moves (git diff --name-only --diff-filter=D --no-renames <last one> HEAD).
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";

const OLD = [
  // headings moved to Fraunces; the wordmark keeps a 4 KB cut of Bricolage (BricolageGrotesque-wordmark.woff2)
  "src/fonts/BricolageGrotesque-Variable.woff2",
  "src/components/arena/BossCanvas.tsx",   // dead code: breaks the type check (bossSize / drawBoss no longer exist)
  "tailwind.config.js",                    // Tailwind 4 reads its config from src/app/globals.css
  "src/fonts/inter.ts",                    // Geist replaced Inter
  "src/fonts/Inter-latin-variable.woff2",
  "src/fonts/LICENSE-Inter.txt",
  "undefined",                             // a stray screenshots folder
  // Pixel arena: the SVG boss, the 3D core and the old scene were replaced by src/lib/pixel
  "src/components/arena/Scene.tsx",
  "src/components/arena/bosses.tsx",
  "src/components/arena/HeroSprite.tsx",
  "src/components/arena/ArenaCore3D.tsx",
  "src/lib/arena/boss.ts",
  "src/lib/arena/boss.test.ts",
  "src/lib/arena/boss.test.tsx",
  "src/lib/arena/data",
  "src/app/dev/bosses",
  // Phase 3 / Stage 1: the pixel champion is the avatar everywhere; the vector avatar and the Hero Forge are retired
  "src/components/avatar",                 // HeroFace, HeroFigure, HeroForge, ItemIcon, ItemPicture, GearChips, art/*
  "src/lib/avatar",                        // look.ts, palettes, render.ts, sprites.ts, data/*
  "src/components/AvatarDisplay.tsx",
  "src/components/AvatarFace.tsx",
  "src/components/PixelAvatar.tsx",
  "src/components/PixelSprite.tsx",        // the old 16x16 item icon (the pixel sprite is components/pixel/PixelSprite.tsx)
  "src/components/avatarRendering.test.tsx",
  "src/components/hero/AvatarTab.tsx",     // -> components/play/ChampionTab.tsx
  // (the old components/hero/ForgeTab.tsx was listed here: a new ForgeTab.tsx, the Forge, took that path; it is now
  // components/play/ForgeTab.tsx)
  "src/hooks/useArenaHero.ts",             // -> hooks/useChampion.ts (saved on the account)
  "src/app/dev/avatar",
  // Phase 4 / Stage 4.3: the server's AI only - no keys of one's own any more
  "src/components/ProviderPicker.tsx",
  "src/components/ProviderPicker.test.tsx",
  "src/lib/llmProviders.ts",
  // Phase 4 / Stage 4.6: everything runs on the Worker; the Python backend, Docker and the VPS/Windows setups are gone
  "src/server/proxy.ts",
  "src/server/proxy.test.ts",
  "src/server/config.ts",
  "src/server/config.test.ts",
  "Dockerfile",
  "backend",
  "deploy",
  "docker-compose.yml",
  "Makefile",
  "setup.md",
  "AUDIT_FIXES.md",
  "docs/deploy-vps.md",
  "docs/deploy-windows.md",
  "docs/postgres.md",
  // After 4.6: old Phase 2 notes (the Python-era docs moved to docs/archive/ with git mv)
  "STAGE1_NOTES.md",
  "STAGE2_NOTES.md",
  "STAGE3_NOTES.md",
  "STAGE4_NOTES.md",
  "STAGE5_NOTES.md",
  // The app moved from frontend/ to the repo root (git mv); what git doesn't track stays behind in frontend/
  "frontend/.dockerignore",
  "frontend/tsconfig.tsbuildinfo",
  // Redesign Stage 1 (Ink): flat surfaces, Onest + Bricolage Grotesque; the ambient effects and Geist Sans are gone
  "src/fonts/Geist-Variable.woff2",
  "src/components/fx/Aurora.tsx",
  "src/components/fx/Starfield.tsx",
  "src/components/fx/Spotlight.tsx",
  "src/components/fx/TiltCard.tsx",
  "src/components/fx/usePointerVars.ts",
  // Performance pass: an empty leftover file
  "src/hooks/useApi.ts",
  // the quest board's scrolls (components/play/QuestScroll.tsx) replaced the old quest list
  "src/components/QuestPanel.tsx",
  // The Bestiary lives in its own tab (the book); the arena tab no longer shows the creature grid
  "src/components/arena/pixel/Bestiary.tsx",
  "src/components/arena/bestiary.test.tsx",
  // Your hero: the per-champion look editor and its route were replaced by the hero's own look (/api/v1/hero/look)
  "src/app/api/v1/avatar/champion/look",
  // Play navigation: Quests, Arena, Bestiary and Champion are pages (app/(app)/(play)); /hero only redirects
  // (app/hero/route.ts), and components/hero/HeroArea.tsx became PlayArea.tsx
  "src/app/(app)/hero",
  "src/components/hero/HeroArea.tsx",
  "src/components/hero/HeroArea.test.tsx",
  "DELETE.txt",                            // a note from a zip, unzipped into the root by mistake
  // Hero UI pass: the Mastery tab draws its own champion pages now
  "src/components/champion/MasteryPanel.tsx",
  // The product-page pass: one type family (Onest) for text and headings; the Fraunces serif is retired
  "src/fonts/Fraunces-latin-opsz-variable.woff2",
  "src/fonts/LICENSE-Fraunces.txt",
  // ... and the landing page became a product page: the scroll story and its pictures are retired
  "src/components/landing/Story.tsx",
  "src/components/landing/StoryFight.tsx",
  "src/components/landing/HeroTile.tsx",
  "src/components/landing/Story.test.tsx",
  // Next's generated route checks: rebuilt by `next dev` / `next build`, but a stale one still points at the routes
  // above and fails the type check (npm run check) until then
  ".next/types/validator.ts",
  ".next/dev/types/validator.ts",
  // The cleanup pass (December 2026): code that nothing used any more
  "src/components/fx/TextReveal.tsx",
  "src/components/fx/merge-refs.ts",
  "src/components/fx/index.ts",            // a barrel only three files read: they import AnimatedNumber and Magnetic directly
  "src/test/soft-canvas.ts",               // the retired vector avatar's test canvas
  "scripts/restructure.mjs",               // the November layout move, run long ago
  "src/lib/arena/no-legacy.test.ts",       // -> no-raw-html.test.ts (it keeps the rule, not the history)
  "src/components/ui/Tooltip.tsx",         // a kit component no screen used
  // The untangling (December 2026): moved, merged into one place, or no longer used
  "e2e/account-stage7.spec.ts",
  "e2e/fixtures/api-key.json",
  "e2e/fixtures/providers.json",
  "e2e/hero-stage8.spec.ts",
  "e2e/polish.spec.ts",
  "e2e/public-stage9.spec.ts",
  "e2e/qa-stage11.spec.ts",
  "e2e/study-tools-stage6.spec.ts",
  "scripts/doctor.mjs",
  "src/app/api/v1/arena/gauntlets/active/route.ts",
  "src/app/api/v1/arena/runs/leaderboard/route.ts",
  "src/app/api/v1/documents/[id]/search/route.ts",
  "src/app/api/v1/history/route.ts",
  "src/app/api/v1/history/session/[id]/route.ts",
  "src/components/arena/arena-v2.css",
  "src/components/arena/emotes.css",
  "src/components/arena/pixel/PixelArena.tsx",
  "src/components/arena/pixel/PixelSprite.test.tsx",
  "src/components/arena/pixel/PixelSprite.tsx",
  "src/components/arena/pixel/Roster.tsx",
  "src/components/arena/pixel/pixel.css",
  "src/components/arena/pixel/useFighter.ts",
  "src/components/chat/NotFoundCard.tsx",
  "src/components/course/DeleteDocument.tsx",
  "src/components/fx/motion.ts",
  "src/components/history/session-meta.test.tsx",
  "src/components/looks/room/RoomToday.tsx",
  "src/components/pdf/file-uploader.css",
  "src/components/play/SeasonBanner.tsx",
  "src/components/shell/AccountNav.tsx",
  "src/components/shell/DocumentHeader.tsx",
  "src/components/shell/DropOverlay.tsx",
  "src/components/shell/ErrorBoundary.test.tsx",
  "src/components/shell/ErrorBoundary.tsx",
  "src/components/shell/InsightMeter.tsx",
  "src/components/shell/PauseMenu.test.tsx",
  "src/components/shell/PauseMenu.tsx",
  "src/components/shell/PortalLink.tsx",
  "src/components/shell/StudyWorkspace.test.tsx",
  "src/components/shell/StudyWorkspace.tsx",
  "src/components/shell/SubNav.test.tsx",
  "src/components/shell/SubNav.tsx",
  "src/components/shell/ToolSheet.test.tsx",
  "src/components/shell/ToolSheet.tsx",
  "src/components/shell/VolumeKnob.test.tsx",
  "src/components/shell/VolumeKnob.tsx",
  "src/components/shell/drop-overlay.css",
  "src/components/shell/overlays.test.ts",
  "src/components/shell/palette-keys.ts",
  "src/components/ui/kit-stage2.test.tsx",
  "src/components/ui/kit-usage.test.ts",
  "src/hooks/useCountdown.ts",
  "src/hooks/useReviewSession.tsx",
  "src/hooks/useSessions.test.ts",
  "src/hooks/useSessions.ts",
  "src/lib/account/upgrade-notice.ts",
  "src/lib/api/generated/schema.d.ts",
  "src/lib/api/index.test.ts",
  "src/lib/api/schema.test.ts",
  "src/lib/arena/no-raw-html.test.ts",
  "src/lib/undo.tsx",
  "src/server/account/plan-notices.test.ts",
  "src/server/account/plans.ts",
  "src/server/auth/account.ts",
  "src/server/import-cycles.test.ts",
  "src/server/study/addpages-race.test.ts",
  "src/server/study/plan.ts",
  "src/server/study/reupload-race.test.ts",
  "src/styles/a11y.test.ts",
  "src/styles/error-pattern.test.ts",
  "src/styles/retro.css",
  "src/styles/study-screens.test.ts",
  "src/styles/ux-details.test.ts",
  "src/test/locale.test.ts",
  "src/types/index.ts",
];

for (const rel of OLD) {
  const p = join(process.cwd(), rel);
  if (existsSync(p)) { rmSync(p, { recursive: true, force: true }); console.log("removed  ", rel); }
  else console.log("not found", rel);
}
