import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft, MapPin } from "lucide-react";

import { PageHeader } from "@/components/sfa/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { connectToDatabase } from "@/lib/mongodb";
import { loadWorkPlans, workPlanFor, WORK_PLAN_LABELS } from "@/lib/visit-work-plan";
import PresentationModel from "@/models/Presentation";
import { autoCloseMissedVisits } from "@/lib/visit-auto-close";
import VisitModel from "@/models/Visit";

export const dynamic = "force-dynamic";

type NamedItem = { productName?: string; quantity?: number; isPrescribing?: boolean; isTop5?: boolean };
type VisitDoc = {
  _id: unknown;
  visitCode?: string;
  doctor?: string;
  clinicAddress?: string;
  city?: string;
  zone?: string;
  division?: string;
  employeeName?: string;
  employeeId?: unknown;
  visitDate?: string;
  plannedDate?: string;
  modeOfTransport?: string;
  callObjective?: string;
  postCallInfo?: string;
  remarks?: string;
  extraInfo?: string;
  productsPromoted?: NamedItem[];
  samplesGiven?: NamedItem[];
  products?: string[];
  samples?: string[];
  gifts?: string[];
  pobValue?: number | null;
  skippedReason?: string;
  skippedReasonAt?: Date;
  autoClosed?: boolean;
  autoClosedAt?: Date;
  metDoctor?: boolean;
  notMetReason?: string;
  photos?: string[];
  presentationsShown?: { presentationId?: string; presentationTitle?: string; shownAt?: Date }[];
  presentationShown?: boolean;
  presentationId?: string;
  geo?: { lat?: number; lng?: number };
  checkInAt?: Date;
  checkOutAt?: Date;
  source?: string;
  status?: string;
};

const TRAVEL_MODES: Record<string, string> = { bike: "Bike", car: "Car", "public-transport": "Public Transport" };

function formatDate(value?: string | Date | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

function formatTime(value?: Date | null) {
  if (!value) return "";
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

/** Photos are stored either as URLs or as bare base64. */
function photoSrc(photo: string) {
  return /^(data:|https?:|\/)/.test(photo) ? photo : `data:image/jpeg;base64,${photo}`;
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="mt-1 text-sm font-medium break-words">{empty ? "—" : value}</dd>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground text-sm">{children}</p>;
}

function SimpleTable({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-t">
              {cells.map((cell, j) => (
                <td key={j} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const yesNo = (on?: boolean) =>
  on ? <span className="font-medium text-emerald-700">Yes</span> : <span className="text-muted-foreground">No</span>;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default async function DoctorVisitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isValidObjectId(id)) notFound();

  await connectToDatabase();
  await autoCloseMissedVisits({ _id: id });
  const visit = await VisitModel.findOne({ _id: id, visitType: "doctor" }).lean<VisitDoc>();
  if (!visit) notFound();

  const plan = workPlanFor(await loadWorkPlans([visit]), visit);
  const working = !plan
    ? ""
    : plan.label === WORK_PLAN_LABELS.outstation && plan.fromTaluka && plan.toTaluka
      ? `${plan.label} (${plan.fromTaluka} → ${plan.toTaluka})`
      : plan.label;

  // Closing a visit in the app saves the detailed lists; older visits only
  // have the plain-name lists, so fall back to those.
  const promoted = visit.productsPromoted?.length
    ? visit.productsPromoted
    : (visit.products ?? []).map((name) => ({ productName: name, isPrescribing: undefined, isTop5: undefined }));
  const hasProductFlags = Boolean(visit.productsPromoted?.length);
  const samples = visit.samplesGiven?.length
    ? visit.samplesGiven.map((s) => ({ name: s.productName ?? "", quantity: s.quantity as number | undefined }))
    : (visit.samples ?? []).map((name) => ({ name, quantity: undefined }));

  let presentations = (visit.presentationsShown ?? []).map((p) => ({
    title: p.presentationTitle || "",
    id: p.presentationId || "",
    shownAt: p.shownAt,
  }));
  // Older app versions stored a single presentation id.
  if (presentations.length === 0 && visit.presentationId && isValidObjectId(visit.presentationId)) {
    presentations = [{ title: "", id: visit.presentationId, shownAt: undefined }];
  }
  const missingTitles = presentations.filter((p) => !p.title && isValidObjectId(p.id)).map((p) => p.id);
  if (missingTitles.length) {
    const found = await PresentationModel.find({ _id: { $in: missingTitles } })
      .select("title")
      .lean<{ _id: unknown; title: string }[]>();
    const titles = new Map(found.map((f) => [String(f._id), f.title]));
    presentations = presentations.map((p) => ({ ...p, title: p.title || titles.get(p.id) || "Presentation" }));
  }
  const list = (items: string[]) => items.join(", ");
  const transport =
    visit.modeOfTransport || (plan?.travelMode ? (TRAVEL_MODES[plan.travelMode] ?? plan.travelMode) : "");

  return (
    <div className="flex flex-1 flex-col gap-6">
      <Link
        href="/sfa/visits/doctors"
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-2 text-sm"
      >
        <ArrowLeft className="size-4" />
        Doctors Visit
      </Link>

      <PageHeader
        title={`${visit.visitCode || "Visit"} · ${visit.doctor || "Doctor"}`}
        description={`${visit.employeeName || "—"} · ${formatDate(visit.visitDate)}`}
        actions={
          visit.status ? (
            <Badge variant="secondary" className="capitalize">
              {visit.status}
            </Badge>
          ) : null
        }
      />

      <Section title="Visit">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Visit ID" value={visit.visitCode} />
          <Info label="Doctor" value={visit.doctor} />
          <Info label="Working" value={working} />
          <Info label="Status" value={visit.status ? <span className="capitalize">{visit.status}</span> : ""} />
          <Info label="Clinic Address" value={visit.clinicAddress} />
          <Info label="City" value={visit.city} />
          <Info label="Zone" value={visit.zone} />
          <Info label="Division" value={visit.division} />
          <Info label="Employee" value={visit.employeeName} />
          <Info label="Visit Date" value={formatDate(visit.visitDate)} />
          <Info label="Planned Date" value={formatDate(visit.plannedDate)} />
          <Info label="Mode of Transport" value={transport} />
          <Info label="Check-in" value={formatTime(visit.checkInAt)} />
          <Info label="Check-out" value={formatTime(visit.checkOutAt)} />
          <Info
            label="Location"
            value={
              visit.geo?.lat != null && visit.geo?.lng != null ? (
                <a
                  href={`https://www.google.com/maps?q=${visit.geo.lat},${visit.geo.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary inline-flex items-center gap-1 hover:underline"
                >
                  <MapPin className="size-3.5" />
                  Open in Maps
                </a>
              ) : (
                ""
              )
            }
          />
          <Info label="Logged From" value={visit.source === "app" ? "Mobile app" : visit.source === "web" ? "Web" : ""} />
        </dl>
      </Section>

      <Section title="Call details">
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Met Doctor" value={visit.metDoctor == null ? "" : visit.metDoctor ? "Yes" : "No"} />
          <Info label="Call Objective" value={visit.callObjective} />
          <Info label="Post Call Information" value={visit.postCallInfo} />
          <Info
            label="POB Value"
            value={visit.pobValue != null ? `₹${Number(visit.pobValue).toLocaleString("en-IN")}` : ""}
          />
          {visit.status === "skipped" && <Info label="Skipped Reason" value={visit.skippedReason} />}
          <Info label="Gifts Given" value={list(visit.gifts ?? [])} />
          <Info label="Remarks" value={visit.remarks} />
          <Info label="Extra Information" value={visit.extraInfo} />
        </dl>
      </Section>

      {visit.status === "skipped" && visit.autoClosed && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="space-y-1 text-sm">
            <p>
              <span className="font-medium">Not visited:</span> closed automatically at midnight
              {visit.autoClosedAt ? ` (${formatDate(visit.autoClosedAt)})` : ""}.
            </p>
            <p>
              <span className="font-medium">Reason:</span>{" "}
              {visit.skippedReason || "The employee has not given a reason yet."}
            </p>
          </CardContent>
        </Card>
      )}

      {visit.metDoctor === false && visit.notMetReason && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="text-sm">
            <span className="font-medium">Doctor not met:</span> {visit.notMetReason}
          </CardContent>
        </Card>
      )}

      <Section title={`Presentations Shown (${presentations.length})`}>
        {presentations.length === 0 ? (
          <Empty>No presentation was shown in this visit.</Empty>
        ) : (
          <SimpleTable
            head={["#", "Presentation", "Shown At"]}
            rows={presentations.map((p, i) => [
              i + 1,
              p.id && isValidObjectId(p.id) ? (
                <Link key="t" href={`/presentations/${p.id}/slides`} className="text-primary hover:underline">
                  {p.title}
                </Link>
              ) : (
                p.title
              ),
              formatTime(p.shownAt) || "—",
            ])}
          />
        )}
      </Section>

      <Section title={`Products Promoted (${promoted.length})`}>
        {promoted.length === 0 ? (
          <Empty>No products recorded for this visit.</Empty>
        ) : (
          <SimpleTable
            head={hasProductFlags ? ["#", "Product", "Prescribing", "Top 5"] : ["#", "Product"]}
            rows={promoted.map((p, i) =>
              hasProductFlags
                ? [i + 1, p.productName || "—", yesNo(p.isPrescribing), yesNo(p.isTop5)]
                : [i + 1, p.productName || "—"]
            )}
          />
        )}
      </Section>

      <Section title={`Samples Given (${samples.length})`}>
        {samples.length === 0 ? (
          <Empty>No samples given in this visit.</Empty>
        ) : (
          <SimpleTable
            head={["#", "Sample", "Quantity"]}
            rows={samples.map((s, i) => [i + 1, s.name || "—", s.quantity ?? "—"])}
          />
        )}
      </Section>

      {visit.photos && visit.photos.length > 0 && (
        <Section title="Photos">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {visit.photos.map((photo, index) => (
              <a
                key={index}
                href={photoSrc(photo)}
                target="_blank"
                rel="noreferrer"
                className="overflow-hidden rounded-lg border"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoSrc(photo)} alt={`Visit photo ${index + 1}`} className="aspect-square w-full object-cover" />
              </a>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
