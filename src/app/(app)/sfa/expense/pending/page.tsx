import { Metadata } from "next";

import PendingExpenseClient from "./client";
import { connectToDatabase } from "@/lib/mongodb";
import { PAYABLE_EXPENSE_FILTER } from "@/lib/expense-balance";
import ExpenseModel from "@/models/Expense";

export const metadata: Metadata = {
  title: "Pending Expenses",
};

export default async function PendingExpensePage() {
  await connectToDatabase();

  // Every payable expense (arrived / auto-arrived), paid or not: the client works
  // out what is still owed, and keeps fully paid employees listed at ₹0.
  const expenses = await ExpenseModel.find(PAYABLE_EXPENSE_FILTER)
    .sort({ expenseDate: -1 })
    .lean();

  const serializedExpenses = expenses.map((exp) => ({
    _id: exp._id?.toString() || "",
    employeeId: exp.employeeId?.toString() || "",
    employeeName: exp.employeeName || "",
    zone: exp.zone || "",
    division: exp.division || "",
    designation: exp.designation || "",
    expenseDate: exp.expenseDate?.toISOString() || "",
    workPlan: exp.workPlan || "",
    fromTaluka: exp.fromTaluka || "",
    toTaluka: exp.toTaluka || "",
    distanceKm: exp.distanceKm || 0,
    travelMode: exp.travelMode || "",
    travelAllowance: exp.travelAllowance || 0,
    workPlanAllowance: exp.workPlanAllowance || 0,
    requestedExpenses: exp.requestedExpenses || 0,
    totalAmount: exp.totalAmount || 0,
    paidAmount: exp.paidAmount || 0,
    paymentStatus: exp.paymentStatus || "pending",
  }));

  return <PendingExpenseClient expenses={serializedExpenses} />;
}
