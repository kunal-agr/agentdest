export interface ZonedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
}

export function getZonedDateParts(date: Date, timeZone: string): ZonedDateParts {
  const parts = getFormatter(timeZone).formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value;
    return value ? Number.parseInt(value, 10) : 0;
  };
  return {
    year: lookup("year"),
    month: lookup("month"),
    day: lookup("day"),
    hour: lookup("hour"),
    minute: lookup("minute"),
    second: lookup("second"),
  };
}

/**
 * Returns the timezone offset in milliseconds (local - UTC) at the given instant.
 * Positive for zones east of UTC (e.g. Asia/Kolkata is +19_800_000).
 */
export function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const parts = getZonedDateParts(date, timeZone);
  const asUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    0,
  );
  const truncatedUtcMs = Math.floor(date.getTime() / 1000) * 1000;
  return asUtcMs - truncatedUtcMs;
}

/**
 * Converts a wall-clock date/time in `timeZone` into a UTC ISO 8601 string.
 */
export function zonedDateTimeToIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string,
): string {
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const initialOffset = getTimeZoneOffsetMs(new Date(naiveUtcMs), timeZone);
  let actualUtcMs = naiveUtcMs - initialOffset;

  // Re-evaluate once to handle DST transitions cleanly.
  const refinedOffset = getTimeZoneOffsetMs(new Date(actualUtcMs), timeZone);
  if (refinedOffset !== initialOffset) {
    actualUtcMs = naiveUtcMs - refinedOffset;
  }

  return new Date(actualUtcMs).toISOString();
}

export function getTodayRangeIso(
  timeZone: string,
  now: Date = new Date(),
): { start: string; end: string } {
  const today = getZonedDateParts(now, timeZone);
  return {
    start: zonedDateTimeToIso(today.year, today.month, today.day, 0, 0, 0, 0, timeZone),
    end: zonedDateTimeToIso(today.year, today.month, today.day, 23, 59, 59, 999, timeZone),
  };
}

export function getUpcomingStartIso(timeZone: string, now: Date = new Date()): string {
  const today = getZonedDateParts(now, timeZone);
  const nextDayUtc = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
  return zonedDateTimeToIso(
    nextDayUtc.getUTCFullYear(),
    nextDayUtc.getUTCMonth() + 1,
    nextDayUtc.getUTCDate(),
    0,
    0,
    0,
    0,
    timeZone,
  );
}

export function getOverdueBeforeIso(now: Date = new Date()): string {
  return now.toISOString();
}

export function isTaskOverdue(
  dueDate: string | null,
  completed: boolean,
  now: Date = new Date(),
): boolean {
  if (completed || !dueDate) return false;
  const dueMs = new Date(dueDate).getTime();
  if (Number.isNaN(dueMs)) return false;
  return dueMs < now.getTime();
}

/**
 * Formats a UTC ISO timestamp as `YYYY-MM-DDTHH:mm` in `timeZone` for `<input type="datetime-local">`.
 */
export function isoToDateTimeLocal(iso: string | null, timeZone: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = getZonedDateParts(date, timeZone);
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}T${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/**
 * Parses a `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm`) as wall-clock time
 * in `timeZone` and returns a UTC ISO 8601 string, or `null` if empty/invalid.
 */
export function dateTimeLocalToIso(value: string, timeZone: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);
  const second = match[6] ? Number.parseInt(match[6], 10) : 0;
  return zonedDateTimeToIso(year, month, day, hour, minute, second, 0, timeZone);
}

/**
 * Formats a due date for compact display in `timeZone`, e.g. `Today, 5:00 PM`.
 */
export function formatDueDate(iso: string, timeZone: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const target = getZonedDateParts(date, timeZone);
  const today = getZonedDateParts(now, timeZone);

  const targetKey = `${target.year}-${pad2(target.month)}-${pad2(target.day)}`;
  const todayKey = `${today.year}-${pad2(today.month)}-${pad2(today.day)}`;

  const tomorrowDate = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
  const tomorrowKey = `${tomorrowDate.getUTCFullYear()}-${pad2(tomorrowDate.getUTCMonth() + 1)}-${pad2(tomorrowDate.getUTCDate())}`;

  const timeLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);

  if (targetKey === todayKey) return `Today, ${timeLabel}`;
  if (targetKey === tomorrowKey) return `Tomorrow, ${timeLabel}`;

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    day: "numeric",
    month: "short",
    ...(target.year !== today.year ? { year: "numeric" } : {}),
  }).format(date);

  return `${dateLabel}, ${timeLabel}`;
}

/**
 * Formats a UTC ISO timestamp as a compact relative label in `timeZone`
 * for conversation lists (e.g. `Just now`, `5m ago`, `2h ago`, `Yesterday`, `Mar 4`).
 */
export function formatRelativeDate(iso: string, timeZone: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";

  const diffMs = now.getTime() - date.getTime();
  if (diffMs < 60_000) return "Just now";
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;

  const target = getZonedDateParts(date, timeZone);
  const today = getZonedDateParts(now, timeZone);

  const targetKey = `${target.year}-${pad2(target.month)}-${pad2(target.day)}`;
  const todayKey = `${today.year}-${pad2(today.month)}-${pad2(today.day)}`;

  if (targetKey === todayKey) {
    const diffHours = Math.floor(diffMs / 3_600_000);
    return `${Math.max(1, diffHours)}h ago`;
  }

  const yesterdayDate = new Date(Date.UTC(today.year, today.month - 1, today.day - 1));
  const yesterdayKey = `${yesterdayDate.getUTCFullYear()}-${pad2(yesterdayDate.getUTCMonth() + 1)}-${pad2(yesterdayDate.getUTCDate())}`;
  if (targetKey === yesterdayKey) return "Yesterday";

  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    ...(target.year !== today.year ? { year: "numeric" } : {}),
  }).format(date);
}
