// Texty na hľadanie škôl v API a MCP: malé písmená bez diakritiky. Zostavenie (web/build.ts) ich zapíše do
// /data/api-hladanie.json v poradí /data/skoly.json, aby studený štart Workera nenormalizoval tisíce textov
// (to stálo vyše 10 ms CPU, limit Free plánu Workers). Bez väzieb Workera, aby ho mohol použiť aj build.
import type { SkolaKratko } from "../../web/typy";

export const bezDiakritiky = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** [názov + obec + okres + subdoména, obec, kraj] */
export type TextyHladania = [text: string, miesto: string, kraj: string][];
export const textyHladania = (skoly: SkolaKratko[]): TextyHladania =>
  skoly.map((s) => [bezDiakritiky(`${s.nazov} ${s.miesto} ${s.okres} ${s.edupage ?? ""}`), bezDiakritiky(s.miesto), bezDiakritiky(s.kraj)]);

/** Programy vysokých škôl sú po riadkoch v 1024 dieloch: /data/vs/d/<diel>.ndjson celé údaje, /data/vs/s/<diel>.ndjson hotové stránky.
 *  Workers majú limit počtu súborov (20 000) aj CPU; Worker tak číta len malý diel a rozoberie len jeden riadok. */
export const dielVs = (id: string) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return ((h >>> 0) % 1024).toString(16).padStart(3, "0"); };
export const riadokVs = (diel: string, id: string) => {
  const zac = `{"id":"${id}",`, i = diel.startsWith(zac) ? 0 : diel.indexOf(`\n${zac}`) + 1;
  if (!i && !diel.startsWith(zac)) return null;
  const k = diel.indexOf("\n", i);
  return diel.slice(i, k < 0 ? undefined : k);
};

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
