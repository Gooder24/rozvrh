// Voľné dni školy: z jej kalendára v EduPage. Škola s verejným rozvrhom ich posiela pri rozvrhu na konkrétne dni
// (currenttt.js), ostatné ich mávajú v kalendári alebo oznamoch na titulke. Berie sa len voľno celej školy na celý deň.
// Názov udalosti sa nikdy neukladá (môže niesť meno), len jeden z troch druhov.
import type { Volno } from "../web/typy";
import { bezDiakritiky, dekoduj, stiahni } from "./sonda";

/** Druh voľna z názvu udalosti („Vyučovacie voľno: Riaditeľské voľno“, „Szünidő: …“); null = nie je to voľno. */
export function druhVolna(nazov: string): string | null {
  const t = bezDiakritiky(nazov);
  if (/riaditel\S*\s+vol|igazgatoi szunet|igazgatoi szabad/.test(t)) return "riaditeľské voľno";
  if (/prazdnin|szunido|szunet/.test(t)) return "prázdniny";
  if (/^(?:vyucovacie volno|volny den|torolt oktatas|szabadnap)/.test(t)) return "voľno";
  return null;
}
const den = (d: Date) => d.toISOString().slice(0, 10);
const posun = (d: string, n: number) => den(new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5));
/** Dni za sebou s rovnakým druhom sú jeden úsek. */
export function useky(dni: Map<string, string>): Volno[] {
  const out: Volno[] = [];
  for (const [d, nazov] of [...dni].sort((a, b) => a[0].localeCompare(b[0]))) {
    const p = out.at(-1);
    if (p && p.nazov === nazov && posun(p.do, 1) === d) p.do = d;
    else out.push({ od: d, do: d, nazov });
  }
  return out;
}

type Udalost = { type?: string; date?: string; starttime?: string; endtime?: string; name?: string; main?: boolean; classids?: string[] };
export function volnoZUdalosti(udalosti: Udalost[], tried: number): Volno[] {
  const dni = new Map<string, string>();
  for (const u of udalosti) {
    if (u.type !== "event" || !/^\d{4}-\d\d-\d\d$/.test(u.date ?? "") || u.starttime !== "00:00" || u.endtime !== "24:00") continue;
    // Voľno len pre niektoré triedy (maturita, dištančné vyučovanie) nie je voľno školy.
    if (!u.main && !(tried > 0 && (u.classids?.length ?? 0) >= tried)) continue;
    const druh = druhVolna(u.name ?? "");
    if (druh && (druh !== "voľno" || !dni.has(u.date!))) dni.set(u.date!, druh);
  }
  return useky(dni);
}

const MESIACE = ["januar", "februar", "marec|marca", "april", "maj", "jun", "jul", "august", "septemb", "oktob", "novemb", "decemb"];
/** Riaditeľské voľno z titulky na EduPage: položky kalendára („8. 1.“, „21.-22. 12.“) a oznamy s celým dátumom. */
export function volnoZTitulky(html: string, dnes: string): Volno[] {
  const text = bezDiakritiky(dekoduj(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " "))).replace(/\s+/g, " ");
  const dni = new Map<string, string>();
  const pridaj = (r: number, m1: number, d1: number, m2: number, d2: number) => {
    const a = `${r}-${String(m1).padStart(2, "0")}-${String(d1).padStart(2, "0")}`, b = `${m2 < m1 ? r + 1 : r}-${String(m2).padStart(2, "0")}-${String(d2).padStart(2, "0")}`;
    if (Number.isNaN(Date.parse(a)) || Number.isNaN(Date.parse(b)) || b < a || a < posun(dnes, -14) || b > posun(dnes, 75) || Date.parse(b) - Date.parse(a) > 7 * 864e5) return;
    for (let d = a; d <= b; d = posun(d, 1)) if (new Date(`${d}T12:00:00Z`).getUTCDay() % 6) dni.set(d, "riaditeľské voľno");
  };
  const rok = Number(dnes.slice(0, 4)), mesiac = Number(dnes.slice(5, 7));
  // Kalendár: názov, dátum bez roka a druh udalosti. Medzi názvom a dátumom nesmú byť triedy („IV.D, I.E“): to je voľno len pre ne.
  for (const m of text.matchAll(/riaditelske volno\.? (?:(\d{1,2})\.(?: ?(\d{1,2})\.)? ?- ?)?(\d{1,2})\. ?(\d{1,2})\. (?:vyucovacie volno|volny den)/g)) {
    const m2 = Number(m[4]), m1 = Number(m[2] ?? m[4]);
    pridaj(m1 < mesiac - 1 ? rok + 1 : rok, m1, Number(m[1] ?? m[3]), m2, Number(m[3]));
  }
  // Oznam: „dňa 8. januára 2027 udeľuje … riaditeľské voľno“ alebo „riaditeľské voľno … na deň 8. 1. 2027“. Dátum bez „dňa“
  // nestačí: vedľa slov „riaditeľské voľno“ býva aj deň zverejnenia, dnešný dátum či návrat do školy. Ročníky a triedy nie.
  const D = String.raw`(\d{1,2})\. ?(?:(\d{1,2})\.|(${MESIACE.join("|")})[a-z]*) ?(20\d\d)`;
  const DNA = String.raw`(?:dna|na den|v den|(?:v|na) (?:pondelok|utorok|stredu|stvrtok|piatok)(?:,? dna)?):? `;
  for (const vzor of [`${DNA}${D}([^.!?]{0,120}?)riaditelsk\\S+ voln`, `riaditelsk\\S+ voln\\S*([^.!?\\d]{0,120}?)${DNA}${D}`, `riaditelsk\\S+ voln\\S* ?()[-–:] ?${D}`])
    for (const m of text.matchAll(new RegExp(vzor, "g"))) {
      const [d, cislo, slovom, r] = (vzor.startsWith("riad") ? m.slice(2) : m.slice(1)) as [string, string?, string?, string?];
      // Nie návrat do školy („… voľno, vyučovanie pokračuje v pondelok 11. 1.“) a nie voľno len pre ročník, triedu či škôlku.
      const pred = text.slice(Math.max(0, m.index - 40), m.index), za = text.slice(m.index + m[0].length, m.index + m[0].length + 60);
      if (/pokrac|zaci|zacn|nastup|navrat|vyucovani|stretne|vrati|lavic/.test(pred + m[0])
        || /rocnik|\btried|stupn|okrem|zrusen|netyka|det(?:i|om) (?:ms|matersk)|ziakom matersk/.test(pred + m[0] + za)) continue;
      const mes = cislo ? Number(cislo) : MESIACE.findIndex((k) => new RegExp(`^(?:${k})`).test(slovom!)) + 1;
      pridaj(Number(r), mes, Number(d), mes, Number(d));
    }
  return useky(dni);
}

/** Voľné dni školy s verejným rozvrhom na najbližších 10 týždňov; null = EduPage ich neposlal. */
export async function volnoZRozvrhu(sub: string, tried: number, dnes = den(new Date())): Promise<Volno[] | null> {
  const rok = Number(dnes.slice(0, 4)) - (dnes.slice(5) >= "08-01" ? 0 : 1);
  const r = await stiahni(`https://${sub}.edupage.org/timetable/server/currenttt.js?__func=curentttGetData`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ __args: [null, { year: rok, datefrom: posun(dnes, -7), dateto: posun(dnes, 70), table: "classes", id: "-1", showColors: true, showIgroupsInClasses: false, showOrig: true, log_module: "CurrentTTView" }], __gsh: "00000000" }),
  });
  try { const t = (JSON.parse(r.text) as { r: { ttitems?: Udalost[] } }).r.ttitems; return t ? volnoZUdalosti(t, tried) : null; } catch { return null; }
}

/** Voľno školy, ako ho sama zverejňuje: rozvrh na konkrétne dni, inak titulka EduPage. Bez výsledku undefined (nevieme). */
export async function volnoSkoly(v: { rozvrh_stav: string; edupage?: { sub: string }; rozvrh?: { triedy: number } }): Promise<Volno[] | undefined> {
  if (!v.edupage) return undefined;
  if (v.rozvrh_stav === "verejny") {
    const z = await volnoZRozvrhu(v.edupage.sub, v.rozvrh?.triedy ?? 0);
    if (z) return z;
  }
  const p = await stiahni(`https://${v.edupage.sub}.edupage.org/`);
  const z = p.ok ? volnoZTitulky(p.text, den(new Date())) : [];
  return z.length ? z : undefined; // titulka bez oznamu neznamená, že voľno nebude
}
