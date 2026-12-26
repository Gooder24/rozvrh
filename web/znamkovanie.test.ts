import { expect, test } from "bun:test";
import { naCo } from "./ui/render";
import type { Skola } from "./typy";
import { doplnOdhady, odhadStupnice } from "./znamkovanie";

const zn = (od: number[], x: object = {}) => ({ znamkovanie: { stupnice: [{ jednotka: "%", max: 100, riadky: od.map((o, i) => ({ znamka: i + 1, od: o, do: 100 })), ...x }], slovne: null } }) as unknown as Skola;
const skola = (id: string, x: object = {}) => ({ id, nazov: "Základná škola", druh: "Základná škola", typ: "základná", stupen: "ZŠ", znamkovanie: null, ...x }) as unknown as Skola;
const zname = [...Array(20).fill([90, 75, 50, 25, 0]), ...Array(10).fill([90, 75, 50, 30, 0]), [90, 75, 50, 10, 0], ...Array(9).fill([85, 70, 50, 30, 0])].map((o) => zn(o));

test("odhad je najčastejšia stupnica, hranica 4 a 5 je rozmedzie bez ojedinelých škôl", () => {
  expect(odhadStupnice(zname)).toEqual({ hranice: [90, 75, 50], patkaPod: [25, 30], ma: 31, zo: 40 });
  expect(odhadStupnice(zname.slice(0, 20))).toBeNull(); // z pár škôl sa neodhaduje
  expect(odhadStupnice([...zname, zn([20, 15, 10, 5, 0], { jednotka: "body", max: 20 })])!.zo).toBe(40);
});

test("odhad nedostane škola s vlastným údajom, aj starým, ani špeciálna", () => {
  const s = [...zname.map((z, i) => skola(`z${i}`, z)), skola("bez"), skola("stara"), skola("slovne"), skola("spec", { nazov: "Špeciálna základná škola" }), skola("konz", { druh: "Hud. a dram. konzervatórium" })];
  doplnOdhady(s, { stara: { skusane: "", stav: "stupnica", rok: 2015, stupnice: zname[0]!.znamkovanie!.stupnice }, slovne: { skusane: "", stav: "slovne", slovne: "Hodnotíme slovne." } });
  expect(s.filter((x) => x.znamkovanieOdhad).map((x) => x.id)).toEqual(["bez"]);
});

test("pri stupnici stojí, na čo je, aj keď to dokument nehovorí", () => {
  const s = zn([90, 75, 50, 30, 0]).znamkovanie!.stupnice[0]!;
  expect(naCo(s)).toBe("Dokument nepíše, pre ktoré predmety");
  expect(naCo({ ...s, vsetky: true })).toBe("Pre: všetky predmety");
  expect(naCo({ ...s, cast: "1. cyklus", pre: ["matematika", "prvouka"] })).toBe("Pre: 1. cyklus – matematika, prvouka");
  expect(naCo({ ...s, pre: ["fyzika"], ajInde: true })).toBe("Pre: fyzika. Dokument ju má aj bez predmetu.");
});
