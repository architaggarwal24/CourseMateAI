import { configure } from "@testing-library/react";
import { afterAll } from "vitest";

// findBy* / waitFor give the UI up to 5 s (default 1 s): a loaded laptop running the whole suite in parallel can take
// longer than a second to settle an animated screen, and that is not a bug in the screen.
configure({ asyncUtilTimeout: 5000 });

// A server test file shares one local Workers platform between its tests (src/server/test/platform.ts): shut it down
// when the file is done. (Looked up on globalThis so UI test files never load wrangler.)
// The shutdown is tidying, not a test: on Windows, with every core busy, workerd can take longer than 10 s to go, and
// that used to fail a file whose tests had all passed. Wait a while, then leave it: it ends with this test process.
export const SHUTDOWN_WAIT_MS = 15_000;
afterAll(async () => {
  const dispose = (globalThis as { __disposeLocalPlatform?: () => Promise<void> }).__disposeLocalPlatform;
  if (!dispose) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([dispose().catch(() => {}), new Promise<void>((r) => { timer = setTimeout(r, SHUTDOWN_WAIT_MS); })]);
  clearTimeout(timer);
}, SHUTDOWN_WAIT_MS * 2);
