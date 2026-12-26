// Kedy sa neučí: štátne sviatky, prázdniny podľa krajov a voľné dni, ktoré škola sama zapísala do EduPage.
// Kód beží v prehliadači (klient.ts) aj pri obnove (prieskum/obnova.ts), preto bez závislostí.
import type { Volno } from "./typy";

const B = ["Bratislavský", "Nitriansky", "Trnavský"], S = ["Banskobystrický", "Žilinský", "Trenčiansky"], V = ["Košický", "Prešovský"];
/** Termíny ministerstva pre školský rok 2026/2027 (minedu.sk/terminy-prazdnin). Ďalší rok treba doplniť, keď ich zverejní. */
const PRAZDNINY: (Volno & { kraje?: string[] })[] = [
  { od: "2026-07-01", do: "2026-08-31", nazov: "letné prázdniny" },
  { od: "2026-10-29", do: "2026-10-30", nazov: "jesenné prázdniny" },
  { od: "2026-12-23", do: "2027-01-07", nazov: "vianočné prázdniny" },
  { od: "2027-02-01", do: "2027-02-01", nazov: "polročné prázdniny" },
  { od: "2027-02-15", do: "2027-02-19", nazov: "jarné prázdniny", kraje: S },
  { od: "2027-02-22", do: "2027-02-26", nazov: "jarné prázdniny", kraje: V },
  { od: "2027-03-01", do: "2027-03-05", nazov: "jarné prázdniny", kraje: B },
  { od: "2027-03-25", do: "2027-03-30", nazov: "veľkonočné prázdniny" },
  { od: "2027-07-01", do: "2027-08-31", nazov: "letné prázdniny" },
];
/** Posledný deň, pre ktorý termíny prázdnin poznáme. */
export const PRAZDNINY_DO = PRAZDNINY.at(-1)!.do;

/** Dni pracovného pokoja; 8. máj a 15. september v roku 2026 voľné neboli, 1. september, 28. október a 17. november sa učí. */
const SVIATKY = ["01-01", "01-06", "05-01", "05-08", "07-05", "08-29", "09-15", "11-01", "12-24", "12-25", "12-26"];
/** Veľkonočná nedeľa (gregoriánsky výpočet). */
function velkaNoc(r: number) {
  const a = r % 19, b = Math.floor(r / 100), c = r % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return Date.UTC(r, Math.floor(n / 31) - 1, (n % 31) + 1);
}
export function jeSviatok(den: string): boolean {
  if (den === "2026-05-08" || den === "2026-09-15") return false;
  const nedela = velkaNoc(Number(den.slice(0, 4))), t = Date.parse(`${den}T00:00:00Z`);
  return SVIATKY.includes(den.slice(5)) || t === nedela - 2 * 864e5 || t === nedela + 864e5;
}

/** Prečo sa v ten deň (RRRR-MM-DD) v škole neučí; null = o voľne nevieme. `skolske`: voľné dni zapísané školou. */
export function volnyDen(den: string, kraj: string, skolske: Volno[] = []): string | null {
  const v = (x: Volno) => x.od <= den && den <= x.do;
  if (jeSviatok(den)) return "sviatok";
  return PRAZDNINY.find((p) => v(p) && (!p.kraje || p.kraje.includes(kraj)))?.nazov ?? skolske.find(v)?.nazov ?? null;
}
