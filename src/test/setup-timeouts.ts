import { configure } from "@testing-library/react";
import { afterAll } from "vitest";

// findBy* / waitFor give the UI up to 5 s (default 1 s): a loaded laptop running the whole suite in parallel can take
// longer than a second to settle an animated screen, and that is not a bug in the screen.
configure({ asyncUtilTimeout: 5000 });

// A server test file shares one local Workers platform between its tests (src/server/test/platform.ts): shut it down
// when the file is done. (Looked up on globalThis so UI test files never load wrangler.)
afterAll(async () => {
  await (globalThis as { __disposeLocalPlatform?: () => Promise<void> }).__disposeLocalPlatform?.();
});
