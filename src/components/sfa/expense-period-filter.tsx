"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EXPENSE_PERIODS, type ExpensePeriod } from "@/lib/expense-balance";

/** This Month / Previous Month / Last 3 Months / 1 Year / Custom, kept in the URL. */
export function PeriodFilter({
  period,
  from,
  to,
}: {
  period: ExpensePeriod;
  from: string;
  to: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [showCustom, setShowCustom] = useState(period === "custom");
  const [customFrom, setCustomFrom] = useState(from);
  const [customTo, setCustomTo] = useState(to);

  const go = (params: Record<string, string>) => {
    router.push(`${pathname}?${new URLSearchParams(params).toString()}`);
  };

  const pick = (value: ExpensePeriod) => {
    if (value === "custom") {
      setShowCustom(true);
      return;
    }
    setShowCustom(false);
    go({ period: value });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {EXPENSE_PERIODS.map((p) => {
          const active = p.value === "custom" ? showCustom : !showCustom && period === p.value;
          return (
            <Button
              key={p.value}
              size="sm"
              variant={active ? "default" : "outline"}
              onClick={() => pick(p.value)}
            >
              {p.label}
            </Button>
          );
        })}
      </div>

      {showCustom && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (customFrom && customTo) go({ period: "custom", from: customFrom, to: customTo });
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">From</span>
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">To</span>
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              required
            />
          </label>
          <Button type="submit" size="sm">
            Apply
          </Button>
        </form>
      )}

      <p className="text-muted-foreground text-sm">
        Showing {formatDay(from)} – {formatDay(to)}
      </p>
    </div>
  );
}

function formatDay(key: string) {
  const date = new Date(`${key}T12:00:00+05:30`);
  return Number.isNaN(date.getTime())
    ? key
    : date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
