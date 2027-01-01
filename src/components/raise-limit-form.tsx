"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Add to an employee's limit, or replace it when it was entered wrongly. */
export function RaiseLimitForm({ employeeId, totalLimit }: { employeeId: string; totalLimit: number }) {
  const router = useRouter();
  const [kind, setKind] = React.useState<"raise" | "set">("raise");
  const [value, setValue] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const amount = value.trim() === "" ? NaN : Number(value);
  const valid = Number.isFinite(amount) && (kind === "raise" ? amount > 0 : amount >= 0);
  const next = kind === "raise" ? totalLimit + amount : amount;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/limits/${employeeId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, amount }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not change the limit");
        return;
      }
      toast.success(`Limit is now ₹${Number(data.totalLimit).toLocaleString("en-IN")}`);
      setValue("");
      router.refresh();
    } catch {
      toast.error("Could not change the limit");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="bg-card flex max-w-md flex-col gap-4 rounded-xl border p-5">
      <div className="flex gap-2">
        {(["raise", "set"] as const).map((option) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={kind === option ? "default" : "outline"}
            aria-pressed={kind === option}
            onClick={() => setKind(option)}
          >
            {option === "raise" ? "Raise limit" : "Correct limit"}
          </Button>
        ))}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="limit-amount">{kind === "raise" ? "Amount to add (₹)" : "New total limit (₹)"}</Label>
        <Input
          id="limit-amount"
          type="number"
          min="0"
          step="0.01"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <p className="text-muted-foreground text-sm">
          {valid
            ? next > 0
              ? `₹${totalLimit.toLocaleString("en-IN")} → ₹${next.toLocaleString("en-IN")}`
              : "The limit will be removed: requests will not be capped."
            : `Current limit: ${totalLimit > 0 ? `₹${totalLimit.toLocaleString("en-IN")}` : "not set"}`}
        </p>
      </div>
      <Button type="submit" disabled={!valid || saving} className="self-start">
        {saving && <Loader2 className="size-4 animate-spin" />}
        Save
      </Button>
    </form>
  );
}
