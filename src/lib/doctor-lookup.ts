/**
 * Doctor lookup by registration number, shared by the Racer app's Add Doctor
 * form (`/api/labs/doctors/lookup/*`) and the admin "Check Doctor" page
 * (`/api/sfa/doctor-lookup/*`).
 *
 * One register per kind of doctor — the caller says which, because councils
 * reuse numbers (an MBBS and a BHMS doctor can both be "56653"):
 *
 *   allopathy    Maharashtra Medical Council + NMC Indian Medical Register
 *   homoeopathy  Maharashtra Council of Homoeopathy list (imported)
 *   ayush        Maharashtra Council of Indian Medicine — see `mcim-lookup.ts`
 *                (two steps: the council's page asks a question first)
 *   dental       no online register
 */
import { findExistingDoctor, sameRegNo } from "@/lib/doctor-register";
import { homoeopathySyncStatus, syncHomoeopathyRegister } from "@/lib/homoeopathy-register-sync";
import { connectToDatabase } from "@/lib/mongodb";
import HomoeopathyRegisterModel from "@/models/HomoeopathyRegister";

export const REG_NO_PATTERN = /^[A-Za-z0-9/.\-]{1,30}$/;

export type RegisterEntry = {
  name: string;
  fatherName: string;
  registrationNumber: string;
  registrationDate: string;
  validUpto?: string;
  council: string;
  stateCode: string;
  address: string;
  qualification: string;
  qualificationYear: string;
  university: string;
  additionalQualifications: { qualification: string; year: string; university: string }[];
  removed: boolean;
  /** Which register(s) the entry came from, e.g. "MMC + NMC". */
  source: string;
};

export type LookupResult = {
  results: RegisterEntry[];
  existing: Awaited<ReturnType<typeof findExistingDoctor>>;
};

/** Every register for this kind of doctor was unreachable. */
export class RegisterUnavailable extends Error {}

const text = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

const HEADERS = {
  Accept: "application/json",
  "User-Agent": "Mozilla/5.0 (compatible; DoctorRegistryLookup/1.0)",
};

// ---------------------------------------------------------------- NMC

/** National Medical Commission — Indian Medical Register search (public). */
const NMC_SEARCH_URL = "https://nmc.org.in/indian-medical-register/search";

type NmcDoctor = {
  name?: string | null;
  father_name?: string | null;
  registration_no?: string | null;
  registration_date?: string | null;
  state_medical_council?: string | null;
  state_code?: string | null;
  permanent_address?: string | null;
  qualification?: string | null;
  qualification_year?: string | null;
  university?: string | null;
  additional_qualifications?: { qualification?: string | null; year?: string | null; university?: string | null }[] | null;
  removed_status?: string | null;
};

function fromNmc(doctor: NmcDoctor): RegisterEntry {
  return {
    name: text(doctor.name),
    fatherName: text(doctor.father_name),
    registrationNumber: text(doctor.registration_no),
    registrationDate: text(doctor.registration_date),
    council: text(doctor.state_medical_council),
    stateCode: text(doctor.state_code),
    address: text(doctor.permanent_address),
    qualification: text(doctor.qualification),
    qualificationYear: text(doctor.qualification_year),
    university: text(doctor.university),
    additionalQualifications: (doctor.additional_qualifications ?? [])
      .map((q) => ({ qualification: text(q?.qualification), year: text(q?.year), university: text(q?.university) }))
      .filter((q) => q.qualification),
    removed: Boolean(text(doctor.removed_status)),
    source: "NMC",
  };
}

/** NMC Indian Medical Register: every state council, with address. */
async function searchNmc(regNo: string): Promise<RegisterEntry[]> {
  const url = new URL(NMC_SEARCH_URL);
  url.searchParams.set("search_type", "reg_no");
  url.searchParams.set("reg_no", regNo);
  url.searchParams.set("page", "1");
  url.searchParams.set("per_page", "25");
  const res = await fetch(url, {
    headers: { ...HEADERS, "X-Requested-With": "XMLHttpRequest" },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`NMC responded ${res.status}`);
  const data = (await res.json()) as { data?: NmcDoctor[] };
  const rows = Array.isArray(data?.data) ? data.data : [];
  // The register's search also matches partially (e.g. "2066" finds
  // "2012072066"); only the exact number counts.
  return rows.filter((r) => sameRegNo(text(r.registration_no), regNo)).map(fromNmc);
}

// ---------------------------------------------------------------- MMC

/** Maharashtra Medical Council register (MBBS / MD / MS / DM / diplomas). */
const MMC_API = "https://api.maharashtramedicalcouncil.org.in/api/v1/doctor/search";

type MmcDoctor = {
  id?: string;
  mmcRegistrationNumber?: string;
  registrationDate?: string;
  registrationValidUpto?: string;
  personalDetails?: { fullName?: string };
  qualificationDetails?: { examination?: string; university?: string; yearOfPassing?: string }[];
};

function ddmmyyyy(iso?: string) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
}

async function mmcGet<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { ...HEADERS, Origin: "https://maharashtramedicalcouncil.org.in" },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`MMC responded ${res.status}`);
  const body = (await res.json()) as { success?: boolean; data?: T };
  if (body.success === false || !body.data) throw new Error("MMC returned no data");
  return body.data;
}

async function searchMmc(regNo: string): Promise<RegisterEntry[]> {
  const list = await mmcGet<{ doctors?: MmcDoctor[] }>(
    `${MMC_API}?${new URLSearchParams({ registrationNumber: regNo, page: "1", size: "10" })}`
  );
  const matches = (list.doctors ?? []).filter((d) => sameRegNo(text(d.mmcRegistrationNumber), regNo));
  const entries: RegisterEntry[] = [];
  for (const match of matches.slice(0, 3)) {
    if (!match.id) continue;
    const detail = await mmcGet<{ doctor?: MmcDoctor }>(`${MMC_API}/${encodeURIComponent(match.id)}`);
    const doctor = detail.doctor ?? match;
    // Oldest degree first (MBBS), then the higher ones in the order earned.
    const degrees = (doctor.qualificationDetails ?? [])
      .map((q) => ({ qualification: text(q.examination), year: text(q.yearOfPassing), university: text(q.university) }))
      .filter((q, i, all) => q.qualification && all.findIndex((o) => o.qualification === q.qualification) === i)
      .sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999));
    entries.push({
      name: text(doctor.personalDetails?.fullName),
      fatherName: "",
      registrationNumber: text(doctor.mmcRegistrationNumber),
      registrationDate: ddmmyyyy(doctor.registrationDate),
      validUpto: ddmmyyyy(doctor.registrationValidUpto),
      council: "Maharashtra Medical Council",
      stateCode: "MAH",
      address: "",
      qualification: degrees[0]?.qualification ?? "",
      qualificationYear: degrees[0]?.year ?? "",
      university: degrees[0]?.university ?? "",
      additionalQualifications: degrees.slice(1),
      removed: false,
      source: "MMC",
    });
  }
  return entries;
}

// ---------------------------------------------------------------- lookups

/**
 * MBBS / MD / MS doctors: the Maharashtra Medical Council register (current,
 * with every degree and validity) and the NMC register (all states, with
 * address), searched together and merged for a Maharashtra doctor.
 */
export async function lookupAllopathy(regNo: string): Promise<LookupResult> {
  const [nmc, mmc] = await Promise.all([
    searchNmc(regNo).catch((error) => {
      console.error("NMC register lookup failed", error);
      return null;
    }),
    searchMmc(regNo).catch((error) => {
      console.error("MMC register lookup failed", error);
      return null;
    }),
  ]);
  if (nmc === null && mmc === null) {
    throw new RegisterUnavailable("Could not reach the medical registers right now. Please try again later.");
  }

  // Same council, same number: the same doctor (names may be ordered
  // differently). MMC's degrees and validity, NMC's address.
  const nmcRows = [...(nmc ?? [])];
  const merged = (mmc ?? []).map((m) => {
    const i = nmcRows.findIndex((n) => n.stateCode === "MAH" && sameRegNo(n.registrationNumber, m.registrationNumber));
    if (i < 0) return m;
    const [n] = nmcRows.splice(i, 1);
    return { ...m, address: n.address, fatherName: n.fatherName, removed: n.removed, source: "MMC + NMC" };
  });

  const results = [...merged, ...nmcRows]
    .filter((r) => r.name)
    .sort((a, b) => Number(b.stateCode === "MAH") - Number(a.stateCode === "MAH"));

  await connectToDatabase();
  return { results, existing: await findExistingDoctor(regNo, results.map((r) => r.name)) };
}

/** BHMS doctors, from the imported Maharashtra Council of Homoeopathy list. */
export async function lookupHomoeopathy(regNo: string): Promise<LookupResult> {
  // The council's numbers are plain numbers ("74165"); accept "MCH/74165" or
  // "074165" too and keep the digits.
  const digits = regNo.replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return { results: [], existing: null };

  await connectToDatabase();
  const find = () =>
    HomoeopathyRegisterModel.find({ registrationNumber: digits })
      .limit(5)
      .lean<{ registrationNumber: string; name: string; validUntil?: string; address?: string }[]>();
  let rows = await find();

  // Nothing found and the list is not in the database yet (first start after
  // a deploy): load it now — waiting a little, as it usually takes seconds —
  // and if it is still not there, say exactly why rather than "not found".
  if (!rows.length && (await HomoeopathyRegisterModel.estimatedDocumentCount()) === 0) {
    await Promise.race([syncHomoeopathyRegister(), new Promise((resolve) => setTimeout(resolve, 20_000))]);
    rows = await find();
    if (!rows.length && (await HomoeopathyRegisterModel.estimatedDocumentCount()) === 0) {
      const status = homoeopathySyncStatus();
      const reason =
        status.state === "missing-file" || status.state === "failed" || status.state === "locked"
          ? ` (${status.state}: ${status.detail})`
          : "";
      throw new RegisterUnavailable(
        status.state === "failed" || status.state === "missing-file"
          ? `The homoeopathy doctor list could not be loaded on the server${reason}.`
          : `The homoeopathy doctor list is being loaded on the server. Try again in a minute${reason}.`
      );
    }
  }

  const results: RegisterEntry[] = rows.map((r) => {
    const valid = /^(\d{4})-(\d{2})-(\d{2})$/.exec(r.validUntil ?? "");
    return {
      name: r.name,
      fatherName: "",
      registrationNumber: r.registrationNumber,
      registrationDate: "",
      validUpto: valid ? `${valid[3]}-${valid[2]}-${valid[1]}` : "",
      council: "Maharashtra Council of Homoeopathy",
      stateCode: "MAH",
      address: r.address ?? "",
      // Everyone on this register holds a homoeopathy degree; the list does
      // not say which (BHMS / DHMS / MD Hom), so BHMS is given to be edited.
      qualification: "BHMS",
      qualificationYear: "",
      university: "",
      additionalQualifications: [],
      removed: false,
      source: "MCH",
    };
  });

  return { results, existing: await findExistingDoctor(digits, results.map((r) => r.name)) };
}
