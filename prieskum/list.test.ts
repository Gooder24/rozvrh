import { expect, test } from "bun:test";
import { hodnotenie, jeMeno, listUk, odsek, osoby, stupnicaVs, vahy } from "./list";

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

const UK = `Akademický rok: 2025/2026
Kód predmetu:                    Názov predmetu:
FMFI.KX/1-XXX-115/00             Skúšobný predmet s dlhým
názvom (1)
Druh, rozsah a metóda vzdelávacích činností:
 Forma výučby: prednáška / seminár
 Týždenný: 2 / 1 Za obdobie štúdia: 26 / 13
Počet kreditov: 5
Odporúčaný semester/trimester štúdia: 3., 5.
Podmienky na absolvovanie predmetu:
Priebežné hodnotenie: domáce úlohy
Skúška: písomná
Orientačná stupnica hodnotenia: A 90%, B 80%, C 70%, D 60%, E 50%
Váha priebežného / záverečného hodnotenia: 40/60
Výsledky vzdelávania:
x
Vyučujúci: doc. RNDr. Skúšobný Príklad, PhD., Mgr. Vzorka
Vymyslená, PhD., Mgr. Iná Osoba
Dátum poslednej zmeny: 22.05.2023
Schválil: prof. Niekto Ďalší, CSc.
`;
test("list Univerzity Komenského: mená s titulmi za čiarkou, dolné hranice, váhy", () => {
  const l = listUk(UK)!;
  expect(l).toMatchObject({ kod: "1-XXX-115/00", nazov: "Skúšobný predmet s dlhým názvom (1)", rok: "2025/2026", kredity: 5, semestre: [3, 5], hodiny: { P: 2, C: 0, L: 0, S: 1 }, zmenene: "2023-05-22" });
  expect(l.ucia.map((x) => x.meno)).toEqual(["doc. RNDr. Skúšobný Príklad, PhD.", "Mgr. Vzorka Vymyslená, PhD.", "Mgr. Iná Osoba"]);
  expect(l.vahy?.map((x) => x.percent)).toEqual([40, 60]);
  // Fx list neuvádza, preto v stupnici nie je.
  expect(l.stupnica?.map((x) => `${x.znamka} ${x.rozsah}`)).toEqual(["A od 90 %", "B od 80 %", "C od 70 %", "D od 60 %", "E od 50 %"]);
  expect(l.podmienky).toBe("Priebežné hodnotenie: domáce úlohy\nSkúška: písomná");
  expect(listUk(UK.replace("prednáška / seminár", "prednáška / kurz"))!.hodiny).toBeNull();
});
