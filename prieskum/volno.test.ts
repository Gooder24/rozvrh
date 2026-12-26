import { expect, test } from "bun:test";
import { volnoZTitulky, volnoZUdalosti } from "./volno";

const RV = (od: string, d = od) => ({ od, do: d, nazov: "riaditeľské voľno" });
const u = (date: string, name: string, x: object = {}) => ({ type: "event", date, starttime: "00:00", endtime: "24:00", name, main: true, ...x });

test("z kalendára rozvrhu sa berie len celodenné voľno celej školy", () => {
  expect(volnoZUdalosti([
    u("2027-01-08", "Vyučovacie voľno: Riaditeľské voľno"),
    u("2027-02-01", "Prázdniny: Polročné prázdniny"),
    u("2027-02-03", "Riaditeľské voľno", { main: false, classids: ["1"] }), // len jedna trieda
    u("2027-02-04", "Riaditeľské voľno", { starttime: "12:00" }), // len popoludnie
    u("2027-02-05", "Školský výlet"),
  ], 10)).toEqual([RV("2027-01-08"), { od: "2027-02-01", do: "2027-02-01", nazov: "prázdniny" }]);
  expect(volnoZUdalosti([u("2027-01-07", "Riaditeľské voľno", { main: false, classids: ["1", "2"] }), u("2027-01-08", "Riaditeľské voľno")], 2)).toEqual([RV("2027-01-07", "2027-01-08")]);
});

test("oznam na titulke: deň voľna, nie deň zverejnenia, návrat do školy ani voľno jednej triedy", () => {
  const z = (t: string) => volnoZTitulky(`<p>${t}</p>`, "2026-12-26");
  expect(z("Riaditeľ školy udeľuje dňa 8. januára 2027 žiakom riaditeľské voľno.")).toEqual([RV("2027-01-08")]);
  expect(z("Riaditeľské voľno 8. 1. Vyučovacie voľno")).toEqual([RV("2027-01-08")]);
  expect(z("11. 12. 2026 Oznámenie o udelení riaditeľského voľna")).toEqual([]);
  expect(z("Po riaditeľskom voľne sa vyučovanie začína v pondelok 11. 1. 2027.")).toEqual([]);
  expect(z("Riaditeľské voľno IV.D 8. 1. Vyučovacie voľno")).toEqual([]);
});
