// Známkovanie školy pre web a API zo zberu (data/znamkovanie.json, prieskum/znamkovanie.ts).
// Či je poriadok aktuálny, sa počíta pri každom zostavení: po auguste sa vlaňajší sám zmení na „neoverené“.
import type { Zaznam } from "../prieskum/znamkovanie";
import { cisty, meno } from "./sukromie";
import type { Znamkovanie } from "./typy";

/** Staršie poriadky sa nezobrazujú vôbec: rok pred troma a viac rokmi už o dnešku nič nehovorí. */
const NAJVIAC_ROKOV = 2;
const BEZ_POCTOV = { ucitelia: new Set<string>(), vyskyt: new Map<string, number>() };
const rokSlovom = (r: number) => `${r}/${r + 1}`;

export function znamkovanieSkoly(z: Zaznam | undefined, terajsi: number, bezpecnaUrl: (u: string) => string | null): Znamkovanie | null {
  if (!z?.rok || !z.url || z.rok > terajsi || terajsi - z.rok > NAJVIAC_ROKOV) return null;
  const url = bezpecnaUrl(z.url);
  const stupnice = z.stupnice ?? [];
  // Veta z dokumentu ani jeho názov nesmú niesť meno.
  const slovne = z.slovne && !meno(z.slovne, BEZ_POCTOV, false) ? cisty(z.slovne, 260) : null;
  if (!url || (!stupnice.length && !slovne)) return null;
  const dokument = z.dokument && !meno(z.dokument, BEZ_POCTOV, false) ? cisty(z.dokument, 90) : "";
  return {
    aktualne: z.rok === terajsi, skolskyRok: rokSlovom(z.rok), platiOd: z.od ?? null, stupnice, slovne,
    dokument: /\p{L}{4}/u.test(dokument) ? dokument : "Dokument školy o hodnotení", url, skontrolovane: z.skusane,
  };
}
