import { approvedExpensesByUser } from "@/lib/doctor-expense";
import EmployeeModel from "@/models/Employee";
import PaymentModel from "@/models/Payment";

/** How much of their Survey payment limit an employee has used. */
export type EmployeeLimit = {
  id: string;
  code: string;
  name: string;
  username: string;
  designation: string;
  /** 0 means no limit has been set: requests are not capped. */
  totalLimit: number;
  /** Approved payment requests and doctor expenses. */
  used: number;
  usedCount: number;
  /** The part of `used` that is doctor expenses. */
  expense: number;
  /** Requests waiting for the admin; they hold their share of the limit. */
  pending: number;
  pendingCount: number;
  /** What can still be requested. 0 when no limit is set. */
  remaining: number;
};

export type LimitChange = {
  kind: "raise" | "set";
  amount: number;
  at?: Date;
  by?: { username?: string; name?: string };
};

type EmployeeLean = {
  _id: { toString(): string };
  code?: string;
  name: string;
  appUsername?: string;
  designation?: string;
  surveyLimit?: { totalLimit?: number; history?: LimitChange[] };
};

type Usage = { _id: { username?: string; status?: string }; amount: number; count: number };

const FIELDS = "code name appUsername designation surveyLimit";

async function withUsage(employees: EmployeeLean[]): Promise<EmployeeLimit[]> {
  const usernames = employees.map((e) => e.appUsername).filter(Boolean);
  // Always added up from the requests themselves, so it cannot drift.
  const usage = await PaymentModel.aggregate<Usage>([
    { $match: { "requestedBy.username": { $in: usernames }, status: { $in: ["approved", "pending"] } } },
    {
      $group: {
        _id: { username: "$requestedBy.username", status: "$status" },
        amount: { $sum: "$amount" },
        count: { $sum: 1 },
      },
    },
  ]);
  const expenses = await approvedExpensesByUser({ "requestedBy.username": { $in: usernames } });
  const usageOf = (username: string, status: string) =>
    usage.find((u) => u._id.username === username && u._id.status === status);

  return employees.map((employee) => {
    const username = employee.appUsername ?? "";
    const approved = usageOf(username, "approved");
    const pending = usageOf(username, "pending");
    const totalLimit = employee.surveyLimit?.totalLimit ?? 0;
    const expense = expenses.get(username) ?? { amount: 0, count: 0 };
    const used = (approved?.amount ?? 0) + expense.amount;
    const pendingAmount = pending?.amount ?? 0;
    return {
      id: employee._id.toString(),
      code: employee.code ?? "",
      name: employee.name,
      username,
      designation: employee.designation ?? "",
      totalLimit,
      used,
      usedCount: (approved?.count ?? 0) + expense.count,
      expense: expense.amount,
      pending: pendingAmount,
      pendingCount: pending?.count ?? 0,
      remaining: totalLimit > 0 ? totalLimit - used - pendingAmount : 0,
    };
  });
}

/** Every active Racer employee, and anyone inactive who still has a limit. */
export async function listEmployeeLimits(): Promise<EmployeeLimit[]> {
  const employees = await EmployeeModel.find({
    $or: [{ isActive: { $ne: false } }, { "surveyLimit.totalLimit": { $gt: 0 } }],
  })
    .select(FIELDS)
    .sort({ name: 1 })
    .lean<EmployeeLean[]>();
  return withUsage(employees);
}

export async function limitForUsername(username: string): Promise<EmployeeLimit | null> {
  const employee = await EmployeeModel.findOne({ appUsername: username }).select(FIELDS).lean<EmployeeLean | null>();
  return employee ? (await withUsage([employee]))[0] : null;
}

export async function limitForEmployee(
  id: string
): Promise<{ limit: EmployeeLimit; history: LimitChange[] } | null> {
  const employee = await EmployeeModel.findById(id).select(FIELDS).lean<EmployeeLean | null>();
  if (!employee) return null;
  const [limit] = await withUsage([employee]);
  return { limit, history: [...(employee.surveyLimit?.history ?? [])].reverse() };
}
