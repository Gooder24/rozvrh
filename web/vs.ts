// Študijné programy vysokých škôl pre web a API: predmety z data/vs/<id>.json (v gite) a vyučujúci z data/vs/ucia/<id>.json.
// Mená sú mimo gitu zámerne: keď niekto požiada o vyradenie, z verejnej histórie repa by sa už odstrániť nedali.
// Vyradenie osoby: jej odtlačok (bun web/vs.ts "Meno Priezvisko") do data/vs/vyradeni.json; meno potom zmizne z webu, API aj zberu.
import type { VsOsoba, VsProgram } from "./stranky";

const TITULY = /\b(?:prof|doc|ing|mgr|rndr|phdr|paeddr|judr|mudr|mvdr|dr|bc|ph\.?\s?d|csc|drsc|mba|mph|msc|thdr|thlic|art|artd|h\.?\s?c|et|arch|habil|mim|dipl|ll\.?\s?m)\b\.?/gi;
/** Odtlačok mena bez titulov, diakritiky a poradia slov: v repe nie je vidno, kto o vyradenie požiadal. */
export function odtlacokMena(meno: string) {
  const m = meno.normalize("NFD").replace(/\p{M}/gu, "").replace(TITULY, " ").toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 1).sort().join(" ");
  return new Bun.CryptoHasher("sha256").update(`rozvrh-vs:${m}`).digest("hex").slice(0, 24);
}

export async function nacitajProgramy(): Promise<VsProgram[]> {
  const vyradeni = new Set(Object.keys((await Bun.file("data/vs/vyradeni.json").json().catch(() => ({}))) as Record<string, string>));
  const programy: VsProgram[] = [];
  for (const f of [...new Bun.Glob("data/vs/*.json").scanSync()].filter((x) => !x.endsWith("vyradeni.json")).sort()) {
    const p = (await Bun.file(f).json()) as VsProgram;
    const ucia = (await Bun.file(`data/vs/ucia/${p.id}.json`).json().catch(() => ({}))) as Record<string, VsOsoba[]>;
    programy.push({ ...p, predmety: p.predmety.map((x) => ({ ...x, ucia: (ucia[x.kod] ?? []).filter((o) => !vyradeni.has(odtlacokMena(o.meno))) })) });
  }
  return programy;
}

if (import.meta.main) console.log(odtlacokMena(process.argv.slice(2).join(" ")));
