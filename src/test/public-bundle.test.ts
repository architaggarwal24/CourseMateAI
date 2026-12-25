// @vitest-environment node
import { describe, expect, it } from "vitest";
import { reached, sources } from "./source";

/** Page and layout files of the public site: everything under src/app outside the signed-in app and login. */
const entries = sources(/^(page|layout|not-found|error|template)\.tsx$/, "app").map((f) => f.file).filter((f) => !/^app\/(\(app\)|login|api)\//.test(f));

// Public pages (the landing, features, tools, legal, CBSE chapters) are where a first visit on a slow phone lands. The
// root layout once wrapped every page in the app's providers, so each of them downloaded the animation library, the
// sign-in state (and asked the server who you are, getting a 401) and the toast host, none of which they use.
describe("public pages stay light", () => {
  const loaded = reached(entries, { lazy: true });
  const chainTo = (test: (key: string) => boolean) =>
    [...loaded].filter(([k]) => test(k)).map(([, chain]) => chain.join(" <- "));

  it("finds the public pages", () => {
    expect(entries).toEqual(expect.arrayContaining(["app/layout.tsx", "app/page.tsx", "app/tools/page.tsx"]));
  });

  it("never load the animation library", () => {
    expect(chainTo((k) => k === "pkg:motion/react" || k.startsWith("pkg:motion"))).toEqual([]);
  });

  it("never load the sign-in state or the toast host", () => {
    expect(chainTo((k) => k === "contexts/AuthContext.tsx" || k === "components/ui/Toast.tsx")).toEqual([]);
  });
});
