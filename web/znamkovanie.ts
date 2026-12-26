// Známkovanie školy pre web a API zo zberu (data/znamkovanie.json, prieskum/znamkovanie.ts).
// Či je poriadok aktuálny, sa počíta pri každom zostavení: po auguste sa vlaňajší sám zmení na „neoverené“.
import type { Zaznam } from "../prieskum/znamkovanie";
import { pouzitieDokumentu, sDokumentom, zrozumitelnaVeta } from "../prieskum/stupnica";
import { cisty, meno } from "./sukromie";
import type { OdhadZnamkovania, Skola, Stupnica, Znamkovanie } from "./typy";

/** Staršie poriadky sa nezobrazujú vôbec: rok pred troma a viac rokmi už o dnešku nič nehovorí. */
export const NAJVIAC_ROKOV = 2;
const BEZ_POCTOV = { ucitelia: new Set<string>(), vyskyt: new Map<string, number>() };
const rokSlovom = (r: number) => `${r}/${r + 1}`;

/** Na čo je stupnica podľa prečítaného dokumentu (prieskum/precitane.ts); null = nie sú to školské známky. */
export type Znacka = Pick<Stupnica, "pre" | "cast" | "vsetky" | "ajInde">;
/** `dokument` je adresa bez podpisu: keď škola zverejní iný, prečítané neplatí. */
export type Precitane = { dokument: string; stupnice: Record<string, Znacka | null> };
/** Stupnice, ktoré sa líšia len zápisom (89 a 89,99), sú jedna. */
export const klucStupnice = (x: Stupnica) => `${x.jednotka}|${x.max}|${x.riadky.map((r) => r.od)}`;
/** Bežné stupnice prvé, potom len pre určitý druh prác, nakoniec pre žiakov so znevýhodnením. */
const poradie = (x: Stupnica) => (x.cast?.startsWith("žiaci so znevýhodnením") ? 2 : x.pre?.every((p) => /^(?:diktáty|slohové|slovná zásoba|projekty|ústne|praktické|laboratórne|krátke)|\((?:diktáty|slohové|slovná)/.test(p)) ? 1 : 0);

/** Dve podoby tej istej stupnice (89 a 89,99): platí pre predmety oboch. */
function spoj(a: Stupnica, b: Stupnica): Stupnica {
  const { pre: _p, ajInde: _i, vsetky: _v, ...s } = a;
  const pre = [...new Set([...(a.pre ?? []), ...(b.pre ?? [])])];
  const vsetky = a.vsetky || b.vsetky, ajInde = [a, b].some((x) => x.ajInde || (!x.pre && !x.vsetky));
  return { ...s, ...(pre.length ? { pre } : {}), ...(vsetky ? { vsetky } : pre.length && ajInde ? { ajInde: true as const } : {}) };
}

export function znamkovanieSkoly(z: Zaznam | undefined, terajsi: number, bezpecnaUrl: (u: string) => string | null, precitane?: Precitane): Znamkovanie | null {
  if (!z?.rok || !z.url || z.rok > terajsi || terajsi - z.rok > NAJVIAC_ROKOV) return null;
  const url = bezpecnaUrl(z.url);
  // Názov dokumentu povie, že je len pre predmet či ročník.
  const pre = pouzitieDokumentu(z.dokument ?? "");
  const podla = new Map<string, Stupnica>();
  for (const x of z.stupnice ?? []) {
    // Údaj zo zberu už názov dokumentu zohľadnil; opakovanie nič nepridá.
    const k = klucStupnice(x), skor = podla.get(k);
    const y = sDokumentom(x, pre);
    podla.set(k, skor ? spoj(skor, y) : y);
  }
  const citane = precitane && z.url.startsWith(precitane.dokument) ? precitane.stupnice : {};
  const vsetkyCitane = [...podla.keys()].every((k) => k in citane);
  const stupnice = [...podla].flatMap(([k, s]) => {
    if (!(k in citane)) {
      // Program zapisuje stupeň či ročník z názvu dokumentu medzi predmety; von ide zvlášť.
      const cast = s.pre?.filter((p) => /(?:stupeň|ročník|cyklus)$/.test(p)) ?? [], { pre, ...x } = s, zvysok = pre?.filter((p) => !cast.includes(p)) ?? [];
      return [{ ...x, ...(cast.length ? { cast: cast.join(", ") } : {}), ...(zvysok.length ? { pre: zvysok } : {}) }];
    }
    const { pre: _p, vsetky: _v, ajInde: _i, ...x } = s;
    return citane[k] ? [{ ...x, ...citane[k] }] : [];
  }).sort((a, b) => poradie(a) - poradie(b));
  // Veta z dokumentu ani jeho názov nesmú niesť meno.
  const slovne = z.slovne && zrozumitelnaVeta(z.slovne) && !meno(z.slovne, BEZ_POCTOV, false) ? cisty(z.slovne, 260) : null;
  if (!url || (!stupnice.length && !slovne)) return null;
  const dokument = z.dokument && !meno(z.dokument, BEZ_POCTOV, false) ? cisty(z.dokument.replace(/&[a-z]+;?|[→►]/gi, " ").replace(/%28/g, "(").replace(/%29/g, ")").replace(/\(\d\)/g, "").replace(/_/g, " ").replace(/\s*\((?:(?:PDF|DOCX?)[;,] )?[\d.,]+ [KM]B\)|\.(?:pdf|docx?)\b/gi, ""), 90) : "";
  return {
    aktualne: z.rok === terajsi, skolskyRok: rokSlovom(z.rok), podlaSuboru: !!z.podlaSuboru, platiOd: z.od && !z.od.endsWith("-06-30") ? z.od : null, stupnice, ...(stupnice.length && vsetkyCitane ? { precitane: true as const } : {}), slovne,
    dokument: /\p{L}{4}/u.test(dokument) ? dokument : "Dokument školy o hodnotení", url, skontrolovane: z.skusane,
  };
}

/** Školy, kde sa percentami bežne neznámkuje alebo o tom nemáme údaje: špeciálne, praktické, učilištia, konzervatóriá, pre nadaných. */
const BEZ_ODHADU = /špeciáln|špec\.|internátn|praktick|učilišt|^OU |postihn|nadan|konzervat|reedukač|pre žiakov s|pre deti s/i;

/** Najčastejšie hranice medzi školami jedného stupňa; každá škola sa ráta raz, hlavnou percentuálnou stupnicou. */
export function odhadStupnice(skoly: Pick<Skola, "znamkovanie">[]): OdhadZnamkovania | null {
  const podla = new Map<string, number[]>();
  let zo = 0;
  for (const s of skoly) {
    const z = s.znamkovanie?.stupnice.filter((x) => x.jednotka === "%" && poradie(x) < 2) ?? [];
    const hranice = (z.find((x) => x.vsetky) ?? z.find((x) => !x.pre) ?? z.find((x) => !poradie(x)))?.riadky.map((r) => Math.round(r.od));
    if (hranice?.length !== 5) continue;
    zo++;
    const k = hranice.slice(0, 3).join("/");
    podla.set(k, [...(podla.get(k) ?? []), hranice[3]!]);
  }
  const naj = [...podla].sort((a, b) => b[1].length - a[1].length)[0];
  if (!naj || zo < 30) return null;
  // Najužšie rozmedzie hranice 4 a 5, do ktorého sa zmestí aspoň 90 % týchto škôl.
  const stvorky = naj[1].sort((a, b) => a - b), kolko = Math.ceil(stvorky.length * 0.9);
  const patkaPod = stvorky.slice(0, stvorky.length - kolko + 1).map((od, i): [number, number] => [od, stvorky[i + kolko - 1]!])
    .sort((a, b) => a[1] - a[0] - (b[1] - b[0]))[0]!;
  return { hranice: naj[0].split("/").map(Number), patkaPod, ma: naj[1].length, zo };
}

/** Odhad dostane len škola, o ktorej známkovaní nemáme žiadny vlastný údaj, ani starý. */
export function doplnOdhady(skoly: Skola[], zaznamy: Record<string, Zaznam>) {
  for (const stupen of ["SŠ", "ZŠ"] as const) {
    const zoStupna = skoly.filter((s) => s.stupen === stupen), odhad = odhadStupnice(zoStupna);
    if (odhad) for (const s of zoStupna) {
      const z = zaznamy[s.id];
      if (!s.znamkovanie && !z?.stupnice?.length && !z?.slovne && ![s.nazov, s.druh, s.typ].some((x) => BEZ_ODHADU.test(x))) s.znamkovanieOdhad = odhad;
    }
  }
}
