import { expect, test } from "bun:test";
import type { Zaznam } from "./znamkovanie";
import { znamkovanieSkoly } from "../web/znamkovanie";
import { naCo } from "../web/ui/render";
import { adresaDokumentu, type Miesto, spojMiesta } from "./precitane";

const stupnica = { jednotka: "%" as const, max: 100, riadky: [90, 75, 50, 30, 0].map((od, i) => ({ znamka: i + 1, od, do: i ? [90, 75, 50, 30][i - 1]! - 1 : 100 })) };
const m = (predmety: string, cast = "", druh = "", priznak = ""): Miesto => ({ stupnica, predmety: predmety ? predmety.split(", ") : [], cast, druh, priznak });

test("miesta jednej stupnice sa spoja do jednej vety", () => {
  expect(spojMiesta([m("fyzika"), m("chémia"), m("fyzika", "2. stupeň")])).toEqual({ pre: ["fyzika", "chémia"] });
  expect(spojMiesta([m("fyzika", "2. stupeň"), m("chémia", "2. stupeň")])).toEqual({ cast: "2. stupeň", pre: ["fyzika", "chémia"] });
  expect(spojMiesta([m("fyzika", "2. stupeň"), m("prvouka", "1. stupeň")])).toEqual({ pre: ["fyzika (2. stupeň)", "prvouka (1. stupeň)"] });
  expect(spojMiesta([m("fyzika"), m("")])).toEqual({ pre: ["fyzika"], ajInde: true });
  expect(spojMiesta([m("slovenský jazyk", "", "diktáty")])).toEqual({ pre: ["slovenský jazyk (diktáty)"] });
  expect(spojMiesta([m("")])).toEqual({});
});

test("všetky predmety: celé, pre stupeň, s výnimkami", () => {
  expect(spojMiesta([m("VSETKY"), m("fyzika"), m("")])).toEqual({ vsetky: true });
  expect(spojMiesta([m("VSETKY", "1. stupeň"), m("VSETKY", "2. stupeň")])).toEqual({ vsetky: true });
  expect(spojMiesta([m("VSETKY", "1. stupeň"), m("prvouka", "1. stupeň")])).toEqual({ cast: "1. stupeň", vsetky: true });
  expect(spojMiesta([m("VSETKY", "1. stupeň"), m("fyzika", "2. stupeň")])).toEqual({ pre: ["všetky predmety (1. stupeň)", "fyzika (2. stupeň)"] });
  expect(spojMiesta([m("VSETKY", "1. stupeň"), m("prvouka", "2. ročník")])).toEqual({ cast: "1. stupeň", vsetky: true });
  expect(spojMiesta([m("matematika", "3. ročník"), m("matematika", "4. ročník")])).toEqual({ cast: "3. – 4. ročník", pre: ["matematika"] });
  expect(spojMiesta([m("matematika", "1. cyklus"), m("matematika", "4. ročník")])).toEqual({ cast: "1. stupeň", pre: ["matematika"] });
  expect(spojMiesta([m("matematika", "1. – 4. ročník"), m("matematika", "2. stupeň")])).toEqual({ pre: ["matematika"] });
  expect(spojMiesta([m("ekonomika", "študijné odbory"), m("ekonomika", "2. ročník")])).toEqual({ cast: "2. ročník, študijné odbory", pre: ["ekonomika"] });
  expect(spojMiesta([m("VSETKY", "", "", "vynimky")])).toEqual({ pre: ["všetky predmety okrem výnimiek"] });
});

test("znevýhodnení žiaci, skúšky a cudzie tabuľky", () => {
  expect(spojMiesta([m("matematika", "", "", "svvp")])).toEqual({ cast: "žiaci so znevýhodnením", pre: ["matematika"] });
  expect(spojMiesta([m("VSETKY", "", "", "svvp")])).toEqual({ cast: "žiaci so znevýhodnením", vsetky: true });
  expect(spojMiesta([m("matematika", "", "", "svvp"), m("matematika")])).toEqual({ pre: ["matematika"] });
  expect(spojMiesta([m("", "", "", "skuska"), m("", "", "", "nie")])).toBeNull();
});

test("prečítané platí len pre ten istý dokument", () => {
  const url = "https://priklad.sk/poriadok.pdf?z%3Aabc", z: Zaznam = { skusane: "2026-12-01", stav: "stupnica", rok: 2026, od: null, stupnice: [stupnica], slovne: null, dokument: "Poriadok", url };
  const p = (dokument: string, znacka: object | null) => znamkovanieSkoly(z, 2026, (u) => u, { dokument, stupnice: { "%|100|90,75,50,30,0": znacka } });
  expect(adresaDokumentu(url)).toBe("https://priklad.sk/poriadok.pdf");
  expect(p(adresaDokumentu(url), { cast: "1. stupeň", pre: ["fyzika"] })).toMatchObject({ precitane: true, stupnice: [{ cast: "1. stupeň", pre: ["fyzika"] }] });
  expect(p("https://priklad.sk/iny.pdf", { pre: ["fyzika"] })!.precitane).toBeUndefined();
  expect(p(adresaDokumentu(url), null)).toBeNull();
  expect(naCo({ ...stupnica, cast: "žiaci so znevýhodnením", pre: ["matematika (2. stupeň)"] })).toBe("Pre: žiaci so znevýhodnením – 2. stupeň: matematika");
});
