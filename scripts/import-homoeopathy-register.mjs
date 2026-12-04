/**
 * Load the Maharashtra Council of Homoeopathy practitioner list (BHMS) into
 * MongoDB, for the registration-number lookup on the app's Add Doctor form.
 *
 *   MONGODB_URI=... npm run import:homoeopathy
 *
 * Reads scripts/data/mch-homoeopathy-register.json.gz (extracted from the
 * council's PDF list) and replaces the whole `homoeopathy_register`
 * collection, so running it again with a newer list is safe.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error("Set MONGODB_URI first (the same value the web app uses).");
  process.exit(1);
}

const file = fileURLToPath(new URL("./data/mch-homoeopathy-register.json.gz", import.meta.url));
const bytes = readFileSync(file);
// Same version stamp as src/lib/homoeopathy-register-sync.ts, so the server
// does not import this list again on its next start.
const version = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
const rows = JSON.parse(gunzipSync(bytes).toString("utf8"));
console.log(`Read ${rows.length} practitioners from the list.`);

await mongoose.connect(MONGODB_URI);
const collection = mongoose.connection.db.collection("homoeopathy_register");

// Load into a fresh collection first, then swap it in, so the lookup keeps
// working on the old data until the new list is complete.
const staging = mongoose.connection.db.collection("homoeopathy_register_import");
await staging.drop().catch(() => {});
const BATCH = 5000;
for (let i = 0; i < rows.length; i += BATCH) {
  await staging.insertMany(
    rows.slice(i, i + BATCH).map((r) => ({
      registrationNumber: String(r.r),
      name: r.n,
      validUntil: r.v || undefined,
      address: r.a || undefined,
    })),
    { ordered: false }
  );
  process.stdout.write(`\rImported ${Math.min(i + BATCH, rows.length)} / ${rows.length}`);
}
console.log();
await staging.createIndex({ registrationNumber: 1 });
await staging.rename(collection.collectionName, { dropTarget: true });
await mongoose.connection.db
  .collection("app_meta")
  .updateOne(
    { _id: "homoeopathy_register" },
    { $set: { version, count: rows.length, importedAt: new Date() } },
    { upsert: true }
  );

console.log(`Done: ${await collection.countDocuments()} practitioners in homoeopathy_register.`);
await mongoose.disconnect();
