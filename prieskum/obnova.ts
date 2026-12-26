// Obnova údajov: každý druhý týždeň v stredu o 16:00 (rozvrh-obnova.timer na asuse).
//   bun prieskum/obnova.ts            beh z časovača: v nepárny týždeň skončí hneď (okrem behu po neúspešnej obnove)
//   bun prieskum/obnova.ts --teraz    beh hneď (lacný, alebo plný podľa dátumu)
//   bun prieskum/obnova.ts --plna     plná obnova hneď
//   bun prieskum/obnova.ts --mesacna  lacná a k tomu zvonenie škôl bez verejného rozvrhu
//   --stupen=SŠ alebo --stupen=ZŠ      len jeden stupeň (bez neho oba)
// Lacný beh: pri každej škole na EduPage jedna požiadavka (zoznam rozvrhov); školu, kde sa zmenil rozvrh
// alebo jeho verejnosť, preskúma celú. Plný beh (ten najbližší k 15. 9., 15. 11., 15. 2. a 15. 4.) preskúma
// všetky školy vrátane zvonenia zo školských poriadkov. Raz za mesiac (každý druhý beh, len v deň, keď sa učí: na sviatok
// EduPage zvonenie na titulke neukáže) lacný beh preskúma celé aj školy bez verejného rozvrhu. Voľné dni škôl číta každý beh. Nové školy z registra CVTI preskúma vždy celé.
// Poistka: beh zapisuje do data/obnova/<stupeň> a data/obnova/raw; živé dáta oboch stupňov nahradí naraz, len keď
// výsledok nevyzerá pokazene. Škola, pri ktorej požiadavka zlyhala, si nechá starý záznam. Keď EduPage začne
// odpovedať 403/429, beh skončí. Inak dáta nechá, zapíše dôvod do data/obnova/posledny-beh.json a riadok do inboxu.
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { obnovRegistre } from "./cvti";
import { jeSviatok, PRAZDNINY_DO, volnyDen } from "../web/volno";
import type { Volno } from "../web/typy";
import { volnoSkoly } from "./volno";
import { nastavRaw, preskumaj, ttviewer, poziadavky, zablokovane, zamkni, type Skola } from "./sonda";

const ARGY = process.argv.slice(2);
const dnes = new Date();
const den = (d: Date) => d.toISOString().slice(0, 10);

// Každý druhý týždeň od stredy 2. 12. 2026.
const KOTVA = Date.UTC(2026, 11, 2);
const tyzdne = Math.round((Date.UTC(dnes.getFullYear(), dnes.getMonth(), dnes.getDate()) - KOTVA) / (7 * 864e5));
// Keď minulý beh dáta nenahradil, obnova to skúsi znova už o týždeň, nie až o dva.
const minuly = (await Bun.file("data/obnova/posledny-beh.json").json().catch(() => null)) as { nahradene?: boolean; problemy?: string[] } | null;
const opakovat = minuly !== null && !(minuly.nahradene ?? !minuly.problemy?.length);
if (!["--teraz", "--plna", "--mesacna"].some((a) => ARGY.includes(a)) && tyzdne % 2 !== 0 && !opakovat) {
  console.log(`nepárny týždeň (${tyzdne} od kotvy), obnova nebeží`);
  process.exit(0);
}
// Plný beh: 15. 9., 15. 11., 15. 2. alebo 15. 4. padne do okna [dnes − 7, dnes + 6] (pri behu raz za 14 dní práve raz).
const PLNE = [[8, 15], [10, 15], [1, 15], [3, 15]] as const;
const plna = ARGY.includes("--plna") || PLNE.some(([m, d]) => [-1, 0, 1].some((posun) => {
  const rozdiel = (Date.UTC(dnes.getFullYear() + posun, m, d) - Date.UTC(dnes.getFullYear(), dnes.getMonth(), dnes.getDate())) / 864e5;
  return rozdiel >= -7 && rozdiel <= 6;
}));

// Mesačný beh: od posledného aspoň 25 dní a dnes sa učí vo všetkých krajoch.
const MESACNA = "data/obnova/mesacna.json";
const poslednaMesacna = ((await Bun.file(MESACNA).json().catch(() => null)) as { cas: string } | null)?.cas ?? "1970-01-01";
const uciSa = dnes.getDay() % 6 !== 0 && !jeSviatok(den(dnes)) && ["Bratislavský", "Žilinský", "Košický"].every((k) => !volnyDen(den(dnes), k));
const mesacna = plna || ARGY.includes("--mesacna") || (uciSa && Date.now() - Date.parse(poslednaMesacna) >= 25 * 864e5);

const zaciatok = Date.now();
const log: string[] = [];
const zapis = (s: string) => { log.push(s); console.log(s); };
zapis(`obnova ${dnes.toISOString()} ${plna ? "plná" : mesacna ? "mesačná" : "lacná"}`);
await mkdir("data/obnova", { recursive: true });
zamkni();
await mkdir("data/raw", { recursive: true });
await mkdir("data/tmp", { recursive: true });
const RAW = "data/obnova/raw";
await rm(RAW, { recursive: true, force: true });
await mkdir(RAW, { recursive: true });
nastavRaw(RAW);

// 1. Register CVTI (prieskum/cvti.ts). Keď zoznam nevyjde, ostáva doterajší register a beh pokračuje: rozvrhy a zvonenia
// sa sťahujú z EduPage a webov škôl, nie z CVTI, takže výpadok registra ich nemá dôvod zahodiť. Problém sa ohlási tak či tak.
const problemyRegistra = await obnovRegistre(zapis);
// Problémy so samotnými údajmi škôl: pri nich poistka živé dáta nenahradí.
const problemy: string[] = [];

// 2. Školy: lacná kontrola alebo plná obnova, do pracovnej kópie.
type Vysledok = {
  eduid: string; rozvrh_stav: string; edupage?: { sub: string }; rozvrh?: { tt_num: string; od: string | null; triedy: number }; zvonenie?: unknown; volno?: Volno[];
  odtlacok?: string; // stav zoznamu rozvrhov z poslednej kontroly
};
const ZIVE = { "SŠ": "data/prieskum", "ZŠ": "data/zs/prieskum" } as const;
const PRACOVNE = { "SŠ": "data/obnova/ss", "ZŠ": "data/obnova/zs" } as const;
const REG = { "SŠ": "data/skoly-register.json", "ZŠ": "data/zs/skoly-register.json" } as const;

const nacitajDir = async (dir: string) => new Map(await Promise.all((await readdir(dir).catch(() => [] as string[]))
  .filter((f) => f.endsWith(".json")).map(async (f) => [f.slice(0, -5), (await Bun.file(`${dir}/${f}`).json()) as Vysledok] as const)));

// Odtlačok zo zoznamu rozvrhov (ttviewer): žiadny modul, len po prihlásení, alebo predvolený rozvrh a jeho začiatok.
async function odtlacok(sub: string) {
  const { tv, r } = await ttviewer(sub);
  if (!r) return tv.ok && !tv.text.trim() ? "bez_rozvrhu" : null; // null = chyba požiadavky
  const regular = (r.regular ?? {}) as { default_num?: string; timetables?: { tt_num: string; datefrom?: string }[] };
  const tts = regular.timetables ?? [];
  if (!tts.length) return r.asklogin ? "len_prihlasenie" : "bez_rozvrhu";
  const num = regular.default_num ?? tts.at(-1)?.tt_num;
  return `${num}|${tts.find((t) => t.tt_num === num)?.datefrom ?? ""}`;
}
// Verejný rozvrh bez uloženého odtlačku (prvý prieskum) sa porovná podľa tt_num a dátumu začiatku.
const predosly = (v: Vysledok) => v.odtlacok ?? (v.rozvrh_stav === "verejny" ? `${v.rozvrh?.tt_num}|${v.rozvrh?.od ?? ""}` : null);

const vysledky: Record<string, unknown> = {};
const len = ARGY.find((a) => a.startsWith("--stupen="))?.slice(9);
const stupne = (["SŠ", "ZŠ"] as const).filter((s) => !len || s === len);
const sZvonenim = (v: Vysledok) => !!v.zvonenie && !(v.zvonenie as { predvolene?: boolean }).predvolene;
// Nový výsledok, ktorý vznikol z chyby požiadavky (EduPage neodpovedal, zablokoval), nie zo zmeny na škole.
const zChyby = (v: Vysledok, stary: Vysledok | undefined) =>
  !!stary && (v.rozvrh_stav === "chyba" || (!!stary.edupage && !v.edupage));
for (const stupen of stupne) {
  const register = (await Bun.file(REG[stupen]).json()) as Skola[];
  const zive = await nacitajDir(ZIVE[stupen]);
  const pracovne = PRACOVNE[stupen];
  await rm(pracovne, { recursive: true, force: true });
  await mkdir(pracovne, { recursive: true });
  let zmenene = 0, nove = 0, chyby = 0, kontrolovane = 0, ponechane = 0, mesacne = 0;
  const zmeneneSkoly: string[] = [];
  for (const s of register) {
    if (zablokovane) break;
    const stary = zive.get(s.eduid);
    let celu = plna || !stary || (mesacna && stary.rozvrh_stav !== "verejny");
    if (celu && stary && !plna) mesacne++;
    let odtl: string | null = null;
    if ((!celu || mesacna) && !plna && stary?.edupage) {
      kontrolovane++;
      odtl = await odtlacok(stary.edupage.sub);
      if (odtl === null) chyby++;
      // Bez predošlého odtlačku sa len zapamätá, okrem školy, ktorá verejný rozvrh nemala a teraz ho má (číslo a dátum).
      const pred = predosly(stary);
      celu ||= odtl !== null && (pred === null ? /^\d+\|/.test(odtl) : odtl !== pred);
    }
    let v: Vysledok = celu ? (await preskumaj(s)) as Vysledok : { ...stary! };
    if (celu && zChyby(v, stary)) { chyby++; ponechane++; v = { ...stary! }; }
    // Skutočné zvonenie, ktoré tentoraz nevyšlo (web školy neodpovedal, PDF nešlo stiahnuť), ostane z minula.
    else if (celu && stary && sZvonenim(stary) && !sZvonenim(v)) { ponechane++; v = { ...v, zvonenie: stary.zvonenie }; }
    if (odtl !== null) v.odtlacok = odtl;
    // Voľné dni sa menia častejšie ako rozvrh; keď sa neprečítajú, ostanú známe z minula.
    const volno = zablokovane ? undefined : await volnoSkoly(v) ?? stary?.volno;
    if (volno) v.volno = volno;
    if (!stary) nove++;
    else if (celu && !plna && (stary.rozvrh_stav !== v.rozvrh_stav || predosly(stary) !== predosly(v))) { zmenene++; zmeneneSkoly.push(s.eduid); }
    await Bun.write(`${pracovne}/${s.eduid}.json`, JSON.stringify(v, null, 1));
  }
  // Poistka: porovnanie s živými dátami.
  const nove_ = await nacitajDir(pracovne);
  const pocet = (m: Map<string, Vysledok>, f: (v: Vysledok) => boolean) => [...m.values()].filter(f).length;
  const [vPred, vPo] = [pocet(zive, (v) => v.rozvrh_stav === "verejny"), pocet(nove_, (v) => v.rozvrh_stav === "verejny")];
  const [zPred, zPo] = [pocet(zive, sZvonenim), pocet(nove_, sZvonenim)];
  const pokusy = plna ? register.length : kontrolovane + mesacne;
  const dovody: string[] = [];
  if (zablokovane) dovody.push("EduPage odpovedá 403/429 (blokuje), beh zastavený");
  if (zive.size && vPo < vPred * 0.8) dovody.push(`verejných rozvrhov ${vPred} → ${vPo}`);
  if (zive.size && zPo < zPred * 0.9) dovody.push(`škôl so zvonením ${zPred} → ${zPo}`);
  if (pokusy && chyby > pokusy * 0.2) dovody.push(`zlyhalo ${chyby} z ${pokusy} požiadaviek (EduPage blokuje alebo zmenil rozhranie)`);
  if (nove_.size < register.length * 0.95) dovody.push(`výsledkov ${nove_.size} z ${register.length} škôl v registri`);
  vysledky[stupen] = { skol: register.length, kontrolovane, zmenene, nove, chyby, ponechane, mesacne, verejne: [vPred, vPo], zvonenie: [zPred, zPo], zmeneneSkoly, dovody };
  zapis(`${stupen}: ${register.length} škôl, kontrol ${kontrolovane}, zmenených ${zmenene}, nových ${nove}, chýb ${chyby} (starý záznam ${ponechane}), mesačne preskúmaných ${mesacne}, verejné ${vPred}→${vPo}, zvonenie ${zPred}→${zPo}`);
  problemy.push(...dovody.map((d) => `${stupen}: ${d}`));
}

// Výmena až keď prešli všetky stupne: živé idú do data/obnova/<stupeň>-predosle, pracovné sa stanú živými,
// surové rozvrhy z data/obnova/raw prepíšu tie v data/raw.
const nahradene = !problemy.length;
if (nahradene) {
  for (const stupen of stupne) {
    const predosle = `${PRACOVNE[stupen]}-predosle`;
    await rm(predosle, { recursive: true, force: true });
    await rename(ZIVE[stupen], predosle).catch(() => {});
    await rename(PRACOVNE[stupen], ZIVE[stupen]);
  }
  for (const f of await readdir(RAW)) await rename(`${RAW}/${f}`, `data/raw/${f}`);
  if (mesacna && !len) await Bun.write(MESACNA, JSON.stringify({ cas: dnes.toISOString() }));
}

// Web: po obnove sa zostaví a nasadí (keď je na stroji token Cloudflare).
if (nahradene && (await Bun.file(`${process.env.HOME}/.config/rozvrh/cloudflare.env`).exists())) {
  const nasad = Bun.spawnSync(["bun", "web/nasad.ts"], { stdout: "inherit", stderr: "inherit" });
  if (nasad.exitCode !== 0) problemy.push("nasadenie webu zlyhalo (journalctl --user -u rozvrh-obnova)");
  else zapis("web nasadený");
}

const bezPrazdnin = PRAZDNINY_DO < den(new Date(dnes.getTime() + 30 * 864e5)) ? ["v web/volno.ts chýbajú prázdniny na ďalší školský rok (minedu.sk/terminy-prazdnin)"] : [];
const vsetkyProblemy = () => [...problemyRegistra, ...bezPrazdnin, ...problemy];
const beh = { cas: dnes.toISOString(), plna, mesacna, trvanieMin: Math.round((Date.now() - zaciatok) / 6e4), poziadavky, nahradene, vysledky, problemy: vsetkyProblemy(), log };
const ulozBeh = async () => {
  beh.problemy = vsetkyProblemy();
  await Bun.write("data/obnova/posledny-beh.json", JSON.stringify(beh, null, 1));
  await Bun.write(`data/obnova/beh-${den(dnes)}.json`, JSON.stringify(beh, null, 1));
};
await ulozBeh();
Bun.spawnSync(["bun", "prieskum/suhrn.ts"]);
// Register, súhrn a poradie farieb predmetov idú do verejného repa Gooder24/rozvrh (výsledky po školách nie: môžu obsahovať mená z EduPage).
// Commit len týchto ciest (--only); push len keď commit vznikol, bez autostash (cudziu rozrobenú prácu nepushne).
const DATA = ["data/register", "data/skoly-register.json", "data/zs/skoly-register.json", "data/PRIESKUM.md", "data/prieskum-suhrn.json", "data/znamkovanie.json"];
Bun.spawnSync(["git", "add", "--", ...DATA]);
const commit = Bun.spawnSync(["git", "commit", "-q", "--only", "-m", `chore(data): obnova ${den(dnes)} (${plna ? "plná" : mesacna ? "mesačná" : "lacná"}${!nahradene ? ", poistka nenahradila dáta" : problemyRegistra.length ? ", register CVTI ostal starý" : ""})`, "--", ...DATA]);
// Pull a push aj keď nový commit nevznikol, ale skorší ostal nepushnutý. Keď nevyjdú (napr. rozrobená práca
// v checkoute), poistka sa ozve a rozbehnutý rebase sa vráti späť; inak by commit ostal potichu lokálny.
const napred = Number(Bun.spawnSync(["git", "rev-list", "--count", "@{u}..HEAD"]).stdout.toString().trim()) || 0;
if (commit.exitCode === 0 || napred > 0) {
  const pull = Bun.spawnSync(["git", "pull", "-q", "--rebase"], { stderr: "pipe" });
  if (pull.exitCode !== 0) Bun.spawnSync(["git", "rebase", "--abort"], { stderr: "ignore" });
  const push = pull.exitCode === 0 ? Bun.spawnSync(["git", "push", "-q"], { stderr: "pipe" }) : null;
  if (pull.exitCode !== 0 || push?.exitCode !== 0) {
    problemy.push(`register ostal len lokálne, git ${pull.exitCode !== 0 ? "pull" : "push"}: ${(push ?? pull).stderr.toString().trim().slice(0, 120)}`);
    await ulozBeh();
  }
}

if (vsetkyProblemy().length) {
  // Poistka sa ozve: jeden riadok v inboxe (číta ho Hermes), nikdy dvakrát za ten istý deň.
  const inbox = `${process.env.HOME}/inbox/inbox.md`;
  const text = await Bun.file(inbox).text().catch(() => null);
  const riadok = `- [ ] ${den(dnes)} · Obnova rozvrhov škôl ${nahradene ? "dáta nahradila, ale nie všetko vyšlo" : "nenahradila dáta"}: ${vsetkyProblemy().join("; ")}. Povedz agentovi v projekte rozvrh, nech to pozrie (data/obnova/posledny-beh.json) · úloha „rozvrh-obnova“`.slice(0, 300);
  if (text && !text.includes(`${den(dnes)} · Obnova rozvrhov škôl`)) {
    await Bun.write(inbox, text.replace(/^## P1 teraz\s*\n/m, (m) => `${m}${riadok}\n`));
  }
  console.error(vsetkyProblemy().join("\n"));
  process.exit(1);
}
zapis(`hotovo za ${beh.trvanieMin} min, ${poziadavky} požiadaviek`);
