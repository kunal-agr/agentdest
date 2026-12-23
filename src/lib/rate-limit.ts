import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { chatUsageEvents } from "@/db/schema";
import { getTodayRangeIso } from "@/lib/dates";
import { getEnv } from "@/lib/env";
import { RateLimitedError } from "@/lib/errors";

export type RateLimitBlockReason = "MINUTE_LIMIT" | "DAILY_CAP";

export interface RateLimitConsumeParams {
  userId: string;
  now: Date;
  minuteWindowStart: Date;
  dayStart: Date;
  dayEnd: Date;
  perMinuteLimit: number;
  dailyLimit: number;
}

export type RateLimitConsumeResult =
  | {
      allowed: true;
      minuteRemaining: number;
      dailyRemaining: number;
    }
  | {
      allowed: false;
      reason: RateLimitBlockReason;
      retryAfterSeconds: number;
      resetAt: string;
    };

export interface RateLimitStore {
  consume(params: RateLimitConsumeParams): Promise<RateLimitConsumeResult>;
  cleanupOlderThan(cutoff: Date): Promise<number>;
}

/**
 * PostgreSQL-backed rate-limit store.
 * Uses a per-user transaction-scoped advisory lock so concurrent checks cannot race.
 */
export class DrizzleRateLimitStore implements RateLimitStore {
  async consume(params: RateLimitConsumeParams): Promise<RateLimitConsumeResult> {
    const db = getDb();

    return db.transaction(async (tx) => {
      // Serialize concurrent rate-limit checks for this user inside the transaction.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${params.userId}))`);

      // Prune rows for this user from previous days to keep the table bounded.
      await tx
        .delete(chatUsageEvents)
        .where(
          and(
            eq(chatUsageEvents.userId, params.userId),
            lt(chatUsageEvents.createdAt, params.dayStart),
          ),
        );

      const [minuteRow] = await tx
        .select({ value: count() })
        .from(chatUsageEvents)
        .where(
          and(
            eq(chatUsageEvents.userId, params.userId),
            gte(chatUsageEvents.createdAt, params.minuteWindowStart),
          ),
        );
      const minuteUsed = Number(minuteRow?.value ?? 0);

      if (minuteUsed >= params.perMinuteLimit) {
        const resetAt = new Date(params.now.getTime() + 60_000);
        return {
          allowed: false,
          reason: "MINUTE_LIMIT",
          retryAfterSeconds: 60,
          resetAt: resetAt.toISOString(),
        };
      }

      const [dailyRow] = await tx
        .select({ value: count() })
        .from(chatUsageEvents)
        .where(
          and(
            eq(chatUsageEvents.userId, params.userId),
            gte(chatUsageEvents.createdAt, params.dayStart),
          ),
        );
      const dailyUsed = Number(dailyRow?.value ?? 0);

      if (dailyUsed >= params.dailyLimit) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((params.dayEnd.getTime() - params.now.getTime()) / 1000),
        );
        return {
          allowed: false,
          reason: "DAILY_CAP",
          retryAfterSeconds,
          resetAt: params.dayEnd.toISOString(),
        };
      }

      await tx.insert(chatUsageEvents).values({
        userId: params.userId,
        createdAt: params.now,
      });

      return {
        allowed: true,
        minuteRemaining: Math.max(0, params.perMinuteLimit - minuteUsed - 1),
        dailyRemaining: Math.max(0, params.dailyLimit - dailyUsed - 1),
      };
    });
  }

  async cleanupOlderThan(cutoff: Date): Promise<number> {
    const db = getDb();
    const deleted = await db
      .delete(chatUsageEvents)
      .where(lt(chatUsageEvents.createdAt, cutoff))
      .returning({ id: chatUsageEvents.id });
    return deleted.length;
  }
}

export interface RateLimiterOptions {
  store?: RateLimitStore;
  perMinuteLimit?: number;
  dailyLimit?: number;
  timeZone?: string;
  now?: () => Date;
}

export interface RateLimitDecision {
  minuteRemaining: number;
  dailyRemaining: number;
}

/**
 * Reusable per-user rate limiter and daily message cap for /api/chat (FR-LIMIT-001, FR-LIMIT-002).
 * Wired to POST /api/chat in Phase 2; never applied to Classic CRUD routes.
 */
export class RateLimiter {
  private readonly store: RateLimitStore;
  private readonly perMinuteLimit: number;
  private readonly dailyLimit: number;
  private readonly timeZone: string;
  private readonly now: () => Date;

  constructor(options: RateLimiterOptions = {}) {
    const env = options.perMinuteLimit && options.dailyLimit && options.timeZone ? null : getEnv();
    this.store = options.store ?? new DrizzleRateLimitStore();
    this.perMinuteLimit = options.perMinuteLimit ?? env!.RATE_LIMIT_PER_MINUTE;
    this.dailyLimit = options.dailyLimit ?? env!.DAILY_MESSAGE_CAP;
    this.timeZone = options.timeZone ?? env!.APP_TIMEZONE;
    this.now = options.now ?? (() => new Date());
  }

  async checkAndConsume(userId: string): Promise<RateLimitDecision> {
    const current = this.now();
    const minuteWindowStart = new Date(current.getTime() - 60_000);
    const todayRange = getTodayRangeIso(this.timeZone, current);
    const dayStart = new Date(todayRange.start);
    const dayEnd = new Date(todayRange.end);

    const result = await this.store.consume({
      userId,
      now: current,
      minuteWindowStart,
      dayStart,
      dayEnd,
      perMinuteLimit: this.perMinuteLimit,
      dailyLimit: this.dailyLimit,
    });

    if (!result.allowed) {
      const details = {
        reason: result.reason,
        retryAfterSeconds: result.retryAfterSeconds,
        resetAt: result.resetAt,
      };
      if (result.reason === "MINUTE_LIMIT") {
        throw new RateLimitedError(
          "Too many messages sent. Please wait a minute and try again.",
          details,
        );
      }
      throw new RateLimitedError(
        "You've reached your daily AI limit. You can keep managing tasks in Classic mode, or try again after your limit resets.",
        details,
      );
    }

    return {
      minuteRemaining: result.minuteRemaining,
      dailyRemaining: result.dailyRemaining,
    };
  }

  async cleanup(olderThanHours = 48): Promise<number> {
    const cutoff = new Date(this.now().getTime() - olderThanHours * 3_600_000);
    return this.store.cleanupOlderThan(cutoff);
  }
}

let cachedDefaultRateLimiter: RateLimiter | null = null;

export function getDefaultRateLimiter(): RateLimiter {
  if (!cachedDefaultRateLimiter) {
    cachedDefaultRateLimiter = new RateLimiter();
  }
  return cachedDefaultRateLimiter;
}
