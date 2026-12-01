/**
 * The specialities the field team picks most often. They are always offered,
 * even when missing from the database, and always listed first in this order —
 * on the web doctor form and in the mobile app alike.
 */
export const PRIORITY_SPECIALITIES = [
  "Pediatrician (MBBS)",
  "Pediatrician (Non MBBS)",
  "General Practitioner",
  "Dentist",
  "Ortho",
];

/** Priority specialities first (in their set order), then the rest A–Z, without duplicates. */
export function orderSpecialities(names: Iterable<string>): string[] {
  const priorityKeys = new Set(PRIORITY_SPECIALITIES.map((name) => name.toLowerCase()));
  const seen = new Set(priorityKeys);
  const rest: string[] = [];
  for (const raw of names) {
    const name = raw?.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    rest.push(name);
  }
  rest.sort((a, b) => a.localeCompare(b));
  return [...PRIORITY_SPECIALITIES, ...rest];
}
