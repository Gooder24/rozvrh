// Čítanie informačného listu predmetu z textu (PDF cez pdftotext -layout alebo stránka prevedená na text).
// Všetky vysoké školy majú ten istý vzor listu z vyhlášky č. 614/2002 Z. z., líšia sa popisky a zalomenie.
// Mená sa berú doslovne; riadok, ktorý nevyzerá ako meno s úlohou, sa vynechá.
import type { VsOsoba, VsPredmet } from "../web/stranky";

export const cislo = (s: string | undefined) => Number((s ?? "0").replace(",", "."));
const jeden = (s: string) => s.replace(/\s+/g, " ").trim();

/** Text podmienok bez zalomenia z PDF: riadky odseku spojí, odrážky a prázdne riadky nechá ako hranice. */
export function odsek(t: string, max = 1800): string | null {
  const out: string[] = [];
  let novy = true;
  for (const r of t.split("\n").map(jeden)) {
    if (!r) { novy = true; continue; }
    if (/^[-•–▪*]\s*\S/.test(r) || /^(?:\d{1,2}|[a-z])[.)]\s/.test(r) || novy || /:$/.test(out.at(-1) ?? "")) out.push(r.replace(/^[•▪*–]\s*/, "- "));
    else out[out.length - 1] += ` ${r}`;
    novy = false;
  }
  const text = out.join("\n").trim();
  if (text.replace(/[^\p{L}]/gu, "").length < 8) return null;
  if (text.length <= max) return text;
  // Dlhý text sa skráti na celej vete.
  const kus = text.slice(0, max);
  return `${kus.slice(0, Math.max(kus.lastIndexOf(". "), kus.lastIndexOf("\n"), max * 0.6) + 1).trim()} …`;
}

/** Stupnica A–FX: všetkých šesť známok po jednej, inak nič. */
export function stupnicaVs(t: string): { znamka: string; rozsah: string }[] | null {
  const out = new Map<string, string>();
  for (const r of t.split("\n").map(jeden)) {
    const m = r.match(/^(?:[-•–]\s*)?(?:Hodnotenie\s+|Známka\s+)?(FX|Fx|[A-E])\s*(?:[:=–-]|\s)\s*((?:menej ako\s+|od\s+|pod\s+|0\s*[-–]\s*)?\d[\d.,]*\s*(?:%|b\p{L}*\.?)?(?:\s*(?:-|–|až|do)\s*\d[\d.,]*)?\s*(?:%|bodov|body|b\.)?(?:\s+a\s+menej)?)[;,.]?$/u);
    if (m && !out.has(m[1]!.toUpperCase())) out.set(m[1]!.toUpperCase(), jeden(m[2]!).replace(/\s*[-–]\s*/, " – ").replace(/(\d)%/, "$1 %"));
  }
  const poradie = ["A", "B", "C", "D", "E", "FX"];
  if (!poradie.every((z) => out.has(z))) return null;
  // Hranice musia klesať a FX nadväzovať na E; preklep v liste (E od 66, FX menej ako 61) stupnicu zneplatní.
  const cisla = poradie.map((z) => (out.get(z)!.match(/\d+(?:[.,]\d+)?/g) ?? []).map(cislo));
  const dolne = cisla.slice(0, 5).map((c) => Math.min(...c));
  const fx = Math.max(...cisla[5]!);
  if (dolne.some((x, i) => i > 0 && x >= dolne[i - 1]!) || Math.abs(dolne[4]! - fx) > 1) return null;
  return poradie.map((z) => ({ znamka: z, rozsah: out.get(z)! }));
}

const TITUL = /(?:prof|doc|Ing|Mgr|RNDr|PhDr|PaedDr|JUDr|MUDr|MVDr|Dr|Bc|PhD|CSc|DrSc|MBA|ThDr|ThLic|art)\b/;
/** Meno osoby: jedno až päť slov s veľkým písmenom okrem titulov, nič iné. */
export function jeMeno(s: string) {
  const t = jeden(s);
  if (t.length < 5 || t.length > 90 || /\d|[@/:]/.test(t)) return false;
  const slova = t.replace(/\b(?:h\. ?c|et|rer\. ?nat|arch|habil|prof|doc|mim|Ing|Mgr|RNDr|PhDr|PaedDr|JUDr|MUDr|MVDr|Dr|Bc|Ph\.? ?D|CSc|DrSc|MBA|LL\.? ?M|MSc|ThDr|ThLic|art|ArtD|MPH|Dipl|M\.? ?A)\b\.?/gi, " ").split(/[\s,.]+/).filter(Boolean);
  return slova.length >= 2 && slova.length <= 6 && slova.every((w) => /^\p{Lu}[\p{L}'’-]*$/u.test(w) || /^(?:van|von|de|da|der|del|al)$/.test(w)) && !/zamestnan|neurčen|vyučujúc|katedr|študent/i.test(t);
}
export const maTitul = (s: string) => TITUL.test(s);

const ULOHY: [RegExp, string][] = [[/^predn/i, "prednášky"], [/^lab/i, "laboratórne cvičenia"], [/^cvi/i, "cvičenia"], [/^semin/i, "semináre"], [/^garant/i, "garant predmetu"], [/^sk[úu]š/i, "skúšajúci"]];
/** „Prednášky: doc. Ing. X Y, PhD.“ po riadkoch; tá istá osoba s tou istou úlohou len raz. */
export function osoby(riadky: string[]): VsOsoba[] {
  const out: VsOsoba[] = [];
  for (const r of riadky.map(jeden)) {
    const m = r.match(/^([^:]{3,40}):\s*(.+)$/);
    const uloha = m && ULOHY.find(([x]) => x.test(m[1]!))?.[1];
    if (!m || !uloha) continue;
    // Na jednom riadku býva aj viac ľudí („Ing. A B, PhD., Ing. C D“).
    for (const { meno } of mena(m[2]!)) if (!out.some((o) => o.meno === meno && o.uloha === uloha)) out.push({ meno, uloha });
  }
  const poradie = ["garant predmetu", "prednášky", "semináre", "cvičenia", "laboratórne cvičenia", "skúšajúci"];
  return out.sort((a, b) => poradie.indexOf(a.uloha) - poradie.indexOf(b.uloha));
}

/** Medzi dvoma popiskami (druhý môže byť jeden z viacerých); chýbajúci začiatok = null. */
export function medzi(t: string, od: RegExp, po: RegExp): string | null {
  const a = t.match(od);
  if (!a) return null;
  const zvysok = t.slice(a.index! + a[0].length);
  const b = zvysok.match(po);
  return b ? zvysok.slice(0, b.index) : zvysok;
}

/** Tabuľka „Formy a metódy hodnotenia | Váha %“: berie sa, len keď váhy spolu dajú 100. */
export function vahy(t: string): VsPredmet["vahy"] | null {
  const out: { co: string; percent: number }[] = [];
  for (const r of t.split("\n")) {
    const m = r.match(/^\s*(\S.*?)\s{2,}(\d{1,3}(?:[.,]\d+)?)\s*%?(?:\s{2,}.*|\s*)$/);
    if (m) { out.push({ co: jeden(m[1]!), percent: cislo(m[2]) }); continue; }
    // Dlhý názov pokračuje v prvom stĺpci na ďalšom riadku.
    const pokr = r.match(/^\s{0,4}(\S(?:\S| (?! ))*)/)?.[1];
    if (pokr && out.length && /^[\p{Ll}(]/u.test(pokr) && pokr.length < 45) out[out.length - 1]!.co += ` ${pokr}`;
  }
  return out.length && Math.abs(out.reduce((a, x) => a + x.percent, 0) - 100) < 0.01 ? out : null;
}

const KONIEC = /\n\s*(?:Výsledky vzdelávania|Stručná osnova|Formy a metódy hodnotenia)/;
/** Časti listu, ktoré sú na všetkých školách rovnaké: podmienky, stupnica, váhy. */
export function hodnotenie(list: string): Pick<VsPredmet, "priebezne" | "zaverecne" | "vahy" | "stupnica"> {
  const podm = medzi(list, /Podmienky na absolvovanie predmetu:?/, /\n\s*Výsledky vzdelávania/) ?? "";
  const bezTab = podm.split(/\n\s*Formy a metódy hodnotenia/)[0]!;
  // Popisky sa v liste niekedy zopakujú prázdne pod sebou; ostáva text medzi nimi.
  const cisto = bezTab.replace(/^\s*(?:Podmienky na absolvovanie predmetu|Prerekvizity|Korekvizity)\s*:?\s*$/gmu, "");
  const [pred, ...zvysok] = cisto.split(/^\s*Záverečné hodnotenie\s*:?/mu);
  const zaver = zvysok.join("\n");
  const bezStupnice = (t: string) => t.split(/^\s*Výsledná klasifikácia/mu)[0]!.split("\n")
    .filter((r) => !/^\s*(?:Hodnotenie\s+)?(?:FX|Fx|[A-E])\s*[:=–-]?\s*(?:menej ako\s+)?\d/.test(r)).join("\n");
  const tab = medzi(podm, /\n\s*Formy a metódy hodnotenia[^\n]*/, KONIEC);
  const v = tab ? vahy(tab) : null;
  const s = stupnicaVs(podm);
  return {
    priebezne: odsek(bezStupnice(pred!.replace(/^\s*Priebežné hodnotenie\s*:?/gmu, "\n"))),
    zaverecne: odsek(bezStupnice(zaver)),
    ...(v ? { vahy: v } : {}), ...(s ? { stupnica: s } : {}),
  };
}

// Žilinská univerzita -----------------------------------------------------------------------------------------

/** Všetky listy z PDF Žilinskej univerzity: predmety a vyučujúci podľa kódu. Neúplný list sa vynechá a spočíta. */
export function listyUniza(text: string, url: string) {
  const predmety: VsPredmet[] = [], ucia: Record<string, VsOsoba[]> = {}, vynechane: string[] = [];
  for (const l of text.replace(/\f/g, "\n").split(/(?=Kód predmetu:)/).slice(1)) {
    const kod = l.match(/Kód predmetu:\s*(\S+)/)?.[1];
    // Dlhý názov pokračuje na ďalšom riadku, až po „Povinnosť predmetu“.
    const cely = l.match(/Názov predmetu:\s*([\s\S]*?)\n\s*Povinnosť predmetu:/)?.[1];
    const typ = l.match(/Povinnosť predmetu:\s*(povinne voliteľný|povinný|výberový)/i)?.[1]?.toLowerCase() as VsPredmet["typ"] | undefined;
    const sem = l.match(/Odporúčaný semester\/trimester štúdia:\s*(zimný|letný),\s*(\d)\.\s*ročník/);
    const kredity = l.match(/Počet kreditov:\s*([\d.,]+)/)?.[1];
    if (!kod || !cely || !typ || !sem || !kredity) { vynechane.push(kod ?? "?"); continue; }
    const [, nazov, skratka] = jeden(cely).match(/^(.*?)\s*(?:\(([^()]+)\))?$/)!;
    const hodin = (r: RegExp) => cislo(l.match(r)?.[1]);
    const rocnik = Number(sem[2]), semester = sem[1] as VsPredmet["semester"];
    if (predmety.some((x) => x.kod === kod && x.rocnik === rocnik && x.semester === semester)) continue;
    predmety.push({
      kod, nazov: nazov!, skratka: skratka ?? null, typ, ukoncenie: jeden(l.match(/Ukončenie:\s*([^\n;]+)/)?.[1] ?? ""), kredity: cislo(kredity), rocnik, semester,
      hodiny: { P: hodin(/Prednášky:\s*([\d.,]+)/), C: hodin(/Cvičenia:\s*([\d.,]+)/), L: hodin(/Lab\.\s*cvičenia:?\s*([\d.,]+)/) },
      url, zmenene: l.match(/Dátum poslednej zmeny:\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? null, ...hodnotenie(l),
    });
    ucia[kod] = osoby([...(medzi(l, /\nVyučujúci:/, /\nDátum/) ?? "").split("\n"), ...(l.match(/\nGarant predmetu:[^\n]*/g) ?? [])]);
  }
  return { predmety, ucia, vynechane };
}

// Univerzita Komenského (AiS2) -------------------------------------------------------------------------------

/** „RNDr. A B, PhD., doc. Mgr. C D“: tituly za čiarkou patria k predošlému menu. Úloha v liste nie je, ostáva „vyučujúci“. */
export function mena(t: string): VsOsoba[] {
  const out: string[] = [];
  for (const k of jeden(t).split(",").map((x) => x.trim()).filter(Boolean)) {
    if (out.length && /^(?:PhD|CSc|DrSc|Dr|MBA|MPH|ArtD|LL\.? ?M|MSc|M\.? ?A|DiS|Ph\.? ?D|univ\. prof|mim\. prof|h\. ?c)\.?$/i.test(k)) out[out.length - 1] += `, ${k}`;
    else out.push(k);
  }
  return [...new Set(out)].filter(jeMeno).map((meno) => ({ meno, uloha: "vyučujúci" }));
}

/** „A 90%, B 80%, C 70%, D 60%, E 50%“: dolné hranice; Fx sa uvedie, len keď ho list uvádza. */
export function stupnicaHranic(t: string): { znamka: string; rozsah: string }[] | null {
  const m = jeden(t).match(/stupnica hodnotenia:\s*A\s*(\d+)\s*%[,;]?\s*B\s*(\d+)\s*%[,;]?\s*C\s*(\d+)\s*%[,;]?\s*D\s*(\d+)\s*%[,;]?\s*E\s*(\d+)\s*%(?:[,;]?\s*F[xX]\s*<\s*(\d+)\s*%)?/);
  if (!m) return null;
  const h = m.slice(1, 6).map(Number);
  if (h[0]! > 100 || h.some((x, i) => i > 0 && x >= h[i - 1]!)) return null;
  return [...h.map((x, i) => ({ znamka: "ABCDE"[i]!, rozsah: `od ${x} %` })), ...(m[6] && Number(m[6]) === h[4] ? [{ znamka: "FX", rozsah: `menej ako ${m[6]} %` }] : [])];
}

const FORMY: [RegExp, "P" | "C" | "L" | "S" | "K"][] = [[/^kurz/i, "K"], [/^predn/i, "P"], [/^lab/i, "L"], [/^semin/i, "S"], [/^cvi/i, "C"]];
export type ListUk = { kod: string; rok: string | null; nazov: string; kredity: number; semestre: number[]; hodiny: VsPredmet["hodiny"] | null;
  zmenene: string | null; ucia: VsOsoba[] } & Pick<VsPredmet, "podmienky" | "vahy" | "stupnica">;

/** Jeden informačný list z AiS2; bez kódu, názvu alebo kreditov null. */
export function listUk(cely: string): ListUk | null {
  const list = cely.replace(/^\s*Strana: \d+\s*$/gm, "").replace(/\f/g, "\n");
  const hlava = medzi(list, /Kód predmetu:\s+Názov predmetu:[^\n]*\n/, /\n\s*(?:Druh, rozsah|Počet kreditov)/);
  // Dlhý kód sa zalomí za pomlčkou („FMFI.KMANM/1-“ a pod ním „MMN-572/24“).
  const m = hlava?.replace(/^(\s*\S+-)(\s+[^\n]*)\n\s{0,3}(\S+\/\d{2})(?=\s|$)/, "$1$3$2\n").match(/^\s*(\S+)\s+([\s\S]+)$/);
  const kredity = list.match(/Počet kreditov:\s*(\d+(?:[.,]\d+)?)/)?.[1];
  if (!m || !kredity) return null;
  const kod = m[1]!.split("/").slice(1).join("/") || m[1]!;
  const formy = (list.match(/Forma výučby:\s*([^\n]+)/)?.[1] ?? "").split("/").map((x) => x.trim()).filter(Boolean);
  const tyzdenne = (list.match(/Týždenný:\s*([\d.,/ ]+?)\s*(?:Za obdobie|\n)/)?.[1] ?? "").split("/").map((x) => cislo(x.trim()));
  // Forma, ktorú nepoznáme (kurz, prax, projekt), alebo iný počet foriem a hodín: rozsah sa neuvedie, nehádame.
  const druhy = formy.map((f) => FORMY.find(([r]) => r.test(f))?.[1]);
  const hodiny = formy.length && druhy.every(Boolean) && formy.length === tyzdenne.length ? { P: 0, C: 0, L: 0 } as VsPredmet["hodiny"] : null;
  if (hodiny) druhy.forEach((d, i) => { hodiny[d!] = (hodiny[d!] ?? 0) + tyzdenne[i]!; });
  const podm = medzi(list, /Podmienky na absolvovanie predmetu:/, /\n\s*Výsledky vzdelávania:/) ?? "";
  const cisto = podm.replace(/^\s*Orientačná stupnica hodnotenia:[^\n]*(?:\n\s*[A-F][xX]?\s*<?\s*\d[^\n]*)*/gm, "").replace(/^\s*Váha priebežného \/ záverečného hodnotenia:\s*\d+\s*\/\s*\d+\s*$/gm, "")
    .replace(/\S+@\S+/g, "").replace(/(https?:\/\/\S*[-/])\n\s*(?=[a-z\d])/g, "$1");
  const v = podm.match(/Váha priebežného \/ záverečného hodnotenia:\s*(\d+)\s*\/\s*(\d+)\s*$/m);
  const s = stupnicaHranic(podm) ?? stupnicaVs(podm);
  const d = list.match(/Dátum poslednej zmeny:\s*(\d{2})\.(\d{2})\.(\d{4})/);
  return {
    kod, rok: list.match(/Akademický rok:\s*(\d{4}\/\d{4})/)?.[1] ?? null, nazov: jeden(m[2]!), kredity: cislo(kredity),
    semestre: [...(list.match(/Odporúčaný semester\/trimester štúdia:([^\n]*)/)?.[1] ?? "").matchAll(/(\d{1,2})\./g)].map((x) => Number(x[1])),
    hodiny, zmenene: d ? `${d[3]}-${d[2]}-${d[1]}` : null,
    ucia: mena(medzi(list, /\n\s*Vyučujúci:/, /\n\s*Dátum poslednej zmeny/) ?? ""),
    podmienky: odsek(cisto.replace(/^\s*(Priebežné hodnotenie|Záverečné hodnotenie|Skúška|Záverečná skúška)\s*:/gm, "\n$1:")),
    ...(v && Number(v[1]) + Number(v[2]) === 100 ? { vahy: [{ co: "priebežné hodnotenie", percent: Number(v[1]) }, { co: "záverečné hodnotenie", percent: Number(v[2]) }].filter((x) => x.percent) } : {}),
    ...(s ? { stupnica: s } : {}),
  };
}

/** Riadok študijného plánu FMFI UK: kód, názov, povinnosť podľa bloku, ročník, semester, rozsah a kredity. */
export type RiadokPlanu = Pick<VsPredmet, "kod" | "nazov" | "typ" | "kredity" | "rocnik" | "semester" | "hodiny">;
export type PlanFmfi = { program: string; blok: string; odbor: string; predmety: RiadokPlanu[]; neprecitane: string[] };

const KOD_FMFI = String.raw`[12N]-[A-Za-z]{3,5}-\d{3}[A-Za-z]?\/\d{2}`;
// Chvost riadka: „2, 3/Z   2P+2C   6 P   !“. Profilový predmet (P) nepotrebujeme, „!“ a „+“ sa tento rok neučí.
const CHVOST = /\s{1,}(\d(?:, ?\d)*)\/([ZL])(?:\s+(\d+[A-Z](?:\+\d+[A-Z])*\+?))?(?:\s+(\d{1,2}))?(?:\s+P)?(?:\s+([!+-]))?\s*$/;
const TVAR = { P: "P", C: "C", S: "S", L: "L", K: "K" } as const;
function hodinyPlanu(t: string | undefined): VsPredmet["hodiny"] {
  if (!t || t.endsWith("+")) return null;
  const h: NonNullable<VsPredmet["hodiny"]> = { P: 0, C: 0, L: 0 };
  for (const x of t.split("+")) {
    const m = x.match(/^(\d+)([PCSLK])$/);
    if (!m) return null;
    const k = TVAR[m[2] as "P"];
    h[k] = (h[k] ?? 0) + Number(m[1]);
  }
  return h;
}

/** Ročenka FMFI UK (študijné plány): programy s predmetmi po blokoch. Predmety, ktoré sa tento rok neučia, a štátnice vynechá. */
export function planyFmfi(text: string): PlanFmfi[] {
  const out: PlanFmfi[] = [];
  let odbor = "", typ: VsPredmet["typ"] | null = null, statnice = false;
  const riadky = text.replace(/\f/g, "").split("\n");
  for (let i = 0; i < riadky.length; i++) {
    const r = riadky[i]!;
    const o = r.match(/^Študijn[ýé] odbory?:\s*(.+)$/);
    if (o) { odbor = jeden(o[1]!); continue; }
    const p = r.match(/^Študijný program:\s*(.+)$/);
    if (p) {
      let nazov = jeden(p[1]!);
      while (/,$/.test(nazov) && /^\s{6,}\S/.test(riadky[i + 1] ?? "")) nazov += ` ${jeden(riadky[++i]!)}`;
      out.push({ program: nazov, blok: "", odbor, predmety: [], neprecitane: [] });
      typ = null; statnice = false;
      continue;
    }
    if (/^Štátne skúšky\s*$/.test(r)) { statnice = true; continue; }
    const nadpis = r.match(/^(Povinné|Povinne voliteľné|Výberové) predmety(?:\s{2,}.*)?\s*$/)?.[1];
    if (nadpis) { typ = nadpis === "Povinné" ? "povinný" : nadpis === "Výberové" ? "výberový" : "povinne voliteľný"; continue; }
    const plan = out.at(-1);
    if (!plan) continue;
    const b = r.match(/^Blok: ([12][A-Za-z]+)-/);
    if (b) { plan.blok ||= b[1]!; continue; }
    const m = r.match(new RegExp(`^(${KOD_FMFI})\\s+(.*)$`));
    if (!m || !typ || statnice) continue;
    const ch = ` ${m[2]!}`.match(CHVOST);
    if (!ch || !ch[4]) { plan.neprecitane.push(m[1]!); continue; }
    if (ch[5] === "!" || ch[5] === "+") continue;
    // Názov končí pred „ - A. Vyučujúci“; dlhý pokračuje na ďalšom odsadenom riadku.
    let nazov = m[2]!.slice(0, m[2]!.length - ch[0].length + 1).trim();
    for (let j = i + 1; !/ - |-$/.test(nazov) && j < i + 3 && /^\s{6,}\S/.test(riadky[j] ?? "") && !/Prerekvizity|Predmet je/.test(riadky[j]!); j++) nazov += ` ${jeden(riadky[j]!)}`;
    nazov = jeden(nazov.split(/ - (?=\[|\p{Lu}\p{Ll}{0,2}\. ?\p{Lu}|[A-Z]+\.)| -$/u)[0]!);
    const rocnik = Number(ch[1]![0]), semester = ch[2] === "Z" ? "zimný" as const : "letný" as const;
    // Ten istý predmet vo viacerých blokoch: platí prvý (povinný pred voliteľným).
    if (plan.predmety.some((x) => x.kod === m[1])) continue;
    plan.predmety.push({ kod: m[1]!, nazov, typ, kredity: Number(ch[4]), rocnik, semester, hodiny: hodinyPlanu(ch[3]) });
  }
  return out;
}
