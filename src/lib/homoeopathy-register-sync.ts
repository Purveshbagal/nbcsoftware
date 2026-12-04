/**
 * Keeps the `homoeopathy_register` collection (BHMS doctors, for the
 * registration-number lookup) in step with the list shipped in the repo at
 * scripts/data/mch-homoeopathy-register.json.gz — with no command to run.
 *
 * Runs in the background when the production server starts (see
 * `src/instrumentation.ts`), so a `git push` → deploy → restart loads a new
 * list by itself. The file's hash is stored in `app_meta`; when it matches,
 * nothing happens. A lock in `app_meta` stops two server processes importing
 * at the same time. `npm run import:homoeopathy` does the same by hand.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import mongoose from "mongoose";

import { connectToDatabase } from "@/lib/mongodb";

const DATA_FILE = path.join(process.cwd(), "scripts", "data", "mch-homoeopathy-register.json.gz");
const COLLECTION = "homoeopathy_register";
const STAGING = "homoeopathy_register_import";
const META_ID = "homoeopathy_register";
const LOCK_ID = "homoeopathy_register_lock";
const LOCK_MS = 15 * 60_000;
const BATCH = 5000;

type Row = { r: string; n: string; v?: string; a?: string };
type MetaDoc = { _id: string; version?: string; count?: number; importedAt?: Date; until?: Date };

let running: Promise<void> | null = null;

/** Import the list if the database does not have this version yet. Never throws. */
export function syncHomoeopathyRegister(): Promise<void> {
  running ??= sync()
    .catch((error) => console.error("[homoeopathy-register] sync failed", error))
    .finally(() => {
      running = null;
    });
  return running;
}

async function sync() {
  let bytes: Buffer;
  try {
    bytes = await readFile(DATA_FILE);
  } catch {
    console.warn(`[homoeopathy-register] ${DATA_FILE} not found; skipping`);
    return;
  }
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 16);

  await connectToDatabase();
  const db = mongoose.connection.db;
  if (!db) throw new Error("No database connection");
  const meta = db.collection<MetaDoc>("app_meta");
  const target = db.collection(COLLECTION);

  const current = await meta.findOne({ _id: META_ID });
  if (current?.version === version && (await target.estimatedDocumentCount()) > 0) return;

  // Take the lock (or find someone else already holds it).
  const now = new Date();
  try {
    const taken = await meta.findOneAndUpdate(
      { _id: LOCK_ID, $or: [{ until: { $lt: now } }, { until: { $exists: false } }] },
      { $set: { until: new Date(now.getTime() + LOCK_MS) } },
      { upsert: true, returnDocument: "after" }
    );
    if (!taken) return;
  } catch (error) {
    // Duplicate key: the lock document exists and has not expired.
    if ((error as { code?: number }).code === 11000) return;
    throw error;
  }

  try {
    const rows = JSON.parse(gunzipSync(bytes).toString("utf8")) as Row[];
    console.log(`[homoeopathy-register] importing ${rows.length} practitioners (version ${version})`);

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
      { $set: { version, count: rows.length, importedAt: new Date() } },
      { upsert: true }
    );
    console.log(`[homoeopathy-register] imported ${rows.length} practitioners`);
  } finally {
    await meta.updateOne({ _id: LOCK_ID }, { $set: { until: new Date(0) } });
  }
}
