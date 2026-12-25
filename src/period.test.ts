import { expect, test } from "vitest";
import { period } from "./period";

test("keeps even one wet hour at every position", () => {
  for (const [code, kind] of [
    [51, "雨"],
    [82, "雨"],
    [71, "雪"],
    [86, "雪"],
    [95, "雷雨"],
    [97, "雷雨"],
    [99, "雷雨"],
  ] as const) {
    for (let i = 0; i < 6; i++) {
      const codes = Array(7).fill(3);
      codes[i + 1] = code;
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
  expect(period([0, 1, 1, 0, 71, 0, 0]).label).toBe("晴れ時々雪");
  expect(period([61, 71, 95, 61, 71, 95, 61]).label).toBe("雨・雪・雷雨");
  expect(period([3, 61, 61, 61, 61, 61, 3]).label).toBe("雨時々曇り");
  expect(period([95, 95, 95, 96, 99, 95, 95]).label).toBe("雷雨");
  expect(period([0, 1, 3, 3, 3, 3, 45]).label).toBe("晴れ→曇り");
  expect(period([45, 48, 45, 45, 45, 45, 0]).label).toBe("霧");
});
test("missing or unknown codes never contribute a condition", () => {
  expect(period([null, null, null, null, null, null, 61])).toMatchObject({
    label: "雨",
    partial: true,
  });
  expect(period([null, null, null, null, null, 0, null])).toMatchObject({
    label: "晴れ",
    partial: true,
  });
  expect(period([null, null, null, null, -1, 100, null])).toMatchObject({
    label: "欠測",
    partial: false,
    phenomena: [],
  });
});

test("uses only the ending boundary for precipitation and flags missing boundaries", () => {
  expect(period([61, 3, 3, 3, 3, 3, 45])).toMatchObject({
    label: "曇り",
    partial: false,
  });
  expect(period([45, 45, 3, 0, 0, 0, 3]).label).toBe("霧→晴れ");
  expect(period([3, 3, 3, 3, 3, 3, null])).toMatchObject({
    label: "曇り",
    partial: true,
  });
  expect(period([null, 3, 3, 3, 3, 3, 95])).toMatchObject({
    label: "曇り時々雷雨",
    partial: true,
  });
  expect(period([3, 61, 61, 61, 61, 61, 61]).label).toBe("雨");
});

test("brief or alternating skies do not imply a lasting change", () => {
  expect(period([0, 1, 3, 3, 3, 1, 45]).label).toBe("晴れ時々曇り");
  expect(period([3, 3, 3, 3, 3, 0, 0]).label).toBe("曇り時々晴れ");
  expect(period([3, 3, null, 0, 0, 0, 0]).pair).toBeUndefined();
});
