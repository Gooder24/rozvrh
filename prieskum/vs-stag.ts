// Predmety programov českých univerzít, ktoré majú IS/STAG s verejnými webovými službami (bez prihlásenia).
//   bun prieskum/vs-stag.ts zcu            jedna škola (každá je vlastný proces, 1 požiadavka za sekundu)
//   bun prieskum/vs-stag.ts zcu --len 5    skúška na piatich programoch
import type { VsOsoba, VsPredmet, VsZberRiadok } from "../web/typy";
import { slugSkoly } from "./vs-registre";
import { jeden, len, podmienky, rok, Skola, text, zacni } from "./vs-spolocne";

// Meno presne podľa štátneho registra, aby sa programy spojili s ním.
const SKOLY: Record<string, [server: string, nazov: string, skratka: string]> = {
  zcu: ["https://stag-ws.zcu.cz", "Západočeská univerzita v Plzni", "ZČU"],
  uhk: ["https://stagws.uhk.cz", "Univerzita Hradec Králové", "UHK"],
  ju: ["https://stag-ws.jcu.cz", "Jihočeská univerzita v Českých Budějovicích", "JU"],
  ujep: ["https://ws.ujep.cz", "Univerzita Jana Evangelisty Purkyně v Ústí nad Labem", "UJEP"],
  ou: ["https://wsstag.osu.cz", "Ostravská univerzita", "OU"],
  utb: ["https://stag-ws.utb.cz", "Univerzita Tomáše Bati ve Zlíně", "UTB"],
  tul: ["https://stag-ws.tul.cz", "Technická univerzita v Liberci", "TUL"],
  upce: ["https://stag-ws.upce.cz", "Univerzita Pardubice", "UPCE"],
  umprum: ["https://stag.umprum.cz", "Vysoká škola uměleckoprůmyslová v Praze", "UMPRUM"],
  vfu: ["https://stagweb.vfu.cz", "Veterinární univerzita Brno", "VETUNI"],
  upol: ["https://stagservices.upol.cz", "Univerzita Palackého v Olomouci", "UPOL"],
};

type Program = { stprIdno: number; nazev: string; kod: string; typ: string; forma: string; fakulta: string; stdDelka: number | null; platnyOd: string | null; neplatnyOd: string | null; jazyk: string | null };
type Obor = { oborIdno: number; nazev: string; cisloOboru: string | null; neplatnyOd: string | null };
type Plan = { stplIdno: number; verze: string; poradi: number | null };
type Riadok = { zkratka: string; katedra: string; nazev: string; kreditu: number | null; stplIdno: number; statut: string; doporucenyRocnik: number | null; doporucenySemestr: string | null; vyukaZS: string; vyukaLS: string; rozsah: string | null; typZk: string | null };
type Plne = Riadok & { pozadavky: string | null; typZkousky: string | null; maZapocetPredZk: string | null; garanti: string; prednasejici: string; cvicici: string; seminarici: string; predmetUrl: string | null } &
  Record<"jednotekPrednasek" | "jednotekCviceni" | "jednotekSeminare", number | null> & Record<"jednotkaPrednasky" | "jednotkaCviceni" | "jednotkaSeminare", string | null>;

/** Hodiny týždenne; iná jednotka než hodín za týždeň (blok, za semester) sa neprepočítava. */
export function hodinyStag(x: Pick<Plne, "jednotekPrednasek" | "jednotekCviceni" | "jednotekSeminare" | "jednotkaPrednasky" | "jednotkaCviceni" | "jednotkaSeminare">): VsPredmet["hodiny"] {
  const casti = [[x.jednotekPrednasek, x.jednotkaPrednasky], [x.jednotekCviceni, x.jednotkaCviceni], [x.jednotekSeminare, x.jednotkaSeminare]] as const;
  if (casti.some(([n, j]) => (n ?? 0) > 0 && j !== "HOD/TYD")) return null;
  return { P: casti[0][0] ?? 0, C: casti[1][0] ?? 0, L: 0, ...(casti[2][0] ? { S: casti[2][0] } : {}) };
}
export const menaStag = (t: string | null | undefined) => [...(t ?? "").matchAll(/'([^']{3,80})'/g)].map((m) => jeden(m[1]));

if (import.meta.main) {
  const kluc = process.argv[2] ?? "", s = SKOLY[kluc];
  if (!s) throw new Error(`škola: ${Object.keys(SKOLY).join(", ")}`);
  zacni(kluc);
  const [server, nazov, skratka] = s, B = `${server}/ws/services/rest2`;
  const json = async <T,>(cesta: string, k: string): Promise<T[]> => {
    const t = await text(`${B}/${cesta}${cesta.includes("?") ? "&" : "?"}outputFormat=JSON&rok=${rok}`);
    try { return t ? ((JSON.parse(t) as Record<string, T[]>)[k] ?? []) : []; } catch { return []; }
  };
  const skola = new Skola(slugSkoly(nazov), nazov, skratka, `${server}/ws/web`);
  const fakulty = new Map((await json<{ key: string; nazev: string }>("ciselniky/getCiselnik?domena=FAKULTA", "ciselnikItem")).map((x) => [x.key, jeden(x.nazev)]));
  const stupen = (t: string) => (/doktor/i.test(t) ? 3 : /navaz/i.test(t) ? 2 : /magist/i.test(t) ? 12 : /bakal/i.test(t) ? 1 : 0);
  const programy = (await json<Program>("programy/getStudijniProgramy", "programInfo"))
    .filter((p) => [1, 2, 12].includes(stupen(p.typ ?? "")) && (!p.neplatnyOd || Number(p.neplatnyOd) > rok) && (!p.platnyOd || Number(p.platnyOd) <= rok) && !/gener[aá]tor|pokus|test/i.test(p.nazev));
  console.log(`${skola.id}: ${programy.length} programov v STAG-u`);
  for (const [n, p] of programy.entries()) {
    if (n >= len) break;
    if (n % 25 === 0) console.log(`${new Date().toTimeString().slice(0, 5)} ${n}/${programy.length}, predmetov ${skola.predmety.size}`);
    for (const o of await json<Obor>(`programy/getOboryStudijnihoProgramu?stprIdno=${p.stprIdno}`, "oborInfo")) {
      if (o.neplatnyOd && Number(o.neplatnyOd) <= rok) continue;
      const plan = (await json<Plan>(`programy/getPlanyOboru?oborIdno=${o.oborIdno}`, "planInfo")).sort((a, b) => String(b.verze).localeCompare(String(a.verze)))[0];
      if (!plan) continue;
      const vsetky = (await json<Riadok>(`predmety/getPredmetyByObor?oborIdno=${o.oborIdno}`, "predmetOboru")).filter((x) => x.stplIdno === plan.stplIdno);
      if (vsetky.length < 5) continue;
      const kod = (x: Riadok) => `${x.katedra}/${x.zkratka}`;
      if (vsetky.some((x) => !skola.podrobne.has(kod(x)))) {
        const plne = await json<Plne>(`predmety/getPredmetyByOborFullInfo?oborIdno=${o.oborIdno}`, "predmetOboruFullInfo");
        // Veľký plán má odpoveď nad limit: predmety sa vypýtajú po jednom (každý v škole len raz).
        if (!plne.length) for (const x of new Map(vsetky.map((y) => [kod(y), y])).values()) if (!skola.podrobne.has(kod(x))) {
          skola.podrobne.add(kod(x));
          const t = await text(`${B}/predmety/getPredmetInfo?katedra=${encodeURIComponent(x.katedra)}&zkratka=${encodeURIComponent(x.zkratka)}&outputFormat=JSON&rok=${rok}`);
          try { if (t) plne.push({ ...x, ...(JSON.parse(t) as Plne) }); } catch { /* predmet ostane bez podrobností */ }
        }
        const nove = new Set(plne.map(kod));
        for (const x of plne) {
          const k = kod(x);
          if (!nove.delete(k) || skola.predmety.has(k)) continue;
          const ucia: VsOsoba[] = ([["garant", x.garanti], ["prednášajúci", x.prednasejici], ["cvičiaci", x.cvicici], ["vedie seminár", x.seminarici]] as const).flatMap(([uloha, m]) => menaStag(m).map((meno) => ({ meno, uloha })));
          const pod = podmienky(x.pozadavky);
          skola.podrobne.add(k);
          skola.predmety.set(k, { nazov: jeden(x.nazev), skratka: x.zkratka, kredity: x.kreditu, hodiny: hodinyStag(x), ukoncenie: jeden(`${x.typZkousky ?? ""}${x.maZapocetPredZk === "ANO" ? " a zápočet" : ""}`),
            ...(pod && !/nový QRAM/.test(pod) ? { podmienky: pod } : {}), ucia });
        }
      }
      const riadky = new Map<string, VsZberRiadok>();
      for (const x of vsetky) {
        const k = kod(x), sem = x.doporucenySemestr === "LS" ? "L" : x.doporucenySemestr === "ZS" ? "Z" : x.vyukaZS === "A" ? "Z" : "L";
        if (!skola.predmety.has(k)) skola.predmety.set(k, { nazov: jeden(x.nazev), skratka: x.zkratka, kredity: x.kreditu, hodiny: null });
        const r: VsZberRiadok = [k, x.statut === "A" ? "A" : x.statut === "B" ? "B" : "C", x.doporucenyRocnik ?? 0, sem], bol = riadky.get(k);
        if (!bol || r[1] < bol[1]) riadky.set(k, r); // ten istý predmet vo viacerých blokoch: platí prísnejší
      }
      const st = stupen(p.typ), nazovP = jeden(p.nazev), nazovO = jeden(o.nazev);
      const program = nazovO && nazovO.toLowerCase() !== nazovP.toLowerCase() ? `${nazovP}: ${nazovO}` : nazovP, fakulta = fakulty.get(p.fakulta) ?? p.fakulta;
      skola.pridaj({ id: skola.idProgramu(p.fakulta, program, st, `${p.forma[0] ?? ""}${o.oborIdno}`), fakulta, program, stupen: st, forma: p.forma.toLowerCase(), roky: p.stdDelka ?? (st === 1 ? 3 : st === 2 ? 2 : 5),
        akademickyRok: `${rok}/${rok + 1}`, ...(p.jazyk ? { jazyk: p.jazyk.toLowerCase() } : {}), plan: `${server}/ws/services/rest2/predmety/getPredmetyByObor?oborIdno=${o.oborIdno}&rok=${rok}&outputFormat=JSON`, predmety: [...riadky.values()] });
    }
  }
  await skola.uloz();
}
