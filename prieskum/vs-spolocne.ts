// Spoločný základ zberu predmetov vysokých škôl (prieskum/vs-stag.ts, vs-ais2.ts, vs-weby.ts).
// Každá škola je jeden súbor data/vs/zber/<id>.json.gz: predmety raz, programy na ne len odkazujú kódom.
// Mená vyučujúcich idú zvlášť do data/vs/ucia/<id>.json mimo gitu (pozri web/vs.ts); e-maily sa neberú.
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import type { VsOsoba, VsPredmet, VsZber, VsZberPredmet, VsZberProgram } from "../web/typy";
import { cezDen } from "./historia";
import { bezDiakritiky, nastavUA, skolskyRok, stiahni, UA_DOKUMENTY, zamkni } from "./sonda";

export const rok = skolskyRok();
export const slug = (t: string, slov = 12) => bezDiakritiky(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, slov).join("-");
export const KONC: Record<number, string> = { 1: "bc", 2: "mgr", 12: "mgr5" };
export const jeden = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim();
const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const html = (t: string) => t.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (c, d, h, n) => (d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[String(n).toLowerCase()] ?? c));
export const bezZnaciek = (t: string) => jeden(html(t.replace(/<[^>]+>/g, " ")));
/** Dlhý text podmienok: bez e-mailov a prázdnych riadkov, najviac 1 500 znakov (celý je v zdroji). */
export const podmienky = (t: string | null | undefined) => {
  const c = html(String(t ?? "")).replace(/\S+@\S+/g, "").split(/\r?\n/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  if (c.length < 3) return null;
  return c.length <= 1500 ? c : `${c.slice(0, c.lastIndexOf(" ", 1500))} …`;
};
/** „40/60“, „50 % / 50 %“ v poli o váhe priebežného a záverečného hodnotenia. Iný zápis sa nehádá. */
export const vahyPodielu = (t: string | null | undefined): VsPredmet["vahy"] => {
  const m = jeden(t).match(/^(\d{1,3})\s*%?\s*[/:]\s*(\d{1,3})\s*%?\.?$/);
  if (!m || Number(m[1]) + Number(m[2]) !== 100) return undefined;
  return [{ co: "priebežné hodnotenie", percent: Number(m[1]) }, { co: "záverečné hodnotenie", percent: Number(m[2]) }].filter((x) => x.percent);
};

export type Nacitane = VsZberPredmet & { ucia?: VsOsoba[] };
export class Skola {
  predmety = new Map<string, Nacitane>();
  programy: VsZberProgram[] = [];
  /** Predmety, ku ktorým už zdroj podrobností máme (aj keď v ňom nič nebolo). */
  podrobne = new Set<string>();
  constructor(public id: string, public nazov: string, public skratka: string, public zdroj: string) {}
  /** Id programu do adresy stránky; pri zhode mena sa pridá kód programu. */
  idProgramu(fakulta: string, program: string, stupen: number, kod: string) {
    const z = [slug(this.skratka), slug(fakulta, 3), slug(program), KONC[stupen] ?? "x"].filter(Boolean).join("-");
    return this.programy.some((p) => p.id === z) ? `${z}-${slug(kod) || this.programy.length}` : z;
  }
  pridaj(p: VsZberProgram) {
    const viac = p.id; let n = 2;
    while (this.programy.some((x) => x.id === p.id)) p.id = `${viac}-${n++}`;
    this.programy.push(p);
  }
  async uloz(min = 5) {
    // Dva plány s rovnakým menom, stupňom, formou a jazykom sú staršia a novšia verzia: platí neskoršie pridaná.
    const verzie = new Map(this.programy.map((p) => [[p.fakulta, p.program, p.stupen, p.forma, p.jazyk].join("|"), p]));
    const programy = [...verzie.values()].filter((p) => p.predmety.length >= min).sort((a, b) => a.id.localeCompare(b.id));
    const pouzite = new Set(programy.flatMap((p) => p.predmety.map((x) => x[0])));
    const predmety: Record<string, VsZberPredmet> = {}, ucia: Record<string, VsOsoba[]> = {};
    for (const k of [...pouzite].sort()) {
      const { ucia: u, ...x } = this.predmety.get(k) ?? { nazov: k };
      predmety[k] = x;
      if (u?.length) ucia[k] = u;
    }
    const cesta = `data/vs/zber/${this.id}.json.gz`;
    if (existsSync(cesta)) {
      const stary = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(readFileSync(cesta)))) as VsZber;
      // O pätinu menej programov znamená zmenený zdroj alebo výpadok: starý súbor ostáva.
      if (programy.length < stary.programy.length * 0.8 && !process.argv.includes("--nasilu")) { console.log(`${this.id}: NEULOŽENÉ, ${programy.length} programov, predtým ${stary.programy.length}`); return; }
    }
    if (!programy.length) { console.log(`${this.id}: žiadny program`); return; }
    await mkdir("data/vs/zber", { recursive: true }); await mkdir("data/vs/ucia", { recursive: true });
    const z: VsZber = { id: this.id, skola: this.nazov, skratka: this.skratka, zdroj: this.zdroj, stiahnute: new Date().toISOString().slice(0, 10), programy, predmety };
    await Bun.write(`${cesta}.tmp`, Bun.gzipSync(new TextEncoder().encode(JSON.stringify(z)), { level: 9 })); await rename(`${cesta}.tmp`, cesta);
    await Bun.write(`data/vs/ucia/${this.id}.json`, JSON.stringify(ucia));
    console.log(`${this.id}: ${programy.length} programov (vynechaných starších verzií a plánov s málo predmetmi ${this.programy.length - programy.length}), ${pouzite.size} predmetov, s podmienkami ${Object.values(predmety).filter((x) => x.podmienky).length}, s vyučujúcim ${Object.keys(ucia).length}`);
  }
}

let chyby = 0;
/** Text stránky; chyba sa vypíše a vráti null. Po 25 chybách za sebou zber školy končí (škola nás nechce alebo nejde). */
export async function text(url: string, init?: RequestInit) {
  for (let pokus = 0; ; pokus++) {
    const p: { ok: boolean; status: number; text: string; chyba?: string } = await stiahni(url, init);
    if (p.ok) { chyby = 0; return p.text; }
    if ((p.status === 0 || p.status >= 500) && pokus < 1 && !/robots/.test(p.chyba ?? "")) { await Bun.sleep(5000); continue; }
    console.log(`nestiahnuté ${url} (${p.status} ${p.chyba ?? ""})`);
    if (++chyby > 25) throw new Error("priveľa chýb za sebou");
    return null;
  }
}
/** `--len 5` obmedzí počet programov (skúška), `--teraz` pustí malú skúšku aj v noci. */
export const len = Number(process.argv[process.argv.indexOf("--len") + 1]) || Infinity;
export function zacni(skola: string) {
  if (!cezDen() && !(process.argv.includes("--teraz") && len <= 5)) { console.log("zber beží len od 7:00 do 21:00"); process.exit(0); }
  zamkni(`data/.vs-${skola}.lock`);
  nastavUA(UA_DOKUMENTY);
}
