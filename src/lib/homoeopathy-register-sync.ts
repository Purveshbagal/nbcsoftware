/**
 * Keeps the `homoeopathy_register` collection (BHMS doctors, for the
 * registration-number lookup) in step with the list shipped in the repo at
 * scripts/data/mch-homoeopathy-register.json.gz — with no command to run.
 *
 * Runs in the background when the production server starts (see
 * `src/instrumentation.ts`), and again from the lookup while the collection
 * is empty, so a `git push` → deploy → restart loads a new list by itself.
 * The file's hash is stored in `app_meta`; when it matches, nothing happens.
 * A lock in `app_meta` stops two server processes importing at once.
 * `npm run import:homoeopathy` does the same by hand.
 */
import { createHash } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import mongoose from "mongoose";

import { connectToDatabase } from "@/lib/mongodb";

const RELATIVE_FILE = path.join("scripts", "data", "mch-homoeopathy-register.json.gz");
const COLLECTION = "homoeopathy_register";
const STAGING = "homoeopathy_register_import";
const META_ID = "homoeopathy_register";
const LOCK_ID = "homoeopathy_register_lock";
const LOCK_MS = 5 * 60_000;
const BATCH = 5000;

type Row = { r: string; n: string; v?: string; a?: string };
type MetaDoc = {
  _id: string;
  version?: string;
  count?: number;
  importedAt?: Date;
  until?: Date;
  startedAt?: Date;
  lastError?: string;
};

/** What the last sync attempt in this server process did, for messages. */
export type SyncStatus =
  | { state: "idle" | "importing" | "done" }
  | { state: "missing-file"; detail: string }
  | { state: "locked"; detail: string }
  | { state: "failed"; detail: string };

let status: SyncStatus = { state: "idle" };
let running: Promise<void> | null = null;

export function homoeopathySyncStatus(): SyncStatus {
  return status;
}

/** Import the list if the database does not have this version yet. Never throws. */
export function syncHomoeopathyRegister(): Promise<void> {
  running ??= sync()
    .catch((error) => {
      const detail = error instanceof Error ? error.message : String(error);
      status = { state: "failed", detail };
      console.error("[homoeopathy-register] sync failed", error);
      // Leave a note for whoever looks at the database.
      mongoose.connection.db
        ?.collection<MetaDoc>("app_meta")
        .updateOne({ _id: META_ID }, { $set: { lastError: detail } }, { upsert: true })
        .catch(() => {});
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/**
 * The list file. The server normally runs from the repository root, but a
 * process manager may start it from elsewhere, so look in a few places.
 */
async function findDataFile() {
  const roots = [process.cwd(), process.env.PWD, process.env.INIT_CWD].filter(Boolean) as string[];
  const tried: string[] = [];
  for (const root of roots) {
    // The root itself and up to three folders above it (e.g. started from .next/).
    let dir = root;
    for (let up = 0; up < 4; up++) {
      const candidate = path.join(dir, RELATIVE_FILE);
      if (!tried.includes(candidate)) {
        tried.push(candidate);
        try {
          await access(candidate);
          return { file: candidate, tried };
        } catch {}
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return { file: null, tried };
}

async function sync() {
  const { file, tried } = await findDataFile();
  if (!file) {
    status = { state: "missing-file", detail: `list file not found on the server (looked in: ${tried.join(", ")})` };
    console.warn(`[homoeopathy-register] ${status.detail}`);
    return;
  }
  const bytes = await readFile(file);
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 16);

  await connectToDatabase();
  const db = mongoose.connection.db;
  if (!db) throw new Error("No database connection");
  const meta = db.collection<MetaDoc>("app_meta");
  const target = db.collection(COLLECTION);

  const current = await meta.findOne({ _id: META_ID });
  if (current?.version === version && (await target.estimatedDocumentCount()) > 0) {
    status = { state: "done" };
    return;
  }

  // Take the lock (or find someone else already holds it).
  const now = new Date();
  try {
    const taken = await meta.findOneAndUpdate(
      { _id: LOCK_ID, $or: [{ until: { $lt: now } }, { until: { $exists: false } }] },
      { $set: { until: new Date(now.getTime() + LOCK_MS), startedAt: now } },
      { upsert: true, returnDocument: "after" }
    );
    if (!taken) throw Object.assign(new Error("lock not taken"), { code: 11000 });
  } catch (error) {
    // Duplicate key: the lock document exists and has not expired.
    if ((error as { code?: number }).code === 11000) {
      const lock = await meta.findOne({ _id: LOCK_ID });
      status = {
        state: "locked",
        detail: `another server process started loading it at ${lock?.startedAt?.toISOString() ?? "?"}; the lock ends at ${lock?.until?.toISOString() ?? "?"}`,
      };
      return;
    }
    throw error;
  }

  status = { state: "importing" };
  try {
    const rows = JSON.parse(gunzipSync(bytes).toString("utf8")) as Row[];
    console.log(`[homoeopathy-register] importing ${rows.length} practitioners from ${file} (version ${version})`);

    // Fill a staging collection, then swap it in: lookups keep working on the
    // old list until the new one is complete.
    const staging = db.collection(STAGING);
    await staging.drop().catch(() => {});
    for (let i = 0; i < rows.length; i += BATCH) {
      await staging.insertMany(
        rows.slice(i, i + BATCH).map((r) => ({
          registrationNumber: String(r.r),
          name: r.n,
          ...(r.v ? { validUntil: r.v } : {}),
          ...(r.a ? { address: r.a } : {}),
        })),
        { ordered: false }
      );
    }
    await staging.createIndex({ registrationNumber: 1 });
    await staging.rename(COLLECTION, { dropTarget: true });

    await meta.updateOne(
      { _id: META_ID },
      { $set: { version, count: rows.length, importedAt: new Date() }, $unset: { lastError: "" } },
      { upsert: true }
    );
    status = { state: "done" };
    console.log(`[homoeopathy-register] imported ${rows.length} practitioners`);
  } finally {
    await meta.updateOne({ _id: LOCK_ID }, { $set: { until: new Date(0) } });
  }
}
