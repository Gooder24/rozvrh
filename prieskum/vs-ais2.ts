// Predmety programov slovenských univerzít, ktoré majú akademický systém AIS2 s verejným úložiskom (repo2): študijné plány
// a informačné listy v XML, tak ako ich škola sama zverejňuje.
//   bun prieskum/vs-ais2.ts upjs            jedna škola (každá je vlastný proces, 1 požiadavka za sekundu)
//   bun prieskum/vs-ais2.ts upjs --len 5    skúška na piatich plánoch z každej fakulty
import type { VsPredmet, VsZberRiadok } from "../web/typy";
import { slugSkoly } from "./vs-registre";
import { html, jeden, len, podmienky, Skola, slug, text, vahyPodielu, zacni } from "./vs-spolocne";

const SKOLY: Record<string, [host: string, nazov: string, skratka: string]> = {
  uk: ["ais2.uniba.sk", "Univerzita Komenského v Bratislave", "UK"],
  upjs: ["ais2.upjs.sk", "Univerzita Pavla Jozefa Šafárika v Košiciach", "UPJŠ"],
  umb: ["ais2.umb.sk", "Univerzita Mateja Bela v Banskej Bystrici", "UMB"],
  ucm: ["ais2.ucm.sk", "Univerzita sv. Cyrila a Metoda v Trnave", "UCM"],
  tnuad: ["ais2.tnuni.sk", "Trenčianska univerzita Alexandra Dubčeka v Trenčíne", "TnUAD"],
  ujs: ["ais2.ujs.sk", "Univerzita J. Selyeho", "UJS"],
  uvlf: ["ais2.uvlf.sk", "Univerzita veterinárskeho lekárstva a farmácie v Košiciach", "UVLF"],
};

const pole = (x: string, n: string) => jeden(html(x.match(new RegExp(`<${n}>([^<]*)</${n}>`))?.[1] ?? ""));
const casti = (x: string, n: string) => x.match(new RegExp(`<${n}>[\\s\\S]*?</${n}>`, "g")) ?? [];
/** „2P + 3C“ je týždenne; rozsah za semester („28s“) alebo v dňoch sa neprepočítava. */
export function hodinyAis(t: string): VsPredmet["hodiny"] {
  const h: NonNullable<VsPredmet["hodiny"]> = { P: 0, C: 0, L: 0 };
  if (!t) return null;
  for (const x of t.split("+").map((y) => y.trim())) {
    const m = x.match(/^(\d+(?:[.,]\d+)?)([PCSLK])$/);
    if (!m) return null;
    h[m[2] as "P"] = (h[m[2] as "P"] ?? 0) + Number(m[1]!.replace(",", "."));
  }
  return h;
}
const UKONCENIE: Record<string, string> = { H: "hodnotenie", S: "skúška", A: "absolvovanie", KZ: "klasifikovaný zápočet", Z: "zápočet", SS: "štátna skúška", OB: "obhajoba", PH: "priebežné hodnotenie" };
const STUPNE: Record<string, number> = { "I.": 1, "II.": 2, "I.II.": 12, "I.+II.": 12, "I. a II.": 12, "I.,II.": 12 };
export type PlanAis = { kod: string; program: string; stupen: number; forma: string; rok: string; odbor: string; predmety: { kod: string; plny: string; nazov: string; typ: "A" | "B" | "C"; kredity: number | null; hodiny: VsPredmet["hodiny"]; ukoncenie: string; rocnik: number; semester: "Z" | "L"; ucia: { meno: string; uloha: string }[] }[] };
export function planyAis(xml: string): PlanAis[] {
  return casti(xml, "studijnyPlan").map((p) => {
    const co = p.match(/<co typ="STUDIJNY_PROGRAM">[\s\S]*?<\/co>/)?.[0] ?? "", predmety: PlanAis["predmety"] = [];
    for (const typ of p.slice(p.indexOf("<castiStudijnehoPlanu>")).split(/<typyVyucby>|(?=<typ>\s*<skratka>)/)) {
      const t = typ.match(/^<typ>\s*<skratka>([ABC])<\/skratka>/)?.[1] as "A" | "B" | "C" | undefined;
      if (!t) continue;
      for (const x of casti(typ, "predmet")) {
        const bez = x.replace(/<vyucujuciAll>[\s\S]*?<\/vyucujuciAll>/, ""), plny = pole(bez, "skratka"), kr = pole(bez, "kredit");
        if (!plny || !pole(bez, "nazov") || pole(bez, "aktualnost") === "+") continue;
        predmety.push({ plny, kod: plny.split("/").slice(1).join("/") || plny, nazov: pole(bez, "nazov"), typ: t, kredity: kr ? Number(kr.replace(",", ".")) : null, hodiny: hodinyAis(pole(bez, "rozsah")),
          ukoncenie: UKONCENIE[pole(bez, "ukoncenie")] ?? "", rocnik: Number(pole(bez, "rocnik").match(/\d/)?.[0] ?? 0), semester: /^L/.test(pole(bez, "semester")) ? "L" : "Z",
          ucia: casti(x.match(/<vyucujuciAll>[\s\S]*?<\/vyucujuciAll>/)?.[0].replace(/^<vyucujuciAll>/, "") ?? "", "vyucujuci").map((v) => ({ meno: pole(v, "plneMeno"), uloha: pole(v, "typPopis") || "vyučujúci" })).filter((v) => v.meno) });
      }
    }
    return { kod: pole(co, "kod"), program: pole(co, "nazovPrg"), stupen: STUPNE[pole(co, "stupenKod").replace(/\s+/g, " ")] ?? 0, forma: pole(co, "forma"), rok: pole(p, "akademickyRok"), odbor: pole(co, "typ"), predmety };
  });
}
/** Informačný list: podmienky a váha hodnotenia. Polia „text zo starého IL“ sa neberú. */
export const listyAis = (xml: string) => casti(xml, "informacnyList").map((l) => {
  const odsek = (n: string) => { const m = l.match(new RegExp(`<_${n}_>[\\s\\S]*?</_${n}_>`))?.[0] ?? ""; return [...m.slice(m.indexOf("<texty>")).matchAll(/<p>([\s\S]*?)<\/p>/g)].map((x) => x[1]!.replace(/<[^>]+>/g, " ")).join("\n"); };
  const d = pole(l, "datumPoslednejZmeny").match(/(\d{2})\.(\d{2})\.(\d{4})/), vh = odsek("VH"), vahy = vahyPodielu(vh), pod = podmienky([odsek("PA"), vahy ? "" : vh].filter(Boolean).join("\n"));
  return { plny: pole(l, "kod"), ukoncenie: pole(l, "sposobUkoncenia").toLowerCase(), zmenene: d ? `${d[3]}-${d[2]}-${d[1]}` : null, podmienky: pod, vahy };
});

if (import.meta.main) {
  const kluc = process.argv[2] ?? "", s = SKOLY[kluc];
  if (!s) throw new Error(`škola: ${Object.keys(SKOLY).join(", ")}`);
  zacni(kluc);
  const [host, nazov, skratka] = s, B = `https://${host}/repo2/repository/default/ais/`;
  const obsah = async (c: string) => [...((await text(B + c)) ?? "").matchAll(/href="([^"]+)"/g)].map((m) => decodeURIComponent(m[1]!.replace(/\/$/, "").split("/").pop()!)).filter((x) => x && x !== ".." && !/jackrabbit/.test(x));
  const skola = new Skola(slugSkoly(nazov), nazov, skratka, B);
  const teraz = new Date().getFullYear() - (new Date().getMonth() < 7 ? 1 : 0);
  const roky = (await obsah("studijneplany/")).filter((x) => /^\d{4}-\d{4}$/.test(x) && Number(x.slice(0, 4)) <= teraz).sort().reverse().slice(0, 3);
  const rokyListov = (await obsah("informacnelisty/")).filter((x) => /^\d{4}-\d{4}$/.test(x) && Number(x.slice(0, 4)) <= teraz).sort().reverse();
  const hotove = new Set<string>();
  for (const r of roky) for (const f of await obsah(`studijneplany/${r}/`)) {
    if (hotove.has(f)) continue; // fakulta má novší rok
    const vsetky = new Set(await obsah(`studijneplany/${r}/${f}/SK/`)), subory = [...vsetky].filter((x) => x.endsWith(".xml"));
    if (!subory.length) continue;
    hotove.add(f);
    const rl = rokyListov.find((x) => x <= r), listy = new Set(rl ? await obsah(`informacnelisty/${rl}/${f}/SK/`) : []);
    console.log(`${new Date().toTimeString().slice(0, 5)} ${f} ${r}: ${subory.length} plánov, listov ${listy.size}, predmetov doteraz ${skola.predmety.size}`);
    let n = 0;
    for (const subor of subory) {
      if (n >= len) break;
      const url = `${B}studijneplany/${r}/${encodeURIComponent(f)}/SK/${encodeURIComponent(subor)}`, xml = await text(url);
      if (!xml) continue;
      const fakulta = pole(xml, "fakulta") || nazov, skrF = pole(xml, "skratkaFakulta") || f;
      const plany = planyAis(xml).filter((p) => p.stupen && p.predmety.length >= 5);
      if (!plany.length) continue;
      n++;
      for (const p of plany) for (const x of p.predmety) if (!skola.predmety.has(x.plny)) skola.predmety.set(x.plny, { nazov: x.nazov, kredity: x.kredity, hodiny: x.hodiny, ukoncenie: x.ukoncenie, ucia: x.ucia });
      // Kde je informačný list len v PDF, predmet dostane aspoň odkaz naň.
      const lenPdf = subor.replace(/xml$/, "pdf");
      if (listy.has(lenPdf)) for (const p of plany) for (const x of p.predmety) skola.predmety.get(x.plny)!.url ??= `${B}informacnelisty/${rl}/${encodeURIComponent(f)}/SK/${encodeURIComponent(lenPdf)}`;
      if (listy.has(subor) && plany.some((p) => p.predmety.some((x) => !skola.podrobne.has(x.plny)))) {
        const lu = `${B}informacnelisty/${rl}/${encodeURIComponent(f)}/SK/${encodeURIComponent(subor)}`;
        for (const l of listyAis((await text(lu)) ?? "")) {
          const x = skola.predmety.get(l.plny);
          if (!x || skola.podrobne.has(l.plny)) continue;
          skola.podrobne.add(l.plny);
          Object.assign(x, { url: listy.has(lenPdf) ? lu.replace(/xml$/, "pdf") : lu, zmenene: l.zmenene, ...(l.podmienky ? { podmienky: l.podmienky } : {}), ...(l.vahy ? { vahy: l.vahy } : {}), ...(x.ukoncenie ? {} : { ukoncenie: l.ukoncenie }) });
        }
      }
      for (const p of plany) {
        const riadky = new Map<string, VsZberRiadok>();
        for (const x of p.predmety) { const bol = riadky.get(x.plny); if (!bol || x.typ < bol[1]) riadky.set(x.plny, [x.plny, x.typ, x.rocnik, x.semester]); }
        skola.pridaj({ id: skola.idProgramu(slug(skrF).replace(new RegExp(`-${slug(skratka)}$`), ""), p.program, p.stupen, p.kod), fakulta, program: p.program[0]!.toUpperCase() + p.program.slice(1), stupen: p.stupen, forma: p.forma,
          roky: Math.max(1, ...p.predmety.map((x) => x.rocnik)), akademickyRok: p.rok || r.replace("-", "/"), plan: vsetky.has(subor.replace(/xml$/, "html")) ? url.replace(/xml$/, "html") : url, predmety: [...riadky.values()] });
      }
    }
  }
  await skola.uloz();
}
