// Zoznam všetkých vysokých škôl a ich akreditovaných programov z dvoch štátnych registrov do data/vs/skoly.json:
//   Slovensko: portalvs.sk, Register študijných programov (export do tabuľky)
//   Česko: regvssp.msmt.cz, Registr vysokých škol a uskutečňovaných studijních programů (export CSV za každú školu)
//   bun prieskum/vs-registre.ts
// Predmety registre nemajú; tie zbierajú prieskum/vs-*.ts zo systémov jednotlivých škôl.
import * as XLSX from "xlsx";
import type { VsSkola, VsVRegistri } from "../web/typy";
import { bezDiakritiky, UA_DOKUMENTY } from "./sonda";

const SK = "https://www.portalvs.sk/sk/morho";
const CZ = "https://regvssp.msmt.cz/registrvssp/";
const ANO = { "user-agent": UA_DOKUMENTY };
export const slugSkoly = (t: string) => bezDiakritiky(t).replace(/,?\s*(a\.\s?s\.|s\.\s?r\.\s?o\.|z\.\s?[úu]\.|o\.\s?p\.\s?s\.|n\.\s?o\.)/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const cisty = (x: unknown) => String(x ?? "").replace(/[\u200b\u00ad]/g, "").replace(/\s+/g, " ").trim();
const triedenie = (a: string, b: string) => a.localeCompare(b, "sk");

/** Ten istý program v dennej aj externej forme je jeden riadok. */
function spoj(programy: VsVRegistri[]) {
  const m = new Map<string, VsVRegistri>();
  for (const p of programy) {
    const k = [p.nazov.toLowerCase(), p.fakulta, p.stupen, p.jazyk].join("|"), s = m.get(k);
    if (!s) m.set(k, { ...p });
    else { s.formy = [...new Set([...s.formy, ...p.formy])].sort(); s.roky = Math.min(s.roky, p.roky) || s.roky || p.roky; }
  }
  return [...m.values()].sort((a, b) => triedenie(a.fakulta, b.fakulta) || a.stupen - b.stupen || triedenie(a.nazov, b.nazov));
}

async function slovenske(): Promise<VsSkola[]> {
  // Export má aj zamietnuté programy a neoznačuje ich; platné kódy sú len v zozname na stránkach (pozastavené tam majú poznámku).
  const platne = new Set<number>();
  for (let n = 1, stran = 1; n <= stran; n++) {
    const t = await (await fetch(`${SK}?strana=${n}`, { headers: ANO, signal: AbortSignal.timeout(60_000) })).text();
    if (n === 1) stran = Number(t.match(/Stránka 1 z (\d+)/)?.[1] ?? 0);
    for (const r of t.split(/<tr[\s>]/)) { const id = r.match(/\/sk\/morho\/zobrazit\/(\d+)/)?.[1]; if (id && !/pozastaven|zrušen|zamietnut/i.test(r.replace(/<[^>]+>/g, " "))) platne.add(Number(id)); }
    await Bun.sleep(300);
  }
  const wb = XLSX.read(await (await fetch(`${SK}/export`, { headers: ANO, signal: AbortSignal.timeout(90_000) })).arrayBuffer());
  const [hlavicka, ...riadky] = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]!]!, { header: 1, defval: "" });
  const st = (n: string) => { const i = hlavicka!.indexOf(n); if (i < 0) throw new Error(`register SK nemá stĺpec ${n}`); return i; };
  const [KOD, NAZOV, STUPEN, FORMA, DLZKA, SKOLA, FAK, JAZYK] = ["Kód programu", "Názov programu", "Stupeň štúdia", "Forma štúdia", "Štandardná dĺžka štúdia", "Vysoká škola", "Fakulta", "Jazyk poskytovania"].map(st) as number[];
  const skoly = new Map<string, VsVRegistri[]>();
  for (const r of riadky) {
    const skola = cisty(r[SKOLA!]), nazov = cisty(r[NAZOV!]), s = cisty(r[STUPEN!]);
    if (!skola || !nazov || !platne.has(Number(r[KOD!]))) continue;
    if (!skoly.has(skola)) skoly.set(skola, []);
    skoly.get(skola)!.push({ nazov, fakulta: cisty(r[FAK!]), stupen: /spojen/.test(s) ? 12 : /^I\./.test(s) ? 1 : Number(s[0] ?? 0), formy: [cisty(r[FORMA!])].filter((x) => /^(denná|externá)$/.test(x)),
      roky: Number(cisty(r[DLZKA!]).replace(",", ".")) || 0, jazyk: cisty(r[JAZYK!]).replace(/ jazyk/g, "").replace(/,/g, ", ") });
  }
  console.log(`SK: platných ${platne.size}, v exporte ${riadky.length}`);
  return [...skoly].map(([nazov, p]) => ({ id: slugSkoly(nazov), stat: "SK" as const, nazov, programy: spoj(p) }));
}

const P = "ctl00$ContentPlaceHolder1$";
const skryte = (t: string) => Object.fromEntries([...t.matchAll(/<input type="hidden" name="([^"]+)"[^>]*value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]));
const vybery = (t: string) => Object.fromEntries([...t.matchAll(/<select name="([^"]+)"([\s\S]*?)<\/select>/g)].map((m) => [m[1]!, m[2]!.match(/<option[^>]*value="([^"]*)"/)?.[1] ?? ""]));
/** Riadky exportu MŠMT: bunky nie sú v úvodzovkách, smú mať v sebe nový riadok a oblasť vzdelávania aj stredník. Riadok preto začína až
 *  druhom programu („SP;ANO;“) a berú sa len stĺpce pred oblasťou, ktoré bodkočiarka v oblasti neposunie. */
export const csv = (t: string) => t.split(/\r?\n(?=[A-Z]{2,4};(?:ANO|NE)?;)/).slice(1).map((r) => r.replace(/\s+/g, " ").split(";").map((x) => x.trim()));
async function ceske(): Promise<VsSkola[]> {
  const relacia = async () => {
    let cookie = "";
    const f = async (url: string, telo?: Record<string, string>): Promise<Response> => {
      await Bun.sleep(400);
      const r = await fetch(url, { method: telo ? "POST" : "GET", redirect: "manual", headers: { ...ANO, cookie, ...(telo ? { "content-type": "application/x-www-form-urlencoded" } : {}) }, body: telo ? new URLSearchParams(telo) : undefined, signal: AbortSignal.timeout(60_000) });
      for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const k = kv!.split("=")[0]!; cookie = [...cookie.split("; ").filter((x) => x && !x.startsWith(`${k}=`)), kv].join("; "); }
      const kam = r.headers.get("location");
      return kam ? f(new URL(kam, url).href) : r;
    };
    return f;
  };
  const f0 = await relacia(), uvod = await (await f0(`${CZ}cvslist.aspx`)).text();
  const zoznam = [...uvod.matchAll(/VS_(\w+)" value="Detail"[^>]*title="Detail vysoké školy: ([^"]+)"/g)].map((m) => ({ rid: m[1]!, nazov: cisty(m[2]!.replace(/&amp;/g, "&")) }));
  const out: VsSkola[] = [];
  const skola = async (s: (typeof zoznam)[number]): Promise<VsSkola> => {
    const f = await relacia(), a = await (await f(`${CZ}cvslist.aspx`)).text();
    const det = await (await f(`${CZ}cvslist.aspx`, { ...skryte(a), ...vybery(a), [`${P}VS_${s.rid}`]: "Detail" })).text();
    const web = det.match(/href='(https?:\/\/[^']+)' target=_new/)?.[1];
    const zo = await (await f(`${CZ}cvsdet.aspx`, { ...skryte(det), ...vybery(det), [`${P}VS_${s.rid}`]: "Přehled studijních programů a studijních oborů" })).text();
    const r = await f(`${CZ}csplist.aspx`, { ...skryte(zo), ...vybery(zo), [`${P}csv_btn`]: "Export CSV" });
    const text = new TextDecoder("windows-1250").decode(await r.arrayBuffer());
    if (!text.startsWith("DRUH;")) { console.log(`${s.nazov}: register nemá export`); return { id: slugSkoly(s.nazov), stat: "CZ", nazov: s.nazov, web, programy: [] }; }
    const hlavicka = text.slice(0, text.indexOf("\n")).split(";").map((x) => x.trim()).filter(Boolean);
    const i = (n: string) => hlavicka.indexOf(n);
    const FORMY: Record<string, string> = { "1": "prezenční", "2": "distanční", "3": "kombinovaná" };
    const programy = csv(text).flatMap((b): VsVRegistri[] => {
      // Zlý riadok sa nesmie stratiť potichu ani dostať na web s posunutými stĺpcami.
      if (!/sk[ýá]/.test(b[i("TYP SP")] ?? "") || cisty(b[i("VYSOKÁ ŠKOLA")]) !== s.nazov) { console.log(`${s.nazov}: neprečítaný riadok ${b.slice(0, 8).join(";")}`); return []; }
      const typ = b[i("TYP SP")]!, sp = cisty(b[i("NÁZEV SP")]), so = cisty(b[i("NÁZEV SP/SO")]);
      if (!sp && !so) return [];
      return [{ nazov: sp && so && sp !== so ? `${sp}: ${so}` : so || sp, fakulta: cisty(b[i("FAKULTA")]), stupen: /doktor/.test(typ) ? 3 : /navazuj/.test(typ) ? 2 : /magister/.test(typ) ? 12 : 1,
        formy: [...new Set((b[i("FS")] ?? "").split(/[,\s]+/).map((x) => FORMY[x] ?? "").filter(Boolean))].sort(), roky: Number((b[i("SDS")] ?? "").replace(",", ".")) || 0, jazyk: cisty(b[i("JAZYK")]) }];
    });
    console.log(`${s.nazov}: ${programy.length}`);
    return { id: slugSkoly(s.nazov), stat: "CZ", nazov: s.nazov, web, programy: spoj(programy) };
  };
  // Register občas neodpovie včas: škola sa skúsi trikrát, vždy v novej relácii.
  for (const s of zoznam) for (let pokus = 1; ; pokus++) {
    try { out.push(await skola(s)); break; } catch (e) { if (pokus === 3) throw e; console.log(`${s.nazov}: ${e}, skúšam znova`); await Bun.sleep(5000); }
  }
  return out;
}

if (import.meta.main) {
  const [sk, cz] = await Promise.all([slovenske(), ceske()]);
  const skoly = [...sk, ...cz].sort((a, b) => b.stat.localeCompare(a.stat) || triedenie(a.nazov, b.nazov));
  // Dve školy majú pobočku s rovnakým menom v druhej krajine: české id dostane príponu.
  for (const x of skoly) if (x.stat === "CZ" && sk.some((y) => y.id === x.id)) x.id += "-cz";
  if (sk.length < 30 || cz.length < 45) throw new Error(`málo škôl: SK ${sk.length}, CZ ${cz.length}`);
  await Bun.write("data/vs/skoly.json", `[\n${skoly.map((s) => JSON.stringify(s)).join(",\n")}\n]\n`);
  for (const [s, z] of [["SK", sk], ["CZ", cz]] as const) console.log(s, z.length, "škôl,", z.reduce((a, x) => a + x.programy.length, 0), "programov, bez programov:", z.filter((x) => !x.programy.length).map((x) => x.nazov).join("; "));
}
