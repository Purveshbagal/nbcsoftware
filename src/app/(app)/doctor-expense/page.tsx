import { AutoRefresh } from "@/components/auto-refresh";
import { DoctorExpenseTable } from "@/components/doctor-expense-table";
import { SearchFilter } from "@/components/search-filter";
import { SelectFilter } from "@/components/select-filter";
import { PageHeader } from "@/components/sfa/page-header";
import { listDoctorExpenses } from "@/lib/doctor-expense";
import { connectToDatabase } from "@/lib/mongodb";

const BASE = "/doctor-expense";

/** Doctor expense requests from the Survey app, to approve or reject. */
export default async function DoctorExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { status, q } = await searchParams;
  const selected = status === "pending" || status === "approved" || status === "rejected" ? status : undefined;
  const search = typeof q === "string" ? q.trim() : "";
  const needle = search.toLowerCase();

  await connectToDatabase();
  const all = await listDoctorExpenses();
  const pending = all.filter((expense) => expense.status === "pending").length;
  const expenses = all.filter(
    (expense) =>
      (!selected || expense.status === selected) &&
      [expense.doctorName, expense.doctorId, expense.requestedBy.name].some((value) =>
        value.toLowerCase().includes(needle)
      )
  );

  return (
    <div className="flex flex-1 flex-col gap-5">
      <AutoRefresh />
      <PageHeader
        title="Doctor Expense"
        description={`${pending} waiting for approval. An approved amount is taken from the employee's limit.`}
      />
      <div className="flex flex-wrap items-end gap-4">
        <SelectFilter
          label="Status"
          value={selected ?? "all"}
          options={[
            { value: "all", label: "All" },
            { value: "pending", label: "Pending" },
            { value: "approved", label: "Approved" },
            { value: "rejected", label: "Rejected" },
          ]}
          basePath={BASE}
          currentParams={{ status: selected, q: search }}
          paramName="status"
        />
        <SearchFilter
          basePath={BASE}
          value={search}
          placeholder="Search doctor or employee"
          currentParams={{ status: selected }}
        />
      </div>
      <DoctorExpenseTable expenses={expenses} showActions emptyMessage="No expense requests." />
    </div>
  );
}
