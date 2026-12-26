import { expect, test } from "bun:test";
import { hladaj, hladajProgramy, kluc, klucTriedy, rozvrhTriedy, type Env } from "./logika";
import { vysledkyHladania } from "./hladat";
import { slovaDopytu } from "./texty";
import type { Skola } from "../../web/typy";

test("limit IPv6 platí na celú /64 aj pri skrátenom zápise", () => {
  expect(kluc("2001:db8::1")).toBe(kluc("2001:db8::65"));
  expect(kluc("2001:db8::1")).toBe(kluc("2001:0db8:0:0:ffff:1:2:3"));
  expect(kluc("2a02:ab8:1234:5678::9")).not.toBe(kluc("2a02:ab8:1234:5679::9"));
  expect(kluc("::1")).toBe("0:0:0:0::/64");
  expect(kluc("203.0.113.7")).toBe("203.0.113.7");
});

// Malý register s tými istými pascami ako skutočný: rovnomenné školy, mestské časti, skratky, skloňovanie.
const riadok = (id: string, nazov: string, ulica: string, miesto: string, edupage: string | null, okres = miesto) => ({ id, nazov, ulica, miesto, okres, kraj: "Žilinský", edupage, slug: `s-${id}`, mestoSlug: miesto.toLowerCase(), cesta: `/skola/s-${id}/`,
  stupen: nazov.startsWith("Základná") ? "ZŠ" : "SŠ", stav: "len_zvonenie", zaciatok: "08:00", koniec: "14:00" });
const SKOLY = [
  riadok("7", "Gymnázium", "Javorová 152/5", "Rajec", null, "Žilina"), riadok("1", "Gymnázium", "Veľká okružná 22", "Žilina", "gvoza"), riadok("2", "Gymnázium", "Varšavská 1677/1", "Žilina", "gvarza"), riadok("3", "Základná škola", "Karpatská 11", "Žilina", null),
  riadok("4", "Gymnázium", "Metodova 2", "Bratislava-Ružinov", "gmet", "Bratislava II"), riadok("5", "Obchodná akadémia", "Račianska 107", "Bratislava-Nové Mesto", "oarba", "Bratislava III"),
  riadok("6", "Stredná priemyselná škola elektrotechnická", "Komenského 44", "Košice-Sever", null, "Košice I"),
];
const PROGRAMY = ["ucitelstvo informatiky a biologie univerzita komenskeho uk bc bakalarske\t{\"id\":\"b\",\"program\":\"Učiteľstvo\",\"cesta\":\"/vysoke-skoly/b/\"}", "informatika univerzita komenskeho uk fmfi bc bakalarske\t{\"id\":\"a\",\"program\":\"Informatika\",\"cesta\":\"/vysoke-skoly/a/\"}"];
const env = { LIMIT: { limit: async () => ({ success: true }) }, ASSETS: { fetch: async (r: Request) => {
  const c = new URL(r.url).pathname;
  return c === "/data/skoly.json" ? Response.json({ vytvorene: "2026-12-26", skoly: SKOLY }) : c === "/data/vs/api-hladanie.txt" ? new Response(PROGRAMY.join("\n")) : new Response("", { status: 404 });
} } } as unknown as Env;
const najde = async (f: Parameters<typeof hladaj>[1]) => (await hladaj(env, f)).skoly.map((s) => s.id);

test("školu nájde ulica, skratka, mesto aj bez mestskej časti", async () => {
  expect(await najde({ q: "Gymnázium Varšavská Žilina" })).toEqual(["2"]);
  expect(await najde({ q: "Metodova", mesto: "Bratislava" })).toEqual(["4"]);
  expect(await najde({ q: "OA Račianska Bratislava" })).toEqual(["5"]);
  expect(await najde({ q: "SPŠE Košice" })).toEqual(["6"]);
  expect(await najde({ q: "gvoza" })).toEqual(["1"]);
  expect(await najde({ q: "gymnázium Žilina" })).toEqual(["1", "2", "7"]); // školy z okresu až za školami z mesta
  expect(await najde({ mesto: "Žilina" })).toEqual(["1", "2", "3"]);
});
test("skloňovanie a slová navyše: najbližšie školy s poznámkou, nezmysel nič", async () => {
  const r = await hladaj(env, { q: "zvonenie na gymnáziu na Veľkej okružnej v Žiline" });
  expect(r.skoly[0]!.id).toBe("1");
  expect(r.poznamka).toContain("najbližšie");
  expect((await hladaj(env, { q: "Karpatská", mesto: "Žiline" })).skoly[0]!.id).toBe("3");
  const nic = await hladaj(env, { q: "Hogwarts Bradavice" });
  expect([nic.pocet, nic.skoly.length]).toEqual([0, 0]);
  expect(nic.poznamka).toContain("Nenašlo sa nič");
  expect(slovaDopytu("škola")).toEqual(["skola"]);
});
test("program: bližší názov je prvý", async () => {
  expect((await hladajProgramy(env, "informatika UK bakalárske")).programy.map((p) => p.id)).toEqual(["a"]);
  expect((await hladajProgramy(env, "UK bc")).programy.map((p) => p.id)).toEqual(["a", "b"]);
});
test("trieda sa nájde rímskym aj arabským číslom a dvojhodina sa končí po druhej hodine", () => {
  expect(klucTriedy("IV.A")).toBe(klucTriedy("4. a"));
  expect(klucTriedy("I. A")).toBe(klucTriedy("1.A"));
  expect(klucTriedy("I.I")).not.toBe(klucTriedy("II"));
  const s = { id: "1", slug: "s", nazov: "", ulica: "", miesto: "", skontrolovane: "", rozvrh: { dni: ["Pondelok"], od: null }, zvonenie: { hodiny: [{ n: "1", od: "08:00", do: "08:45" }, { n: "2", od: "08:55", do: "09:40" }] },
    triedy: [{ nazov: "IV.A", bloky: [{ den: 0, hodina: "1", trvanie: 2, predmet: "CHE", skratka: "CHE", ucebna: null, skupina: null, tyzden: null }] }] } as unknown as Skola;
  expect(rozvrhTriedy(s, "4.A")!.bloky[0]).toMatchObject({ od: "08:00", do: "09:40" });
  expect(rozvrhTriedy(s, "5.A")).toBeNull();
});
test("stránka hľadania vypíše školy s odkazom a hľadaný text neutralizuje", async () => {
  expect(await vysledkyHladania(env, "Gymnázium Varšavská Žilina", undefined)).toEqual({ presun: "/skola/s-2/" });
  const v = await vysledkyHladania(env, "Metodova <img>", undefined), h = "html" in v ? v.html : "";
  expect(h).toContain('href="/skola/s-4/"');
  expect(h).not.toContain("<img");
});
