// Vysoké školy (beta): študijné programy z verejných informačných listov predmetov (PDF) do data/vs/<id>.json.
//   bun prieskum/vs.ts            všetky programy zo zoznamu
//   bun prieskum/vs.ts uniza-sjf  len programy, ktorých id tak začína (uk = celá FMFI UK)
// Zber beží cez deň, 1 požiadavka za sekundu, podľa robots.txt (vzdelavanie.uniza.sk roboty zakazuje, preto len PDF fakulty).
// Vyučujúci idú do data/vs/ucia/<id>.json mimo gitu (web/vs.ts); kontakty ani nič iné o ľuďoch sa neberie.
import { mkdir } from "node:fs/promises";
import type { VsOsoba, VsPredmet, VsProgram } from "../web/typy";
import { cezDen } from "./historia";
import { listUk, listyUniza, planyFmfi, type ListUk, type PlanFmfi } from "./list";
import { bezDiakritiky, nastavUA, skolskyRok, stiahni, UA_DOKUMENTY, zamkni } from "./sonda";

type Popis = Omit<VsProgram, "id" | "stiahnute" | "predmety">;
const SJF = { skola: "Žilinská univerzita v Žiline", skratkaSkoly: "UNIZA", fakulta: "Strojnícka fakulta", forma: "denná" };
const ING = { stupen: "Ing. (2. stupeň)", roky: 2 }, BC = { stupen: "Bc. (1. stupeň)", roky: 3 };
const AKR = "https://www.fstroj.uniza.sk/images/pdf/akreditacia/";
/** Nový program = nový riadok s adresou PDF, v ktorom sú listy všetkých jeho predmetov. PDF, ktoré neuvádza povinnosť predmetu
 *  (Energetická a environmentálna technika, Vozidlá a motory, Materiálové inžinierstvo, Technika prostredia), sa použiť nedá. */
const UNIZA: Record<string, Popis> = {
  "uniza-sjf-pks-bc": { ...SJF, ...BC, program: "Počítačové konštruovanie a simulácie", zdroj: `${AKR}informacne-listy-SP-PKS-Bc-20220120.pdf` },
  "uniza-sjf-st-bc": { ...SJF, ...BC, program: "Strojárske technológie", zdroj: `${AKR}ST_Bc_informacne-listy.pdf` },
  "uniza-sjf-pi-bc": { ...SJF, ...BC, program: "Priemyselné inžinierstvo", zdroj: `${AKR}Informan-listy-PI-Bc.pdf` },
  "uniza-sjf-avs-ing": { ...SJF, ...ING, program: "Automatizované výrobné systémy", zdroj: `${AKR}AVS-II__D_Informacne-listy-predmetov.pdf` },
  "uniza-sjf-pks-ing": { ...SJF, ...ING, program: "Počítačové konštruovanie a simulácie", zdroj: `${AKR}informacne-listy-PMSS-Ing.pdf` },
  "uniza-sjf-st-ing": { ...SJF, ...ING, program: "Strojárske technológie", zdroj: `${AKR}ST_Ing_IL_denne.pdf` },
  "uniza-sjf-pi-ing": { ...SJF, ...ING, program: "Priemyselné inžinierstvo", zdroj: `${AKR}Informacne-listy_PI_ING.pdf` },
};

// Fakulta matematiky, fyziky a informatiky UK: ročenka so študijnými plánmi (povinnosť, semester, rozsah) a ku každému
// programu PDF s informačnými listami (kto učí, podmienky). Programy sa čítajú z ročenky, spájajú sa podľa kódu predmetu.
const FMFI = { skola: "Univerzita Komenského v Bratislave", skratkaSkoly: "UK", fakulta: "Fakulta matematiky, fyziky a informatiky", forma: "denná" };
const rokOd = skolskyRok();
const ROCENKY = [{ subor: "Bc", stupen: "Bc. (1. stupeň)", roky: 3, konc: "bc" }, { subor: "Mgr", stupen: "Mgr. (2. stupeň)", roky: 2, konc: "mgr" }]
  .map((x) => ({ ...x, url: `https://zona.fmph.uniba.sk/fileadmin/fmfi/studium/archiv/SP_${x.subor}_${rokOd}.pdf` }));
const listyUrl = (blok: string) => `https://ais2.uniba.sk/repo2/repository/default/ais/informacnelistypodprogramov/${rokOd}-${rokOd + 1}/FMFI/SK/${blok}.pdf`;
const slug = (t: string) => bezDiakritiky(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 6).join("-");

/** Text celého PDF (stiahni() číta len prvých 30 strán). */
async function textCeleho(data: Uint8Array) {
  await mkdir("data/tmp", { recursive: true });
  const subor = `data/tmp/${crypto.randomUUID()}.pdf`;
  await Bun.write(subor, data);
  try {
    const p = Bun.spawn(["pdftotext", "-q", "-layout", "-l", "900", subor, "-"], { stdout: "pipe", stderr: "ignore", timeout: 60_000, killSignal: "SIGKILL" });
    return await new Response(p.stdout).text();
  } finally { await Bun.file(subor).delete().catch(() => {}); }
}

async function uloz(id: string, popis: Popis, v: { predmety: VsProgram["predmety"]; ucia: Record<string, VsOsoba[]>; vynechane: string[] }) {
  // Keď sa neprečíta desatina listov, zmenil sa formát: starý súbor ostáva.
  if (v.predmety.length < 10 || v.vynechane.length > v.predmety.length / 10) { console.log(`${id}: NEULOŽENÉ, ${v.predmety.length} predmetov, bez listu ${v.vynechane.length}: ${v.vynechane.slice(0, 8).join(", ")}`); return; }
  await mkdir("data/vs/ucia", { recursive: true });
  await Bun.write(`data/vs/${id}.json`, JSON.stringify({ id, ...popis, stiahnute: new Date().toISOString().slice(0, 10), predmety: v.predmety } satisfies VsProgram, null, 1) + "\n");
  await Bun.write(`data/vs/ucia/${id}.json`, JSON.stringify(v.ucia, null, 1));
  const s = v.predmety.filter((x) => v.ucia[x.kod]?.length).length;
  console.log(`${id}: ${v.predmety.length} predmetov, s vyučujúcim ${s}, so stupnicou ${v.predmety.filter((x) => x.stupnica).length}${v.vynechane.length ? `, bez listu ${v.vynechane.join(", ")}` : ""}`);
}

if (import.meta.main) {
  if (!cezDen()) { console.log("zber beží len od 7:00 do 21:00"); process.exit(0); }
  zamkni();
  nastavUA(UA_DOKUMENTY);
  const chcem = process.argv.slice(2);
  const pdf = async (url: string) => {
    const p = await stiahni(url);
    if (p.ok && p.pdf) return textCeleho(p.data);
    console.log(`nestiahnuté ${url} (${p.status} ${"chyba" in p ? p.chyba : ""})`);
    return null;
  };
  for (const [id, popis] of Object.entries(UNIZA)) {
    if (chcem.length && !chcem.some((x) => id.startsWith(x))) continue;
    const t = await pdf(popis.zdroj);
    if (t) await uloz(id, popis, listyUniza(t, popis.zdroj));
  }
  if (chcem.length && !chcem.some((x) => x.startsWith("uk"))) process.exit(0);

  const programy: { id: string; popis: Popis; plan: PlanFmfi; listy: string }[] = [];
  for (const r of ROCENKY) {
    const t = await pdf(r.url);
    for (const plan of t ? planyFmfi(t) : []) {
      // Učiteľské kombinácie a konverzné (o rok dlhšie) varianty majú vlastné pravidlá; tie zatiaľ nie.
      if (!plan.blok || /^[12][A-Z]{3}k$/.test(plan.blok) || /konverzn/.test(plan.program.toLowerCase()) || /učiteľstvo/.test(plan.odbor)) continue;
      const id = `uk-fmfi-${slug(plan.program)}-${r.konc}`;
      if (programy.some((x) => x.id === id)) continue;
      const listy = listyUrl(plan.blok);
      programy.push({ id, plan, listy, popis: { ...FMFI, program: plan.program, stupen: r.stupen, roky: r.roky, akademickyRok: `${rokOd}/${rokOd + 1}`, plan: r.url, zdroj: listy,
        poznamka: "Spoločné predmety celej fakulty (telesná výchova, jazyky) tu nie sú." } });
    }
  }
  // Predmet inej katedry býva len v listoch iného programu, preto sa hľadá vo všetkých.
  const zasoba = new Map<string, ListUk & { url: string }>();
  for (const p of programy) {
    for (const l of (await pdf(p.listy))?.split("INFORMAČNÝ LIST PREDMETU").slice(1).map(listUk) ?? [])
      if (l && l.rok === `${rokOd}/${rokOd + 1}` && !zasoba.has(l.kod)) zasoba.set(l.kod, { ...l, url: p.listy });
  }
  for (const { id, popis, plan } of programy) {
    const ucia: Record<string, VsOsoba[]> = {}, vynechane: string[] = [];
    const predmety = plan.predmety.map((x): VsPredmet => {
      const l = zasoba.get(x.kod);
      const { kod, nazov, typ, kredity, rocnik, semester } = x;
      if (!l) { vynechane.push(kod); return { kod, nazov, skratka: null, typ, ukoncenie: "", kredity, rocnik, semester, hodiny: x.hodiny }; }
      ucia[kod] = l.ucia;
      return { kod, nazov: l.nazov, skratka: null, typ, ukoncenie: "", kredity, rocnik, semester, hodiny: x.hodiny ?? l.hodiny, url: l.url, zmenene: l.zmenene,
        podmienky: l.podmienky, ...(l.vahy ? { vahy: l.vahy } : {}), ...(l.stupnica ? { stupnica: l.stupnica } : {}) };
    });
    await uloz(id, popis, { predmety, ucia, vynechane });
  }
}
