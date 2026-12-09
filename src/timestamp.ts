import type { TimestampDisplay } from "./settings-model";

export interface TimestampFormatOptions {
  now?: Date;
  locale?: string;
}

// At most two compact formatters, even when a thread spans years or the locale changes.
const compactCache = new Map<boolean, {
  locale: string | undefined; offset: number; createdAt: number; formatter: Intl.DateTimeFormat;
}>();
let relativeCache: { locale: string | undefined; formatter: Intl.RelativeTimeFormat } | undefined;

export function formatSidebarTimestamp(
  timestamp: string,
  display: TimestampDisplay,
  options: TimestampFormatOptions = {}
): string | null {
  if (display === "hidden") return null;
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return timestamp;

  if (display === "full") return date.toLocaleString(options.locale);
  if (display === "compact") {
    // Use today's offset, not each entry's seasonal offset. Periodic renewal
    // also picks up system timezone/locale changes with the same current offset.
    const current = options.now ?? new Date();
    const offset = current.getTimezoneOffset();
    const now = current.getTime();
    const includeYear = date.getFullYear() !== current.getFullYear();
    let cached = compactCache.get(includeYear);
    if (!cached || cached.locale !== options.locale || cached.offset !== offset ||
        now < cached.createdAt || now - cached.createdAt >= 60_000) {
      const formatter = new Intl.DateTimeFormat(options.locale, {
        year: includeYear ? "numeric" : undefined,
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
      });
      cached = { locale: options.locale, offset, createdAt: now, formatter };
      compactCache.set(includeYear, cached);
    }
    return cached.formatter.format(date);
  }

  const now = options.now ?? new Date();
  const deltaSeconds = (date.getTime() - now.getTime()) / 1000;
  const absoluteSeconds = Math.abs(deltaSeconds);
  const [divisor, unit]: [number, Intl.RelativeTimeFormatUnit] =
    absoluteSeconds < 60
      ? [1, "second"]
      : absoluteSeconds < 3_600
        ? [60, "minute"]
        : absoluteSeconds < 86_400
          ? [3_600, "hour"]
          : absoluteSeconds < 2_592_000
            ? [86_400, "day"]
            : absoluteSeconds < 31_536_000
              ? [2_592_000, "month"]
              : [31_536_000, "year"];
  if (!relativeCache || relativeCache.locale !== options.locale) {
    relativeCache = { locale: options.locale, formatter: new Intl.RelativeTimeFormat(options.locale, { numeric: "auto" }) };
  }
  return relativeCache.formatter.format(
    Math.round(deltaSeconds / divisor),
    unit
  );
}
