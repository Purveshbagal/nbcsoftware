import DoctorExpenseModel, { type DoctorExpense } from "@/models/DoctorExpense";
import {
  EXPENSE_KINDS,
  type DoctorExpenseRecord,
  type DoctorExpenseStatus,
  type ExpenseKind,
} from "@/types/doctor-expense";

type LeanExpense = DoctorExpense & { _id: { toString(): string } };

export function serializeDoctorExpense(doc: LeanExpense): DoctorExpenseRecord {
  return {
    _id: doc._id.toString(),
    doctorId: doc.doctorId,
    doctorName: doc.doctorName,
    kind: doc.kind as ExpenseKind,
    fromPlace: doc.fromPlace ?? undefined,
    toPlace: doc.toPlace ?? undefined,
    km: doc.km ?? undefined,
    fromDate: doc.fromDate ?? undefined,
    toDate: doc.toDate ?? undefined,
    otherDetail: doc.otherDetail ?? undefined,
    amount: doc.amount,
    note: doc.note ?? undefined,
    status: doc.status as DoctorExpenseStatus,
    requestedBy: {
      username: doc.requestedBy?.username ?? "",
      name: doc.requestedBy?.name ?? "",
    },
    reviewedBy: doc.reviewedBy
      ? { username: doc.reviewedBy.username ?? undefined, name: doc.reviewedBy.name ?? undefined }
      : undefined,
    reviewedAt: doc.reviewedAt?.toISOString() ?? null,
    createdAt: doc.createdAt?.toISOString() ?? null,
  };
}

export async function listDoctorExpenses(query: Record<string, unknown> = {}): Promise<DoctorExpenseRecord[]> {
  const docs = await DoctorExpenseModel.find(query).sort({ createdAt: -1 }).lean<LeanExpense[]>();
  return docs.map(serializeDoctorExpense);
}

/** Approved expense amounts per login ID. `match` narrows it, e.g. by date. */
export async function approvedExpensesByUser(
  match: Record<string, unknown> = {}
): Promise<Map<string, { amount: number; count: number }>> {
  const rows = await DoctorExpenseModel.aggregate<{ _id: string; amount: number; count: number }>([
    { $match: { ...match, status: "approved" } },
    { $group: { _id: "$requestedBy.username", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id, { amount: row.amount, count: row.count }]));
}

type ExpenseInput = Pick<
  DoctorExpenseRecord,
  "kind" | "fromPlace" | "toPlace" | "km" | "fromDate" | "toDate" | "otherDetail" | "amount" | "note"
>;

const MAX_AMOUNT = 1_000_000_000;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function isDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Reads a request from the app, keeping only the fields its kind uses. */
export function parseExpenseInput(body: Record<string, unknown>): { error: string } | { value: ExpenseInput } {
  const kind = EXPENSE_KINDS.find((option) => option === body.kind);
  if (!kind) return { error: "Select what the expense is for" };

  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
    return { error: "A valid amount is required" };
  }

  const value: ExpenseInput = { kind, amount, note: text(body.note, 1000) || undefined };

  if (kind === "travel") {
    value.fromPlace = text(body.fromPlace, 200);
    value.toPlace = text(body.toPlace, 200);
    if (!value.fromPlace || !value.toPlace) return { error: "Enter where the travel was from and to" };
  }
  if (kind === "travel" || kind === "fuel") {
    value.km = Number(body.km);
    if (!Number.isFinite(value.km) || value.km <= 0 || value.km > 100_000) {
      return { error: "Enter the kilometers" };
    }
  }
  if (kind === "hotel") {
    value.fromDate = text(body.fromDate, 10);
    value.toDate = text(body.toDate, 10);
    if (!isDay(value.fromDate) || !isDay(value.toDate)) return { error: "Select the hotel dates" };
    if (value.toDate < value.fromDate) return { error: "The hotel end date is before its start date" };
  }
  if (kind === "other") {
    value.otherDetail = text(body.otherDetail, 300);
    if (!value.otherDetail) return { error: "Write what the expense is for" };
  }
  return { value };
}
