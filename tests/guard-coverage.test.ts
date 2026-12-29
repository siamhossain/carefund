import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Static safety net: every protected page/layout and every Server Action must call a guard.
 * A layout guard alone does not protect child pages or actions, so each file is checked on its own.
 */
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));

const GUARD = /require(Admin|ActiveDonor|DonorView|User)\(/;

describe("guard coverage", () => {
  const protectedFiles = walk("src/app").filter(
    (f) => /(page|layout)\.tsx$/.test(f) && /src\/app\/(admin|donor|\(public\)\/(pending|rejected))/.test(f),
  );

  it.each(protectedFiles)("%s calls a guard", (file) => {
    expect(readFileSync(file, "utf8")).toMatch(GUARD);
  });

  const actionFiles = walk("src").filter((f) => readFileSync(f, "utf8").startsWith('"use server"'));

  it.each(actionFiles)("every exported action in %s is guarded", (file) => {
    const src = readFileSync(file, "utf8");
    const actions = [...src.matchAll(/^export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)^\}/gm)];
    expect(actions.length).toBeGreaterThan(0);
    for (const [, name, body] of actions) {
      expect(body, `${name} must call requireAdmin/requireActiveDonor or adminAction`).toMatch(/requireAdmin\(|requireActiveDonor\(|requireActiveUser\(|adminAction\(/);
    }
    // Only async functions may be exported from a "use server" file (anything else would be a bug).
    expect(src).not.toMatch(/^export (const|function |class )/m);
  });

  it("never uses the admin's donor preview outside the donor pages, so a preview can't act for a donor", () => {
    const users = walk("src").filter((f) => readFileSync(f, "utf8").includes("requireDonorView("));
    for (const f of users) expect(f).toMatch(/^src\/(app\/donor\/.*(page|layout)\.tsx|server\/auth\/guards\.ts)$/);
    expect(users.length).toBeGreaterThan(1);
  });

  it("export route checks for an active admin", () => {
    const src = readFileSync("src/app/api/export/[report]/route.ts", "utf8");
    expect(src).toMatch(/role !== "ADMIN"/);
    expect(src).toMatch(/status !== "ACTIVE"/);
  });
});
