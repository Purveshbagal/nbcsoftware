import { EntityTable } from "@/components/sfa/entity-table";
import { PageHeader } from "@/components/sfa/page-header";
import { loadEmployeeNames, loadMasterOptions } from "@/lib/master-options";
import { connectToDatabase } from "@/lib/mongodb";
import { toPlainRows, type Column, type Field } from "@/lib/sfa-ui";
import EmployeeModel from "@/models/Employee";

const columns: Column[] = [
  { key: "name", label: "Name" },
  { key: "designation", label: "Designation" },
  { key: "contactNo", label: "Mobile Number" },
];

export default async function EmployeesPage() {
  await connectToDatabase();

  const [docs, masters, seniors] = await Promise.all([
    EmployeeModel.find({}).sort({ createdAt: -1 }).lean(),
    loadMasterOptions(["division", "zone", "designation", "state", "district", "taluka", "village"]),
    loadEmployeeNames(),
  ]);

  // Employees added before the name was split only have `name`; split it so
  // the edit form opens filled in (first word, last word, the rest in between).
  const rows = toPlainRows(docs).map((row) => {
    if (row.firstName || row.lastName) return row;
    const parts = String(row.name ?? "").trim().split(/\s+/).filter(Boolean);
    return {
      ...row,
      firstName: parts[0] ?? "",
      middleName: parts.length > 2 ? parts.slice(1, -1).join(" ") : "",
      lastName: parts.length > 1 ? parts[parts.length - 1] : "",
    };
  });

  const fields: Field[] = [
    { key: "firstName", label: "First Name", required: true, section: "Basic information" },
    { key: "middleName", label: "Middle Name", placeholder: "Optional", section: "Basic information" },
    { key: "lastName", label: "Last Name", required: true, section: "Basic information" },
    { key: "contactNo", label: "Mobile Number", type: "tel", required: true, section: "Basic information" },
    {
      key: "designation",
      label: "Designation",
      type: "select",
      options: ["DSO", "FSO", "SFSO", "DSM", "RSM", "ZSM", "NSM"],
      section: "Basic information",
      required: true,
    },
    { key: "email", label: "Email", type: "email", section: "Basic information" },
    { key: "dateOfBirth", label: "Date Of Birth", type: "date", section: "Basic information" },
    { key: "dateOfJoin", label: "Date Of Join", type: "date", section: "Basic information" },
    { key: "city", label: "City", section: "Basic information" },
    {
      key: "appPassword",
      label: "Create Password",
      type: "password",
      placeholder: "Min. 6 characters",
      section: "Mobile App Access",
      required: true,
    },
  ];

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageHeader
        title="Employees"
        description="Field and office staff. 'Reports To' builds the reporting hierarchy used across approvals."
      />
      <EntityTable
        endpoint="/api/sfa/employees"
        entityName="Employee"
        rows={rows}
        columns={columns}
        fields={fields}
        detailHref="/sfa/people/employees"
        filters={[
          { key: "division", label: "Division", options: ["PEDIA", "DERMA", ...(masters.division || [])] },
          { key: "zone", label: "Zone", options: masters.zone },
          { key: "designation", label: "Designation", options: ["DSO", "FSO", "SFSO", "DSM", "RSM", "ZSM", "NSM", ...(masters.designation || [])] },
        ]}
      />
    </div>
  );
}
