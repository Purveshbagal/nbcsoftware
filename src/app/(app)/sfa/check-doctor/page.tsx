"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, BadgeCheck, GraduationCap, Loader2, MapPin, Search, UserRound } from "lucide-react";

import { PageHeader } from "@/components/sfa/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Degree = { qualification: string; year?: string; university?: string };

type Entry = {
  name: string;
  fatherName?: string;
  registrationNumber: string;
  registrationDate?: string;
  validUpto?: string;
  council: string;
  address?: string;
  qualification?: string;
  qualificationYear?: string;
  university?: string;
  additionalQualifications?: Degree[];
  removed?: boolean;
  source?: string;
  /** MCIM only: every field the council's page showed. */
  details?: { label: string; value: string }[];
};

type Existing = { name: string; uinId: string; approvalStatus: string } | null;

/**
 * One register per kind of doctor. Councils reuse numbers (an MBBS and a
 * BHMS doctor can both be "56653"), so the degree type decides where to look.
 */
const TYPES = [
  { value: "allopathy", label: "MBBS / MD / MS (Allopathy)", register: "Maharashtra Medical Council + NMC" },
  { value: "ayush", label: "BAMS / BUMS (Ayurveda / Unani)", register: "Maharashtra Council of Indian Medicine" },
  { value: "homoeopathy", label: "BHMS (Homoeopathy)", register: "Maharashtra Council of Homoeopathy list" },
  { value: "dental", label: "BDS / MDS (Dental)", register: "No online register" },
] as const;

type TypeValue = (typeof TYPES)[number]["value"];

async function api(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}

/** "dd-mm-yyyy" in the past? */
function expired(date?: string) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(date ?? "");
  if (!m) return false;
  return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) < new Date();
}

export default function CheckDoctorPage() {
  const [type, setType] = React.useState<TypeValue | null>(null);
  const [regNo, setRegNo] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [results, setResults] = React.useState<Entry[] | null>(null);
  const [existing, setExisting] = React.useState<Existing>(null);
  const [searched, setSearched] = React.useState<{ type: TypeValue; regNo: string } | null>(null);
  // MCIM (BAMS / BUMS): the council's question, answered here.
  const [mcim, setMcim] = React.useState<{ question: string; state: string; retry: boolean } | null>(null);
  const [answer, setAnswer] = React.useState("");

  function reset() {
    setError("");
    setResults(null);
    setExisting(null);
    setMcim(null);
    setAnswer("");
  }

  async function search(event?: React.FormEvent) {
    event?.preventDefault();
    if (!type || !regNo.trim()) return;
    reset();
    setBusy(true);
    try {
      if (type === "ayush") {
        await askMcimQuestion(false);
        return;
      }
      const data = await api(`/api/sfa/doctor-lookup?${new URLSearchParams({ type, regNo: regNo.trim() })}`);
      setResults(data.results ?? []);
      setExisting(data.existing ?? null);
      setSearched({ type, regNo: regNo.trim() });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function askMcimQuestion(retry: boolean) {
    const data = await api("/api/sfa/doctor-lookup/mcim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    setAnswer("");
    setMcim({ question: data.question, state: data.state, retry });
  }

  async function submitMcim(event: React.FormEvent) {
    event.preventDefault();
    if (!mcim || !answer.trim()) return;
    setBusy(true);
    setError("");
    try {
      const data = await api("/api/sfa/doctor-lookup/mcim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state: mcim.state, regNo: regNo.trim(), answer: answer.trim() }),
      });
      setMcim(null);
      setResults(data.results ?? []);
      setExisting(data.existing ?? null);
      setSearched({ type: "ayush", regNo: regNo.trim() });
    } catch (e) {
      const message = (e as Error).message;
      if (message.includes("answer was not accepted")) {
        // A fresh question; the old one is used up.
        try {
          await askMcimQuestion(true);
        } catch (again) {
          setMcim(null);
          setError((again as Error).message);
        }
      } else {
        setMcim(null);
        if (message.startsWith("No Ayurveda")) {
          setResults([]);
          setSearched({ type: "ayush", regNo: regNo.trim() });
        } else {
          setError(message);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  const selected = TYPES.find((t) => t.value === type);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader
        title="Check Doctor"
        description="Look a doctor up in the council register by registration number and see everything the register holds."
      />

      <form onSubmit={search} className="rounded-xl border bg-card p-5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-end">
          <div className="grid gap-2">
            <Label>Degree type *</Label>
            <Select
              value={type}
              onValueChange={(value) => {
                setType((value as TypeValue | null) ?? null);
                reset();
                setSearched(null);
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(value: string | null) =>
                    TYPES.find((t) => t.value === value)?.label ?? (
                      <span className="text-muted-foreground">Select the doctor&apos;s degree type</span>
                    )
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="regNo">Registration number *</Label>
            <Input
              id="regNo"
              value={regNo}
              onChange={(e) => setRegNo(e.target.value.toUpperCase())}
              placeholder="e.g. 2012072066"
              autoComplete="off"
            />
          </div>
          <Button type="submit" disabled={busy || !type || !regNo.trim()} className="md:w-32">
            {busy && !mcim ? <Loader2 className="animate-spin" /> : <Search />}
            Search
          </Button>
        </div>
        <p className="text-muted-foreground mt-3 text-xs">
          {selected
            ? `Searches: ${selected.register}.`
            : "Choose the degree type first — different councils can use the same registration number."}
        </p>
      </form>

      {mcim && (
        <form onSubmit={submitMcim} className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-5 dark:bg-emerald-950/20">
          <p className="text-sm font-medium">
            {mcim.retry ? "That answer was not accepted. " : ""}
            The MCIM register asks this question before every search:
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-2xl font-semibold tabular-nums">{mcim.question} =</span>
            <Input
              autoFocus
              inputMode="numeric"
              value={answer}
              onChange={(e) => setAnswer(e.target.value.replace(/[^\d-]/g, ""))}
              placeholder="Answer"
              className="w-28"
            />
            <Button type="submit" disabled={busy || !answer.trim()}>
              {busy ? <Loader2 className="animate-spin" /> : <Search />}
              Search
            </Button>
            <Button type="button" variant="ghost" onClick={() => setMcim(null)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/20 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </div>
      )}

      {existing && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 dark:bg-sky-950/20 dark:text-sky-200">
          <BadgeCheck className="size-4 shrink-0" />
          <span>
            Already in the doctor directory: <strong>{existing.name}</strong>
            {existing.uinId ? ` (UIN ${existing.uinId})` : ""}
            {existing.approvalStatus === "pending" ? " — waiting for approval" : ""}.
          </span>
          <Link href="/sfa/people/doctors" className="ml-auto font-medium underline underline-offset-2">
            Open Doctors
          </Link>
        </div>
      )}

      {results && searched && results.length === 0 && (
        <div className="text-muted-foreground rounded-xl border border-dashed p-10 text-center text-sm">
          No doctor with registration number <strong className="text-foreground">{searched.regNo}</strong> in the{" "}
          {TYPES.find((t) => t.value === searched.type)?.register}. Check the number and the degree type.
        </div>
      )}

      {results?.map((entry, i) => (
        <DoctorCard key={`${entry.registrationNumber}-${entry.council}-${i}`} entry={entry} />
      ))}
    </div>
  );
}

function DoctorCard({ entry }: { entry: Entry }) {
  const degrees: Degree[] = [
    ...(entry.qualification
      ? [{ qualification: entry.qualification, year: entry.qualificationYear, university: entry.university }]
      : []),
    ...(entry.additionalQualifications ?? []),
  ];
  const lapsed = expired(entry.validUpto);

  return (
    <section className="rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="bg-primary/10 text-primary flex size-11 items-center justify-center rounded-full">
            <UserRound className="size-5" />
          </div>
          <div>
            <h3 className="text-lg font-semibold">{entry.name}</h3>
            <p className="text-muted-foreground text-sm">{entry.council}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {entry.removed ? (
            <Badge variant="destructive">Removed from register</Badge>
          ) : lapsed ? (
            <Badge variant="destructive">Registration lapsed</Badge>
          ) : (
            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">Registered</Badge>
          )}
          {entry.source && <Badge variant="outline">Source: {entry.source}</Badge>}
        </div>
      </div>

      <dl className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Registration number" value={entry.registrationNumber} />
        <Field label="Registration date" value={entry.registrationDate} />
        <Field
          label="Valid till"
          value={entry.validUpto}
          className={lapsed ? "text-destructive font-semibold" : undefined}
        />
        <Field label="Father's name" value={entry.fatherName} />
      </dl>

      {entry.address && (
        <div className="mt-4 flex items-start gap-2 text-sm">
          <MapPin className="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <span>{entry.address}</span>
        </div>
      )}

      {degrees.length > 0 && (
        <div className="mt-5">
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <GraduationCap className="size-4" /> Qualifications
          </h4>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Degree</th>
                  <th className="px-3 py-2 text-left font-medium">Year</th>
                  <th className="px-3 py-2 text-left font-medium">University / College</th>
                </tr>
              </thead>
              <tbody>
                {degrees.map((d, i) => (
                  <tr key={`${d.qualification}-${i}`} className="border-t">
                    <td className="px-3 py-2 font-medium">{d.qualification}</td>
                    <td className="px-3 py-2">{d.year || "—"}</td>
                    <td className="px-3 py-2">{d.university || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {entry.details && entry.details.length > 0 && (
        <div className="mt-5">
          <h4 className="mb-2 text-sm font-semibold">As shown by the council</h4>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {entry.details.map((d) => (
              <Field key={d.label} label={d.label} value={d.value} />
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}

function Field({ label, value, className }: { label: string; value?: string; className?: string }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className={`mt-0.5 text-sm ${className ?? ""}`}>{value || "—"}</dd>
    </div>
  );
}
