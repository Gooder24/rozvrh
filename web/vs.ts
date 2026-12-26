// Študijné programy vysokých škôl pre web a API: predmety z data/vs/zber/<škola>.json.gz (prieskum/vs-*.ts) a z ručne overených
// data/vs/<program>.json (prieskum/vs.ts, majú prednosť), zoznam škôl a programov z data/vs/skoly.json, vyučujúci z data/vs/ucia/.
// Mená sú mimo gitu zámerne: keď niekto požiada o vyradenie, z verejnej histórie repa by sa už odstrániť nedali.
// Vyradenie osoby: jej odtlačok (bun web/vs.ts "Meno Priezvisko") do data/vs/vyradeni.json; meno potom zmizne z webu, API aj zberu.
import { slug } from "./data";
import type { VsKratko, VsOsoba, VsPredmet, VsProgram, VsRiadokSkoly, VsSkola, VsZber } from "./typy";

const TITULY = /\b(?:prof|doc|ing|mgr|rndr|phdr|paeddr|judr|mudr|mvdr|dr|bc|ph\.?\s?d|csc|drsc|mba|mph|msc|thdr|thlic|art|artd|h\.?\s?c|et|arch|habil|mim|dipl|ll\.?\s?m)\b\.?/gi;
/** Odtlačok mena bez titulov, diakritiky a poradia slov: v repe nie je vidno, kto o vyradenie požiadal. */
export function odtlacokMena(meno: string) {
  const m = meno.normalize("NFD").replace(/\p{M}/gu, "").replace(TITULY, " ").toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 1).sort().join(" ");
  return new Bun.CryptoHasher("sha256").update(`rozvrh-vs:${m}`).digest("hex").slice(0, 24);
}

const STUPNE: Record<number, string> = { 1: "Bc. (1. stupeň)", 2: "Mgr./Ing. (2. stupeň)", 12: "Mgr. (spojený 1. a 2. stupeň)", 3: "PhD. (3. stupeň)" };
export const stupenVs = (t: string) => (/spojen/.test(t) ? 12 : Number(t.match(/(\d)\. stupeň/)?.[1] ?? 0));
const TYP = { A: "povinný", B: "povinne voliteľný", C: "výberový" } as const;
const FORMA: Record<string, string> = { prezenční: "denná", kombinovaná: "kombinovaná", distanční: "dištančná", externí: "externá" };
const UKONCENIE: [RegExp, string][] = [[/zkouška/gi, "skúška"], [/zkoušky/gi, "skúšky"]];

/** Zber jednej školy rozvinutý na programy s celými predmetmi. */
export function rozvinZber(z: VsZber, ucia: Record<string, VsOsoba[]>): VsProgram[] {
  const predmety = new Map(Object.entries(z.predmety).map(([kod, x]) => [kod, {
    ...x, kod, skratka: x.skratka ?? null, kredity: x.kredity ?? null, hodiny: x.hodiny ?? null, ucia: ucia[kod] ?? [],
    ukoncenie: UKONCENIE.reduce((t, [co, za]) => t.replace(co, za), x.ukoncenie ?? "").trim(),
  }]));
  const bezOpakovania = (t: string) => { const [a, ...b] = t.split(": "); return b.length && b.join(": ").toLowerCase() === a!.toLowerCase() ? a! : t; };
  return z.programy.map(({ predmety: r, stupen, forma, ...p }) => ({
    id: p.id, skola: z.skola, skratkaSkoly: z.skratka, fakulta: p.fakulta, program: bezOpakovania(p.program), stupen: STUPNE[stupen] ?? "", forma: FORMA[forma] ?? forma, roky: p.roky,
    ...(p.jazyk ? { jazyk: p.jazyk } : {}), zdroj: z.zdroj, stiahnute: z.stiahnute, akademickyRok: p.akademickyRok, plan: p.plan,
    predmety: r.flatMap(([kod, typ, rocnik, sem]): VsPredmet[] => { const x = predmety.get(kod); return x ? [{ ...x, typ: TYP[typ], rocnik, semester: sem === "L" ? "letný" : "zimný" }] : []; }),
  }));
}
const meno = (t: string) => slug(t.replace(/\([^)]*\)/g, " "));

export async function nacitajProgramy(): Promise<VsProgram[]> {
  const vyradeni = new Set(Object.keys((await Bun.file("data/vs/vyradeni.json").json().catch(() => ({}))) as Record<string, string>));
  const mena = new Map<string, boolean>();
  const smie = (o: VsOsoba) => { let v = mena.get(o.meno); if (v === undefined) mena.set(o.meno, (v = !vyradeni.has(odtlacokMena(o.meno)))); return v; };
  const osoby = async (id: string) => Object.fromEntries(Object.entries((await Bun.file(`data/vs/ucia/${id}.json`).json().catch(() => ({}))) as Record<string, VsOsoba[]>).map(([k, z]) => [k, z.filter(smie)]));
  const programy: VsProgram[] = [], mam = new Set<string>(), kluc = (p: VsProgram) => `${p.skola}|${meno(p.fakulta)}|${meno(p.program)}|${stupenVs(p.stupen)}`;
  for (const f of [...new Bun.Glob("data/vs/*.json").scanSync()].filter((x) => !/(vyradeni|skoly)\.json$/.test(x)).sort()) {
    const p = (await Bun.file(f).json()) as VsProgram, ucia = await osoby(p.id);
    programy.push({ ...p, predmety: p.predmety.map((x) => ({ ...x, ucia: ucia[x.kod] ?? [] })) }); mam.add(p.id).add(kluc(p));
  }
  for (const f of [...new Bun.Glob("data/vs/zber/*.json.gz").scanSync()].sort()) {
    const z = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(await Bun.file(f).bytes()))) as VsZber;
    programy.push(...rozvinZber(z, await osoby(z.id)).filter((p) => !mam.has(p.id) && !mam.has(kluc(p))));
  }
  return programy;
}
export const kratkoVs = ({ id, skola, skratkaSkoly, fakulta, program, stupen, forma, roky, akademickyRok, jazyk, predmety }: VsProgram): VsKratko =>
  ({ id, skola, skratkaSkoly, fakulta, program, stupen, forma, roky, ...(akademickyRok ? { akademickyRok } : {}), ...(jazyk ? { jazyk } : {}), pocetPredmetov: predmety.length, cesta: `/vysoke-skoly/${id}/` });

// Prečo predmety nemáme. Zákaz v robots.txt a kontrola „nie ste robot“ sa neobchádzajú.
const ROBOTS = "Študijný systém školy zakazuje automatické čítanie, preto jej predmety nepreberáme.", KONTROLA = "Študijný systém školy púšťa len ľudí v prehliadači, nie programy, preto jej predmety nepreberáme.";
const DOVODY: Record<string, string> = {
  ...Object.fromEntries(["slovenska-technicka-univerzita-v-bratislave", "ekonomicka-univerzita-v-bratislave", "slovenska-polnohospodarska-univerzita-v-nitre", "technicka-univerzita-vo-zvolene", "paneuropska-vysoka-skola", "trencianska-univerzita-alexandra-dubceka-v-trencine", "zilinska-univerzita-v-ziline",
    "mendelova-univerzita-v-brne", "ceska-zemedelska-univerzita-v-praze", "vysoka-skola-ekonomicka-v-praze", "skoda-auto-vysoka-skola"].map((k) => [k, ROBOTS])),
  ...Object.fromEntries(["slezska-univerzita-v-opave", "vysoka-skola-technicka-a-ekonomicka-v-ceskych-budejovicich", "janackova-akademie-muzickych-umeni", "ambis-univerzita", "vysoka-skola-financni-a-spravni", "moravska-vysoka-skola-olomouc"].map((k) => [k, KONTROLA])),
};
export const dovodVs = (id: string, sPredmetmi: number) => sPredmetmi ? `${DOVODY[id] ? "Študijný systém školy zakazuje automatické čítanie" : "Verejný plán sa nám nepodarilo prečítať"}, preto programy bez odkazu predmety nemajú.` : DOVODY[id] ?? "Verejný zoznam predmetov, ktorý by sa dal spoľahlivo prečítať, sme pri tejto škole zatiaľ nenašli.";

/** Programy školy z registra a k nim programy s predmetmi: rovnaký stupeň a meno (celé, alebo časť pred dvojbodkou so špecializáciou). */
export function riadkySkoly(s: VsSkola, programy: VsKratko[]): VsRiadokSkoly[] {
  // Jazyková verzia je v registri vlastný riadok; tu je to jeden program s viacerými jazykmi.
  const spojene = new Map<string, VsRiadokSkoly>();
  for (const p of s.programy) {
    const k = `${p.stupen}|${meno(p.fakulta)}|${meno(p.nazov)}`, r = spojene.get(k), zoznam = (a: string, b: string) => [...new Set([...a.split(", "), ...b.split(", ")].filter(Boolean))].join(", ");
    if (!r) spojene.set(k, { ...p, programy: [] });
    else { r.formy = [...new Set([...r.formy, ...p.formy])].sort(); r.jazyk = zoznam(r.jazyk, p.jazyk); r.roky = Math.min(r.roky, p.roky) || r.roky || p.roky; }
  }
  const riadky = [...spojene.values()];
  const podla = new Map<string, VsRiadokSkoly[]>();
  const pridaj = (k: string, r: VsRiadokSkoly) => { const z = podla.get(k); if (!z) podla.set(k, [r]); else if (!z.includes(r)) z.push(r); };
  for (const r of riadky) { pridaj(`${r.stupen}|${meno(r.nazov)}`, r); if (r.nazov.includes(": ")) pridaj(`${r.stupen}|${meno(r.nazov.split(": ")[0]!)}`, r); }
  for (const p of programy) {
    const st = stupenVs(p.stupen), z = podla.get(`${st}|${meno(p.program)}`) ?? podla.get(`${st}|${meno(p.program.split(": ")[0]!)}`) ?? [];
    const r = z.find((x) => meno(x.fakulta) === meno(p.fakulta)) ?? z[0];
    if (r) r.programy.push(p);
    else riadky.push({ nazov: p.program, fakulta: riadky.find((x) => meno(x.fakulta) === meno(p.fakulta))?.fakulta ?? p.fakulta, stupen: st, formy: [p.forma], roky: p.roky, jazyk: p.jazyk ?? "", programy: [p] });
  }
  return riadky;
}

if (import.meta.main) console.log(odtlacokMena(process.argv.slice(2).join(" ")));
