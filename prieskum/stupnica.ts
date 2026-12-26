// Čítanie klasifikačných poriadkov: stupnica známok (percentá alebo body), slovné hodnotenie a rok dokumentu z textu.
// Radšej nič ako zlé: stupnica platí, len keď má známky 1 až 5 za sebou, rozsahy na seba nadväzujú a pokrývajú všetko
// od najvyššej hodnoty po nulu. Čokoľvek iné (chýbajúca známka, preklep v rozsahu, dvojznačný riadok) sa zahodí.
import type { Stupnica } from "../web/typy";

const bez = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const cislo = (s: string) => Number(s.replace(",", "."));

const SLOVA: [RegExp, number][] = [[/(?<![a-z])nedostatocn/, 5], [/(?<![a-z])dostatocn/, 4], [/(?<![a-z])dobr[yaeo]/, 3], [/(?<![a-z])chvalitebn/, 2], [/(?<![a-z])vyborn/, 1],
  // Školy s vyučovacím jazykom maďarským.
  [/elegtelen/, 5], [/elegseges/, 4], [/(?<![a-z])jo(?![a-z])/, 3], [/dicseretes/, 2], [/kituno|jeles/, 1]];
const C = String.raw`(\d{1,3}(?:[.,]\d{1,2})?)`;
const POMLCKA = String.raw`\s*(?:-|–|—|−|a[žz]|do)\s*`;
const ROZSAH = new RegExp(String.raw`(?<![\d.,/])(?:od\s+)?${C}\s*(%|bod\p{L}*|b\.)?${POMLCKA}${C}\s*(%|bod\p{L}*|b\.)?(?![\d/])`, "giu");
const MENEJ = new RegExp(String.raw`(?:menej\s+(?:ako|ne[žz])|pod|do|<)\s*${C}\s*(%|bod\p{L}*|b\.)|${C}\s*(%|bod\p{L}*|b\.)\s+a\s+menej`, "giu");

type Rozsah = { od: number; do: number; jednotka: "%" | "body" | null; menej: boolean; i: number; dlzka: number };
const jednotka = (s: string | undefined) => (!s ? null : s === "%" ? "%" as const : "body" as const);

function rozsahy(povodny: string): Rozsah[] {
  // Písmo v PDF občas vráti „áko“ namiesto „ako“; bez diakritiky sú pozície rovnaké.
  const riadok = bez(povodny).length === povodny.length ? bez(povodny) : povodny;
  const out: Rozsah[] = [];
  for (const m of riadok.matchAll(ROZSAH)) {
    const a = cislo(m[1]!), b = cislo(m[3]!);
    out.push({ od: Math.min(a, b), do: Math.max(a, b), jednotka: jednotka(m[4] ?? m[2]), menej: false, i: m.index, dlzka: m[0].length });
  }
  for (const m of riadok.matchAll(MENEJ)) {
    if (out.some((r) => m.index < r.i + r.dlzka && r.i < m.index + m[0].length)) continue;
    const a = cislo(m[1] ?? m[3]!);
    out.push({ od: 0, do: a, jednotka: jednotka(m[2] ?? m[4]), menej: !/a\s+menej|^do/i.test(m[0]), i: m.index, dlzka: m[0].length });
  }
  return out.sort((a, b) => a.i - b.i);
}

/** Známka zo zvyšku riadka bez rozsahu: slovo (výborný) alebo samostatná číslica 1–5; nejasný riadok = null. */
function znamka(zvysok: string): number | null {
  const t = bez(zvysok);
  // „chválitebný (2) – dobrá úroveň“: platí slovo, pri ktorom stojí jeho číslo, ďalšie slová ho len vysvetľujú.
  for (const m of t.matchAll(/(?<![a-z])(vyborn|chvalitebn|dobr|dostatocn|nedostatocn)[a-z]{1,3}\s*\(\s*([1-5])\s*\)|(?<![\d.,%])([1-5])\s*(?:\(|[-–])\s*(vyborn|chvalitebn|dobr|dostatocn|nedostatocn)[a-z]{1,3}(?![a-z])/g))
    if (SLOVA.find(([r]) => r.test(`${m[1] ?? m[4]}y`))?.[1] === Number(m[2] ?? m[3])) return Number(m[2] ?? m[3]);
  const slova = [...new Set(SLOVA.filter(([r]) => r.test(t)).map(([, n]) => n))];
  const cisla = [...new Set([...t.matchAll(/(?<![\d.,%/-])([1-5])(?![\d%/]|[.,]\d)/g)].map((m) => Number(m[1])))];
  if (slova.length > 1) return null;
  if (slova.length === 1) return !cisla.length || cisla.includes(slova[0]!) ? slova[0]! : null;
  return cisla.length === 1 ? cisla[0]! : null;
}

type Riadok = { znamka: number; r: Rozsah; riadok: number };

/** Päť riadkov so známkami 1–5 je platná stupnica: rozsahy klesajú, nadväzujú a končia nulou. */
function over(z: Riadok[], text: string): Stupnica | null {
  if (z.length !== 5 || z.some((x, i) => x.znamka !== i + 1)) return null;
  const j = new Set(z.map((x) => x.r.jednotka).filter(Boolean));
  if (j.size > 1) return null;
  const max = z[0]!.r.do;
  const jedn = [...j][0] ?? (max === 100 && /%|percent/i.test(bez(text)) ? "%" : /bod/i.test(text) ? "body" : null);
  if (!jedn || (jedn === "%" && max !== 100) || max < 10) return null;
  const riadky = z.map((x) => ({ znamka: x.znamka, od: x.r.od, do: x.r.do, ...(x.r.menej ? { menejAko: true as const } : {}) }));
  for (let i = 1; i < 5; i++) {
    const vyssia = riadky[i - 1]!, t = riadky[i]!;
    // „menej ako 30 %“ po „50 – 30 %“: horná hranica je presne spodok vyššej známky.
    if (t.od >= t.do && !(i === 4 && t.do === 0)) return null;
    const medzera = vyssia.od - t.do;
    if (medzera < 0 || medzera > 1) return null;
  }
  if (riadky[4]!.od > 1) return null;
  riadky[4]!.od = 0;
  if (riadky[0]!.od >= riadky[0]!.do) return null;
  return { jednotka: jedn, max, riadky };
}

const PERCENTA = new RegExp(String.raw`(?<!\d|\d[.,])${C}\s*%?\s*(?:-|–|—|−|do|az)\s*${C}\s*%`, "g");
const percenta = (l: string): Rozsah[] => [...l.matchAll(PERCENTA)].map((m) => {
  const a = cislo(m[1]!), b = cislo(m[2]!);
  return { od: Math.min(a, b), do: Math.max(a, b), jednotka: "%" as const, menej: false, i: m.index, dlzka: m[0].length };
});
const CELE = /(?<![\d.,%/-])([1-5])(?![\d%/]|[.,]\d)/g;

/** c) Viac stĺpcov vedľa seba: rovnaká stupnica pre dva stupne, percentá vedľa počtu chýb, percentá nad číslami známok. */
function vStlpcoch(povodne: string[]): { stupnica: Stupnica; riadok: number }[] {
  // „1 – 100% – 90%“: prvá pomlčka oddeľuje známku, nie rozsah.
  const riadky = povodne.map((l) => bez(l).replace(/(^|\s{2,})([1-5])\s*[-–—]\s*(?=\d+(?:[.,]\d+)?\s*%\s*[-–—]\s*\d)/g, "$1$2   ")), out: { stupnica: Stupnica; riadok: number }[] = [];
  const pridaj = (z: Riadok[], riadok: number) => { const s = over(z, "%"); if (s) out.push({ stupnica: s, riadok }); return !!s; };
  const kandidati: { znamka: number; r: Rozsah[]; riadok: number }[] = [];
  riadky.forEach((l, i) => {
    const r = percenta(l);
    if (!r.length) return;
    // Naležato: päť rozsahov na riadku a na niektorom z dvoch ďalších čísla 1 2 3 4 5 v tom istom poradí.
    if (r.length === 5 || r.length === 10) for (const k of [i + 1, i + 2]) {
      const cisla = [...(riadky[k] ?? "").matchAll(CELE)].slice(0, 5).map((m) => Number(m[1]));
      if (cisla.join() === "1,2,3,4,5" && pridaj(r.slice(0, 5).map((x, n) => ({ znamka: n + 1, r: x, riadok: i })), i)) return;
    }
    // Známka je číslo v prvom stĺpci, inak jediná známka, ktorá na riadku ostane po vynechaní všetkých rozsahov.
    const prva = l.match(/^\s*([1-5])(?:\s{2,}|\s*[-–]\s*(?=\d+\s*%))/)?.[1];
    const vsetky = rozsahy(l);
    const zvysok = vsetky.reduceRight((t, x) => `${t.slice(0, x.i)} ; ${t.slice(x.i + x.dlzka)}`, l).replace(/\d+ a viac chyb/g, " ");
    const z = prva ? Number(prva) : znamka(zvysok);
    if (z && r.length <= 3) kandidati.push({ znamka: z, r, riadok: i });
  });
  for (let i = 0; i + 5 <= kandidati.length; i++) {
    const z = kandidati.slice(i, i + 5), n = z[0]!.r.length;
    if (z[4]!.riadok - z[0]!.riadok > 18 || z.some((x) => x.r.length !== n)) continue;
    let ok = false;
    for (let k = 0; k < n; k++) ok = pridaj(z.map((x) => ({ znamka: x.znamka, r: x.r[k]!, riadok: x.riadok })), z[0]!.riadok) || ok;
    if (ok) i += 4;
  }
  return out;
}

// d) Známka a rozsah tesne za sebou, aj cez konce riadkov: bunky tabuľky z Wordu pod sebou alebo stupnica vo vete.
const SLOVO = String.raw`(?:nedostatocn\p{L}*|dostatocn\p{L}*|dobr[yaeo]|chvalitebn\p{L}*|vyborn\p{L}*)`;
const MEDZI = String.raw`[\s\-–—=:;,.|()…→•·]{0,60}`;
const ZN = String.raw`((?:${SLOVO}|(?<![\d.,%])[1-5](?![\d%.,]\d|\d|\s*%))(?:${MEDZI}(?:${SLOVO}|(?<!\d)[1-5](?!\s*[-–—]\s*\d|[\d%]|\.|,\d|\s*%)))?)`;
const RZ = String.raw`((?<![\d.,])\d{1,3}(?:[.,]\d{1,2})?\s*%?\s*(?:-|–|—|−|do|az)\s*\d{1,3}(?:[.,]\d{1,2})?\s*%)`;
// Najnižšia známka býva „24 % a menej“, „24 a menej %“, „menej ako 25 %“ alebo len „24 %“.
const KONIEC = String.raw`(${RZ.slice(1, -1)}|(?:menej\s+(?:ako|nez)\s*)?(?<![\d.,])\d{1,2}(?:[.,]\d{1,2})?\s*(?:%\s*(?:[-–—]\s*)?(?:a\s+menej)?|(?:[-–—]\s*)?a\s+menej\s*%)\s*>?)`;
const NAJPRV_ROZSAH = new RegExp(`${`${RZ}${MEDZI}${ZN}${MEDZI}`.repeat(4)}${KONIEC}${MEDZI}${ZN}`, "gu");
const NAJPRV_ZNAMKA = new RegExp(`${`${ZN}${MEDZI}${RZ}${MEDZI}`.repeat(4)}${ZN}${MEDZI}${KONIEC}`, "gu");
function zaSebou(povodny: string): { stupnica: Stupnica; riadok: number }[] {
  const text = bez(povodny), out: { stupnica: Stupnica; riadok: number }[] = [];
  for (const [vzor, posun] of [[NAJPRV_ROZSAH, 0], [NAJPRV_ZNAMKA, 1]] as const) for (const m of text.matchAll(vzor)) {
    const z = [0, 1, 2, 3, 4].map((n) => {
      const kus = m[1 + 2 * n + posun]!, cisla = [...kus.matchAll(/\d+(?:[.,]\d+)?/g)].map((x) => cislo(x[0]));
      const r: Rozsah = { od: cisla.length > 1 ? Math.min(...cisla) : 0, do: Math.max(...cisla), jednotka: "%", menej: /menej\s+(?:ako|nez)/.test(kus), i: 0, dlzka: 0 };
      return { znamka: znamka(m[1 + 2 * n + (1 - posun)]!) ?? 0, r, riadok: 0 };
    });
    const s = over(z, "%");
    if (s) out.push({ stupnica: s, riadok: text.slice(0, m.index).split("\n").length - 1 });
  }
  return out;
}

/** e) Len spodné hranice pod sebou: „od 90 % – výborný“ … „menej ako 25 % – nedostatočný“. */
function odHranice(povodne: string[]): { stupnica: Stupnica; riadok: number }[] {
  const out: { stupnica: Stupnica; riadok: number }[] = [];
  const h = povodne.map((l) => {
    const t = bez(l).replace(/(?<=%\s*)do menej (?:ako|nez) \d{1,2}\s*%/, " ").replace(/(\d{1,2})\s*%\s*a viac/, "od $1 %");
    const m = t.match(/(?:(?<![a-z])(?:od|do|nad|viac ako|aspon|min\S*)|>=?|≥)\s*(\d{1,2}(?:[.,]\d)?)\s*%/);
    const pod = t.match(/(?:menej ako|menej nez|pod|<)\s*(\d{1,2}(?:[.,]\d)?)\s*%|(\d{1,2}(?:[.,]\d)?)\s*%\s*a menej/);
    const x = pod ?? m;
    if (!x || (t.match(/%/g) ?? []).length !== 1) return null;
    const z = znamka(t.replace(x[0], " ; "));
    return z ? { z, od: cislo((x[1] ?? x[2])!), pod: !!pod } : null;
  });
  for (let i = 0; i + 5 <= h.length; i++) {
    const p = h.slice(i, i + 5);
    if (!p.every((x, n) => x && x.z === n + 1 && x.pod === (n === 4))) continue;
    const od = p.map((x) => x!.od);
    // Piata známka sa musí začínať tesne pod štvrtou, inak čísla znamenajú niečo iné.
    if (od[0]! < 80 || od.slice(1, 4).some((x, n) => x >= od[n]!) || od[3]! - od[4]! > 1 || od[4]! > od[3]!) continue;
    const presne = od[4] === od[3];
    out.push({ riadok: i, stupnica: { jednotka: "%", max: 100, riadky: p.map((_, n) => n === 4 ? { znamka: 5, od: 0, do: od[4]!, ...(presne ? { menejAko: true as const } : {}) }
      : { znamka: n + 1, od: od[n]!, do: n ? od[n - 1]! : 100, ...(n ? { menejAko: true as const } : {}) }) } });
  }
  return out;
}

/** Všetky platné stupnice v texte, v poradí výskytu, s číslom riadka, kde začínajú (na popis z nadpisu). */
export function najdi(text: string): { stupnica: Stupnica; riadok: number }[] {
  // Bodkované vodiace čiary („100% - 90% .....1“) sú len medzera.
  text = text.replace(/\.{2,}|…/g, (x) => " ".repeat(x.length)).replace(/[‐‑‒―]/g, "–");
  const riadky = text.split(/\r?\n/);
  const out: { stupnica: Stupnica; riadok: number }[] = [];
  // a) Známka na riadok („90 – 100 %   výborný (1)“).
  const kandidati: Riadok[] = [];
  const neciste = new Set<number>();
  riadky.forEach((l, i) => {
    const r = rozsahy(l);
    if (r.length !== 1) { if (r.length > 1) neciste.add(i); return; }
    const z = znamka(`${l.slice(0, r[0]!.i)} ; ${l.slice(r[0]!.i + r[0]!.dlzka)}`);
    if (z) kandidati.push({ znamka: z, r: r[0]!, riadok: i });
  });
  for (let i = 0; i + 5 <= kandidati.length; i++) {
    const z = kandidati.slice(i, i + 5);
    const [a, b] = [z[0]!.riadok, z[4]!.riadok];
    if (b - a > 14 || [...neciste].some((n) => n > a && n < b)) continue;
    // Stupnica zoradená od 5 po 1 je tá istá stupnica.
    const zoradene = z[0]!.znamka === 5 ? [...z].reverse() : z;
    const s = over(zoradene, riadky.slice(Math.max(0, a - 8), b + 2).join("\n"));
    if (s) { out.push({ stupnica: s, riadok: a }); i += 4; }
  }
  // b) Tabuľka naležato: riadok so známkami 1 2 3 4 5 a do troch riadkov pod ním (alebo nad ním) päť rozsahov.
  riadky.forEach((l, i) => {
    const r = rozsahy(l);
    if (r.length !== 5) return;
    for (const k of [i - 1, i - 2, i - 3, i + 1, i + 2]) {
      const h = riadky[k];
      if (!h || rozsahy(h).length) continue;
      const t = bez(h);
      const cisla = [...t.matchAll(/(?<![\d.,%/])([1-5])(?![\d%/]|[.,]\d)/g)].map((m) => Number(m[1]));
      const slova = [...t.matchAll(/(nedostatocn|dostatocn|dobr[yaeo]|chvalitebn|vyborn)/g)].map((m) => SLOVA.find(([x]) => x.test(m[1]!))![1]);
      const zn = cisla.length === 5 ? cisla : slova.length === 5 ? slova : null;
      if (!zn) continue;
      const s = over(zn.map((n, x) => ({ znamka: n, r: r[x]!, riadok: i })), riadky.slice(Math.max(0, i - 6), i + 4).join("\n"));
      if (s) { out.push({ stupnica: s, riadok: Math.min(i, k) }); return; }
    }
  });
  out.push(...vStlpcoch(riadky), ...zaSebou(text), ...odHranice(riadky));
  return out.sort((a, b) => a.riadok - b.riadok);
}

/** Predmety a druhy prác, ktoré v nadpise nad stupnicou povedia, na čo je. */
const JAZYKY: [string, string][] = [["slovensk", "slovenský"], ["anglick", "anglický"], ["nemeck", "nemecký"], ["rusk", "ruský"], ["francuzsk", "francúzsky"], ["spanielsk", "španielsky"], ["taliansk", "taliansky"], ["madarsk", "maďarský"], ["ukrajinsk", "ukrajinský"]];
const POPISY: [RegExp, string][] = [
  ...JAZYKY.map(([k, p]): [RegExp, string] => [new RegExp(`(?<![a-z])${k}\\S* jazyk\\S*(?: a (?:slovensk\\S* )?literatur\\S*)?|(?<![a-z])jazyk\\S* ${k}\\S*`, "g"), `${p} jazyk`]),
  [/(?<![a-z])sjl(?![a-z])/g, "slovenský jazyk"], [/cudz\S* jazy\S*/g, "cudzie jazyky"], [/matemati\S*/g, "matematika"],
  [/informatik\S*/g, "informatika"], [/fyzik\S*/g, "fyzika"], [/chemi\S*/g, "chémia"], [/biologi\S*/g, "biológia"], [/dejepis\S*/g, "dejepis"], [/geografi\S*/g, "geografia"],
  [/prirodoved(?!n)\S*/g, "prírodoveda"], [/vlastived\S*/g, "vlastiveda"], [/prvouk\S*/g, "prvouka"], [/obcian\S* (?:nauk|vychov)\S*/g, "občianska náuka"], [/telesn\S* (?:a sport\S* )?vychov\S*/g, "telesná a športová výchova"],
  [/hudobn\S* vychov\S*/g, "hudobná výchova"], [/vytvarn\S* vychov\S*/g, "výtvarná výchova"], [/eticka vychova|etickej vychov\S*|eticku vychovu/g, "etická výchova"], [/ekonomik\S*/g, "ekonomika"], [/uctovnictv\S*/g, "účtovníctvo"],
  [/odborn\S* (?:vyucovac\S* )?predmet\S*/g, "odborné predmety"], [/odborn\S* vycvik\S*/g, "odborný výcvik"], [/nabozen\S*(?: vychov\S*)?/g, "náboženská výchova"],
  [/humanitn\S* (?:vyucovac\S* )?predmet\S*/g, "humanitné predmety"], [/prirodovedn\S* (?:vyucovac\S* )?predmet\S*/g, "prírodovedné predmety"], [/spolocenskovedn\S* (?:vyucovac\S* )?predmet\S*/g, "spoločenskovedné predmety"], [/vychovn\S* (?:vyucovac\S* )?predmet\S*/g, "výchovy"],
  [/diktat\S*/g, "diktáty"], [/pravopisn\S*/g, "pravopisné cvičenia"], [/praktick\S* (?:maturit|skus|cast)\S*/g, "praktická časť"], [/komisional\S*/g, "komisionálne skúšky"],
];
const len = (najdene: string[]) => {
  const p = [...new Set(najdene)];
  // „Anglický jazyk ako 1. cudzí jazyk“ je angličtina, nie všetky cudzie jazyky.
  return p.some((x) => / jazyk$/.test(x) && x !== "slovenský jazyk") ? p.filter((x) => x !== "cudzie jazyky") : p;
};
const predmety = (t: string) => len(POPISY.filter(([r]) => bez(t).search(r) >= 0).map(([, p]) => p));

// Slová, ktoré sú predmetom len v nadpise („Technika“); vo vete znamenajú hocičo.
const V_NADPISE: [RegExp, string][] = [[/(?<![a-z])technik[auy]?(?![a-z])/g, "technika"], [/clovek\S* a prirod\S*/g, "človek a príroda"], [/clovek\S* a spolocnos\S*/g, "človek a spoločnosť"], [/clovek\S* a (?:svet\S* prac\S*)/g, "človek a svet práce"],
  [/svet\S* prace/g, "svet práce"], [/pracovn\S* vyucovan\S*/g, "pracovné vyučovanie"], [/psychologi\S*/g, "psychológia"], [/odborn\S* prax\S*/g, "odborná prax"], [/umeni\S* a kultur\S*/g, "umenie a kultúra"]];
const SKRATKY: Record<string, string> = { SJL: "slovenský jazyk", ANJ: "anglický jazyk", AJ: "anglický jazyk", NEJ: "nemecký jazyk", NJ: "nemecký jazyk", RUJ: "ruský jazyk", MAT: "matematika", INF: "informatika", FYZ: "fyzika", CHE: "chémia", BIO: "biológia",
  DEJ: "dejepis", GEO: "geografia", OBN: "občianska náuka", VLA: "vlastiveda", PRV: "prvouka", PVO: "prírodoveda", PDA: "prírodoveda", THD: "technika", TSV: "telesná a športová výchova", HUV: "hudobná výchova", VYV: "výtvarná výchova", ETV: "etická výchova", NBV: "náboženská výchova" };
const VYPLN = /^(?:predmet\S*|vyucovac\S*|hodnot\S*|klasifik\S*|kriteri\S*|system\S*|sposob\S*|konkretizaci\S*|ziak\S*|ziac\S*|stupn\S*|stupen|rocnik\S*|roc|cykl\S*|isced|literatur\S*|seminar\S*|podmienk\S*|specifik\S*|zasad\S*|pravidl\S*|pisomn\S*|kontroln\S*|prac[aeiu]?|ako|prv\S*|druh\S*|[a-z]|vo|zo|so|pre|na|aj|zs|ss|gym\S*|[ivx]+|\d+)$/;
const PREDMETOVE = new Set([...POPISY.map(([, p]) => p), ...V_NADPISE.map(([, p]) => p)].filter((p) => !/diktáty|pravopisné|praktická|komisionálne/.test(p)));

/** Predmety z riadka, ktorý je celý len nadpisom predmetu („3.2 Hodnotenie v predmete fyzika“); veta ani odrážka nie je. */
function nadpisPredmetu(riadok: string): string[] {
  const l = riadok.trim();
  if (!l || l.length > 100 || /^[•·●○▪➢✓*–-]|^[^\p{L}\d(]|[;,]$|\S\s{3,}\S|\.{3}/u.test(l)) return [];
  let t = bez(l);
  const p: string[] = [];
  for (const [r, nazov] of [...POPISY, ...V_NADPISE]) t = t.replace(r, () => (PREDMETOVE.has(nazov) && p.push(nazov), " "));
  const zvysok = t.split(/[^a-z\d]+/).filter(Boolean);
  const velke = new Set(l.split(/[^\p{L}]+/u));
  for (const w of zvysok) {
    const s = SKRATKY[w.toUpperCase()];
    if (s && velke.has(w.toUpperCase())) p.push(s);
    else if (!VYPLN.test(w)) return [];
  }
  return len(p);
}

const VSETKY = /(?:vo |v ramci |pre |na )(?:vsetk\S*|kazd\S*)(?: \S+){0,2} predmet|(?:v|pre) kazd\S*(?: \S+)? predmet/;
const JEDNOTNA = /jednotn\S*(?: \S+){0,2} (?:stupnic|hodnotiac|klasifikac)/;
const VYNIMKA = /s vynimkou|okrem|ak (?:nie|v|to)|inak/;
/** Predmet, nie druh prác, stupeň ani ročník. */
export const jePredmet = (p: string) => PREDMETOVE.has(p);
/** Zoznam skratiek v riadku nad stupnicou („Stupnica hodnotenia: SJL, DEJ, OBN“); jediná skratka môže byť čokoľvek. */
function zoSkratiek(l: string): string[] {
  const p = l.split(/[^\p{L}]+/u).flatMap((w) => SKRATKY[w] ?? []);
  return p.length > 1 ? p : [];
}
/** Najviac toľko neprázdnych riadkov môže byť medzi nadpisom predmetu a jeho stupnicou. */
const NAJDALEJ = 45;
/** Číslo kapitoly („3.2“, „B.1.4“) po častiach; prázdne, keď riadok číslovaný nie je. */
const cislovanie = (l: string) => l.trim().match(/^((?:[A-Z]\.)?\d{1,2}(?:\.\d{1,2})*)\.?\s+\p{Lu}/u)?.[1]!.split(".") ?? [];
/** Začala medzi nadpisom predmetu a stupnicou iná kapitola? „1. Písomné práce“ pod nadpisom je len zoznam. */
const inaKapitola = (predmet: string[], medzi: string[]) => medzi.length < 2
  ? predmet.length === 1 && Number(medzi[0]) === Number(predmet[0]) + 1
  : !predmet.length || medzi.length <= predmet.length;

/** Predmet z nadpisu kapitoly, v ktorej stupnica je. Keď po ňom začala iná kapitola, na stupnicu sa už nevzťahuje. */
function zKapitoly(riadky: string[], i: number): string[] | null {
  const kapitoly: string[][] = [];
  for (let j = i - 1, n = 0; j >= 0 && n < NAJDALEJ; j--) {
    const l = riadky[j]!.trim();
    if (!l) continue;
    n++;
    const p = nadpisPredmetu(l);
    if (p.length) {
      const susedia = [riadky.slice(0, j).findLast((x) => x.trim()), riadky.slice(j + 1, i).find((x) => x.trim())];
      // Viac predmetov pod sebou je zoznam alebo obsah, nie nadpis.
      if (susedia.some((x) => x && nadpisPredmetu(x).length)) return null;
      return kapitoly.some((k) => inaKapitola(cislovanie(l), k)) ? null : p;
    }
    const t = bez(l), c = cislovanie(l);
    if (/^(?:clanok|cl\.|priloha|§|cast )|^(?:[ivx]+\.|\d+\.?)? ?(?:vseobecn|zaverecn|spolocn)\S* (?:ustanoven|hodnoten|zasad|klasifik|kriteri)|vsetk\S*(?: \S+){0,2} predmet|vychovn\S* opatren|hodnoten\S*(?: a klasifik\S*)? spravan/.test(t)) return null;
    if (c.length && l.length < 90) kapitoly.push(c);
  }
  return null;
}

/** Na čo je stupnica: „vsetky“, keď to dokument výslovne píše, predmety z nadpisu, alebo null, keď to nepovie. */
function popis(riadky: string[], i: number): string[] | "vsetky" | null {
  // Najprv nadpis v troch najbližších riadkoch: krátky, bez stĺpcov tabuľky, nie veta. „Diktáty, previerky a kontrolné
  // práce“ znamená, že stupnica nie je len pre jeden druh prác; predmet vtedy môže povedať už len nadpis kapitoly.
  const nad = riadky.slice(0, i).map((l) => l.trim()).filter(Boolean).slice(-3);
  const spolu = bez(nad.join(" ").replace(/\s+/g, " "));
  const vsetky = spolu.match(VSETKY);
  if (vsetky) return VYNIMKA.test(spolu.slice(vsetky.index)) ? ["všetky predmety okrem výnimiek"] : "vsetky";
  if (/ostatn\S*(?: \S+)? predmet/.test(spolu)) return ["ostatné predmety"];
  if (/vsetk|vseobecno/.test(spolu)) return null;
  if (!/previerok|previerk|kontroln\S* prac|pisomn\S* prac/.test(spolu)) {
    const najdene = len(nad.filter((l) => l.length < 80 && !/[.;,]$|\S\s{3,}\S/.test(l)).flatMap((l) => [...predmety(l), ...zoSkratiek(l)]));
    if (najdene.length) return najdene;
  }
  return zKapitoly(riadky, i) ?? (JEDNOTNA.test(spolu) ? "vsetky" : null);
}

/** Na čo je celý dokument podľa názvu odkazu („ruský jazyk“, „Kritériá hodnotenia ANJ“, „2. stupeň“). */
export function pouzitieDokumentu(nazov: string): string[] {
  const t = nazov.replace(/[_+-]/g, " "), n = bez(t);
  const skratky: [RegExp, string][] = [[/\bMAT\b/, "matematika"], [/\bSJL\b/, "slovenský jazyk"], [/\bANJ\b/, "anglický jazyk"], [/\bNEJ\b/, "nemecký jazyk"], [/\b(?:CUJ|CJ|PKCJ)\b/, "cudzie jazyky"], [/\bINF\b/, "informatika"]];
  // „1. a 2. stupeň“ je celá škola, nie jeden stupeň.
  const stupen = n.match(/(?<![a-z\d])(?<!\d\.? ?(?:a|,|–) ?)(ii|i|[12])(?:\. ?| )stup[ne]/)?.[1], cyklus = n.match(/(?<![a-z\d.])(?<!\d\.? ?(?:a|,|–) ?)(iii|ii|i|[123])(?:\. ?| )cykl/)?.[1];
  const roc = n.match(/(?<![\d.])([1-9])\.? ?(?:(-|–| |az?) ?([1-9])\.? ?)?(?:r\.|roc)/);
  return [...new Set([...predmety(t), ...skratky.filter(([r]) => r.test(t)).map(([, p]) => p),
    ...(stupen ? [`${{ i: 1, ii: 2 }[stupen] ?? stupen}. stupeň`] : []), ...(/jazyk a komunikacia/.test(n) && !predmety(t).length ? ["jazyk a komunikácia"] : []), ...(roc ? [roc[3] ? `${roc[1]}. ${roc[2] === "a" ? "a" : "–"} ${roc[3]}. ročník` : `${roc[1]}. ročník`] : []), ...(cyklus ? [`${{ i: 1, ii: 2, iii: 3 }[cyklus] ?? cyklus}. cyklus`] : [])])];
}

/** Stupnica z dokumentu, ktorý je podľa názvu len pre predmet, stupeň či ročník („Hodnotenie 1. cyklus“). */
export function sDokumentom(s: Stupnica, pre: string[]): Stupnica {
  if (!pre.length) return s;
  if (pre.some(jePredmet)) { const { vsetky: _v, ajInde: _i, ...x } = s; return { ...x, pre: x.pre?.some(jePredmet) ? x.pre : pre }; }
  return { ...s, pre: [...new Set([...pre, ...(s.pre ?? [])])] };
}

const kluc = (s: Stupnica) => `${s.jednotka}|${s.max}|${s.riadky.map((r) => `${r.od}-${r.do}`).join(",")}`;

/** Rôzne stupnice dokumentu, najčastejšia prvá; „pre“ hovorí, pri akých predmetoch ich dokument uvádza. */
export function stupniceZTextu(text: string): Stupnica[] {
  const riadky = text.split(/\r?\n/);
  const podla = new Map<string, { s: Stupnica; popisy: ReturnType<typeof popis>[] }>();
  for (const { stupnica, riadok } of najdi(text)) {
    // Bodovanie maturitnej, záverečnej či prijímacej skúšky nehovorí nič o známkach počas roka.
    if (stupnica.jednotka === "body" && /maturit|zaverecn\S* skus|prijimac/.test(bez(riadky.slice(Math.max(0, riadok - 40), riadok).join(" ").replace(/\s+/g, " ").slice(-700)))) continue;
    const k = kluc(stupnica);
    if (!podla.has(k)) podla.set(k, { s: stupnica, popisy: [] });
    podla.get(k)!.popisy.push(popis(riadky, riadok));
  }
  return [...podla.values()].sort((a, b) => b.popisy.length - a.popisy.length).map(({ s, popisy }) => {
    if (popisy.includes("vsetky")) return { ...s, vsetky: true as const };
    const pre = len(popisy.flatMap((p) => (Array.isArray(p) ? p : [])));
    return pre.length ? { ...s, pre, ...(popisy.includes(null) ? { ajInde: true as const } : {}) } : s;
  });
}

/** Citát musí sám dávať zmysel: nie zlepený nadpis s vetou, definícia, minulý rok ani výpočet možností. */
export const zrozumitelnaVeta = (veta: string) =>
  !/^\p{Lu}{4}|^Základná škola|\p{Ll} \d{1,2}\. \p{Lu}|formou: a\)|\p{Ll} (?:V|Na|Hodnotenie|Žiaci|Žiak) |\d\) |\d\) ?\p{Lu}|- V /u.test(veta)
  && !/nehodnoteny|nehodnoti(?! klasif)|(?<![a-z])bol[aoi]?(?![a-z])|atribut|formami|forma hodnotenia|^zasady/.test(bez(veta));

/** Veta z dokumentu o tom, v ktorých ročníkoch sa hodnotí slovne (doslovná citácia), alebo null. */
export function slovneZTextu(text: string): string | null {
  const vety = text.replace(/-\n\s*/g, "").replace(/\s+/g, " ").split(/(?<=[a-zľščťžýáíéúäôňďŕĺ)]{2}[.;])\s+(?=\p{Lu}|\d|[a-z]\))/u);
  for (const v of vety) {
    const t = bez(v);
    // Kus tabuľky, nadpisu alebo text s pokazenou diakritikou („šlovneho hodnoteniá“) sa necituje.
    const veta = v.trim().replace(/^(?:\d{1,3}\s+)?(?:[-•–]|\(?[\da-z]{1,3}[.)])\s*/, "");
    if (veta.length < 30 || veta.length > 260 || !/rocnik/.test(t) || !/^\p{Lu}\p{L}*\s/u.test(veta) || !/[.;]$/.test(veta)) continue;
    if (/[\uE000-\uF8FF]|(?<!\p{L})(?:áko|žiák|žiáci|ná|šlov\p{L}*|\p{L}+niá)(?!\p{L})|(\S{4,}) \1 \1|(?<!\p{L})(?:Článok|Predmet:)/iu.test(veta)) continue;
    if (!/(?<![a-z])(?:sa|su|je|prebieha|hodnotime|klasifikujeme|hodnoti)(?![a-z])/.test(t)) continue;
    if (!/(hodnot|klasifik)\S*(?: \S+){0,4} (?:len |iba |vylucne )?slovne|slovn\S+ hodnoten/.test(t)) continue;
    // Podmienečné a všeobecné vety („môže“, „ak“, „zákonný zástupca požiada“) o škole nič nehovoria.
    if (/(?<![a-z])(?:alebo|moze|mozu|mozno|ak|pripade|poziada|ziadost|rozhodne|rozhodnut|znevyhodnen|specialn|vyvinov|postihnut)/.test(t) || !zrozumitelnaVeta(veta)) continue;
    return veta;
  }
  return null;
}

const MESIACE = ["januar", "februar", "marc", "april", "maj", "jun", "jul", "august", "septemb", "oktob", "novemb", "decemb"];
/** Začiatok školského roka, z ktorého dokument je (2026 = 2026/2027), a deň, od ktorého platí. Budúce roky sa neberú. */
export function rokDokumentu(text: string, terajsi: number): { rok: number; od: string | null } | null {
  const t = bez(text).replace(/\s+/g, " ");
  const roky = [...t.matchAll(/(?<!\d)(20[12]\d)\s*[/–-]\s*(?:20)?([12]\d)(?!\d)/g)].filter((m) => Number(m[2]) === (Number(m[1]) + 1) % 100).map((m) => Number(m[1]));
  const datumy: string[] = [];
  for (const m of t.matchAll(/(?:platnost|ucinnost|plati|platny|platna|platne|ucinny|nadobuda|vstupuje|aktualizaci)[^.]{0,80}?(?<!\d)(\d{1,2})\s?\.\s?(\d{1,2}|[a-z]{3,10})\.?\s?(20[12]\d)/g)) {
    const mes = /^\d/.test(m[2]!) ? Number(m[2]) : MESIACE.findIndex((x) => m[2]!.startsWith(x)) + 1;
    if (/(?<![a-z])do(?![a-z])/.test(m[0])) continue; // „platí do 30. 6.“ nie je začiatok platnosti
    if (m[3] === "2011" && mes === 5 && Number(m[1]) === 1) continue; // od 1. 5. 2011 platí pokyn ministerstva č. 22/2011, nie poriadok školy
    if (mes >= 1 && mes <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31) datumy.push(`${m[3]}-${String(mes).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`);
  }
  // Školský rok dátumu: od augusta nový.
  const zDatumu = (d: string) => Number(d.slice(0, 4)) - (Number(d.slice(5, 7)) >= 8 ? 0 : 1);
  const od = datumy.filter((d) => zDatumu(d) <= terajsi).sort().at(-1) ?? null;
  const rok = Math.max(...roky.filter((r) => r <= terajsi), od ? zDatumu(od) : 0);
  return rok >= 2010 ? { rok, od: od && zDatumu(od) === rok ? od : null } : null;
}

/** Rok z názvu dokumentu, kde škola píše aj „2026 2027“, „26_27“ alebo „od 1.9.2026“; inak null. */
export function rokNazvu(nazov: string, terajsi: number): { rok: number; od: string | null } | null {
  const t = bez(nazov).replace(/[_\s]+/g, " ");
  const roky = [...t.matchAll(/(?<!\d)(?:20)?([12]\d) ?[/–. -] ?(?:20)?([12]\d)(?![\d.])/g)].filter((m) => Number(m[2]) === Number(m[1]) + 1).map((m) => 2000 + Number(m[1]));
  // „1. 9. 2026“ je začiatok školského roka; iný dátum v názve môže byť hocičo.
  for (const m of t.matchAll(/(?<!\d)0?1[. ]+0?9[. ]+(?:20)?([12]\d)(?!\d)/g)) roky.push(2000 + Number(m[1]));
  const rok = Math.max(0, ...roky.filter((r) => r <= terajsi));
  return rok ? { rok, od: null } : null;
}

/** Text stránky, z ktorého sa smie čítať rok: bez odkazov, menu a päty, kde bývajú roky iných dokumentov. */
export const bezMenu = (html: string) => html.replace(/<(nav|header|footer|aside|a|title|select)\b[\s\S]*?<\/\1>/gi, " ");
