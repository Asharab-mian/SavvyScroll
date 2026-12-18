/**
 * Repairs common UTF-8 -> CP437 / Windows-1252 mojibake sequences that can end
 * up in seeded or copied post content (for example "James ClearΓÇÖs").
 *
 * The repair is intentionally conservative: it only touches well-known
 * sequences and normalises curly apostrophes to straight ones for display.
 */

const MOJIBAKE_REPLACEMENTS: Array<[from: string, to: string]> = [
  // CP437 mis-decoding (e.g. ΓÇÖ = ’)
  ["\u0393\u00c7\u00d6", "'"],
  ["\u0393\u00c7\u00bf", "'"],
  ["\u0393\u00c7\u00a3", '"'],
  ["\u0393\u00c7\u00a5", '"'],
  ["\u0393\u00c7\u00b4", "\u2013"],
  ["\u0393\u00c7\u00f6", "\u2014"],
  ["\u0393\u00c7\u00a6", "\u2026"],
  ["\u0393\u00c7\u00f3", "\u2022"],
  ["\u0393\u00c7\u00aa", "\u2026"],
  // Windows-1252 mis-decoding (e.g. â€™ = ’)
  ["\u00e2\u20ac\u2122", "'"],
  ["\u00e2\u20ac\u02dc", "'"],
  ["\u00e2\u20ac\u0153", '"'],
  ["\u00e2\u20ac\u009d", '"'],
  ["\u00e2\u20ac\u201c", "\u2013"],
  ["\u00e2\u20ac\u201d", "\u2014"],
  ["\u00e2\u20ac\u00a6", "\u2026"],
  ["\u00e2\u20ac\u00a2", "\u2022"],
  ["\u00c3\u00a9", "\u00e9"],
  ["\u00c3\u00a8", "\u00e8"],
  ["\u00c3\u00aa", "\u00ea"],
  ["\u00c3\u00a0", "\u00e0"],
  ["\u00c3\u00a2", "\u00e2"],
  ["\u00c3\u00b4", "\u00f4"],
  ["\u00c3\u00a7", "\u00e7"],
  ["\u00c3\u00bc", "\u00fc"],
  ["\u00c3\u00b6", "\u00f6"],
  ["\u00c3\u00a4", "\u00e4"],
  ["\u00c3\u00b1", "\u00f1"],
];

export function repairText(value: string): string {
  if (!value) return value;

  let result = value;
  for (const [from, to] of MOJIBAKE_REPLACEMENTS) {
    if (result.includes(from)) {
      result = result.split(from).join(to);
    }
  }

  // Leftover non-breaking-space mojibake and stray Â markers.
  result = result.replace(/\u00c2\u00a0/g, " ").replace(/\u00c2/g, "");

  // Display apostrophes consistently as straight quotes.
  result = result.replace(/[\u2018\u2019]/g, "'");

  return result;
}

export function repairNullableText(value: string | null | undefined): string | null {
  return typeof value === "string" ? repairText(value) : (value ?? null);
}

export function repairStringList(values: string[] | null | undefined): string[] {
  if (!values) return [];
  return values.map((value) => repairText(value));
}
