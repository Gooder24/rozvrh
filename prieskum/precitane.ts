// Na čo je ktorá stupnica známok: čítaním, nie pravidlami. Čítačka (stupnica.ts) spoľahlivo nájde čísla, predmet však často
// vyplýva len z textu. Preto každé miesto prečíta agent a výsledok sa uloží k dokumentu; nový dokument školy sa číta znova.
//   bun prieskum/precitane.ts balik [počet]   výňatky dokumentov, ktoré ešte nikto nečítal, do data/tmp/citanie
//   bun prieskum/precitane.ts spoj            vysledok-*.txt z toho istého priečinka do data/znamkovanie-precitane.json
import { mkdir, readdir } from "node:fs/promises";
import { klucStupnice, NAJVIAC_ROKOV, type Precitane, type Znacka } from "../web/znamkovanie";
import type { Stupnica } from "../web/typy";
import { kopia, prelozeny } from "./dokumenty";
import { skolskyRok } from "./sonda";
import { najdi } from "./stupnica";
import { textStranky, type Zaznam } from "./znamkovanie";

const DIR = "data/tmp/citanie", SUBOR = "data/znamkovanie-precitane.json";
/** Adresa bez podpisu, ktorý sa mení pri každom načítaní stránky školy. */
export const adresaDokumentu = (url: string) => url.replace(/\?z(?:%3A|:).*$/i, "");

export type Miesto = { stupnica: Stupnica; predmety: string[]; cast: string; druh: string; priznak: string };
const ZNEVYHODNENI = "žiaci so znevýhodnením";
/** Ročníky základnej školy, ktoré časť zahŕňa; null, keď to nie je stupeň, cyklus ani ročník („študijné odbory“). */
function rocniky(cast: string): number[] | null {
  const pevne: Record<string, [number, number]> = { "1. stupeň": [1, 4], "2. stupeň": [5, 9], "1. cyklus": [1, 3], "2. cyklus": [4, 5], "3. cyklus": [6, 9], "1. – 2. cyklus": [1, 5] };
  const r = cast.match(/^(\d)\.(?: – (\d)\.)? ročník$/), [od, d] = pevne[cast] ?? (r ? [Number(r[1]), Number(r[2] ?? r[1])] : [0, 0]);
  return od ? Array.from({ length: d - od + 1 }, (_, i) => od + i) : null;
}
/** Časti školy z viacerých miest dokopy: prázdny text je celá škola, menšia časť vo väčšej sa neopakuje. */
function zjednot(casti: string[]): string[] {
  const rozne = [...new Set(casti)];
  if (rozne.length < 2) return rozne;
  if (rozne.includes("")) return [""];
  const r = rozne.map(rocniky), spolu = [...new Set(r.flatMap((x) => x ?? []))].sort((a, b) => a - b), ine = rozne.filter((_, i) => !r[i]);
  if (spolu.length === 9) return [""];
  const najvacsia = rozne.find((_, i) => r[i]?.length === spolu.length), suvisle = spolu.at(-1)! - spolu[0]! === spolu.length - 1;
  const zs = rozne.some((x) => /stupeň|cyklus/.test(x)), rozsah = `${spolu[0]}. – ${spolu.at(-1)}. ročník`;
  const nazov = !spolu.length ? [] : najvacsia ? [najvacsia] : suvisle ? [zs && rozsah === "1. – 4. ročník" ? "1. stupeň" : zs && rozsah === "5. – 9. ročník" ? "2. stupeň" : rozsah] : rozne.filter((_, i) => r[i] && !r.some((x, k) => k !== i && x && x.length > r[i]!.length && r[i]!.every((n) => x.includes(n))));
  return [...nazov, ...ine];
}

/** Všetky miesta jednej stupnice v dokumente do jednej značky; null = nie je to stupnica školských známok. */
export function spojMiesta(vsetkyMiesta: Miesto[]): Znacka | null {
  const platne = vsetkyMiesta.filter((m) => m.priznak !== "nie" && m.priznak !== "skuska");
  if (!platne.length) return null;
  // Stupnica pre žiakov so znevýhodnením je zvláštna, len keď ju nemajú aj ostatní.
  const bezni = platne.filter((m) => m.priznak !== "svvp"), miesta = bezni.length ? bezni : platne;
  const podla = new Map<string, { cast: string; druh: string }[]>();
  let nezname = false;
  for (const m of miesta) {
    const co = m.predmety[0] === "VSETKY" ? [m.priznak === "vynimky" ? "všetky predmety okrem výnimiek" : "VSETKY"] : m.predmety;
    if (!co.length && !m.cast && !m.druh) { nezname = true; continue; }
    for (const p of co.length ? co : [""]) podla.set(p, [...(podla.get(p) ?? []), m]);
  }
  const casti = (p: string) => zjednot(podla.get(p)!.map((x) => x.cast));
  const druhy = (p: string) => { const d = podla.get(p)!.map((x) => x.druh); return d.includes("") ? [] : [...new Set(d)]; };
  const vsade = podla.has("VSETKY") && !druhy("VSETKY").length ? casti("VSETKY") : [];
  if (vsade[0] === "" && bezni.length) return { vsetky: true };
  const polozky = [...podla.keys()].map((p) => ({ p, casti: casti(p), druhy: druhy(p) }))
    // „Všetky predmety na 1. stupni“ už zahŕňa matematiku na 1. stupni.
    .filter((x) => x.p === "VSETKY" || !vsade.length || !x.casti.every((c) => c && vsade.some((v) => v === c || rocniky(c)?.every((n) => rocniky(v)?.includes(n)))));
  const spolocna = new Set(polozky.map((x) => x.casti.join(", "))).size === 1 ? polozky[0]?.casti.filter(Boolean) ?? [] : null;
  const nazvy = polozky.flatMap(({ p, casti: c, druhy: d }) => {
    const spresnenie = [...(spolocna ? [] : c.filter(Boolean)), ...(p ? d : [])].join(", ");
    const nazov = p === "VSETKY" ? "všetky predmety" : p || d.join(", ");
    if (!nazov) return spolocna ? [] : c;
    return [spresnenie ? `${nazov} (${spresnenie})` : nazov];
  });
  const lenVsetky = spolocna && nazvy.length === 1 && nazvy[0] === "všetky predmety";
  const pre = lenVsetky ? [] : [...new Set(nazvy)], cast = [...(bezni.length ? [] : [ZNEVYHODNENI]), ...(spolocna ?? [])].join(", ");
  return { ...(cast ? { cast } : {}), ...(pre.length ? { pre } : {}), ...(lenVsetky ? { vsetky: true as const } : {}), ...(pre.length && nezname ? { ajInde: true as const } : {}) };
}

const ck = (s: string, n: number) => s.trim().replace(/\s+/g, " ").slice(0, n);
const text = async (url: string) => {
  const k = await kopia(url).catch(() => null);
  return !k?.ok ? "" : k.pdf ? (k.text.trim().length > 200 ? k.text : await prelozeny(url)) : textStranky(k.text);
};
/** Miesta dokumentu, kde stojí stupnica; tá istá na štyroch susedných riadkoch je jedno miesto. */
function miesta(t: string): { id: string; riadok: number; stupnica: Stupnica }[] {
  const out: { id: string; riadok: number; stupnica: Stupnica }[] = [];
  for (const { stupnica, riadok } of najdi(t)) {
    if (out.some((m) => Math.abs(m.riadok - riadok) <= 4 && klucStupnice(m.stupnica) === klucStupnice(stupnica))) continue;
    const n = out.filter((m) => m.riadok === riadok).length;
    out.push({ id: `@${riadok}${n ? "abcdefgh"[n] : ""}`, riadok, stupnica });
  }
  return out;
}

function vynatok(id: string, dokument: string, t: string): string {
  const r = t.split(/\r?\n/), vzor = (l: string) => ck(l, 120).replace(/\d+/g, "#"), pocty = new Map<string, number>();
  for (const l of r) pocty.set(vzor(l), (pocty.get(vzor(l)) ?? 0) + 1);
  const pata = (l: string) => (pocty.get(vzor(l))! >= 5 && /škola|gymnázi|akadémi|stran|\.sk|\d{3} ?\d{2}/i.test(l)) || /^[-–\s\d/|]*$/.test(l);
  const o = [`### ${id} | ${ck(dokument, 100)}`], videne = new Set<string>();
  let pred = 0;
  for (const m of miesta(t)) {
    const nad = r.slice(Math.max(pred, m.riadok - 130), m.riadok).filter((l) => l.trim() && !pata(l)), k = klucStupnice(m.stupnica);
    const nadpisy = nad.slice(0, -5).map((l) => ck(l, 90)).filter((l) => l.length < 80 && /\p{L}{3}/u.test(l) && !/[,;]$|^[•·●○▪➢✓*–]|^\p{Ll}(?!\))|\d+ ?%|chyb|^\d ?[-–=(]|^(?:Stupeň \d|Známka|Percent)/u.test(l)).slice(-12);
    o.push(`${m.id} ${m.stupnica.riadky.map((x) => x.od).join("/")}${m.stupnica.jednotka === "%" ? "%" : "b"}${nadpisy.length ? `\n n: ${nadpisy.join(" ¦ ")}` : ""}\n t: ${nad.slice(-5).map((l) => ck(l, 150)).join(" ¦ ")}${
      videne.has(k) ? "" : `\n s: ${r.slice(m.riadok, m.riadok + 6).map((l) => ck(l, 60)).filter(Boolean).join(" / ").slice(0, 230)}`}`);
    videne.add(k);
    pred = m.riadok + 5;
  }
  return o.join("\n");
}

if (import.meta.main) {
  const [co, kolko] = process.argv.slice(2);
  process.env.ZNAMKOVANIE_BEZ_SIETE = "1";
  const zber = (await Bun.file("data/znamkovanie.json").json()) as Record<string, Zaznam>;
  const hotove = (await Bun.file(SUBOR).json().catch(() => ({}))) as Record<string, Precitane>;
  await mkdir(DIR, { recursive: true });
  if (co === "balik") {
    const nove: string[] = [];
    for (const [id, z] of Object.entries(zber)) {
      if (!z.stupnice?.length || !z.url || !z.rok || skolskyRok() - z.rok > NAJVIAC_ROKOV) continue;
      const h = hotove[id];
      if (h?.dokument === adresaDokumentu(z.url) && z.stupnice.every((s) => klucStupnice(s) in h.stupnice)) continue;
      const t = await text(z.url);
      if (t) nove.push(vynatok(id, z.dokument ?? "", t));
    }
    const n = Math.max(1, Number(kolko ?? 1)), dlzka = nove.join("").length / n;
    for (let i = 1; i <= n; i++) {
      const cast: string[] = [];
      while (nove.length && (i === n || cast.join("").length < dlzka)) cast.push(nove.shift()!);
      await Bun.write(`${DIR}/balik-${i}.txt`, cast.join("\n"));
      console.log(`balik-${i}.txt: ${cast.length} škôl, ${cast.join("\n").length} znakov`);
    }
  } else if (co === "spoj") {
    const zapis = new Map<string, string[]>();
    for (const f of (await readdir(DIR)).filter((x) => /^vysledok.*\.txt$/.test(x)).sort())
      for (const l of (await Bun.file(`${DIR}/${f}`).text()).split("\n")) if (l.trim()) zapis.set(l.split("|")[0]!, l.split("|").slice(1).map((x) => x.trim()));
    let skol = 0;
    const chyba: string[] = [];
    for (const id of new Set([...zapis.keys()].map((k) => k.split("@")[0]!))) {
      const z = zber[id];
      if (!z?.url) continue;
      const podla = new Map<string, Miesto[]>();
      for (const m of miesta(await text(z.url))) {
        const v = zapis.get(id + m.id), k = klucStupnice(m.stupnica);
        if (!v) { chyba.push(id + m.id); continue; }
        podla.set(k, [...(podla.get(k) ?? []), { stupnica: m.stupnica, predmety: v[0]!.split(",").map((x) => x.trim()).filter(Boolean), cast: v[1] ?? "", druh: v[2] ?? "", priznak: v[3] ?? "" }]);
      }
      if (!podla.size) continue;
      hotove[id] = { dokument: adresaDokumentu(z.url), stupnice: Object.fromEntries([...podla].map(([k, m]) => [k, spojMiesta(m)])) };
      skol++;
    }
    const riadky = Object.entries(hotove).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
    await Bun.write(SUBOR, `{\n${riadky.join(",\n")}\n}\n`);
    console.log(`${skol} škôl zapísaných, ${chyba.length} miest bez výsledku`, chyba.slice(0, 20).join(" "));
  } else console.log("balik [počet] | spoj");
}
