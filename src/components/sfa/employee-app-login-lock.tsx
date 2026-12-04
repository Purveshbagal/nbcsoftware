"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/**
 * One sign-in per unlock for the NBC Labs app. After the employee signs in,
 * login locks itself; signing in again (after logging out, or on a new phone)
 * needs an administrator to press Unlock here first.
 */
export function EmployeeAppLoginLock({
  id,
  name,
  locked,
}: {
  id: string;
  name: string;
  locked: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = React.useState(false);

  async function setLocked(next: boolean) {
    setSaving(true);
    try {
      const res = await fetch(`/api/sfa/employees/${id}/app-access`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loginLocked: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not change app login");
        return;
      }
      toast.success(
        next
          ? `App login locked for ${name}.`
          : `App login unlocked. ${name} can now sign in once; it locks again after that.`
      );
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return locked ? (
    <Button onClick={() => setLocked(false)} disabled={saving}>
      {saving ? <Loader2 className="animate-spin" /> : <LockOpen />}
      Unlock
    </Button>
  ) : (
    <Button variant="outline" onClick={() => setLocked(true)} disabled={saving}>
      {saving ? <Loader2 className="animate-spin" /> : <Lock />}
      Lock
    </Button>
  );
}
