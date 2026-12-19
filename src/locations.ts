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

const PLACES_KEY = "weather-forecast.v2";
export const LEGACY_KEYS = {
  v2: "sorabiyori.v2",
  v1: "sorabiyori.v1",
} as const;
type PlaceStorage = Pick<Storage, "getItem" | "setItem">;

export function savePlaces(getStorage: () => PlaceStorage, ids: string[]) {
  try {
    getStorage().setItem(PLACES_KEY, JSON.stringify(ids));
    return true;
  } catch {
    return false;
  }
}

function parsePair(raw: string | null): unknown[] | undefined {
  if (!raw) return;
  try {
    const pair = JSON.parse(raw);
    if (Array.isArray(pair) && pair.length === 2) return pair;
  } catch {}
}

export function loadPlaces(
  getStorage: () => PlaceStorage,
  places: ReadonlyMap<string, Municipality>,
): string[] {
  const exists = (id: unknown): id is string =>
    typeof id === "string" && places.has(id);
  try {
    const storage = getStorage();
    const readCodes = (key: string) => {
      const pair = parsePair(storage.getItem(key));
      return pair?.every(exists) ? pair : undefined;
    };
    const current = readCodes(PLACES_KEY);
    if (current) return current;

    let migrated = readCodes(LEGACY_KEYS.v2);
    if (!migrated) {
      const indices = parsePair(storage.getItem(LEGACY_KEYS.v1));
      const ids = indices?.map((i) =>
        typeof i === "number" && Number.isInteger(i)
          ? LEGACY_PLACES[i]
          : undefined,
      );
      if (ids?.every(exists)) migrated = ids;
    }
    if (migrated) {
      savePlaces(getStorage, migrated);
      return migrated;
    }
  } catch {
    // A blocked read must not trigger a write over an unknown value.
  }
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
