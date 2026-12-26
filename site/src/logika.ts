// Spoločná logika API a MCP: údaje sa čítajú zo statických súborov webu (/data/…) cez väzbu ASSETS.
import type { Skola, SkolaKratko, Stav, Stupen, VsKratko, VsProgram } from "../../web/typy";
import { bezDiakritiky, dielVs, riadokVs, sediVsetko, slovaDopytu, textyHladania, zhoda, type TextyHladania } from "./texty";

export type Env = {
  ASSETS: Fetcher;
  LIMIT: { limit(o: { key: string }): Promise<{ success: boolean }> };
};
type Index = { vytvorene: string; skoly: (SkolaKratko & { cesta: string })[] };
const ZAKLAD = "https://assets.local";
export const WEB = "https://rozvrh.dvoriste.xyz";
/** Adresa stránky školy: odkaz, ktorý agent ukáže človeku ako zdroj. */
const stranka = (s: { slug: string }) => `${WEB}/skola/${s.slug}/`;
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
  const q = f.q ? slovaDopytu(f.q) : [];
  const mesto = f.mesto ? bezDiakritiky(f.mesto).trim() : null;
  const kraj = f.kraj ? bezDiakritiky(f.kraj).replace(/ kraj$/, "") : null;
  const pevne = (s: Index["skoly"][number], n: number) => (!f.stupen || s.stupen === f.stupen) && (!f.stav || s.stav === f.stav) && (!kraj || texty[n]![2].startsWith(kraj));
  // „Bratislava“ a „Košice“ sú v registri len po častiach („Bratislava-Ružinov“).
  const vMeste = (s: Index["skoly"][number], miesto: string) => !mesto || miesto === mesto || s.mestoSlug === mesto || miesto.startsWith(`${mesto}-`);
  // Okres je tiež v texte: školy priamo z hľadanej obce („ZŠ Trenčín“) idú pred školy z jej okresu.
  let vysledok = i.skoly.map((s, n) => [q.filter((w) => sediVsetko(texty[n]![1], [w])).length, n, s] as const)
    .filter(([, n, s]) => pevne(s, n) && vMeste(s, texty[n]![1]) && sediVsetko(texty[n]![0], q)).sort((a, b) => b[0] - a[0]).map(([, , s]) => s);
  // Nič presné: najbližšie školy podľa začiatkov slov (skloňovanie, slovo navyše), najlepšie prvé.
  let presne = true;
  const slova = [...q, ...(mesto ? slovaDopytu(mesto) : [])];
  if (!vysledok.length && slova.length) {
    presne = false;
    const body = i.skoly.map((s, n) => [pevne(s, n) ? zhoda(texty[n]![0], slova) : 0, n] as const).filter(([b]) => b > 0);
    const najviac = body.reduce((m, [b]) => Math.max(m, b), 0);
    // Aspoň polovica slov musí sedieť, inak je to náhodná zhoda.
    vysledok = najviac < slova.length / 2 ? [] : body.filter(([b]) => b >= najviac - 0.35).sort((a, b) => b[0] - a[0]).map(([, n]) => i.skoly[n]!);
  }
  const limit = Math.min(Math.max(f.limit ?? 50, 1), 500);
  return {
    pocet: vysledok.length, vytvorene: i.vytvorene,
    ...(vysledok.length && !presne ? { poznamka: "Presná zhoda sa nenašla, toto sú najbližšie školy. Overte názov, ulicu a obec." } : {}),
    ...(!vysledok.length ? { poznamka: "Nenašlo sa nič. Skúste menej slov: názov alebo ulicu a obec, napríklad q=gymnázium okružná Žilina. Sú tu len základné a stredné školy na Slovensku; vysoké školy sú v programoch (/api/v1/programs, vs_programy)." } : {}),
    skoly: vysledok.slice(0, limit).map((s) => ({ ...s, stranka: stranka(s) })),
  };
}

export const zvonenie = (s: Skola) => ({
  id: s.id, nazov: s.nazov, ulica: s.ulica, miesto: s.miesto, stav: s.stav,
  zvonenie: s.zvonenie?.hodiny ?? null, obed: s.zvonenie?.obed ?? null, zdroj: s.zvonenie ? { popis: s.zvonenie.zdroj, url: s.zvonenie.url } : null,
  // Voľno zapísané školou; null = škola ho verejne neukazuje, čiže nevieme.
  volno: s.volno ?? null,
  ...(s.zvonenie ? {} : { poznamka: "Zvonenie tejto školy sme nenašli. Môže byť na jej webe.", web: s.web }),
  skontrolovane: s.skontrolovane, stranka: stranka(s),
});

export const znamkovanie = (s: Skola) => ({ id: s.id, nazov: s.nazov, ulica: s.ulica, miesto: s.miesto, znamkovanie: s.znamkovanie ?? null,
  // Zvlášť, aby si odhad nikto nepomýlil so stupnicou školy.
  odhad: s.znamkovanieOdhad ? {
    upozornenie: "Odhad, nie údaj školy: najčastejšia stupnica medzi školami rovnakého stupňa, ktorých percentá poznáme.",
    percentaOd: Object.fromEntries(s.znamkovanieOdhad.hranice.map((h, i) => [i + 1, h])),
    hranicaMedzi4a5: { od: s.znamkovanieOdhad.patkaPod[0], do: s.znamkovanieOdhad.patkaPod[1] },
    podlaSkol: { zname: s.znamkovanieOdhad.zo, rovnake: s.znamkovanieOdhad.ma },
  } : null,
  ...(s.znamkovanie ? {} : { poznamka: "Stupnicu tejto školy sme nenašli." }), stranka: stranka(s),
});

/** Trieda bez ohľadu na zápis: „IV.A“, „4.A“, „4. a“ aj „4A“ je „4|a“. */
export function klucTriedy(x: string) {
  const RIM: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9 };
  const t = bezDiakritiky(x).trim(), r = /^([ivx]+)(?:[\s.]+(.*))?$/.exec(t), c = /^(\d+)[\s.]*(.*)$/.exec(t);
  const zvysok = (z = "") => z.replace(/[\s.]/g, "");
  return r && RIM[r[1]!] ? `${RIM[r[1]!]}|${zvysok(r[2])}` : c ? `${Number(c[1])}|${zvysok(c[2])}` : zvysok(t);
}
export function rozvrhTriedy(s: Skola, trieda: string) {
  const bez = (x: string) => bezDiakritiky(x).replace(/[\s.]/g, "");
  const t = s.triedy.find((x) => x.nazov === trieda) ?? s.triedy.find((x) => bez(x.nazov) === bez(trieda)) ?? s.triedy.find((x) => klucTriedy(x.nazov) === klucTriedy(trieda));
  if (!t) return null;
  const dni = s.rozvrh?.dni ?? [];
  const zvoni = s.zvonenie?.hodiny ?? [], poradie = new Map(zvoni.map((h, i) => [h.n, i]));
  return {
    skola: { id: s.id, nazov: s.nazov, ulica: s.ulica, miesto: s.miesto }, trieda: t.nazov, platiOd: s.rozvrh?.od ?? null,
    bloky: t.bloky.map((b) => {
      const i = poradie.get(b.hodina);
      // Dvojhodina sa končí až s poslednou hodinou bloku.
      return { ...b, denNazov: dni[b.den] ?? String(b.den), od: i === undefined ? null : zvoni[i]!.od, do: i === undefined ? null : zvoni[i + b.trvanie - 1]?.do ?? null };
    }),
    skontrolovane: s.skontrolovane, stranka: stranka(s),
  };
}

export const porovnanie = (z: Skola[]) => z.map((s) => ({
  id: s.id, nazov: s.nazov, miesto: s.miesto, stav: s.stav, zaciatok: s.zaciatok, koniec: s.koniec, pocetHodin: s.pocetHodin,
  prestavky: (s.zvonenie?.hodiny ?? []).filter((h) => h.pouzita !== false).slice(1).map((h, i, a) => {
    const pred = i === 0 ? s.zvonenie!.hodiny.filter((x) => x.pouzita !== false)[0]! : a[i - 1]!;
    const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    return min(h.od) - min(pred.do);
  }),
  triedy: s.rozvrh?.triedy ?? null, dvojhodiny: s.rozvrh?.dvojhodiny ?? null, stranka: stranka(s),
}));

/** Študijné programy vysokých škôl; `q` sú slová zo školy, fakulty, programu alebo stupňa. */
let programyVs: Promise<string[]> | null = null;
export async function hladajProgramy(env: Env, q?: string, limit = 50) {
  // Riadok je „text na hľadanie<tab>JSON“: rozoberú sa len nájdené programy, celý súbor by stál vyše 10 ms CPU.
  programyVs ??= env.ASSETS.fetch(new Request(`${ZAKLAD}/data/vs/api-hladanie.txt`)).then(async (r) => {
    if (!r.ok) throw new Error("index programov chýba");
    return (await r.text()).split("\n");
  }).catch((e: unknown) => { programyVs = null; throw e; });
  const slova = q ? slovaDopytu(q) : [];
  const text = (r: string) => r.slice(0, Math.max(0, r.indexOf("\t")));
  const riadky = await programyVs;
  // Kratší text je bližší program: „Informatika“ pred „Učiteľstvo informatiky a biológie“.
  let z = riadky.filter((r) => { const t = text(r); return t && sediVsetko(t, slova); });
  if (slova.length) z.sort((a, b) => a.indexOf("\t") - b.indexOf("\t"));
  let presne = true;
  if (!z.length && slova.length) {
    presne = false;
    const body = riadky.map((r) => [zhoda(text(r), slova), r] as const), najviac = body.reduce((m, [b]) => Math.max(m, b), 0);
    z = najviac < slova.length / 2 ? [] : body.filter(([b]) => b >= najviac - 0.35).sort((a, b) => b[0] - a[0] || a[1].indexOf("\t") - b[1].indexOf("\t")).map(([, r]) => r);
  }
  // Slovo v názve programu je viac ako v názve fakulty („informatika“ na Fakulte matematiky, fyziky a informatiky).
  // Len pri kratšom zozname: rozobrať stovky riadkov by stálo priveľa CPU.
  const jsonZ = (r: string) => JSON.parse(r.slice(r.indexOf("\t") + 1)) as VsKratko;
  if (slova.length && z.length <= 150) z = z.map((r) => [zhoda(bezDiakritiky(jsonZ(r).program), slova), r, jsonZ(r).program.length] as const).sort((a, b) => b[0] - a[0] || (a[0] ? a[2] - b[2] : 0)).map(([, r]) => r);
  return {
    pocet: z.length, presne,
    poznamka: `${z.length && !presne ? "Presná zhoda sa nenašla, toto sú najbližšie programy. " : ""}Sú tu programy, ktorých predmety poznáme. Všetky akreditované programy vysokých škôl SR a ČR sú na stránke školy (${WEB}/vysoke-skoly/) a v ${WEB}/data/vs/skoly.json.`,
    programy: z.slice(0, limit).map((r) => { const p = jsonZ(r); return { ...p, stranka: WEB + p.cesta }; }),
  };
}
async function zDielu<T>(env: Env, priecinok: "d" | "s", id: string): Promise<T | null> {
  if (!ID.test(id)) return null;
  const k = id.toLowerCase(), r = await env.ASSETS.fetch(new Request(`${ZAKLAD}/data/vs/${priecinok}/${dielVs(k)}.ndjson`));
  const riadok = r.ok ? riadokVs(await r.text(), k) : null;
  return riadok ? (JSON.parse(riadok) as T) : null;
}
export const program = (env: Env, id: string) => zDielu<VsProgram>(env, "d", id);
export const strankaProgramu = async (env: Env, id: string) => (await zDielu<{ html: string }>(env, "s", id))?.html ?? null;
/** Predmety programu bez dlhých textov; jeden predmet (podľa kódu alebo názvu) celý. */
export const predmetyProgramu = (p: VsProgram, kod?: string) => {
  const { predmety, ...x } = p, o = { ...x, stranka: `${WEB}/vysoke-skoly/${p.id}/` };
  if (kod) { const k = bezDiakritiky(kod).trim(), y0 = predmety.find((y) => y.kod.toLowerCase() === k) ?? predmety.find((y) => bezDiakritiky(y.nazov) === k) ?? predmety.find((y) => bezDiakritiky(y.nazov).startsWith(k)) ?? predmety.find((y) => sediVsetko(bezDiakritiky(y.nazov).replace(/[^\p{L}\p{N}]+/gu, " "), slovaDopytu(kod))); return y0 ? { program: o, predmet: y0 } : null; }
  return { program: o, predmety: predmety.map(({ priebezne: _p, zaverecne: _z, podmienky: _o, vahy: _v, stupnica: _s, ...x }) => x) };
};
