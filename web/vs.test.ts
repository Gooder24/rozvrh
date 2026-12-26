import { expect, test } from "bun:test";
import { dielVs, riadokVs } from "../site/src/texty";
import type { VsKratko, VsSkola, VsZber } from "./typy";
import { riadkySkoly, rozvinZber } from "./vs";

const k = (id: string, program: string, stupen: string, fakulta = "Fakulta A", jazyk?: string): VsKratko => ({ id, skola: "Š", skratkaSkoly: "Š", fakulta, program, stupen, forma: "denná", roky: 3, pocetPredmetov: 9, cesta: `/vysoke-skoly/${id}/`, ...(jazyk ? { jazyk } : {}) });
test("program s predmetmi sa pripojí k programu z registra podľa stupňa a mena, špecializácia tiež", () => {
  const p = (nazov: string, stupen: number, jazyk = "slovenský", fakulta = "Fakulta A") => ({ nazov, stupen, jazyk, fakulta, formy: ["denná"], roky: 3 });
  const s: VsSkola = { id: "s", stat: "SK", nazov: "Š", programy: [p("informatika", 1), p("informatika", 1, "anglický"), p("informatika", 2), p("fyzika", 3)] };
  const r = riadkySkoly(s, [k("a", "Informatika", "Bc. (1. stupeň)"), k("b", "Informatika: Siete", "Bc. (1. stupeň)"), k("c", "Chémia", "Bc. (1. stupeň)")]);
  expect(r.map((x) => [x.nazov, x.stupen, x.jazyk, x.programy.map((y) => y.id)])).toEqual([["informatika", 1, "slovenský, anglický", ["a", "b"]], ["informatika", 2, "slovenský", []], ["fyzika", 3, "slovenský", []], ["Chémia", 1, "", ["c"]]]);
});
test("zber sa rozvinie na celé predmety a české zakončenie sa preloží", () => {
  const z: VsZber = { id: "s", skola: "Š", skratka: "Š", zdroj: "https://x", stiahnute: "2026-12-26", predmety: { X: { nazov: "Predmet", ukoncenie: "zápočet a zkouška", kredity: 5 } },
    programy: [{ id: "s-p-bc", fakulta: "F", program: "P: P", stupen: 1, forma: "prezenční", roky: 3, akademickyRok: "2026/2027", plan: "https://x/p", predmety: [["X", "A", 1, "L"], ["CHYBA", "C", 0, "Z"]] }] };
  const [p] = rozvinZber(z, { X: [{ meno: "Ing. A B", uloha: "garant" }] });
  expect(p).toMatchObject({ program: "P", forma: "denná", stupen: "Bc. (1. stupeň)", predmety: [{ kod: "X", typ: "povinný", rocnik: 1, semester: "letný", ukoncenie: "zápočet a skúška", hodiny: null, ucia: [{ meno: "Ing. A B", uloha: "garant" }] }] });
});
test("riadok programu sa v diele nájde presne podľa id", () => {
  const diel = ['{"id":"a-bc-2","x":1}', '{"id":"a-bc","x":2}', '{"id":"b","x":3}'].join("\n");
  expect(["a-bc-2", "a-bc", "b", "c"].map((id) => JSON.parse(riadokVs(diel, id) ?? "null")?.x ?? null)).toEqual([1, 2, 3, null]);
  expect(dielVs("uk-fmfi-informatika-bc")).toMatch(/^[0-3][0-9a-f]{2}$/);
});
