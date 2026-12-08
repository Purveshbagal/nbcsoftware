import { EntityTable } from "@/components/sfa/entity-table";
import { PageHeader } from "@/components/sfa/page-header";
import { loadEmployeeNames } from "@/lib/master-options";
import { connectToDatabase } from "@/lib/mongodb";
import { type Column, type EntityRow } from "@/lib/sfa-ui";
import { loadWorkPlans, WORK_PLAN_LABELS, workPlanFor } from "@/lib/visit-work-plan";
import { autoCloseMissedVisits } from "@/lib/visit-auto-close";
import VisitModel from "@/models/Visit";

export const dynamic = "force-dynamic";

const columns: Column[] = [
  { key: "visitCode", label: "Visit ID" },
  { key: "doctor", label: "Doctor Name" },
  { key: "working", label: "Working" },
  { key: "city", label: "City" },
  { key: "employeeName", label: "Employee Name" },
  { key: "visitDate", label: "Date", type: "date" },
  { key: "status", label: "Status", type: "badge" },
  { key: "reason", label: "Skip Reason" },
];

type VisitListDoc = {
  _id: unknown;
  visitCode?: string;
  doctor?: string;
  city?: string;
  employeeName?: string;
  employeeId?: unknown;
  visitDate?: string;
  status?: string;
  skippedReason?: string;
  autoClosed?: boolean;
};

export default async function DoctorVisitsPage() {
  await connectToDatabase();
  // Planned / open visits from earlier days close as skipped first.
  await autoCloseMissedVisits();

  const [docs, employees] = await Promise.all([
    VisitModel.find({ visitType: "doctor" })
      .select("visitCode doctor city employeeName employeeId visitDate plannedDate status skippedReason autoClosed")
      .sort({ visitDate: -1, createdAt: -1 })
      .lean<VisitListDoc[]>(),
    loadEmployeeNames(),
  ]);
  const plans = await loadWorkPlans(docs);

  // Only what the list shows; everything else is on the visit's own page.
  const rows: EntityRow[] = docs.map((visit) => ({
    _id: String(visit._id),
    visitCode: visit.visitCode ?? "",
    doctor: visit.doctor ?? "",
    working: workPlanFor(plans, visit)?.label ?? "",
    city: visit.city ?? "",
    employeeName: visit.employeeName ?? "",
    visitDate: visit.visitDate ?? "",
    status: visit.status ?? "",
    reason: visit.skippedReason || (visit.status === "skipped" && visit.autoClosed ? "Waiting for reason" : ""),
  }));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageHeader
        title="Doctors Visit"
        description="Every doctor call. Click a visit to see its full details."
      />
      <EntityTable
        endpoint="/api/sfa/visits/doctors"
        entityName="Visit"
        labelKey="doctor"
        rows={rows}
        columns={columns}
        fields={[]}
        readOnly
        detailHref="/sfa/visits/doctors"
        filters={[
          { key: "status", label: "Status", options: ["planned", "open", "closed", "skipped"] },
          { key: "working", label: "Working", options: Object.values(WORK_PLAN_LABELS) },
          { key: "employeeName", label: "Employee", options: employees },
        ]}
      />
    </div>
  );
}
