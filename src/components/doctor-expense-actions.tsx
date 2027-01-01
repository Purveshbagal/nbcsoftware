"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { DoctorExpenseStatus } from "@/types/doctor-expense";

/** Approve / Reject. A decision can be changed later. */
export function DoctorExpenseActions({ id, status }: { id: string; status: DoctorExpenseStatus }) {
  const router = useRouter();
  const [saving, setSaving] = React.useState<DoctorExpenseStatus | null>(null);

  async function decide(next: DoctorExpenseStatus) {
    if (
      status === "approved" &&
      !window.confirm("Reject this approved expense? The amount goes back to the employee's limit.")
    ) {
      return;
    }
    setSaving(next);
    try {
      const res = await fetch(`/api/doctor-expenses/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(data.error ?? "Could not save the decision");
      else toast.success(next === "approved" ? "Expense approved" : "Expense rejected");
      router.refresh();
    } catch {
      toast.error("Could not save the decision");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="flex justify-end gap-2">
      {status !== "approved" && (
        <Button size="sm" disabled={saving !== null} onClick={() => decide("approved")}>
          {saving === "approved" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
          Approve
        </Button>
      )}
      {status !== "rejected" && (
        <Button size="sm" variant="outline" disabled={saving !== null} onClick={() => decide("rejected")}>
          {saving === "rejected" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
          Reject
        </Button>
      )}
    </div>
  );
}
