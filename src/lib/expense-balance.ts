// No server imports here: client components share this file.

/** The India-time calendar day (YYYY-MM-DD) for `date`. */
function istDateKey(date: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Midnight (India time) of a day key, as stored in `Expense.expenseDate`. */
function istDayStart(dateKey: string) {
  return new Date(`${dateKey}T00:00:00+05:30`);
}

/** Expenses that count towards payment: in-city days at once, outstation days once arrived. */
export const PAYABLE_EXPENSE_FILTER = {
  $or: [
    { workPlan: { $in: ["headquarter", "in-city"] } },
    { workPlan: "outstation", arrivalStatus: "arrived" },
  ],
};

export function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/** What is still owed on one expense: its total less everything paid against it. */
export function remainingOf(exp: { totalAmount?: number | null; paidAmount?: number | null }) {
  return Math.max(0, round2((exp.totalAmount ?? 0) - (exp.paidAmount ?? 0)));
}

/* ------------------------------------------------------------------ */
/* Report periods                                                      */
/* ------------------------------------------------------------------ */

export const EXPENSE_PERIODS = [
  { value: "this-month", label: "This Month" },
  { value: "previous-month", label: "Previous Month" },
  { value: "last-3-months", label: "Last 3 Months" },
  { value: "1-year", label: "1 Year" },
  { value: "custom", label: "Custom" },
] as const;

export type ExpensePeriod = (typeof EXPENSE_PERIODS)[number]["value"];
export type ExpensePeriodParams = { period?: string; from?: string; to?: string };

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` of the given year/month/day; month and day may overflow. */
function keyOf(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

/**
 * Turns the URL's period filter into India-time day keys plus the Date bounds to
 * query `Expense.expenseDate` with (`start` inclusive, `end` exclusive).
 * "Last 3 months" and "1 year" are whole calendar months up to today.
 */
export function resolveExpensePeriod(params: ExpensePeriodParams) {
  const today = istDateKey();
  const [y, m] = today.split("-").map(Number);
  const month = m - 1;

  let period = (EXPENSE_PERIODS.some((p) => p.value === params.period)
    ? params.period
    : "this-month") as ExpensePeriod;

  let from: string;
  let to: string = today;

  switch (period) {
    case "previous-month":
      from = keyOf(y, month - 1, 1);
      to = keyOf(y, month, 0);
      break;
    case "last-3-months":
      from = keyOf(y, month - 2, 1);
      break;
    case "1-year":
      from = keyOf(y, month - 11, 1);
      break;
    case "custom":
      if (params.from && DATE_KEY.test(params.from) && params.to && DATE_KEY.test(params.to)) {
        from = params.from <= params.to ? params.from : params.to;
        to = params.from <= params.to ? params.to : params.from;
        break;
      }
      period = "this-month";
      from = keyOf(y, month, 1);
      break;
    default:
      from = keyOf(y, month, 1);
  }

  const end = istDayStart(to);
  end.setUTCDate(end.getUTCDate() + 1);

  return { period, from, to, start: istDayStart(from), end };
}
