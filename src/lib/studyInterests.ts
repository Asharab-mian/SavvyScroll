/**
 * The fixed set of study interests a learner can pick on sign-up and in
 * profile settings. Stored as a `text[]` in `profiles.study_interests`.
 */
export const STUDY_INTERESTS = [
  "Math",
  "Science",
  "Books",
  "Programming",
  "History",
  "Languages",
  "Arts",
  "Business",
  "Technology",
  "Philosophy",
] as const;

/** Picks only the values that belong to the canonical interest list. */
export function sanitizeInterests(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const allowed = new Set<string>(STUDY_INTERESTS);
  const picked: string[] = [];
  for (const value of values) {
    if (typeof value === "string" && allowed.has(value) && !picked.includes(value)) {
      picked.push(value);
    }
  }
  return picked;
}
