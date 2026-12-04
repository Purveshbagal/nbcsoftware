/**
 * Maharashtra Council of Indian Medicine (MCIM) — "Find Doctor" register for
 * Ayurveda / Unani (BAMS, BUMS, MD/MS Ayurveda) practitioners.
 *
 * The council's search page asks an anti-spam sum ("5 + 4 = ?") before every
 * search, meant to be answered by a person. So the lookup is two steps and the
 * employee answers the question in the app; it is never answered
 * automatically:
 *
 *   1. `startMcimSearch()` opens the page, switches it to "Find by
 *      Registration No", and returns the question plus the page state.
 *   2. `finishMcimSearch()` submits the registration number with the
 *      employee's answer and reads the result.
 *
 * The page state (ASP.NET form fields and session cookie) travels to the app
 * and back as an opaque string, so no server memory is needed between steps.
 */

const PAGE_URL = "https://www.mcimindia.co.in/FindDoctor";
const USER_AGENT = "Mozilla/5.0 (compatible; DoctorRegistryLookup/1.0)";
const PREFIX = "ctl00$ContentPlaceHolder1$";
const SEARCH_BY_REG_NO = "2";

type PageState = { cookies: string; fields: Record<string, string> };

export class McimError extends Error {
  readonly retryable: boolean;
  constructor(message: string, retryable = false) {
    super(message);
    this.retryable = retryable;
  }
}

// ---------------------------------------------------------------- html helpers

function decode(value: string) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function textOf(html: string) {
  return decode(html.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function hiddenFields(html: string) {
  const fields: Record<string, string> = {};
  for (const match of html.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) {
    const tag = match[0];
    const name = /name="([^"]*)"/i.exec(tag)?.[1];
    if (!name) continue;
    fields[name] = decode(/value="([^"]*)"/i.exec(tag)?.[1] ?? "");
  }
  return fields;
}

function spanText(html: string, idSuffix: string) {
  const match = new RegExp(`id="[^"]*${idSuffix}"[^>]*>([\\s\\S]*?)</span>`, "i").exec(html);
  return match ? textOf(match[1]) : "";
}

// ---------------------------------------------------------------- http

function mergeCookies(previous: string, res: Response) {
  const jar = new Map<string, string>();
  for (const pair of previous.split(/;\s*/).filter(Boolean)) {
    const [k, ...v] = pair.split("=");
    jar.set(k, v.join("="));
  }
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  const single = res.headers.get("set-cookie");
  const setCookies = headers.getSetCookie?.() ?? (single ? [single] : []);
  for (const raw of setCookies) {
    const [pair] = raw.split(";");
    const [k, ...v] = pair.split("=");
    if (k) jar.set(k.trim(), v.join("="));
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function request(state: PageState | null, body?: Record<string, string>) {
  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "text/html,application/xhtml+xml",
    Referer: PAGE_URL,
  };
  if (state?.cookies) headers.Cookie = state.cookies;
  if (body) headers["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8";
  let res: Response;
  try {
    res = await fetch(PAGE_URL, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? new URLSearchParams(body).toString() : undefined,
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new McimError("Could not reach the MCIM register right now. Please fill in the details manually.", true);
  }
  if (!res.ok) {
    throw new McimError(
      `The MCIM register is not responding (HTTP ${res.status}). Please fill in the details manually.`,
      true
    );
  }
  return { html: await res.text(), cookies: mergeCookies(state?.cookies ?? "", res) };
}

function encodeState(state: PageState) {
  return Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
}

function decodeState(token: string): PageState {
  try {
    const state = JSON.parse(Buffer.from(token, "base64url").toString("utf8")) as PageState;
    if (typeof state?.cookies !== "string" || typeof state?.fields !== "object") throw new Error();
    return state;
  } catch {
    throw new McimError("The check expired. Tap Check again.", true);
  }
}

/** Form fields for a full-page postback, with everything the page expects. */
function form(state: PageState, extra: Record<string, string>) {
  return {
    ...state.fields,
    __EVENTTARGET: "",
    __EVENTARGUMENT: "",
    __LASTFOCUS: "",
    [`${PREFIX}ddType`]: SEARCH_BY_REG_NO,
    [`${PREFIX}txtValue`]: "",
    [`${PREFIX}txtStopSpam`]: "",
    ...extra,
  };
}

const PAGE_CHANGED = "The MCIM register page has changed; please fill in the details manually.";

// ---------------------------------------------------------------- step 1

/** Open the search page set to "Find by Registration No"; return its question. */
export async function startMcimSearch() {
  const first = await request(null);
  const initial: PageState = { cookies: first.cookies, fields: hiddenFields(first.html) };
  if (!initial.fields.__VIEWSTATE) throw new McimError(PAGE_CHANGED);

  // Choosing the search type is a postback of its own; the page that comes
  // back carries the question that goes with the search.
  const switched = await request(initial, form(initial, { __EVENTTARGET: `${PREFIX}ddType` }));
  const fields = hiddenFields(switched.html);
  const question = spanText(switched.html, "lblStopSpam");
  if (!fields.__VIEWSTATE || !/\d/.test(question)) throw new McimError(PAGE_CHANGED);

  return { question, state: encodeState({ cookies: switched.cookies, fields }) };
}

// ---------------------------------------------------------------- step 2

export type McimDoctor = {
  name: string;
  registrationNumber: string;
  registrationDate: string;
  council: string;
  address: string;
  qualification: string;
  additionalQualifications: { qualification: string; year: string; university: string }[];
  /** Everything the register showed, label by label, for the employee to see. */
  details: { label: string; value: string }[];
};

/** Rows of tables that have a header row, as {header: value}. */
function gridRows(html: string) {
  const out: Record<string, string>[] = [];
  for (const table of html.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows = [...table[0].matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((r) =>
      [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => textOf(c[1]))
    );
    if (rows.length < 2 || rows[0].length < 3) continue;
    const header = rows[0];
    for (const cells of rows.slice(1)) {
      const record: Record<string, string> = {};
      cells.forEach((cell, i) => {
        if (header[i]) record[header[i]] = cell;
      });
      if (Object.values(record).some(Boolean)) out.push(record);
    }
  }
  return out;
}

/** Label / value pairs from two-column detail tables ("Name : X"). */
function detailPairs(html: string) {
  const out: Record<string, string> = {};
  for (const r of html.matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
    const cells = [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)]
      .map((c) => textOf(c[1]))
      .filter((c) => c && c !== ":");
    if (cells.length === 2 && cells[0].length <= 60) {
      out[cells[0].replace(/[:\s]+$/, "")] = cells[1];
    }
  }
  return out;
}

function pick(record: Record<string, string>, ...patterns: RegExp[]) {
  for (const pattern of patterns) {
    for (const [key, value] of Object.entries(record)) {
      if (pattern.test(key) && value) return value;
    }
  }
  return "";
}

function toDoctor(record: Record<string, string>): McimDoctor {
  // "BAMS, MD (Ayu)" → first degree plus the rest as additional ones.
  const degrees = pick(record, /qualif/i, /degree/i, /course/i)
    .split(/\s*(?:[,;+]|\band\b)\s*/i)
    .map((d) => d.trim())
    .filter(Boolean);
  return {
    name: pick(record, /^(doctor'?s?\s*)?name$/i, /doctor'?s?\s*name/i, /^name/i, /name/i)
      .replace(/^dr\.?\s+/i, ""),
    registrationNumber: pick(record, /reg(istration)?\.?\s*(no|number)/i, /reg/i),
    registrationDate: pick(record, /reg(istration)?\.?\s*date/i, /date/i),
    council: "Maharashtra Council of Indian Medicine",
    address: pick(record, /address/i, /clinic/i, /city|district|place/i),
    qualification: degrees[0] ?? "",
    additionalQualifications: degrees.slice(1).map((qualification) => ({ qualification, year: "", university: "" })),
    details: Object.entries(record)
      .filter(([, v]) => v)
      .map(([label, value]) => ({ label, value })),
  };
}

/** Submit the search with the employee's answer and read the result. */
export async function finishMcimSearch(stateToken: string, regNo: string, answer: string) {
  const state = decodeState(stateToken);
  const { html } = await request(
    state,
    form(state, {
      [`${PREFIX}txtValue`]: regNo,
      [`${PREFIX}txtStopSpam`]: answer,
      [`${PREFIX}btnSearch`]: "Search",
    })
  );
  const message = spanText(html, "lblMsg");

  // Results as a list (grid) …
  const grid = gridRows(html)
    .filter((r) => Object.keys(r).some((k) => /name/i.test(k)))
    .map(toDoctor)
    .filter((d) => d.name);
  // … or as a single detail card.
  const detail = detailPairs(html);
  const single = Object.keys(detail).some((k) => /name/i.test(k)) ? toDoctor(detail) : null;

  const results = grid.length ? grid : single?.name ? [single] : [];
  if (!results.length) {
    // Only a message about the question itself means "wrong answer"; others
    // (e.g. "enter correct registration no") are shown as they are.
    const wrongAnswer = /spam|answer|captcha/i.test(message);
    throw new McimError(
      wrongAnswer
        ? "The answer was not accepted. Tap Check and try again."
        : message || "No Ayurveda / Unani doctor found with this registration number.",
      wrongAnswer
    );
  }
  return results;
}
