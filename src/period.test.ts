import { expect, test } from "vitest";
import { period } from "./period";

test("keeps even one wet hour at every position", () => {
  for (const [code, kind] of [
    [51, "雨"],
    [82, "雨"],
    [71, "雪"],
    [86, "雪"],
    [95, "雷雨"],
    [99, "雷雨"],
  ] as const) {
    for (let i = 0; i < 6; i++) {
      const codes = Array(6).fill(3);
      codes[i] = code;
      expect(period(codes)).toEqual({
        base: "曇り",
        label: `曇り時々${kind}`,
        phenomena: [kind],
        partial: false,
      });
    }
  }
});
test("summarizes distinct phenomena and preserves dry transitions", () => {
  expect(period([0, 1, 1, 0, 71, 0]).label).toBe("晴れ時々雪");
  expect(period([61, 71, 95, 61, 71, 95]).label).toBe("雨・雪・雷雨");
  expect(period([61, 61, 61, 61, 61, 3]).label).toBe("雨時々曇り");
  expect(period([95, 95, 95, 96, 99, 95]).label).toBe("雷雨");
  expect(period([0, 1, 3, 3, 3, 1]).label).toBe("晴れ→曇り");
  expect(period([45, 48, 45, 45, 45, 45]).label).toBe("霧");
});
test("missing or unknown codes never contribute a condition", () => {
  expect(period([null, null, null, null, null, 61])).toMatchObject({
    label: "雨",
    partial: true,
  });
  expect(period([null, null, null, null, null, 0])).toMatchObject({
    label: "晴れ",
    partial: true,
  });
  expect(period([null, null, null, -1, 100, null])).toMatchObject({
    label: "欠測",
    partial: false,
    phenomena: [],
  });
});
