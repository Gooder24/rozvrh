// Spoločná logika API a MCP: údaje sa čítajú zo statických súborov webu (/data/…) cez väzbu ASSETS.
import type { Skola, SkolaKratko, Stav, Stupen, VsKratko, VsProgram } from "../../web/typy";
import { bezDiakritiky, dielVs, riadokVs, textyHladania, type TextyHladania } from "./texty";

export type Env = {
  ASSETS: Fetcher;
  LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> };
};
type Index = { vytvorene: string; skoly: (SkolaKratko & { cesta: string })[] };
const ZAKLAD = "https://assets.local";
let index: Promise<Index> | null = null;
let hladanie: Promise<TextyHladania> | null = null;

async function nacitaj<T>(env: Env, cesta: string): Promise<T | null> {
  const r = await env.ASSETS.fetch(new Request(ZAKLAD + cesta));
  return r.ok ? ((await r.json()) as T) : null;
}
export function nacitajIndex(env: Env) {
  index ??= nacitaj<Index>(env, "/data/skoly.json").then((i) => {
    if (!i) throw new Error("index chýba");
    return i;
  }).catch((e: unknown) => { index = null; throw e; });
  return index;
}
/** Texty na hľadanie: zo zostavenia, a keď súbor chýba alebo nesedí s indexom, vypočítané tu. */
function nacitajHladanie(env: Env, i: Index) {
  hladanie ??= nacitaj<TextyHladania>(env, "/data/api-hladanie.json")
    .then((t) => (t && t.length === i.skoly.length ? t : textyHladania(i.skoly)))
    .catch((e: unknown) => { hladanie = null; throw e; });
  return hladanie;
}

export const ID = /^[a-z0-9-]{1,160}$/i;

// IPv6: jeden pripojený počítač má celú /64, limit sa počíta na ňu (aj pri skrátenom zápise 2001:db8::1).
export function kluc(ip: string) {
  if (!ip.includes(":")) return ip;
  const [l, p = ""] = ip.toLowerCase().split("::");
  const lave = l ? l.split(":") : [], prave = ip.includes("::") && p ? p.split(":") : [];
  const plne = ip.includes("::") ? [...lave, ...Array(Math.max(0, 8 - lave.length - prave.length)).fill("0"), ...prave] : lave;
  return plne.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}


/** Škola podľa EDUID, subdomény EduPage alebo slugu stránky. Bez `triedy` sa číta malý súbor bez rozvrhov tried. */
export async function najdi(env: Env, id: string, triedy = true): Promise<Skola | null> {
  if (!ID.test(id)) return null;
  const i = await nacitajIndex(env);
  const k = id.toLowerCase();
  const s = i.skoly.find((x) => x.id === k) ?? i.skoly.find((x) => x.edupage === k) ?? i.skoly.find((x) => x.slug === k);
  if (!s) return null;
  if (triedy) return nacitaj<Skola>(env, `/data/skoly/${s.id}.json`);
  const z = await nacitaj<Omit<Skola, "triedy">>(env, `/data/bez-tried/${s.id}.json`);
  return z ? { ...z, triedy: [] } : null;
}

export type Filter = { q?: string; mesto?: string; kraj?: string; stupen?: Stupen; stav?: Stav; limit?: number };
export async function hladaj(env: Env, f: Filter) {
  const i = await nacitajIndex(env);
  const texty = await nacitajHladanie(env, i);
  const q = f.q ? bezDiakritiky(f.q).split(/\s+/).filter(Boolean) : [];
  const mesto = f.mesto ? bezDiakritiky(f.mesto) : null;
  const kraj = f.kraj ? bezDiakritiky(f.kraj).replace(/ kraj$/, "") : null;
  const vysledok = i.skoly.filter((s, n) => {
    const [text, miesto, krajS] = texty[n]!;
    if (f.stupen && s.stupen !== f.stupen) return false;
    if (f.stav && s.stav !== f.stav) return false;
    if (mesto && miesto !== mesto && s.mestoSlug !== mesto) return false;
    if (kraj && !krajS.startsWith(kraj)) return false;
    if (q.length && !q.every((w) => text.includes(w))) return false;
    return true;
  });
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 500);
  return { pocet: vysledok.length, vytvorene: i.vytvorene, skoly: vysledok.slice(0, limit) };
}

export const zvonenie = (s: Skola) => ({
  id: s.id, nazov: s.nazov, miesto: s.miesto, stav: s.stav,
  zvonenie: s.zvonenie?.hodiny ?? null, obed: s.zvonenie?.obed ?? null, zdroj: s.zvonenie ? { popis: s.zvonenie.zdroj, url: s.zvonenie.url } : null,
  skontrolovane: s.skontrolovane,
});

export const znamkovanie = (s: Skola) => ({ id: s.id, nazov: s.nazov, miesto: s.miesto, znamkovanie: s.znamkovanie ?? null,
  // Zvlášť, aby si odhad nikto nepomýlil so stupnicou školy.
  odhad: s.znamkovanieOdhad ? {
    upozornenie: "Odhad, nie údaj školy: najčastejšia stupnica medzi školami rovnakého stupňa, ktorých percentá poznáme.",
    percentaOd: Object.fromEntries(s.znamkovanieOdhad.hranice.map((h, i) => [i + 1, h])),
    hranicaMedzi4a5: { od: s.znamkovanieOdhad.patkaPod[0], do: s.znamkovanieOdhad.patkaPod[1] },
    podlaSkol: { zname: s.znamkovanieOdhad.zo, rovnake: s.znamkovanieOdhad.ma },
  } : null,
});

export function rozvrhTriedy(s: Skola, trieda: string) {
  const t = s.triedy.find((x) => x.nazov === trieda) ?? s.triedy.find((x) => bezDiakritiky(x.nazov).replace(/[\s.]/g, "") === bezDiakritiky(trieda).replace(/[\s.]/g, ""));
  if (!t) return null;
  const dni = s.rozvrh?.dni ?? [];
  const hodiny = new Map((s.zvonenie?.hodiny ?? []).map((h) => [h.n, h]));
  return {
    skola: { id: s.id, nazov: s.nazov, miesto: s.miesto }, trieda: t.nazov, platiOd: s.rozvrh?.od ?? null,
    bloky: t.bloky.map((b) => ({ ...b, denNazov: dni[b.den] ?? String(b.den), od: hodiny.get(b.hodina)?.od ?? null, do: hodiny.get(b.hodina)?.do ?? null })),
    skontrolovane: s.skontrolovane,
  };
}

export const porovnanie = (z: Skola[]) => z.map((s) => ({
  id: s.id, nazov: s.nazov, miesto: s.miesto, stav: s.stav, zaciatok: s.zaciatok, koniec: s.koniec, pocetHodin: s.pocetHodin,
  prestavky: (s.zvonenie?.hodiny ?? []).filter((h) => h.pouzita !== false).slice(1).map((h, i, a) => {
    const pred = i === 0 ? s.zvonenie!.hodiny.filter((x) => x.pouzita !== false)[0]! : a[i - 1]!;
    const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    return min(h.od) - min(pred.do);
  }),
  triedy: s.rozvrh?.triedy ?? null, dvojhodiny: s.rozvrh?.dvojhodiny ?? null,
}));

/** Študijné programy vysokých škôl; `q` sú slová zo školy, fakulty, programu alebo stupňa. */
let programyVs: Promise<string[]> | null = null;
export async function hladajProgramy(env: Env, q?: string, limit = 50) {
  // Riadok je „text na hľadanie<tab>JSON“: rozoberú sa len nájdené programy, celý súbor by stál vyše 10 ms CPU.
  programyVs ??= env.ASSETS.fetch(new Request(`${ZAKLAD}/data/vs/api-hladanie.txt`)).then(async (r) => {
    if (!r.ok) throw new Error("index programov chýba");
    return (await r.text()).split("\n");
  }).catch((e: unknown) => { programyVs = null; throw e; });
  const slova = q ? bezDiakritiky(q).split(/\s+/).filter(Boolean) : [];
  const z = (await programyVs).filter((r) => { const k = r.indexOf("\t"); return k > 0 && slova.every((w) => { const i = r.indexOf(w); return i >= 0 && i + w.length <= k; }); });
  return { pocet: z.length, programy: z.slice(0, limit).map((r) => JSON.parse(r.slice(r.indexOf("\t") + 1)) as VsKratko), poznamka: "Sú tu programy, ktorých predmety poznáme. Všetky akreditované programy všetkých vysokých škôl SR a ČR sú v /data/vs/skoly.json." };
}
async function zDielu<T>(env: Env, priecinok: "d" | "s", id: string): Promise<T | null> {
  if (!ID.test(id)) return null;
  const k = id.toLowerCase(), r = await env.ASSETS.fetch(new Request(`${ZAKLAD}/data/vs/${priecinok}/${dielVs(k)}.ndjson`));
  const riadok = r.ok ? riadokVs(await r.text(), k) : null;
  return riadok ? (JSON.parse(riadok) as T) : null;
}
export const program = (env: Env, id: string) => zDielu<VsProgram>(env, "d", id);
export const strankaProgramu = async (env: Env, id: string) => (await zDielu<{ html: string }>(env, "s", id))?.html ?? null;
/** Predmety programu bez dlhých textov; jeden predmet (kód) celý. */
export const predmetyProgramu = (p: VsProgram, kod?: string) => {
  const { predmety, ...o } = p;
  if (kod) { const x = predmety.find((y) => y.kod.toLowerCase() === kod.toLowerCase()); return x ? { program: o, predmet: x } : null; }
  return { program: o, predmety: predmety.map(({ priebezne: _p, zaverecne: _z, vahy: _v, stupnica: _s, ...x }) => x) };
};
