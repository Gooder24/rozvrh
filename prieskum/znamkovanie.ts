// Ako školy známkujú: na webe školy nájde klasifikačný (hodnotiaci, školský) poriadok a prečíta z neho stupnicu.
//   bun prieskum/znamkovanie.ts --vzorka=30      každá n-tá škola z oboch registrov (skúška, výsledky idú do súboru tiež)
//   bun prieskum/znamkovanie.ts                  všetky školy, ktoré sa tento školský rok ešte neskúšali (dá sa prerušiť)
//   bun prieskum/znamkovanie.ts --znova 1000…    vybrané školy znova
// Výsledok: data/znamkovanie.json. Zber beží len cez deň (7:00–21:00), 1 požiadavka za sekundu, nikdy naraz s obnovou.
// Čo sa z dokumentu nedá spoľahlivo prečítať, sa neuloží (prieskum/stupnica.ts).
import { rename } from "node:fs/promises";
import { meno } from "../web/sukromie";
import type { Stupnica } from "../web/typy";
import { cezDen } from "./historia";
import { bezDiakritiky, dekoduj, nastavUA, poziadavky, skolskyRok, stiahni, UA_DOKUMENTY, vlastnyWeb, zablokovane, zamkni, zhodaAdresy, type Skola } from "./sonda";
import { bezMenu, pouzitieDokumentu, rokDokumentu, rokNazvu, slovneZTextu, stupniceZTextu } from "./stupnica";

const SUBOR = "data/znamkovanie.json";
/** rok: začiatok školského roka dokumentu; aktuálny je, len keď sedí s dnešným (počíta sa až pri zostavení webu). */
export type Zaznam = {
  skusane: string; stav: "stupnica" | "slovne" | "bez_roka" | "necitatelne" | "nenajdene" | "nedostupne";
  rok?: number; od?: string | null; stupnice?: Stupnica[]; slovne?: string | null; dokument?: string; url?: string;
};

type Odkaz = { url: string; text: string; vaha: number };
// Poradie: klasifikačný poriadok, hodnotenie žiakov, školský poriadok, stránky s dokumentmi.
function vaha(ciel: string): number | null {
  if (/maturit|komision|zaverecn|cudzinc|prijimac|kriteria prijat|hodnotiaca sprav|sprava o (?:vysledk|cinnost)|samohodnot|hodnotenie skoly|stravn|jedaln|klub|materska|ms[ -]poriadok|poriadok ms|sutaz|gdpr|ihrisk|telocvic|poriadok ucebn|verejne obstar/.test(ciel)) return null;
  if (/klasifik/.test(ciel)) return 0;
  if (/hodnoten|kriteri|stupnic/.test(ciel)) return 1;
  if (/skolsky[ _-]*poriadok|vnutorny[ _-]*poriadok|poriadok[ _-]*skoly/.test(ciel)) return 2;
  if (/dokument|poriadky|legislativ|na stiahnutie|smernic|predpisy|pre rodicov|pre ziakov/.test(ciel)) return 3;
  return null;
}
export function odkazy(html: string, base: string, rok: number): Odkaz[] {
  const out = new Map<string, Odkaz>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,400}?)<\/a>/gi)) {
    const text = dekoduj(m[2]!.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    let url: URL;
    try { url = new URL(dekoduj(m[1]!).trim(), base); } catch { continue; }
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    let cesta = url.pathname;
    try { cesta = decodeURIComponent(cesta); } catch { /* ostane zakódovaná */ }
    const ciel = bezDiakritiky(`${text} ${cesta.split("/").slice(-2).join(" ")}`).replace(/[_+]/g, " ");
    const v = vaha(ciel);
    if (v === null || out.has(url.href)) continue;
    // Dokument s tohtoročným rokom v názve má prednosť pred starším.
    const letosny = new RegExp(`${rok}\\s*[/_–-]\\s*(?:20)?${(rok + 1) % 100}`).test(`${text} ${cesta}`);
    out.set(url.href, { url: url.href, text, vaha: v - (letosny && v < 3 ? 0.5 : 0) });
  }
  return [...out.values()].sort((a, b) => a.vaha - b.vaha);
}

// Bunka tabuľky ostane na jednom riadku, aj keď má v sebe odseky (tabuľky vložené z Wordu).
export const textStranky = (html: string) => dekoduj(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
  .replace(/<t[dh]\b(?:(?!<t[dhr]\b)[\s\S])*?<\/t[dh]>/gi, (b) => b.replace(/<\/?(?:p|div|li|ul|h\d)\b[^>]*>|<br\s*\/?>|\s+/gi, " "))
  .replace(/(<\/t[dh]>)\s+(?=<t[dh]\b)/gi, "$1").replace(/<\/(?:p|div|tr|li|h\d|table)>|<br\s*\/?>/gi, "\n").replace(/<\/t[dh]>/gi, "   ").replace(/<[^>]+>/g, " ")
  .replace(/[ \t]{2,}/g, "  ").replace(/^\s+/gm, ""));

type Nalez = Pick<Zaznam, "rok" | "od" | "stupnice" | "slovne" | "dokument" | "url">;

// Súbor je vo verejnom repe: názov dokumentu ani veta z neho nesmú niesť meno (rovnaký filter ako na webe).
const BEZ_POCTOV = { ucitelia: new Set<string>(), vyskyt: new Map<string, number>() };
const bezMena = (t: string) => (meno(t, BEZ_POCTOV, false) ? null : t);

async function preskumaj(s: Skola, webUrl: string | null, rok: number, kontrola: (v: string[]) => void): Promise<Zaznam> {
  const skusane = new Date().toISOString().slice(0, 10);
  if (!webUrl) return { skusane, stav: "nedostupne" };
  let hp = await stiahni(webUrl);
  if (!hp.ok && webUrl.startsWith("https:")) hp = await stiahni(webUrl.replace(/^https:/, "http:"));
  if (!hp.ok) return { skusane, stav: "nedostupne" };
  const start = [{ html: hp.text, url: hp.url }];
  // Škola na EduPage má dokumenty často na vlastnom webe; berie sa, len keď na ňom sedí adresa školy.
  if (/\.edupage\.org$/i.test(new URL(hp.url).hostname)) {
    const v = vlastnyWeb(hp.text);
    if (v) { const w = await stiahni(v); if (w.ok && !w.pdf && zhodaAdresy(w.text, s).ok) start.push({ html: w.text, url: w.url }); }
  }
  const navstivene = new Set(start.map((x) => x.url));
  let fronta = start.flatMap((x) => odkazy(x.html, x.url, rok)).sort((a, b) => a.vaha - b.vaha);
  if (start.length === 1 && !fronta.some((o) => o.vaha <= 2) && /edupage/i.test(hp.text)) fronta.push({ url: `${new URL(hp.url).origin}/a/skolsky-poriadok`, text: "Školský poriadok", vaha: 2 });
  const nalezy: Nalez[] = [];
  const videne: string[] = [];
  const LIMIT = 10;
  let n = 0;
  while (fronta.length && n < LIMIT) {
    const o = fronta.shift()!;
    if (navstivene.has(o.url)) continue;
    navstivene.add(o.url);
    n++;
    const p = await stiahni(o.url);
    if (!p.ok) continue;
    const text = p.pdf ? p.text : textStranky(p.text);
    // Školský rok z webovej stránky platí, len keď stojí pri „platný od“; „2026/2027“ tam býva aj pri celkom inej správe.
    const zTextu = p.pdf ? rokDokumentu(text, rok) : rokDokumentu(textStranky(bezMenu(p.text)), rok);
    const zNazvu = rokNazvu(o.text, rok) ?? rokDokumentu(o.text, rok);
    const r = [zNazvu, p.pdf || zTextu?.od ? zTextu : null].filter((x) => x !== null).sort((a, b) => b.rok - a.rok || Number(!!b.od) - Number(!!a.od))[0];
    const pre = pouzitieDokumentu(o.text.trim() || new URL(o.url).pathname.split("/").at(-1)!);
    const stupnice = stupniceZTextu(text).map((x) => (x.pre || !pre.length ? x : { ...x, pre }));
    const veta = slovneZTextu(text), slovne = veta && bezMena(veta);
    if (o.vaha < 3 && (p.pdf || stupnice.length)) videne.push(`${o.text.slice(0, 80)} | ${o.url}`);
    if (stupnice.length || (slovne && o.vaha < 3)) nalezy.push({ ...(r ? { rok: r.rok, od: r.od } : {}), stupnice, slovne, dokument: bezMena(o.text.slice(0, 120)) ?? "", url: o.url });
    // Tohtoročný dokument so stupnicou: ďalej netreba hľadať.
    if (stupnice.length && r?.rok === rok) break;
    if (!p.pdf) {
      const dalsie = odkazy(p.text, p.url, rok).filter((x) => !navstivene.has(x.url));
      fronta = [...new Map([...fronta, ...dalsie].map((x) => [x.url, x])).values()].sort((a, b) => a.vaha - b.vaha);
    }
  }
  const poradie = (x: Nalez) => (x.rok ?? 0) * 10 + (x.stupnice!.length ? 5 : 0);
  const naj = nalezy.sort((a, b) => poradie(b) - poradie(a))[0];
  kontrola(videne);
  if (!naj) return { skusane, stav: videne.length ? "necitatelne" : "nenajdene" };
  if (!naj.rok) return { skusane, stav: "bez_roka", ...naj };
  return { skusane, stav: naj.stupnice!.length ? "stupnica" : "slovne", ...naj };
}

if (import.meta.main) {
  const ARGY = process.argv.slice(2);
  if (!cezDen()) { console.log("zber beží len od 7:00 do 21:00"); process.exit(0); }
  zamkni();
  nastavUA(UA_DOKUMENTY);
  const rok = skolskyRok();
  const vyradene = (await Bun.file("data/vyradene.json").json().catch(() => ({}))) as Record<string, string>;
  const skoly: (Skola & { dir: string })[] = [];
  for (const [reg, dir] of [["data/skoly-register.json", "data/prieskum"], ["data/zs/skoly-register.json", "data/zs/prieskum"]] as const)
    skoly.push(...((await Bun.file(reg).json()) as Skola[]).filter((s) => !vyradene[s.eduid]).map((s) => ({ ...s, dir })));
  const vysledky = (await Bun.file(SUBOR).json().catch(() => ({}))) as Record<string, Zaznam>;
  const uloz = async () => {
    const zoradene = Object.fromEntries(Object.entries(vysledky).sort((a, b) => a[0].localeCompare(b[0])));
    await Bun.write(`${SUBOR}.tmp`, `{\n${Object.entries(zoradene).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
    await rename(`${SUBOR}.tmp`, SUBOR);
  };
  const vzorka = Number(ARGY.find((a) => a.startsWith("--vzorka="))?.slice(9) ?? 0);
  const ids = ARGY.filter((a) => /^\d+$/.test(a));
  const zaciatokRoka = `${rok}-08-01`;
  let zoznam = skoly.filter((s) => (vysledky[s.eduid]?.skusane ?? "") < zaciatokRoka);
  if (vzorka) zoznam = skoly.filter((_, i) => i % Math.floor(skoly.length / vzorka) === 7).slice(0, vzorka);
  if (ids.length) zoznam = skoly.filter((s) => ids.includes(s.eduid));
  console.log(`${zoznam.length} škôl`);
  const fronta = [...zoznam];
  let hotovo = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let s = fronta.shift(); s; s = fronta.shift()) {
      if (!cezDen()) return;
      if (zablokovane) return;
      const v = (await Bun.file(`${s.dir}/${s.eduid}.json`).json().catch(() => null)) as { edupage?: { sub: string }; web_konecna?: string } | null;
      const reg = (s.web ?? "").split(/[\s,;]+/).find((a) => /\./.test(a));
      const web = v?.edupage ? `https://${v.edupage.sub}.edupage.org/` : v?.web_konecna ?? (reg ? (/^https?:/i.test(reg) ? reg : `https://${reg}`) : null);
      let videne: string[] = [];
      const z = await preskumaj(s, web, rok, (v) => { videne = v; });
      if (zablokovane) return;
      vysledky[s.eduid] = z;
      hotovo++;
      if (zoznam.length <= 60) console.log(`${s.eduid} ${z.stav} ${z.rok ?? ""} ${z.stupnice?.length ?? 0} | ${s.nazov.slice(0, 40)}, ${s.miesto} | ${z.url ?? videne[0] ?? ""}`);
      if (hotovo % 25 === 0) { await uloz(); console.log(`${hotovo}/${zoznam.length}`); }
    }
  }));
  await uloz();
  const stavy: Record<string, number> = {};
  for (const z of Object.values(vysledky)) stavy[z.stav] = (stavy[z.stav] ?? 0) + 1;
  console.log(zablokovane ? "zastavené: EduPage blokuje" : fronta.length ? "zastavené o 21:00, pokračuje ďalší beh" : "hotovo", stavy, "požiadaviek", poziadavky);
}
