import mongoose from "mongoose";

import DoctorModel from "@/models/Doctor";
import RegistrationModel from "@/models/Registration";
import type { RegistrationRecord } from "@/types/registration";

/**
 * The doctor a payment is for. The app's doctor list (GET
 * /api/registrations?status=approved) offers two kinds, and payments must
 * accept both:
 *
 *  - registrations approved here, keyed by their `doctorId`;
 *  - doctors added from the Racer / Survey apps and approved by the admin,
 *    keyed by their UIN (`uinId`), or by their database id when they have no
 *    UIN. The list sends that key as `doctorId`.
 */
export type PaymentDoctor = {
  doctorId: string;
  doctorName: string;
  hospitalName?: string;
  address?: string;
};

type DoctorLean = {
  _id: { toString(): string };
  uinId?: string;
  name?: string;
  hospitalName?: string;
  hospitalAddress?: string;
  clinicAddress?: string;
  contactNo?: string;
  qualification?: string;
  registrationNumber?: string;
  createdAt?: Date;
};

const DOCTOR_FIELDS =
  "uinId name hospitalName hospitalAddress clinicAddress contactNo qualification registrationNumber createdAt";

/** Racer / Survey app doctors a payment may be requested for. */
const APPROVED_APP_DOCTOR = {
  approvalStatus: "approved",
  isActive: { $ne: false },
  source: { $in: ["racer", "survey"] },
};

/** The id a payment stores for a doctor; never blank, so it can be selected. */
function doctorKey(doc: DoctorLean): string {
  return doc.uinId || doc._id.toString();
}

/** Matches a doctor by the key `doctorKey` gave out. */
function byDoctorKey(doctorId: string): Record<string, unknown> {
  return mongoose.isObjectIdOrHexString(doctorId)
    ? { $or: [{ uinId: doctorId }, { _id: doctorId }] }
    : { uinId: doctorId };
}

/** Approved Racer / Survey app doctors, in the shape the doctor pickers use. */
export async function listApprovedAppDoctors(): Promise<RegistrationRecord[]> {
  const doctors = await DoctorModel.find(APPROVED_APP_DOCTOR)
    .select(DOCTOR_FIELDS)
    .sort({ name: 1 })
    .lean<DoctorLean[]>();
  return doctors.map((doc) => ({
    _id: doc._id.toString(),
    doctorId: doctorKey(doc),
    doctorName: doc.name ?? "",
    doctorAddress: doc.clinicAddress ?? "",
    doctorQualification: doc.qualification ?? "",
    registrationNumber: doc.registrationNumber ?? "",
    mobileNumber: doc.contactNo ?? "",
    hospitalName: doc.hospitalName ?? "",
    hospitalAddress: doc.hospitalAddress ?? "",
    status: "approved",
    createdAt: doc.createdAt,
  }));
}

function fromDoctor(doc: DoctorLean): PaymentDoctor {
  return {
    doctorId: doctorKey(doc),
    doctorName: doc.name ?? "",
    hospitalName: doc.hospitalName || undefined,
    address: doc.hospitalAddress || doc.clinicAddress || undefined,
  };
}

/** An approved doctor a new / edited payment request may be for, or null. */
export async function findApprovedPaymentDoctor(doctorId: string): Promise<PaymentDoctor | null> {
  const registration = await RegistrationModel.findOne({ doctorId, status: "approved" }).lean<{
    doctorId: string;
    doctorName: string;
    hospitalName?: string;
    hospitalAddress?: string;
    doctorAddress?: string;
  } | null>();
  if (registration) {
    return {
      doctorId: registration.doctorId,
      doctorName: registration.doctorName,
      hospitalName: registration.hospitalName || undefined,
      address: registration.hospitalAddress || registration.doctorAddress || undefined,
    };
  }

  const doctor = await DoctorModel.findOne({ ...byDoctorKey(doctorId), ...APPROVED_APP_DOCTOR })
    .select(DOCTOR_FIELDS)
    .lean<DoctorLean | null>();
  return doctor?.name ? fromDoctor(doctor) : null;
}

/** Hospital and address for a payment's receipt / survey form (any status). */
export async function paymentDoctorDetails(doctorId: string): Promise<Pick<PaymentDoctor, "hospitalName" | "address">> {
  const registration = await RegistrationModel.findOne({ doctorId }).lean<{
    hospitalName?: string;
    hospitalAddress?: string;
    doctorAddress?: string;
  } | null>();
  if (registration) {
    return {
      hospitalName: registration.hospitalName || undefined,
      address: registration.hospitalAddress || registration.doctorAddress || undefined,
    };
  }
  const doctor = await DoctorModel.findOne(byDoctorKey(doctorId))
    .select(DOCTOR_FIELDS)
    .lean<DoctorLean | null>();
  return doctor ? { hospitalName: fromDoctor(doctor).hospitalName, address: fromDoctor(doctor).address } : {};
}

/** The mobile number the hand-over OTP goes to, wherever the doctor is stored. */
export async function paymentDoctorMobile(doctorId: string): Promise<string | undefined> {
  const registration = await RegistrationModel.findOne({ doctorId })
    .select("mobileNumber")
    .lean<{ mobileNumber?: string } | null>();
  if (registration) return registration.mobileNumber;

  const doctor = await DoctorModel.findOne(byDoctorKey(doctorId))
    .select("contactNo")
    .lean<{ contactNo?: string } | null>();
  return doctor?.contactNo;
}
