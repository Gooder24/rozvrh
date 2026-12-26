// Texty na hľadanie škôl v API a MCP: malé písmená bez diakritiky. Zostavenie (web/build.ts) ich zapíše do
// /data/api-hladanie.json v poradí /data/skoly.json, aby studený štart Workera nenormalizoval tisíce textov
// (to stálo vyše 10 ms CPU, limit Free plánu Workers). Bez väzieb Workera, aby ho mohol použiť aj build.
import type { SkolaKratko } from "../../web/typy";

export const bezDiakritiky = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Bežné skratky druhu školy, ktoré úradný názov nemá („SPŠE“, „OA“, „ZŠ“). */
const SKRATKY: [RegExp, string][] = [
  [/zakladna skola/, "zs"], [/gymnazium/, "gym"], [/obchodna akademia/, "oa"], [/hotelova akademia/, "ha"], [/spojena skola/, "ss"],
  [/stredna odborna skola/, "sos"], [/stredna priemyselna skola/, "sps"], [/priemyselna skola elektrotechnick/, "spse"], [/priemyselna skola strojnick/, "spss"],
  [/priemyselna skola informacnych/, "spsit"], [/priemyselna skola dopravn/, "spsd"], [/priemyselna skola stavebn/, "spsst"], [/zdravotnicka skola/, "szs"], [/umeleckeho priemyslu/, "sup"],
];
/** [názov + ulica + obec + okres + subdoména + skratky, obec, kraj] */
export type TextyHladania = [text: string, miesto: string, kraj: string][];
export const textyHladania = (skoly: SkolaKratko[]): TextyHladania =>
  skoly.map((s) => {
    const nazov = bezDiakritiky(s.nazov);
    return [`${nazov} ${bezDiakritiky(`${s.ulica} ${s.miesto} ${s.okres} ${s.edupage ?? ""}`)} ${SKRATKY.filter(([r]) => r.test(nazov)).map(([, k]) => k).join(" ")}`.replace(/\s+/g, " ").trim(), bezDiakritiky(s.miesto), bezDiakritiky(s.kraj)];
  });

/** Slová, ktoré ľudia a agenti do hľadania píšu, ale v údajoch nie sú (o čo im ide, nie ktorá škola). */
const VYPLN = new Set("a aj na v vo u pri pre do z zo od o k ku the of in at for and class skola skoly skole school schools slovakia slovensko zvonenie rozvrh rozvrhy hodin znamkovanie timetable bell schedule triedy trieda program programy studijny".split(" "));
/** Slová dopytu bez diakritiky a interpunkcie; výplň sa vynechá, ak po nej niečo ostane. */
export function slovaDopytu(q: string) {
  const vsetky = bezDiakritiky(q).split(/[^\p{L}\p{N}-]+/u).map((w) => w.replace(/^-+|-+$/g, "")).filter(Boolean);
  const vecne = vsetky.filter((w) => !VYPLN.has(w));
  return vecne.length ? vecne : vsetky;
}
/** Krátke slovo („oa“, „uk“) len na začiatku slova textu, inak by sedelo na pol zoznamu; dlhšie kdekoľvek. */
const jeV = (text: string, w: string) => (w.length > 3 ? text.includes(w) : text.startsWith(w) || text.includes(` ${w}`));
export const sediVsetko = (text: string, slova: string[]) => slova.every((w) => jeV(text, w));
/** Ako dobre text sedí aj so skloňovaním („v Žiline“, „Veľkej okružnej“): za každé slovo 0 až 1 podľa toho, aký dlhý
 *  začiatok slova sa v texte nájde. */
export function zhoda(text: string, slova: string[]) {
  let spolu = 0;
  for (const w of slova) {
    if (jeV(text, w)) { spolu += 1; continue; }
    let n = Math.max(4, Math.floor(w.length * 0.6));
    if (n >= w.length || !text.includes(` ${w.slice(0, n)}`) && !text.startsWith(w.slice(0, n))) continue;
    while (n + 1 < w.length && text.includes(w.slice(0, n + 1))) n++;
    spolu += n / w.length;
  }
  return spolu;
}

/** Programy vysokých škôl sú po riadkoch v 1024 dieloch: /data/vs/d/<diel>.ndjson celé údaje, /data/vs/s/<diel>.ndjson hotové stránky.
 *  Workers majú limit počtu súborov (20 000) aj CPU; Worker tak číta len malý diel a rozoberie len jeden riadok. */
export const dielVs = (id: string) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return ((h >>> 0) % 1024).toString(16).padStart(3, "0"); };
export const riadokVs = (diel: string, id: string) => {
  const zac = `{"id":"${id}",`, i = diel.startsWith(zac) ? 0 : diel.indexOf(`\n${zac}`) + 1;
  if (!i && !diel.startsWith(zac)) return null;
  const k = diel.indexOf("\n", i);
  return diel.slice(i, k < 0 ? undefined : k);
};

/** Kam do obalu /data/obal-hladania.txt vloží Worker výsledky hľadania. */
export const MIESTO_VYSLEDKOV = "<!--vysledky-->";

/** Dlaždice mapy: OpenFreeMap (zadarmo, bez kľúča, údaje OpenStreetMap). */
export const DLAZDICE = "https://tiles.openfreemap.org";
/** Hlavičky stránok: pre statické súbory ich zostavenie zapíše do _headers, stránke programu vysokej školy ich dá Worker. */
export const HLAVICKY_STRANKY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ${DLAZDICE}; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
  "X-Frame-Options": "DENY",
  "Strict-Transport-Security": "max-age=31536000",
};
