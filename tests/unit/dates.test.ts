import { describe, expect, it } from "vitest";
import {
  dateTimeLocalToIso,
  formatDueDate,
  getOverdueBeforeIso,
  getTodayRangeIso,
  getUpcomingStartIso,
  isoToDateTimeLocal,
  isTaskOverdue,
} from "@/lib/dates";

describe("date helpers with APP_TIMEZONE", () => {
  it("computes today bounds in Asia/Kolkata (UTC+5:30)", () => {
    // 2026-12-22 19:30 UTC is 2026-12-23 01:00 IST.
    const now = new Date("2026-12-22T19:30:00.000Z");
    const range = getTodayRangeIso("Asia/Kolkata", now);

    // 2026-12-23 00:00:00.000 IST = 2026-12-22 18:30:00.000 UTC
    expect(range.start).toBe("2026-12-22T18:30:00.000Z");
    // 2026-12-23 23:59:59.999 IST = 2026-12-23 18:29:59.999 UTC
    expect(range.end).toBe("2026-12-23T18:29:59.999Z");
  });

  it("computes upcoming start in Asia/Kolkata and UTC", () => {
    const now = new Date("2026-12-22T19:30:00.000Z");
    expect(getUpcomingStartIso("Asia/Kolkata", now)).toBe("2026-12-23T18:30:00.000Z");
    expect(getUpcomingStartIso("UTC", now)).toBe("2026-12-23T00:00:00.000Z");
  });

  it("returns ISO timestamp for overdue cutoff", () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    expect(getOverdueBeforeIso(now)).toBe("2026-12-22T10:00:00.000Z");
  });

  it("determines overdue status accurately", () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    expect(isTaskOverdue("2026-12-22T09:59:59.000Z", false, now)).toBe(true);
    expect(isTaskOverdue("2026-12-22T09:59:59.000Z", true, now)).toBe(false);
    expect(isTaskOverdue("2026-12-22T10:00:01.000Z", false, now)).toBe(false);
    expect(isTaskOverdue(null, false, now)).toBe(false);
  });

  it("round-trips datetime-local values in Asia/Kolkata", () => {
    const iso = dateTimeLocalToIso("2026-12-23T17:30", "Asia/Kolkata");
    expect(iso).toBe("2026-12-23T12:00:00.000Z");
    expect(isoToDateTimeLocal(iso, "Asia/Kolkata")).toBe("2026-12-23T17:30");
  });

  it("handles DST conversion in America/New_York", () => {
    // July (EDT, UTC-4)
    expect(dateTimeLocalToIso("2026-07-10T09:00", "America/New_York")).toBe(
      "2026-07-10T13:00:00.000Z",
    );
    // January (EST, UTC-5)
    expect(dateTimeLocalToIso("2026-01-10T09:00", "America/New_York")).toBe(
      "2026-01-10T14:00:00.000Z",
    );
  });

  it("returns empty/null for empty or invalid datetime-local inputs", () => {
    expect(dateTimeLocalToIso("", "Asia/Kolkata")).toBeNull();
    expect(dateTimeLocalToIso("not-a-date", "Asia/Kolkata")).toBeNull();
    expect(isoToDateTimeLocal(null, "Asia/Kolkata")).toBe("");
    expect(isoToDateTimeLocal("invalid", "Asia/Kolkata")).toBe("");
  });

  it("formats Today and Tomorrow relative to APP_TIMEZONE", () => {
    // 2026-12-22 10:00 UTC = 2026-12-22 15:30 IST
    const now = new Date("2026-12-22T10:00:00.000Z");
    expect(formatDueDate("2026-12-22T11:30:00.000Z", "Asia/Kolkata", now)).toBe("Today, 5:00 PM");
    expect(formatDueDate("2026-12-23T03:30:00.000Z", "Asia/Kolkata", now)).toBe(
      "Tomorrow, 9:00 AM",
    );
    expect(formatDueDate("2026-12-28T05:30:00.000Z", "Asia/Kolkata", now)).toContain("Dec 28");
  });
});
