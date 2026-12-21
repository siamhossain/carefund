import { describe, expect, it } from "vitest";

import { db } from "@/server/db";

describe("test harness", () => {
  it("connects to the test database, never dev", async () => {
    const rows = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    expect(rows[0]?.name).toBe("carefund_test");
  });
});
