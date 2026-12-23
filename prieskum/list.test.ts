import { expect, test } from "bun:test";
import { hodnotenie, jeMeno, odsek, osoby, stupnicaVs, vahy } from "./list";

test("mená len s úlohou, doslovne a bez opakovania", () => {
  expect(osoby(["Prednášky: doc. Ing. Skúšobný Príklad, PhD.", "Prednášky:  doc. Ing. Skúšobný  Príklad, PhD.", "Cvičenia: Vyučujúci neurčený",
    "Garant predmetu: prof. Mgr. Vzorka Vymyslená, CSc.", "Kontakt: Skúšobný Príklad", "Cvičenia: Zamestnanci katedry"])).toEqual([
    { meno: "prof. Mgr. Vzorka Vymyslená, CSc.", uloha: "garant predmetu" }, { meno: "doc. Ing. Skúšobný Príklad, PhD.", uloha: "prednášky" }]);
  expect(jeMeno("test za 40 bodov")).toBe(false);
  expect(jeMeno("Skúška")).toBe(false);
});

test("stupnica platí, len keď má všetkých šesť známok", () => {
  const cela = "A: 93 – 100 bodov\nB: 85 – 92 bodov\nC: 77 – 84 bodov\nD: 69 – 76 bodov\nE: 61 – 68 bodov\nFX: menej ako 61 bodov";
  expect(stupnicaVs(cela)?.map((x) => x.znamka).join("")).toBe("ABCDEFX");
  expect(stupnicaVs(cela.split("\n").slice(1).join("\n"))).toBeNull();
});

test("váhy sa berú, len keď spolu dajú 100", () => {
  expect(vahy("test          40\nskúška        60 %")).toEqual([{ co: "test", percent: 40 }, { co: "skúška", percent: 60 }]);
  expect(vahy("test          40\nskúška        50")).toBeNull();
});

test("podmienky sa rozdelia na semester a záver, prázdne ostane prázdne", () => {
  const h = hodnotenie("Podmienky na absolvovanie predmetu:\nPriebežné hodnotenie:\nDva testy počas\nsemestra.\n\nZáverečné hodnotenie:\nÚstna skúška z celého učiva.\nVýsledky vzdelávania:\nx");
  expect(h.priebezne).toBe("Dva testy počas semestra.");
  expect(h.zaverecne).toBe("Ústna skúška z celého učiva.");
  expect(h.stupnica).toBeUndefined();
  expect(odsek("-\n-")).toBeNull();
});
