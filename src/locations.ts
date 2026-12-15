export type Municipality = [
  id: string,
  prefecture: string,
  city: string,
  kana: string,
  latitude: number,
  longitude: number,
  pointLabel: string | null,
];
export const LEGACY_PLACES = ["13206", "13104", "34208"];
export function loadPlaces(
  storage: Pick<Storage, "getItem">,
  places: ReadonlyMap<string, Municipality>,
): string[] {
  const exists = (id: unknown): id is string =>
    typeof id === "string" && places.has(id);
  try {
    const current = JSON.parse(storage.getItem("sorabiyori.v2") ?? "null");
    if (Array.isArray(current) && current.length === 2 && current.every(exists))
      return current;
  } catch {}
  try {
    const old = JSON.parse(storage.getItem("sorabiyori.v1") ?? "null");
    if (
      Array.isArray(old) &&
      old.length === 2 &&
      old.every((i) => Number.isInteger(i) && exists(LEGACY_PLACES[i]))
    )
      return old.map((i) => LEGACY_PLACES[i]);
  } catch {}
  return LEGACY_PLACES.slice(0, 2);
}
function normalizedLocation(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
    .replace(/\s/g, "");
}
export function findPlaces(items: Municipality[], query: string, limit = 20) {
  const tokens = query
    .normalize("NFKC")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(normalizedLocation);
  if (!tokens.length) return { rows: [], total: 0 };
  const exact = [];
  const partial = [];
  for (const row of items) {
    const joined = normalizedLocation(`${row[1] + row[2]}　${row[3]}`);
    if (!tokens.every((token) => joined.includes(token))) continue;
    if (
      tokens.length === 1 &&
      [row[2], row[1] + row[2], row[3]].some(
        (s) => normalizedLocation(s) === tokens[0],
      )
    )
      exact.push(row);
    else partial.push(row);
  }
  return {
    rows: [...exact, ...partial].slice(0, limit),
    total: exact.length + partial.length,
  };
}
