import { EntityTable } from "@/components/sfa/entity-table";
import { PageHeader } from "@/components/sfa/page-header";
import { distinctValues, loadMasterOptions } from "@/lib/master-options";
import { connectToDatabase } from "@/lib/mongodb";
import { toPlainRows, type Column, type Field } from "@/lib/sfa-ui";
import EmployeeModel from "@/models/Employee";
import FirmModel from "@/models/Firm";

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

// The list shows only these; clicking a row opens all the details.
const columns: Column[] = [
  { key: "name", label: "Firm Name" },
  { key: "contactNo", label: "Mobile Number" },
  { key: "contactPerson", label: "Contact Person" },
];

/** Chemists / hospitals the employees added from the Racer app, like Doctors. */
export default async function ChemistsPage() {
  await connectToDatabase();

  const [docs, masters, employees] = await Promise.all([
    FirmModel.find({ source: "racer", isActive: { $ne: false } }).sort({ createdAt: -1 }).lean(),
    loadMasterOptions(["firm-type", "firm-category", "state", "district", "taluka", "village"]),
    EmployeeModel.find({ isActive: { $ne: false } })
      .select("name")
      .sort({ name: 1 })
      .lean<{ name: string }[]>(),
  ]);

  const rows = toPlainRows(docs).map((row) => ({
    ...row,
    addedBy: String((row.createdBy as { name?: string } | undefined)?.name ?? ""),
    approval: STATUS_LABELS[String(row.approvalStatus ?? "")] ?? "Approved",
    place: [row.village || row.city, row.taluka, row.district]
      .map((part) => String(part ?? ""))
      .filter((part, i, all) => part && all.indexOf(part) === i)
      .join(", "),
  }));
  const employeeOptions = [...new Set(employees.map(({ name }) => name).filter(Boolean))];

  const fields: Field[] = [
    { key: "name", label: "Chemist / Hospital Name", required: true, section: "Basic information", uppercase: true },
    {
      key: "firmType",
      label: "Type",
      type: "select",
      options: masters["firm-type"].length ? masters["firm-type"] : ["Chemist", "Hospital"],
      section: "Basic information",
    },
    {
      key: "firmCategory",
      label: "Category",
      type: "select",
      options: masters["firm-category"],
      section: "Basic information",
    },
    { key: "contactPerson", label: "Contact Person", section: "Basic information", uppercase: true },
    { key: "contactNo", label: "Mobile Number", type: "tel", section: "Basic information" },
    { key: "email", label: "Email", type: "email", section: "Basic information" },

    { key: "state", label: "State", type: "select", options: masters.state || [], section: "Address information" },
    { key: "district", label: "District", type: "select", options: masters.district || [], section: "Address information" },
    { key: "taluka", label: "Taluka", type: "select", options: masters.taluka || [], section: "Address information" },
    { key: "village", label: "Village", type: "select", options: masters.village || [], section: "Address information" },
    { key: "pincode", label: "Pincode", section: "Address information" },
    { key: "address", label: "Address", type: "textarea", wide: true, section: "Address information", uppercase: true },

    { key: "drugLicenseNumber", label: "Drug Licence Number", section: "Licence", uppercase: true },
    { key: "gstin", label: "GSTIN", section: "Licence", uppercase: true },
  ];

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageHeader
        title="Chemist / Hospital"
        description="Chemists and hospitals your field team added from the Racer app. New ones are approved under Chemist / Hospital Approvals."
      />
      <EntityTable
        endpoint="/api/sfa/firms"
        entityName="Chemist / Hospital"
        rows={rows}
        columns={columns}
        fields={fields}
        canCreate={false}
        detailHref="/sfa/people/chemists"
        filters={[
          { key: "firmType", label: "Type", options: distinctValues(rows, "firmType") },
          { key: "approval", label: "Approval", options: ["Approved", "Pending", "Rejected"] },
          { key: "district", label: "District", options: distinctValues(rows, "district") },
          { key: "addedBy", label: "Employee", options: employeeOptions },
        ]}
      />
    </div>
  );
}
