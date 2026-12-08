import DoctorModel from "@/models/Doctor";
import RegistrationModel from "@/models/Registration";

/**
 * The doctor a payment is for. The app's doctor list (GET
 * /api/registrations?status=approved) offers two kinds, and payments must
 * accept both:
 *
 *  - registrations approved here, keyed by their `doctorId`;
 *  - doctors added from the Racer / Survey apps and approved by the admin,
 *    keyed by their UIN (`uinId`), which the list sends as `doctorId`.
 */
export type PaymentDoctor = {
  doctorId: string;
  doctorName: string;
  hospitalName?: string;
  address?: string;
};

type DoctorLean = {
  uinId?: string;
  name?: string;
  hospitalName?: string;
  hospitalAddress?: string;
  clinicAddress?: string;
};

/** Same filter as the approved list in /api/registrations. */
const APPROVED_APP_DOCTOR = {
  approvalStatus: "approved",
  isActive: { $ne: false },
  source: { $in: ["racer", "survey"] },
};

function fromDoctor(doc: DoctorLean): PaymentDoctor {
  return {
    doctorId: doc.uinId ?? "",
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

  const doctor = await DoctorModel.findOne({ uinId: doctorId, ...APPROVED_APP_DOCTOR })
    .select("uinId name hospitalName hospitalAddress clinicAddress")
    .lean<DoctorLean | null>();
  return doctor?.uinId && doctor.name ? fromDoctor(doctor) : null;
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
  const doctor = await DoctorModel.findOne({ uinId: doctorId })
    .select("uinId name hospitalName hospitalAddress clinicAddress")
    .lean<DoctorLean | null>();
  return doctor ? { hospitalName: fromDoctor(doctor).hospitalName, address: fromDoctor(doctor).address } : {};
}
