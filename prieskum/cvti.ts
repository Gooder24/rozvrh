// Zoznamy škôl zo stránky CVTI SR: nájde odkazy, stiahne XLS do data/register a pri zmene z nich spraví nový register.
//   bun prieskum/cvti.ts          stiahne a načíta zoznamy (to isté robí obnova.ts na začiatku behu)
//   bun prieskum/cvti.ts --skus   len overí, že odkazy a súbory na stránke CVTI sedia, nič nezapíše
import { mkdir, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { UA } from "./sonda";

const CVTI = "https://www.cvtisr.sk/informacie-o-skolstve/registre/zoznamy-skol-a-skolskych-zariadeni/";
// Od decembra 2026 sú súbory na druhej doméne CVTI (skoly-obce) a majú nové mená; iné domény sa nesťahujú.
const DOMENY = new Set(["www.cvtisr.sk", "skoly-obce.cvtisr.sk"]);
/** Zoznam: mená súboru na stránke (nové aj staré), text odkazu a slovo z nadpisu tabuľky (poistka proti zámene súborov). */
type Zoznam = { subory: string[]; text: string; nadpis: RegExp };
export const REGISTRE: Record<"SŠ" | "ZŠ", Record<string, Zoznam>> = {
  "SŠ": {
    GYM_Z: { subory: ["zoznam_gymnazia_SSS", "GYM_Z"], text: "Gymnáziá", nadpis: /na gymnáziách/i },
    KON_Z: { subory: ["zoznam_konzervatoria", "KON_Z"], text: "Konzervatóriá", nadpis: /na konzervatóriách/i },
    SOS_Z: { subory: ["zoznam_SOS", "SOS_Z"], text: "Stredné odborné školy", nadpis: /na stredných odborných školách/i },
    SPECSS_Z: { subory: ["zoznam_specialne_SS", "SPECSS_Z"], text: "Špeciálne stredné školy", nadpis: /na špeciálnych stredných školách/i },
  },
  "ZŠ": { "zoznam_zakladne-skoly": { subory: ["zoznam_zakladne-skoly"], text: "Základné školy", nadpis: /(^|\s)v základných školách/i } },
};
type Stupen = keyof typeof REGISTRE;

/** Odkaz na zoznam: podľa mena súboru, a keď ho CVTI znova premenuje, podľa textu odkazu na .xls(x). */
export function najdiOdkaz(html: string, z: Zoznam): string | null {
  const odkazy = [...html.matchAll(/<a\b[^>]*?href="([^"]+\.xlsx?)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: m[1]!.replace(/&amp;/g, "&"), text: m[2]!.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim() }));
  for (const s of z.subory) {
    const o = odkazy.find((x) => x.href.split("/").at(-1)!.replace(/\.xlsx?$/i, "").toLowerCase() === s.toLowerCase());
    if (o) return o.href;
  }
  return odkazy.find((x) => x.text.toLowerCase() === z.text.toLowerCase())?.href ?? null;
}

/** Súbor je naozaj tento zoznam: nadpis tabuľky a stĺpce, ktoré číta register.ts. */
export function jeZoznam(data: ArrayBuffer, z: Zoznam): boolean {
  try {
    const wb = XLSX.read(data);
    const r = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, raw: false });
    return z.nadpis.test(String(r[0]?.[0] ?? "")) && ["eduid", "kraj", "okres", "nazov", "miesto", "adrwww", "ziaci"].every((s) => r[1]?.includes(s));
  } catch { return false; }
}

const povolena = (u: URL) => u.protocol === "https:" && DOMENY.has(u.hostname);
// Len z domén CVTI (aj po presmerovaní), s časovým limitom, najviac 30 MB, 1 požiadavka za sekundu.
let posledna = 0;
async function stiahni(url: URL): Promise<{ data?: ArrayBuffer; chyba?: string }> {
  if (!povolena(url)) return { chyba: `iná doména (${url.hostname})` };
  await Bun.sleep(Math.max(0, posledna + 1000 - Date.now()));
  posledna = Date.now();
  try {
    const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(60_000) });
    if (!r.ok) return { chyba: `HTTP ${r.status}` };
    if (!povolena(new URL(r.url))) return { chyba: `presmerované na ${new URL(r.url).hostname}` };
    if (Number(r.headers.get("content-length") ?? 0) > 30_000_000) return { chyba: "viac ako 30 MB" };
    const data = await r.arrayBuffer();
    return data.byteLength > 30_000_000 ? { chyba: "viac ako 30 MB" } : { data };
  } catch (e) { return { chyba: e instanceof Error ? e.message : String(e) }; }
}

const sha = (b: ArrayBuffer) => createHash("sha256").update(new Uint8Array(b)).digest("hex");

/** Stiahne zoznamy a pri zmene načíta register znova. Vráti problémy; pri každom ostáva doterajší register. */
export async function obnovRegistre(zapis: (s: string) => void, skus = false): Promise<string[]> {
  const problemy: string[] = [];
  await mkdir("data/register", { recursive: true });
  // Zálohy (.predosly) platia len pre tento beh: staré by pri návrate prepísali nezmenené súbory.
  if (!skus) for (const f of await readdir("data/register")) if (f.endsWith(".predosly")) await Bun.file(`data/register/${f}`).delete();
  const s = await stiahni(new URL(CVTI));
  if (!s.data) return [`register: stránka CVTI sa nestiahla (${s.chyba})`];
  const stranka = new TextDecoder().decode(s.data);
  const zmenene = new Set<Stupen>();
  for (const [stupen, zoznamy] of Object.entries(REGISTRE) as [Stupen, Record<string, Zoznam>][]) {
    for (const [subor, z] of Object.entries(zoznamy)) {
      const odkaz = najdiOdkaz(stranka, z);
      if (!odkaz) { problemy.push(`register ${subor}: odkaz na stránke CVTI nenájdený`); continue; }
      const { data, chyba } = await stiahni(new URL(odkaz, CVTI));
      if (!data) { problemy.push(`register ${subor}: stiahnutie zlyhalo (${chyba})`); continue; }
      if (!jeZoznam(data, z)) { problemy.push(`register ${subor}: súbor ${odkaz.split("/").at(-1)} nevyzerá ako tento zoznam`); continue; }
      const cesta = `data/register/${subor}.xls`;
      const stary = await Bun.file(cesta).arrayBuffer().catch(() => null);
      if (stary && sha(stary) === sha(data)) { zapis(`register ${subor}: bez zmeny`); continue; }
      zapis(`register ${subor}: nová verzia (${odkaz.split("/").at(-1)})`);
      if (skus) continue;
      if (stary) await Bun.write(`${cesta}.predosly`, stary);
      await Bun.write(cesta, data);
      zmenene.add(stupen);
    }
  }
  for (const stupen of zmenene) {
    const cesta = stupen === "SŠ" ? "data/skoly-register.json" : "data/zs/skoly-register.json";
    const predtym = ((await Bun.file(cesta).json()) as unknown[]).length;
    await Bun.write(`${cesta}.predosly`, Bun.file(cesta));
    const beh = Bun.spawnSync(["bun", "prieskum/register.ts", ...(stupen === "ZŠ" ? ["zs"] : [])]);
    const potom = beh.exitCode === 0 ? ((await Bun.file(cesta).json()) as unknown[]).length : 0;
    // Register sa medzi rokmi mení o jednotky percent; veľký pokles je zlý súbor, nie zatvorené školy.
    if (potom < predtym * 0.9) {
      await Bun.write(cesta, Bun.file(`${cesta}.predosly`));
      for (const subor of Object.keys(REGISTRE[stupen])) {
        const xls = Bun.file(`data/register/${subor}.xls.predosly`);
        if (await xls.exists()) await Bun.write(`data/register/${subor}.xls`, xls);
      }
      problemy.push(`register ${stupen}: nový má ${potom} škôl oproti ${predtym}, ostáva starý`);
    } else zapis(`register ${stupen}: ${predtym} → ${potom} škôl`);
  }
  return problemy;
}

if (import.meta.main) {
  const problemy = await obnovRegistre(console.log, process.argv.includes("--skus"));
  if (problemy.length) { console.error(problemy.join("\n")); process.exit(1); }
  console.log("registre CVTI v poriadku");
}
