// Stránka výsledkov hľadania /hladat/?q=…: funguje bez JavaScriptu, tak ju prečíta aj agent, ktorý vie len otvoriť adresu.
// Obal stránky je zostavený vopred (web/ui/render.ts, hladat), Worker doň vloží len výsledky.
import { hladaj, hladajProgramy, WEB, type Env } from "./logika";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cas = (t: string) => t.replace(/^0(\d)/, "$1");
const STAV = { verejny_rozvrh: "zvonenie a rozvrh tried", len_zvonenie: "zvonenie", nenajdene: "zvonenie nepoznáme" } as const;

/** HTML výsledkov, alebo `presun` na stránku jedinej presnej zhody: odpoveď je hneď tam, netreba ďalší klik ani krok agenta. */
export async function vysledkyHladania(env: Env, q: string, kde: string | undefined): Promise<{ html: string } | { presun: string }> {
  if (!q.trim()) return { html: `<p>Hľadané patrí do adresy: <code>${WEB}/hladat/?q=názov ulica obec</code>, pri programe vysokej školy <code>${WEB}/hladat/?q=program fakulta škola&amp;kde=vs</code>. Napríklad <a href="/hladat/?q=gymn%C3%A1zium+Ve%C4%BEk%C3%A1+okru%C5%BEn%C3%A1+%C5%BDilina">gymnázium Veľká okružná Žilina</a>.</p>` };
  const skoly = kde === "vs" ? null : await hladaj(env, { q, limit: 40 });
  if (skoly?.pocet === 1 && !skoly.poznamka) return { presun: skoly.skoly[0]!.cesta };
  // Programy sa čítajú z veľkého súboru, preto len na požiadanie alebo keď škola presne nesedí.
  const vs = kde === "vs" || skoly!.poznamka ? await hladajProgramy(env, q, 40) : null;
  if (vs?.pocet === 1 && vs.presne && !skoly?.pocet) return { presun: vs.programy[0]!.cesta };
  const nadpis = (co: string, p: number, z: number) => `<h2>${co}: ${p}${p > z ? `, prvých ${z}` : ""}</h2>`;
  return { html: [
    `<p>Hľadané: <b>${esc(q)}</b></p>`,
    skoly?.pocet ? `${nadpis("Základné a stredné školy", skoly.pocet, skoly.skoly.length)}${skoly.poznamka ? `<p>${esc(skoly.poznamka)}</p>` : ""}<ul class="zoznam">${skoly.skoly.map((s) =>
      `<li><span><a href="${esc(s.cesta)}">${esc(s.nazov)}</a> <small>${esc(s.ulica)}, ${esc(s.miesto)}</small></span><span class="stav">${s.zaciatok && s.koniec ? `${cas(s.zaciatok)}–${cas(s.koniec)}, ` : ""}${STAV[s.stav]}</span></li>`).join("")}</ul>` : "",
    vs?.pocet ? `${nadpis("Študijné programy vysokých škôl", vs.pocet, vs.programy.length)}<ul class="zoznam">${vs.programy.map((p) =>
      `<li><span><a href="${esc(p.cesta)}">${esc(p.program)}</a> <small>${esc(p.skola)}${p.fakulta && p.fakulta !== p.skola ? `, ${esc(p.fakulta)}` : ""}</small></span><span class="stav">${esc(p.stupen)}, ${p.pocetPredmetov} predmetov</span></li>`).join("")}</ul>` : "",
    !skoly?.pocet && !vs?.pocet ? `<p>Nenašlo sa nič. Skúste menej slov, napríklad len ulicu a obec. Školy sú aj podľa krajov na <a href="/">úvodnej stránke</a>.</p>` : "",
    vs ? `<p>Všetky programy podľa škôl sú v prehľade <a href="/vysoke-skoly/">vysokých škôl</a>.</p>` : `<p><a href="/hladat/?q=${encodeURIComponent(q)}&amp;kde=vs">Hľadať „${esc(q)}“ medzi programami vysokých škôl</a></p>`,
  ].join("\n") };
}
