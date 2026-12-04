import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/sfa/page-header";
import { connectToDatabase } from "@/lib/mongodb";
import FirmModel from "@/models/Firm";

export const dynamic = "force-dynamic";

const APPROVAL_LABELS: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

function InfoField({ label, value }: { label: string; value: unknown }) {
  const text = Array.isArray(value)
    ? value.length
      ? value.join(", ")
      : "—"
    : value === null || value === undefined || value === ""
      ? "—"
      : String(value);

  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium">{text}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <dl className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>
    </section>
  );
}

function when(date: unknown) {
  return date ? new Date(date as string).toLocaleString("en-IN") : "";
}

/** Full details of one chemist / hospital (opened from the Chemist / Hospital list). */
export default async function ChemistProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidObjectId(id)) notFound();

  await connectToDatabase();
  const firm = await FirmModel.findById(id).lean();
  if (!firm) notFound();

  return (
    <div className="flex flex-1 flex-col gap-6">
      <Link
        href="/sfa/people/chemists"
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-2 text-sm"
      >
        <ArrowLeft className="size-4" />
        Back to chemist / hospital
      </Link>

      <PageHeader
        title={firm.name}
        description={[firm.firmCode, firm.firmType, firm.firmCategory].filter(Boolean).join(" · ")}
      />

      <Section title="Basic information">
        <InfoField label="Firm name" value={firm.name} />
        <InfoField label="Firm code" value={firm.firmCode} />
        <InfoField label="Type" value={firm.firmType} />
        <InfoField label="Category" value={firm.firmCategory} />
        <InfoField label="Contact person" value={firm.contactPerson} />
        <InfoField label="Mobile number" value={firm.contactNo} />
        <InfoField label="Email" value={firm.email} />
        <InfoField label="Date of birth" value={firm.dateOfBirth} />
        <InfoField label="Approximate business" value={firm.approxBusiness} />
      </Section>

      <Section title="Address">
        <InfoField label="Address" value={firm.address} />
        <InfoField label="Village" value={firm.village} />
        <InfoField label="City" value={firm.city} />
        <InfoField label="Taluka" value={firm.taluka} />
        <InfoField label="District" value={firm.district} />
        <InfoField label="State" value={firm.state} />
        <InfoField label="Pincode" value={firm.pincode} />
        <InfoField label="Zone" value={firm.zone} />
        <InfoField label="Division" value={firm.division} />
      </Section>

      <Section title="Licence and bank">
        <InfoField label="Drug licence number" value={firm.drugLicenseNumber} />
        <InfoField label="Food licence number" value={firm.foodLicenseNumber} />
        <InfoField label="GSTIN" value={firm.gstin} />
        <InfoField label="PAN number" value={firm.panNumber} />
        <InfoField label="Bank name" value={firm.bankName} />
        <InfoField label="Branch name" value={firm.branchName} />
        <InfoField label="Account number" value={firm.accountNumber} />
        <InfoField label="IFSC" value={firm.ifsc} />
      </Section>

      <Section title="Doctors, assignment and status">
        <InfoField label="Linked doctors" value={firm.doctors} />
        <InfoField label="Assigned employees" value={firm.assignedEmployees} />
        <InfoField label="Active status" value={firm.isActive === false ? "Inactive" : "Active"} />
        <InfoField label="Approval status" value={APPROVAL_LABELS[firm.approvalStatus ?? ""] ?? "Approved"} />
        <InfoField label="Approved by" value={firm.approvedBy?.name} />
        <InfoField label="Approved at" value={when(firm.approvedAt)} />
        <InfoField label="Added by" value={firm.createdBy?.name} />
        <InfoField label="Added on" value={when(firm.createdAt)} />
        <InfoField label="Last updated" value={when(firm.updatedAt)} />
      </Section>
    </div>
  );
}
