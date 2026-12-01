/**
 * One-time: gives every visit a short sequential ID (V0001, V0002 …), oldest
 * first, and sets the counter so new visits continue from the last number.
 * Safe to re-run: the order (createdAt, then _id) is stable, so each visit
 * keeps the same number.
 *
 *   npm run renumber:visits             # shows what would change
 *   npm run renumber:visits -- --apply  # writes the changes
 */
import mongoose from "mongoose";
import { config } from "dotenv";

config({ path: ".env", quiet: true });

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("Missing MONGODB_URI in .env");
  process.exit(1);
}
const apply = process.argv.includes("--apply");

await mongoose.connect(uri);
const db = mongoose.connection.db;
const visits = db.collection("visits");

const all = await visits.find({}, { projection: { visitCode: 1 } }).sort({ createdAt: 1, _id: 1 }).toArray();
const code = (n) => `V${String(n).padStart(4, "0")}`;
const ops = all
  .map((v, i) => ({ v, next: code(i + 1) }))
  .filter(({ v, next }) => v.visitCode !== next)
  .map(({ v, next }) => ({ updateOne: { filter: { _id: v._id }, update: { $set: { visitCode: next } } } }));

console.log(`${all.length} visits on ${mongoose.connection.host}/${mongoose.connection.name}; ${ops.length} need a new ID.`);
for (const op of ops.slice(0, 5)) {
  const before = all.find((v) => v._id.equals(op.updateOne.filter._id)).visitCode;
  console.log(`  ${before ?? "(none)"} -> ${op.updateOne.update.$set.visitCode}`);
}
if (ops.length > 5) console.log(`  … and ${ops.length - 5} more`);

if (!apply) {
  console.log("Dry run. Re-run with --apply to save.");
} else {
  if (ops.length) await visits.bulkWrite(ops);
  await db.collection("counters").updateOne({ _id: "visitCode" }, { $set: { seq: all.length } }, { upsert: true });
  console.log(`Done. Next new visit will be ${code(all.length + 1)}.`);
}
await mongoose.disconnect();
