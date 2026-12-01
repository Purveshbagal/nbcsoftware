import CounterModel from "@/models/Counter";

/** Formats a visit sequence number as V0001, V0002 … (more digits after V9999). */
export function formatVisitCode(seq: number) {
  return `V${String(seq).padStart(4, "0")}`;
}

/**
 * Reserves `count` consecutive visit IDs in one atomic step, so visits created
 * together (e.g. doctors planned at punch-in) never share a number.
 * `scripts/renumber-visits.mjs` numbers older visits and sets this counter.
 */
export async function nextVisitCodes(count = 1) {
  if (count < 1) return [];
  const counter = await CounterModel.findByIdAndUpdate(
    "visitCode",
    { $inc: { seq: count } },
    { new: true, upsert: true }
  ).lean<{ seq: number }>();
  const last = counter!.seq;
  return Array.from({ length: count }, (_, i) => formatVisitCode(last - count + 1 + i));
}

export async function nextVisitCode() {
  return (await nextVisitCodes(1))[0];
}
