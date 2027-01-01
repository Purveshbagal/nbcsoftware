/** Date-range choices shared by the survey reports (`?period=`), in IST. */
export const PERIOD_OPTIONS = [
  { value: "all", label: "All time" },
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "last-90", label: "Last 90 days" },
  { value: "this-year", label: "This year" },
] as const;

export type Period = (typeof PERIOD_OPTIONS)[number]["value"];

const IST_MS = (5 * 60 + 30) * 60_000;

/** Midnight IST on the given IST calendar day, as a real instant. */
function istMidnight(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, day) - IST_MS);
}

/** The [from, to) instants of a period, or null for all time / unknown. */
export function periodRange(period: string | undefined, now = new Date()): { from: Date; to: Date } | null {
  const ist = new Date(now.getTime() + IST_MS);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  switch (period) {
    case "this-month":
      return { from: istMidnight(y, m, 1), to: istMidnight(y, m + 1, 1) };
    case "last-month":
      return { from: istMidnight(y, m - 1, 1), to: istMidnight(y, m, 1) };
    case "last-90":
      return { from: new Date(now.getTime() - 90 * 86_400_000), to: new Date(now.getTime() + 1) };
    case "this-year":
      return { from: istMidnight(y, 0, 1), to: istMidnight(y + 1, 0, 1) };
    default:
      return null;
  }
}

export function inPeriod(date: Date | undefined, range: { from: Date; to: Date } | null) {
  if (!range) return true;
  return Boolean(date && date >= range.from && date < range.to);
}

export function periodLabel(period: string | undefined) {
  return PERIOD_OPTIONS.find((p) => p.value === period)?.label ?? "All time";
}

/** "Jan 2027" for a date, in IST. */
export function monthKey(date: Date | undefined) {
  if (!date) return "Unknown";
  const ist = new Date(date.getTime() + IST_MS);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string) {
  if (key === "Unknown") return key;
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
}
