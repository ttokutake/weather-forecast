function condition(code: number | null) {
  switch (code) {
    case 0:
    case 1:
      return "晴れ";
    case 2:
    case 3:
      return "曇り";
    case 45:
    case 48:
      return "霧";
    case 51:
    case 53:
    case 55:
    case 56:
    case 57:
    case 61:
    case 63:
    case 65:
    case 66:
    case 67:
    case 80:
    case 81:
    case 82:
      return "雨";
    case 71:
    case 73:
    case 75:
    case 77:
    case 85:
    case 86:
      return "雪";
    case 95:
    case 96:
    case 97:
    case 99:
      return "雷雨";
    default:
      return null;
  }
}

function common(items: string[]) {
  return [...items].sort(
    (a, b) =>
      items.filter((x) => x === b).length - items.filter((x) => x === a).length,
  )[0];
}

// Seven timestamps bound six hours. Sky conditions are instantaneous,
// precipitation codes describe the hour ending at each timestamp.
export function period(codes: (number | null)[]) {
  const samples = codes.map(condition);
  const sky = samples
    .slice(0, 6)
    .map((x) => (x === "晴れ" || x === "曇り" || x === "霧" ? x : null));
  const wet = samples
    .slice(1, 7)
    .filter((x) => x === "雨" || x === "雪" || x === "雷雨");
  const phenomena = (["雨", "雪", "雷雨"] as const).filter((x) =>
    wet.includes(x),
  );
  const dry = sky.filter((x) => x !== null);
  const missing = samples.includes(null) || samples.length < 7;
  const partial = missing && (dry.length > 0 || wet.length > 0);
  let pair: { first: string; second: string; later: boolean } | undefined;
  const base = common(wet.length === 6 ? [] : dry);
  let label = base ?? "欠測";
  if (phenomena.length) {
    const kinds = phenomena.join("・");
    if (!base) label = kinds;
    else if (wet.length <= dry.length) label = base + "時々" + kinds;
    else label = kinds + "時々" + base;
  } else if (!partial && dry.length) {
    const first = dry[0];
    const last = dry[dry.length - 1];
    const other = common(dry.filter((x) => x !== base));
    if (other) {
      const later =
        first !== last &&
        dry[1] === first &&
        dry[dry.length - 2] === last &&
        dry.lastIndexOf(first) < dry.indexOf(last);
      pair = later
        ? { first, second: last, later }
        : { first: base, second: other, later };
      label = pair.first + (later ? "→" : "時々") + pair.second;
    }
  }
  return { base, phenomena, label, partial, pair };
}
