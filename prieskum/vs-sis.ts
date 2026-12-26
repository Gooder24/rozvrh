// Predmety programov škôl so Studijním informačním systémom (SIS): Univerzita Karlova a VŠCHT, verejné prezeranie plánov.
//   bun prieskum/vs-sis.ts cuni            jedna škola (vlastný proces, 1 požiadavka za sekundu, podľa robots.txt)
//   bun prieskum/vs-sis.ts cuni --len 5    skúška na piatich plánoch
import type { VsPredmet, VsZberRiadok } from "../web/typy";
import { slugSkoly } from "./vs-registre";
import { bezZnaciek, html, len, rok, Skola, slug, text, zacni } from "./vs-spolocne";

const SKOLY: Record<string, [url: string, nazov: string, skratka: string]> = {
  cuni: ["https://is.cuni.cz/studium/predmety/index.php", "Univerzita Karlova", "UK Praha"],
  vscht: ["https://student.vscht.cz/predmety/index.php", "Vysoká škola chemicko-technologická v Praze", "VŠCHT"],
};
const bunky = (r: string) => [...r.matchAll(/<td\b[^>]*>([\s\S]*?)(?=<td\b|<\/td>|<\/tr>)/g)].map((m) => bezZnaciek(m[1]!));

/** „2/2 Z+Zk“, „2/2/1 Zk“ [HT] sú hodiny týždenne; „28/14 [HS]“ za semester a dni sa neprepočítavajú. */
export function rozsahSis(cele: string): { hodiny: VsPredmet["hodiny"]; ukoncenie: string } {
  // „---, 12/0 Zk“: hodiny za celý semester v bloku (kombinované štúdium), nie týždenne.
  const blok = /^---,\s*/.test(cele), t = cele.replace(/^---,?\s*/, "");
  const m = t.match(/^(\d+(?:[.,]\d+)?)\/(\d+(?:[.,]\d+)?)(?:\/(\d+(?:[.,]\d+)?))?\s*(?:\[?(HT|HS|D|T|TS|DS|S|M)\]?)?\s*,?\s*(.*)$/i), n = (x: string | undefined) => Number((x ?? "0").replace(",", "."));
  const z = (m ? m[5]! : t).trim(), mena: Record<string, string> = { "Z+ZK": "zápočet a skúška", "KZ+ZK": "klasifikovaný zápočet a skúška", ZK: "skúška", Z: "zápočet", KZ: "klasifikovaný zápočet", KLP: "klauzúrna práca", KV: "kolokvium", K: "kolokvium", SZ: "štátna skúška" };
  const tyzdenne = m && !blok && (!m[4] || m[4].toUpperCase() === "HT") && n(m[1]) <= 14 && n(m[2]) <= 25;
  return { hodiny: tyzdenne ? { P: n(m[1]), C: n(m[2]), L: n(m[3]) } : null, ukoncenie: mena[z.toUpperCase()] ?? z.slice(0, 60) };
}
export type RiadokSis = { kod: string; nazov: string; typ: VsZberRiadok[1]; rocnik: number; semester: "Z" | "L"; rozsah: string; kredity: number | null };
/**
 * Tabuľka jedného plánu; nadpisy skupín („povinný předmět“, „povinně volitelný…“) určujú typ predmetov pod nimi. Podnadpis skupiny
 * začína prázdnou bunkou a typ nemení. Hlavička má vpredu bunku s ikonou, ktorú riadky niektorých fakúlt (FF, PedF, 1. LF) nemajú.
 */
export function planSis(t: string): RiadokSis[] {
  const von: RiadokSis[] = [];
  let typ: VsZberRiadok[1] = "C", hl: string[] = [];
  for (const tr of t.match(/<tr\b[\s\S]*?<\/tr>/g) ?? []) {
    const b = bunky(tr), kod = tr.match(/redir=predmet&(?:amp;)?kod=([^&"]+)/)?.[1];
    if (b.includes("Kód") && b.includes("Název")) { hl = b; continue; }
    if (!hl.length) continue;
    if (!kod) { const n = b.filter(Boolean); if (n.length === 1 && b.length === 1) typ = /povinn\S* vol|compulsory elective/i.test(n[0]!) ? "B" : /^(?!.*nepovinn).*povinn/i.test(n[0]!) ? "A" : "C"; continue; }
    const posun = b[0]?.startsWith(decodeURIComponent(html(kod))) ? hl.indexOf("Kód") : 0;
    const x = (r: RegExp) => b[hl.findIndex((h) => r.test(h)) - posun] ?? "", kr = x(/kredit/i).match(/\d+(?:[.,]\d+)?/)?.[0];
    von.push({ kod: decodeURIComponent(html(kod)), nazov: x(/^Název/), typ, rocnik: Number(x(/ročník/).match(/[1-7]/)?.[0] ?? 0), semester: /^let/i.test(x(/^Semestr/)) ? "L" : "Z", rozsah: x(/^Rozsah, exam/), kredity: kr ? Number(kr.replace(",", ".")) : null });
  }
  return von;
}

if (import.meta.main) {
  const kluc = process.argv[2] ?? "", s = SKOLY[kluc];
  if (!s) throw new Error(`škola: ${Object.keys(SKOLY).join(", ")}`);
  zacni(kluc);
  const [url, nazov, skratka] = s, s0 = new Skola(slugSkoly(nazov), nazov, skratka, `${url}?do=prohl`);
  const uvod = (await text(`${url}?do=prohl`)) ?? "";
  const fakulty = [...(uvod.match(/<select name="fak"[\s\S]*?<\/select>/)?.[0] ?? "").matchAll(/value="(\d+)"[^>]*>([^<]+)/g)].map((m) => [m[1]!, html(m[2]!).trim()] as const);
  let n = 0;
  zber: for (const [fak, fakulta] of fakulty) for (const [druh, stupen] of [["B", 1], ["M", 12], ["N", 2]] as const) {
    if (fakulta === nazov) continue;
    const t = await text(`${url}?do=prohl&fak=${fak}&druh=${druh}&platny=1`); if (!t) continue;
    const plany = new Map<string, { kod: string; meno: string; obor: string; od: number }>();
    for (const tr of t.match(/<tr\b[\s\S]*?<\/tr>/g) ?? []) {
      const kod = tr.match(/oborplan=([^&"]+)&(?:amp;)?vyuc=/)?.[1], b = bunky(tr);
      if (!kod || b.length < 8) continue;
      const od = Number(b[6]), do_ = Number(b[7]);
      // Akreditácia platí najviac 10 rokov: starší alebo ukončený plán už nikto nezačína študovať.
      if (!od || od > rok || od < rok - 10 || (do_ && do_ < rok)) continue;
      const kl = `${b[5]}|${slug(b[2]!, 20)}`, bol = plany.get(kl);
      if (!bol || od > bol.od) plany.set(kl, { kod, meno: b[2]!.replace(/\s*\((?:Bc|Mgr|NMgr|Ing)\.?\)$/i, ""), obor: b[5]!, od });
    }
    console.log(`${new Date().toTimeString().slice(0, 5)} ${fakulta} ${druh}: ${plany.size} plánov, predmetov ${s0.predmety.size}`);
    for (const p of plany.values()) {
      if (n >= len) break zber;
      const adresa = `${url}?do=prohl&fak=${fak}&oborplan=${p.kod}`, x = await text(adresa); if (!x) continue;
      const riadky = new Map<string, VsZberRiadok>();
      for (const r of planSis(x)) {
        if (!s0.predmety.has(r.kod)) s0.predmety.set(r.kod, { nazov: r.nazov, skratka: r.kod, kredity: r.kredity, ...rozsahSis(r.rozsah), url: `${url}?do=predmet&kod=${encodeURIComponent(r.kod)}` });
        const bol = riadky.get(r.kod);
        if (!bol || r.typ < bol[1]) riadky.set(r.kod, [r.kod, r.typ, r.rocnik, r.semester]);
      }
      if (riadky.size < 5) continue;
      n++;
      const z = [...riadky.values()];
      s0.pridaj({ id: s0.idProgramu(fakulta.split(/\s+/).map((y) => y[0]).join("").slice(0, 6), p.meno, stupen, p.kod), fakulta, program: p.meno, stupen, forma: /kombinovan/i.test(p.meno) ? "kombinovaná" : "prezenční", roky: stupen === 1 ? 3 : stupen === 2 ? 2 : Math.max(5, ...z.map((y) => y[2])), akademickyRok: `${rok}/${rok + 1}`, plan: adresa, predmety: z });
    }
  }
  await s0.uloz();
}
