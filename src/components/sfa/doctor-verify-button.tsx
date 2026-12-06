"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Admin marks a doctor without the green tick as verified. */
export function DoctorVerifyButton({ doctorId }: { doctorId: string }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);

  async function verify() {
    if (!window.confirm("Mark this doctor as verified? A green tick will show against the doctor.")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/sfa/doctors/${doctorId}/verify`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not verify this doctor");
        return;
      }
      toast.success("Doctor verified.");
      router.refresh();
    } catch {
      toast.error("Could not verify this doctor");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button onClick={verify} disabled={busy} className="bg-green-600 text-white hover:bg-green-700">
      {busy ? <Loader2 className="animate-spin" /> : <BadgeCheck />}
      Verify
    </Button>
  );
}
