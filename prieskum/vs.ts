// Vysoké školy (beta): študijné programy z verejných informačných listov predmetov (PDF) do data/vs/<id>.json.
//   bun prieskum/vs.ts            všetky programy zo zoznamu
//   bun prieskum/vs.ts uniza-…    len vybrané
// Zber beží cez deň, 1 požiadavka za sekundu, podľa robots.txt (vzdelavanie.uniza.sk roboty zakazuje, preto len PDF fakulty).
// Vyučujúci idú do data/vs/ucia/<id>.json mimo gitu (web/vs.ts); kontakty ani nič iné o ľuďoch sa neberie.
import { mkdir } from "node:fs/promises";
import type { VsOsoba, VsProgram } from "../web/typy";
import { cezDen } from "./historia";
import { listyUniza } from "./list";
import { nastavUA, stiahni, UA_DOKUMENTY, zamkni } from "./sonda";

type Popis = Omit<VsProgram, "id" | "stiahnute" | "predmety">;
const SJF = { skola: "Žilinská univerzita v Žiline", skratkaSkoly: "UNIZA", fakulta: "Strojnícka fakulta", forma: "denná" };
const ING = { stupen: "Ing. (2. stupeň)", roky: 2 }, BC = { stupen: "Bc. (1. stupeň)", roky: 3 };
const AKR = "https://www.fstroj.uniza.sk/images/pdf/akreditacia/";
/** Nový program = nový riadok s adresou PDF, v ktorom sú listy všetkých jeho predmetov. */
const UNIZA: Record<string, Popis> = {
  "uniza-sjf-avs-ing": { ...SJF, ...ING, program: "Automatizované výrobné systémy", zdroj: `${AKR}AVS-II__D_Informacne-listy-predmetov.pdf` },
};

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
  if (v.predmety.length < 10 || v.vynechane.length > v.predmety.length / 10) { console.log(`${id}: NEULOŽENÉ, ${v.predmety.length} predmetov, neprečítané ${v.vynechane.length}: ${v.vynechane.slice(0, 8).join(", ")}`); return; }
  await Bun.write(`data/vs/${id}.json`, JSON.stringify({ id, ...popis, stiahnute: new Date().toISOString().slice(0, 10), predmety: v.predmety } satisfies VsProgram, null, 1) + "\n");
  await Bun.write(`data/vs/ucia/${id}.json`, JSON.stringify(v.ucia, null, 1));
  const s = v.predmety.filter((x) => v.ucia[x.kod]?.length).length;
  console.log(`${id}: ${v.predmety.length} predmetov, s vyučujúcim ${s}, so stupnicou ${v.predmety.filter((x) => x.stupnica).length}${v.vynechane.length ? `, neprečítané ${v.vynechane.join(", ")}` : ""}`);
}

if (import.meta.main) {
  if (!cezDen()) { console.log("zber beží len od 7:00 do 21:00"); process.exit(0); }
  zamkni();
  nastavUA(UA_DOKUMENTY);
  const chcem = process.argv.slice(2);
  for (const [id, popis] of Object.entries(UNIZA)) {
    if (chcem.length && !chcem.includes(id)) continue;
    const p = await stiahni(popis.zdroj);
    if (!p.ok || !p.pdf) { console.log(`${id}: nestiahnuté (${p.status} ${"chyba" in p ? p.chyba : ""})`); continue; }
    await uloz(id, popis, listyUniza(await textCeleho(p.data), popis.zdroj));
  }
}
