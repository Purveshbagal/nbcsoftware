import Link from "next/link";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Search box that filters a report through `?q=`, keeping the other filters. */
export function SearchFilter({
  basePath,
  value,
  placeholder,
  currentParams,
}: {
  basePath: string;
  value?: string;
  placeholder: string;
  currentParams: Record<string, string | undefined>;
}) {
  const others = Object.entries(currentParams).filter((entry): entry is [string, string] => Boolean(entry[1]));
  const clearQuery = new URLSearchParams(others).toString();

  return (
    <form action={basePath} role="search" className="flex flex-wrap items-center gap-2">
      {others.map(([name, current]) => (
        <input key={name} type="hidden" name={name} value={current} />
      ))}
      <div className="relative w-full max-w-sm">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input key={value} type="search" name="q" defaultValue={value} placeholder={placeholder} aria-label={placeholder} className="pl-9" />
      </div>
      <Button type="submit">Search</Button>
      {value && (
        <Link href={`${basePath}${clearQuery ? `?${clearQuery}` : ""}`} className="text-muted-foreground hover:text-foreground text-sm">
          Clear
        </Link>
      )}
    </form>
  );
}
