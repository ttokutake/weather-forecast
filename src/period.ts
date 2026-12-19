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

export function period(codes: (number | null)[]) {
  const known = codes.map(condition).filter((x) => x !== null);
  const partial = known.length > 0 && known.length < codes.length;
  const phenomena = (["雨", "雪", "雷雨"] as const).filter((x) =>
    known.includes(x),
  );
  const dry = known.filter((x) => x === "晴れ" || x === "曇り" || x === "霧");
  let base = common(dry);
  let label = base ?? "欠測";
  if (phenomena.length) {
    const wet = phenomena.join("・");
    if (!base) label = wet;
    else if (dry.length >= known.length / 2) label = base + "時々" + wet;
    else label = wet + "時々" + base;
  } else if (!partial && known.length) {
    const first = common(known.slice(0, 3));
    base = common(known.slice(3));
    label = first === base ? base : first + "→" + base;
  }
  return { base, phenomena, label, partial };
}
