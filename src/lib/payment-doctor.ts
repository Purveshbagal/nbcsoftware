import mongoose from "mongoose";

import type { SessionPayload } from "@/lib/auth";
import { surveyDoctorScope } from "@/lib/doctor-access";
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

/**
 * Racer app doctors a payment may be requested for: approved by the admin and
 * carrying the green tick.
 */
const APPROVED_APP_DOCTOR = {
  approvalStatus: "approved",
  registerVerified: true,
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

/**
 * An employee works with the doctors assigned to them (or, for doctors
 * nobody is assigned to, the ones they added); an admin with all.
 */
function ownedBy(session?: SessionPayload): Record<string, unknown> {
  return session?.role === "field" ? surveyDoctorScope(session) : {};
}

/**
 * Payable app doctors, in the shape the doctor pickers use. Pass the session
 * to limit an employee to their own doctors.
 */
export async function listApprovedAppDoctors(session?: SessionPayload): Promise<RegistrationRecord[]> {
  const doctors = await DoctorModel.find({ ...APPROVED_APP_DOCTOR, ...ownedBy(session) })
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

/** An approved doctor this session may request a payment for, or null. */
export async function findApprovedPaymentDoctor(
  doctorId: string,
  session: SessionPayload
): Promise<PaymentDoctor | null> {
  // Old Survey registrations are left to the admin; employees use Racer doctors.
  const registration = session.role !== "admin" ? null : await RegistrationModel.findOne({ doctorId, status: "approved" }).lean<{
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

  const doctor = await DoctorModel.findOne({
    ...byDoctorKey(doctorId),
    ...APPROVED_APP_DOCTOR,
    ...ownedBy(session),
  })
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

/** What is known about a doctor, for the report on them (any status). */
export async function paymentDoctorProfile(doctorId: string): Promise<{
  name: string;
  mobile?: string;
  qualification?: string;
  registrationNumber?: string;
  hospitalName?: string;
  address?: string;
} | null> {
  const doctor = await DoctorModel.findOne(byDoctorKey(doctorId)).select(DOCTOR_FIELDS).lean<DoctorLean | null>();
  if (doctor) {
    return {
      name: doctor.name ?? "",
      mobile: doctor.contactNo,
      qualification: doctor.qualification,
      registrationNumber: doctor.registrationNumber,
      hospitalName: doctor.hospitalName,
      address: doctor.hospitalAddress || doctor.clinicAddress,
    };
  }
  const registration = await RegistrationModel.findOne({ doctorId }).lean<RegistrationRecord | null>();
  return registration
    ? {
        name: registration.doctorName,
        mobile: registration.mobileNumber,
        qualification: registration.doctorQualification,
        registrationNumber: registration.registrationNumber,
        hospitalName: registration.hospitalName,
        address: registration.hospitalAddress || registration.doctorAddress,
      }
    : null;
}
