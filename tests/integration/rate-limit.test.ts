import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { assertNotDevDatabase, closeDbPool, getDb } from "@/db/client";
import { chatUsageEvents } from "@/db/schema";
import { RateLimitedError } from "@/lib/errors";
import { DrizzleRateLimitStore, RateLimiter } from "@/lib/rate-limit";

async function cleanUsageEvents(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL must be set to todoagent_test.");
  }
  assertNotDevDatabase(url, "rate-limit integration test cleanup");
  await getDb().delete(chatUsageEvents);
}

describe("DrizzleRateLimitStore (integration)", () => {
  beforeEach(async () => {
    await cleanUsageEvents();
  });

  afterAll(async () => {
    await closeDbPool();
  });

  it("FR-LIMIT-001 / FR-LIMIT-002: enforces per-minute limit atomically under concurrency", async () => {
    const store = new DrizzleRateLimitStore();
    const now = new Date("2026-12-22T12:00:00.000Z");
    const limiter = new RateLimiter({
      store,
      perMinuteLimit: 3,
      dailyLimit: 10,
      timeZone: "UTC",
      now: () => now,
    });

    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => limiter.checkAndConsume("concurrent-user")),
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(3);
    expect(rejected).toHaveLength(3);
    for (const r of rejected) {
      expect(r.reason).toBeInstanceOf(RateLimitedError);
    }
  });

  it("cleans up rows older than cutoff", async () => {
    const store = new DrizzleRateLimitStore();
    const db = getDb();
    await db.insert(chatUsageEvents).values([
      { userId: "cleanup-user", createdAt: new Date("2026-12-19T00:00:00.000Z") },
      { userId: "cleanup-user", createdAt: new Date("2026-12-22T11:59:00.000Z") },
    ]);

    const removed = await store.cleanupOlderThan(new Date("2026-12-21T00:00:00.000Z"));
    expect(removed).toBe(1);

    const remaining = await db.select().from(chatUsageEvents);
    expect(remaining).toHaveLength(1);
  });
});
