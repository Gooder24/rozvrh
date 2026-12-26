import { expect, test } from "bun:test";
import { jeSviatok, volnyDen } from "./volno";

test("sviatky vrátane pohyblivej Veľkej noci a zrušených dní pokoja", () => {
  for (const d of ["2026-12-26", "2027-01-06", "2027-03-26", "2027-03-29", "2027-05-08"]) expect(jeSviatok(d), d).toBe(true);
  for (const d of ["2026-11-17", "2026-10-28", "2026-05-08", "2026-09-15", "2027-03-28", "2027-01-08"]) expect(jeSviatok(d), d).toBe(false);
});

test("jarné prázdniny sú v každom kraji iný týždeň, škola môže pridať vlastné voľno", () => {
  expect(volnyDen("2027-02-16", "Trenčiansky")).toBe("jarné prázdniny");
  expect(volnyDen("2027-02-16", "Nitriansky")).toBeNull();
  expect(volnyDen("2027-03-02", "Nitriansky")).toBe("jarné prázdniny");
  expect(volnyDen("2027-01-07", "Košický")).toBe("vianočné prázdniny");
  expect(volnyDen("2027-01-08", "Košický")).toBeNull();
  expect(volnyDen("2027-01-08", "Košický", [{ od: "2027-01-08", do: "2027-01-08", nazov: "riaditeľské voľno" }])).toBe("riaditeľské voľno");
});
