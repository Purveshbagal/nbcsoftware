"use client";

import { useEffect, useState } from "react";
import { Check, X, Eye, MapPin, Phone, Store, Stethoscope } from "lucide-react";

type Firm = {
  _id: string;
  name: string;
  firmType?: string;
  firmCategory?: string;
  contactPerson?: string;
  contactNo?: string;
  email?: string;
  state?: string;
  district?: string;
  taluka?: string;
  village?: string;
  city?: string;
  pincode?: string;
  address?: string;
  gstin?: string;
  drugLicenseNumber?: string;
  zone?: string;
  doctors?: string[];
  createdBy?: { username: string; name: string };
  createdAt: string;
  approvalStatus: "pending" | "approved" | "rejected";
  approvedAt?: string;
};

function Row({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}:</dt>
      <dd className="font-medium text-right">{value}</dd>
    </div>
  );
}

/** Chemists / hospitals added from Racer NBC, approved the same way as doctors. */
export default function FirmApprovalsPage() {
  const [firms, setFirms] = useState<Firm[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Firm | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);
  const [status, setStatus] = useState<Firm["approvalStatus"]>("pending");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/sfa/firms/approve?status=${status}`);
        const data = await res.json();
        if (active) setFirms(data.firms || []);
      } catch {
        if (active) setFirms([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [status]);

  async function handleAction(firmId: string, action: "approve" | "reject") {
    setProcessing(firmId);
    try {
      const res = await fetch("/api/sfa/firms/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firmId, action }),
      });
      if (res.ok) {
        setFirms(firms.filter((f) => f._id !== firmId));
        setSelected(null);
      } else {
        const error = await res.json();
        alert(error.error || "Failed to process request");
      }
    } catch {
      alert("Failed to process request");
    } finally {
      setProcessing(null);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground text-sm">Loading chemists / hospitals...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Chemist / Hospital Approvals</h2>
        <p className="text-muted-foreground text-sm">
          Review chemists and hospitals added from Racer NBC and retain every approval decision as history.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b pb-4">
        {(["pending", "approved", "rejected"] as const).map((value) => (
          <button
            key={value}
            onClick={() => {
              setStatus(value);
              setSelected(null);
            }}
            className={`rounded-md px-4 py-2 text-sm font-medium capitalize transition ${
              status === value
                ? "bg-primary text-primary-foreground"
                : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
            }`}
          >
            {value === "pending" ? "Pending Approvals" : `${value} History`}
          </button>
        ))}
      </div>

      {firms.length === 0 ? (
        <div className="rounded-lg border border-dashed p-12 text-center">
          <div className="text-muted-foreground mb-4">
            <Check className="w-16 h-16 mx-auto" />
          </div>
          <h3 className="text-lg font-semibold mb-2">No {status} chemists / hospitals</h3>
          <p className="text-muted-foreground text-sm">There is nothing in this approval view.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            {firms.map((firm) => (
              <div
                key={firm._id}
                className={`rounded-lg border bg-card p-6 cursor-pointer transition ${
                  selected?._id === firm._id ? "ring-2 ring-primary" : "hover:shadow-md"
                }`}
                onClick={() => setSelected(firm)}
              >
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-semibold">{firm.name}</h3>
                    {firm.firmType && <p className="text-sm text-primary font-medium">{firm.firmType}</p>}
                  </div>
                  <span
                    className={`text-xs font-semibold px-3 py-1 rounded-full ${
                      firm.approvalStatus === "approved"
                        ? "bg-green-100 text-green-800"
                        : firm.approvalStatus === "rejected"
                          ? "bg-red-100 text-red-800"
                          : "bg-yellow-100 text-yellow-800"
                    }`}
                  >
                    {firm.approvalStatus}
                  </span>
                </div>

                <div className="space-y-2 text-sm text-muted-foreground mb-4">
                  {(firm.city || firm.taluka || firm.district) && (
                    <div className="flex items-center gap-2">
                      <MapPin className="w-4 h-4" />
                      <span>
                        {[firm.village || firm.city, firm.taluka, firm.district]
                          .filter((part, i, all) => part && all.indexOf(part) === i)
                          .join(", ")}
                      </span>
                    </div>
                  )}
                  {firm.contactNo && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4" />
                      <span>{firm.contactNo}</span>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground/80">
                    Added by {firm.createdBy?.name ?? "-"} on {new Date(firm.createdAt).toLocaleDateString()}
                  </p>
                  {firm.approvedAt && (
                    <p className="text-xs text-muted-foreground/80">
                      Decision made on {new Date(firm.approvedAt).toLocaleDateString()}
                    </p>
                  )}
                </div>

                {firm.approvalStatus === "pending" && (
                  <div className="flex gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAction(firm._id, "approve");
                      }}
                      disabled={processing === firm._id}
                      className="flex-1 bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4" />
                      Approve
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAction(firm._id, "reject");
                      }}
                      disabled={processing === firm._id}
                      className="flex-1 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      <X className="w-4 h-4" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="sticky top-8">
            {selected ? (
              <div className="rounded-lg border bg-card p-6">
                <h2 className="text-xl font-semibold mb-6">Chemist / Hospital Details</h2>
                <div className="space-y-6">
                  <div>
                    <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                      <Store className="w-4 h-4" /> Basic Information
                    </h3>
                    <dl className="space-y-2 text-sm">
                      <Row label="Name" value={selected.name} />
                      <Row label="Type" value={selected.firmType} />
                      <Row label="Category" value={selected.firmCategory} />
                      <Row label="Zone" value={selected.zone} />
                    </dl>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold mb-3">Contact Information</h3>
                    <dl className="space-y-2 text-sm">
                      <Row label="Contact person" value={selected.contactPerson} />
                      <Row label="Phone" value={selected.contactNo} />
                      <Row label="Email" value={selected.email} />
                    </dl>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold mb-3">Address Information</h3>
                    <dl className="space-y-2 text-sm">
                      <Row label="State" value={selected.state} />
                      <Row label="District" value={selected.district} />
                      <Row label="Taluka" value={selected.taluka} />
                      <Row label="Village" value={selected.village} />
                      {!selected.village && <Row label="City" value={selected.city} />}
                      <Row label="PIN code" value={selected.pincode} />
                      <Row label="Address" value={selected.address} />
                    </dl>
                  </div>

                  {(selected.gstin || selected.drugLicenseNumber) && (
                    <div>
                      <h3 className="text-sm font-semibold mb-3">Licence</h3>
                      <dl className="space-y-2 text-sm">
                        <Row label="GSTIN" value={selected.gstin} />
                        <Row label="Drug licence no." value={selected.drugLicenseNumber} />
                      </dl>
                    </div>
                  )}

                  {selected.doctors && selected.doctors.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                        <Stethoscope className="w-4 h-4" /> Linked Doctors
                      </h3>
                      <ul className="list-disc pl-5 text-sm space-y-1">
                        {selected.doctors.map((d) => (
                          <li key={d}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-12 text-center">
                <Eye className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground text-sm">Select a chemist / hospital to view details</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
