export const EXPENSE_KINDS = ["travel", "hotel", "fuel", "food", "other"] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

export const EXPENSE_KIND_LABEL: Record<ExpenseKind, string> = {
  travel: "Travel",
  hotel: "Hotel",
  fuel: "Diesel / Petrol",
  food: "Lunch / Dinner / Party",
  other: "Other",
};

export type DoctorExpenseStatus = "pending" | "approved" | "rejected";

/** Money a field employee asks for to spend on a doctor. */
export type DoctorExpenseRecord = {
  _id: string;
  doctorId: string;
  doctorName: string;
  kind: ExpenseKind;
  /** Travel. */
  fromPlace?: string;
  toPlace?: string;
  /** Travel and fuel. */
  km?: number;
  /** Hotel stay, as YYYY-MM-DD. */
  fromDate?: string;
  toDate?: string;
  /** What an "other" expense is for. */
  otherDetail?: string;
  amount: number;
  note?: string;
  status: DoctorExpenseStatus;
  requestedBy: { username: string; name: string };
  reviewedBy?: { username?: string; name?: string };
  reviewedAt: string | null;
  createdAt: string | null;
};

function day(value?: string) {
  const [year, month, date] = (value ?? "").split("-");
  return year && month && date ? `${date}/${month}/${year}` : "-";
}

/** The details that belong to the kind of expense, on one line. */
export function expenseDetail(expense: DoctorExpenseRecord): string {
  switch (expense.kind) {
    case "travel":
      return `${expense.fromPlace} → ${expense.toPlace} · ${expense.km} km`;
    case "hotel":
      return `${day(expense.fromDate)} to ${day(expense.toDate)}`;
    case "fuel":
      return `${expense.km} km`;
    case "other":
      return expense.otherDetail ?? "";
    default:
      return "";
  }
}
