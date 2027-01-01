import mongoose, { Schema, type InferSchemaType } from "mongoose";

import { EXPENSE_KINDS } from "@/types/doctor-expense";

/** A Survey app request for money spent on a doctor. Not a Racer expense. */
const doctorExpenseSchema = new Schema(
  {
    doctorId: { type: String, required: true, trim: true },
    doctorName: { type: String, required: true, trim: true },
    kind: { type: String, enum: EXPENSE_KINDS, required: true },
    fromPlace: { type: String, trim: true },
    toPlace: { type: String, trim: true },
    km: { type: Number },
    fromDate: { type: String },
    toDate: { type: String },
    otherDetail: { type: String, trim: true },
    amount: { type: Number, required: true },
    note: { type: String, trim: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    requestedBy: {
      username: { type: String, required: true },
      name: { type: String, required: true },
    },
    reviewedBy: {
      username: { type: String },
      name: { type: String },
    },
    reviewedAt: { type: Date },
  },
  { timestamps: true }
);

doctorExpenseSchema.index({ "requestedBy.username": 1, status: 1 });
doctorExpenseSchema.index({ doctorId: 1 });

export type DoctorExpense = InferSchemaType<typeof doctorExpenseSchema>;

export default mongoose.models.DoctorExpense || mongoose.model("DoctorExpense", doctorExpenseSchema);
