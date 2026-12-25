// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "./render";
import userEvent from "@testing-library/user-event";

const authMock = vi.fn();
const nextAuthSignInMock = vi.fn();
const nextAuthSignOutMock = vi.fn();
const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("@/lib/auth", () => ({
  auth: () => authMock(),
}));

vi.mock("next-auth/react", () => ({
  signIn: (...args: unknown[]) => nextAuthSignInMock(...args),
  signOut: (...args: unknown[]) => nextAuthSignOutMock(...args),
}));

const routerPushMock = vi.fn();
const routerRefreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
  useRouter: () => ({
    push: routerPushMock,
    refresh: routerRefreshMock,
  }),
}));

import { LoginCard } from "@/components/auth/LoginCard";
import { AccountMenu } from "@/components/ui/AccountMenu";
import { getCurrentUser, getCurrentUserId } from "@/lib/current-user";
import { RateLimitedError, UnauthorizedError } from "@/lib/errors";
import {
  RateLimiter,
  type RateLimitConsumeParams,
  type RateLimitConsumeResult,
  type RateLimitStore,
} from "@/lib/rate-limit";

class InMemoryRateLimitStore implements RateLimitStore {
  events: Array<{ userId: string; createdAt: Date }> = [];

  async consume(params: RateLimitConsumeParams): Promise<RateLimitConsumeResult> {
    this.events = this.events.filter(
      (e) => !(e.userId === params.userId && e.createdAt < params.dayStart),
    );

    const minuteUsed = this.events.filter(
      (e) => e.userId === params.userId && e.createdAt >= params.minuteWindowStart,
    ).length;
    if (minuteUsed >= params.perMinuteLimit) {
      return {
        allowed: false,
        reason: "MINUTE_LIMIT",
        retryAfterSeconds: 60,
        resetAt: new Date(params.now.getTime() + 60_000).toISOString(),
      };
    }

    const dailyUsed = this.events.filter(
      (e) => e.userId === params.userId && e.createdAt >= params.dayStart,
    ).length;
    if (dailyUsed >= params.dailyLimit) {
      return {
        allowed: false,
        reason: "DAILY_CAP",
        retryAfterSeconds: 60,
        resetAt: params.dayEnd.toISOString(),
      };
    }

    this.events.push({ userId: params.userId, createdAt: params.now });
    return {
      allowed: true,
      minuteRemaining: Math.max(0, params.perMinuteLimit - minuteUsed - 1),
      dailyRemaining: Math.max(0, params.dailyLimit - dailyUsed - 1),
    };
  }

  async cleanupOlderThan(cutoff: Date): Promise<number> {
    const before = this.events.length;
    this.events = this.events.filter((e) => e.createdAt >= cutoff);
    return before - this.events.length;
  }
}

describe("Phase 1.5 Auth, UI & RateLimiter (unit)", () => {
  beforeEach(() => {
    authMock.mockReset();
    nextAuthSignInMock.mockReset();
    nextAuthSignOutMock.mockReset();
    redirectMock.mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it("FR-AUTH-002: getCurrentUserId returns session user id or throws UnauthorizedError", async () => {
    authMock.mockResolvedValueOnce(null);
    await expect(getCurrentUser()).resolves.toBeNull();

    authMock.mockResolvedValueOnce(null);
    await expect(getCurrentUserId()).rejects.toThrow(UnauthorizedError);

    authMock.mockResolvedValueOnce({
      user: {
        id: "user-123",
        name: "Maya Rao",
        email: "maya@example.com",
        image: null,
      },
    });
    await expect(getCurrentUserId()).resolves.toBe("user-123");
  });

  it("FR-AUTH-003: HomePage redirects unauthenticated visitors to /login", async () => {
    authMock.mockResolvedValueOnce(null);
    const { default: HomePage } = await import("@/app/page");
    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });

  it("FR-AUTH-003 / FR-AUTH-006: LoginCard renders Google button, error message, and retry", async () => {
    const user = userEvent.setup();
    nextAuthSignInMock.mockRejectedValueOnce(new Error("OAuth error"));

    render(<LoginCard initialError="Google sign-in couldn't be completed. Please try again." />);
    expect(screen.getByRole("heading", { name: "Plan clearly. Get it done." })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't be completed/i);

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(nextAuthSignInMock).toHaveBeenCalledWith("google", { redirectTo: "/" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't connect/i);
  });

  it("LoginCard retries demo login (not Google OAuth) when Try again is clicked after a demo failure", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "Demo login unavailable." } }), {
        status: 503,
        headers: { "content-type": "application/json" },
      }),
    );

    render(<LoginCard showDemoLogin={true} />);
    await user.click(screen.getByRole("button", { name: /Continue as Demo User/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Demo login unavailable.");
    expect(fetchMock).toHaveBeenCalledWith("/api/dev/demo-login", { method: "POST" });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { message: "Still unavailable." } }), {
        status: 503,
        headers: { "content-type": "application/json" },
      }),
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(nextAuthSignInMock).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it("FR-AUTH-004 / FR-AUTH-005: AccountMenu shows initials fallback, keyboard nav, and sign-out", async () => {
    const user = userEvent.setup();
    render(
      <AccountMenu
        user={{
          id: "user-1",
          name: "Maya Rao",
          email: "maya@example.com",
          image: null,
        }}
      />,
    );

    const trigger = screen.getByRole("button", { name: "Open account menu" });
    expect(trigger).toHaveTextContent("MR");

    await user.click(trigger);
    expect(screen.getByText("Maya Rao")).toBeInTheDocument();
    expect(screen.getByText("maya@example.com")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    const signOutButton = await screen.findByRole("menuitem", { name: "Sign out" });
    expect(signOutButton).toHaveFocus();
    await user.click(signOutButton);
    expect(nextAuthSignOutMock).toHaveBeenCalledWith({ redirectTo: "/login" });
  });

  it("FR-LIMIT-001 / FR-LIMIT-002: RateLimiter enforces per-minute limit, daily cap, user isolation, and cleanup", async () => {
    const store = new InMemoryRateLimitStore();
    let now = new Date("2026-12-22T10:00:00.000Z");
    const limiter = new RateLimiter({
      store,
      perMinuteLimit: 2,
      dailyLimit: 3,
      timeZone: "UTC",
      now: () => now,
    });

    await expect(limiter.checkAndConsume("user-a")).resolves.toEqual({
      minuteRemaining: 1,
      dailyRemaining: 2,
    });
    await expect(limiter.checkAndConsume("user-a")).resolves.toEqual({
      minuteRemaining: 0,
      dailyRemaining: 1,
    });
    await expect(limiter.checkAndConsume("user-a")).rejects.toSatisfy((error: unknown) => {
      if (!(error instanceof RateLimitedError)) return false;
      expect(error.details).toEqual({
        reason: "MINUTE_LIMIT",
        retryAfterSeconds: 60,
        resetAt: "2026-12-22T10:01:00.000Z",
      });
      return true;
    });

    // Other user is isolated
    await expect(limiter.checkAndConsume("user-b")).resolves.toEqual({
      minuteRemaining: 1,
      dailyRemaining: 2,
    });

    // Advance 61 seconds: minute window resets, daily cap allows 1 more for user-a
    now = new Date("2026-12-22T10:01:01.000Z");
    await expect(limiter.checkAndConsume("user-a")).resolves.toEqual({
      minuteRemaining: 1,
      dailyRemaining: 0,
    });
    await expect(limiter.checkAndConsume("user-a")).rejects.toSatisfy((error: unknown) => {
      if (!(error instanceof RateLimitedError)) return false;
      expect(error.message).toMatch(/daily AI limit/i);
      expect(error.details).toEqual({
        reason: "DAILY_CAP",
        retryAfterSeconds: expect.any(Number),
        resetAt: expect.any(String),
      });
      expect(Object.keys(error.details as Record<string, unknown>).sort()).toEqual([
        "reason",
        "resetAt",
        "retryAfterSeconds",
      ]);
      return true;
    });

    // Next day resets daily cap
    now = new Date("2026-12-23T00:00:05.000Z");
    await expect(limiter.checkAndConsume("user-a")).resolves.toEqual({
      minuteRemaining: 1,
      dailyRemaining: 2,
    });

    // Cleanup removes older events
    now = new Date("2026-12-26T00:00:00.000Z");
    const removed = await limiter.cleanup(48);
    expect(removed).toBeGreaterThan(0);
    expect(store.events).toHaveLength(0);
  });
});
