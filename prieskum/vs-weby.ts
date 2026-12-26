// Predmety programov z verejných katalógov, ktoré má každá škola iné (HTML tabuľky plánov):
//   muni (www.muni.cz), cvut (Bílá kniha), vut (www.vut.cz), tuke (MAIS), vsb (EDISON)
//   bun prieskum/vs-weby.ts vut            jedna škola (vlastný proces, 1 požiadavka za sekundu, podľa robots.txt)
//   bun prieskum/vs-weby.ts vut --len 5    skúška na piatich programoch
import type { VsOsoba, VsPredmet, VsZberRiadok } from "../web/typy";
import { slugSkoly } from "./vs-registre";
import { bezZnaciek, html, len, podmienky, rok, Skola, text, zacni, type Nacitane } from "./vs-spolocne";

type Typ = VsZberRiadok[1];
const typ = (t: string): Typ => (/pov\S*\s*vol|^pv/i.test(t) ? "B" : /^(povinn|p$)/i.test(t.trim()) ? "A" : "C");
const kredity = (t: string) => { const m = t.match(/\d+(?:[.,]\d+)?/); return m ? Number(m[0].replace(",", ".")) : null; };
export const bunky = (r: string) => [...r.matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)<\/t[dh]>/g)].map((m) => ({ t: bezZnaciek(m[2]!), h: m[2]!, title: html(m[1]!.match(/title="([^"]*)"/)?.[1] ?? m[2]!.match(/title="([^"]*)"/)?.[1] ?? "") }));
const riadkyTab = (t: string) => t.match(/<tr\b[\s\S]*?<\/tr>/g) ?? [];
/** Riadky plánu bez opakovania; ten istý predmet vo viacerých skupinách má prísnejší typ. */
function zloz(z: VsZberRiadok[]) {
  const m = new Map<string, VsZberRiadok>();
  for (const r of z) { const b = m.get(r[0]); if (!b || r[1] < b[1]) m.set(r[0], r); }
  return [...m.values()];
}
const AR = `${rok}/${rok + 1}`;

// VUT: „Přednáška - 26 hod. / Laboratorní cvičení - 13 hod.“ za semester s 13 týždňami výučby.
export function hodinyVut(t: string): VsPredmet["hodiny"] {
  const h: NonNullable<VsPredmet["hodiny"]> = { P: 0, C: 0, L: 0 };
  let nieco = false;
  for (const x of t.split("/")) {
    const m = x.trim().match(/^(.+?) - (\d+) hod/);
    if (!m) continue;
    const n = Number(m[2]) / 13, k = /přednáš/i.test(m[1]!) ? "P" : /laborat/i.test(m[1]!) ? "L" : /seminář/i.test(m[1]!) ? "S" : /cvičení/i.test(m[1]!) ? "C" : null;
    if (!k) continue; // konzultácie, projekt, samostatná práca nie sú v rozvrhu
    if (n % 0.5) return null;
    h[k] = (h[k] ?? 0) + n; nieco = true;
  }
  return nieco ? h : null;
}
async function vut(s: Skola) {
  const W = "https://www.vut.cz", zoz = (await text(`${W}/studenti/programy`)) ?? "";
  let fakulta = "", stupen = 0, program = "", forma = "", n = 0;
  for (const m of zoz.matchAll(/b-faculty-list__title h3">([^<]+)|c-programmes__title h4">([^<]+)|href="(\/studenti\/programy\/(program|obor)\/(\d+))" class="[^"]*">([^<]+)/g)) {
    if (m[1]) { fakulta = bezZnaciek(m[1]); continue; }
    if (m[2]) { stupen = /^Bakal/.test(m[2]) ? 1 : /navaz/.test(m[2]) ? 2 : /^Magist/.test(m[2]) ? 12 : 0; continue; }
    const nazov = bezZnaciek(m[6]!).replace(/\s*\([A-Z][-A-Z\d_+]*\)$/, "");
    // Forma je v riadku pod názvom programu; špecializácia ju má po svojom programe.
    if (m[4] === "program") { program = nazov; forma = /(prezenční|kombinované) studium/.exec(zoz.slice(m.index))?.[1] === "kombinované" ? "kombinovaná" : "prezenční"; }
    if (!stupen || n >= len) continue;
    const t = await text(W + m[3]); if (!t) continue;
    const riadky: VsZberRiadok[] = [];
    for (const tab of t.match(/<table>\s*<caption>[\s\S]*?<\/table>/g) ?? []) {
      const c = bezZnaciek(tab.match(/<caption>([\s\S]*?)<\/caption>/)![1]!), r = Number(c.match(/(\d)\. ročník/)?.[1] ?? 0), sem = /letní/.test(c) ? "L" : "Z";
      for (const tr of riadkyTab(tab)) {
        const b = bunky(tr), u = tr.match(/\/studenti\/predmety\/detail\/\d+/)?.[0];
        if (!u || b.length < 8) continue;
        const kod = b[0]!.t;
        if (!s.predmety.has(kod)) s.predmety.set(kod, { nazov: b[1]!.t, skratka: kod, kredity: kredity(b[3]!.t), ukoncenie: b[6]!.title, hodiny: hodinyVut(b[7]!.title), url: W + u });
        riadky.push([kod, typ(b[4]!.t), r, sem]);
      }
    }
    if (riadky.length < 5) continue;
    n++;
    const meno = m[4] === "obor" && nazov !== program ? `${program}: ${nazov}` : nazov, z = zloz(riadky);
    s.pridaj({ id: s.idProgramu(skratkaFakulty(fakulta), meno, stupen, m[5]!), fakulta, program: meno, stupen, forma, roky: Math.max(1, ...z.map((x) => x[2])), akademickyRok: AR, plan: W + m[3], predmety: z });
  }
}
const skratkaFakulty = (f: string) => f.match(/\(([A-Za-zÁ-ž-]{2,8})\)\s*$/)?.[1] ?? f.replace(/\([^)]*\)/g, "").split(/[\s,-]+/).filter((x) => x.length > 2 || /^[A-ZÁ-Ž]/.test(x)).map((x) => x[0]).join("");

export function hodinyKos(t: string): VsPredmet["hodiny"] {
  const h: NonNullable<VsPredmet["hodiny"]> = { P: 0, C: 0, L: 0 };
  if (!/^\d+(?:\.\d+)?[PCLSR](?:\+\d+(?:\.\d+)?[PCLSR])*$/.test(t)) return null;
  for (const x of t.split("+")) { const k = x.at(-1) === "R" ? "S" : (x.at(-1) as "P"); h[k] = (h[k] ?? 0) + parseFloat(x); }
  return h;
}
const ZPUSOB: Record<string, string> = { "Z,ZK": "zápočet a skúška", ZK: "skúška", Z: "zápočet", KZ: "klasifikovaný zápočet" };
/** Kedy sa predmet učí podľa XML ČVUT: číslo je semester štúdia, Z/L/* len polrok; ročník potom určí názov skupiny („1. B SI“, „2. semestr“, „3. ročník“). */
export function kedyKos(zlsem: string, skupina: string): [rocnik: number, semester: "Z" | "L"] {
  const n = Number(zlsem.match(/^\d+$/)?.[0] ?? skupina.match(/(\d+)(?:\. ?(?:semestr|[BN] )|(?:st|nd|rd|th) semester)/)?.[1] ?? 0);
  if (n >= 1 && n <= 12) return [Math.ceil(n / 2), n % 2 ? "Z" : "L"];
  return [Number(skupina.match(/(\d)\. ?ročník/)?.[1] ?? 0), zlsem === "L" ? "L" : "Z"];
}
/** Celý plán ČVUT z verejného XML Bílej knihy; pre plány bez odporúčaného prechodu štúdiom. */
export function planKos(x: string) {
  const pole = (t: string, k: string) => bezZnaciek(t.match(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`))?.[1] ?? "");
  const casti = (t: string, k: string) => t.match(new RegExp(`<${k}[ >][\\s\\S]*?</${k}>`, "g")) ?? [];
  const koniec = x.indexOf("</bloky>"), hlava = x.slice(0, x.indexOf("<bloky>")), mena = new Map(casti(x.slice(koniec), "ucitel").map((u) => [pole(u, "ucitel_id"), [pole(u, "titul_pred"), pole(u, "jmeno"), pole(u, "prijmeni")].filter(Boolean).join(" ") + (pole(u, "titul_za") ? `, ${pole(u, "titul_za")}` : "")]));
  const predmety = new Map(casti(x.slice(koniec), "predmet").map((p) => {
    const osoby = (k: string, uloha: string): VsOsoba[] => [...(p.match(new RegExp(`<${k}>[\\s\\S]*?</${k}>`))?.[0] ?? "").matchAll(/<ucitel_id>(\d+)/g)].flatMap((m) => (mena.get(m[1]!) ? [{ meno: mena.get(m[1]!)!, uloha }] : []));
    const id = pole(p, "predmet_id"), zk = pole(p, "zpuszak"), pod = podmienky(p.match(/<pozadavky>([\s\S]*?)<\/pozadavky>/)?.[1]), prednasa = osoby("prednasi", "prednášajúci");
    // Pole „požadavky“ býva aj zoznam vstupných znalostí či osnova; podmienky sú to, len keď hovorí o zápočte alebo skúške.
    return [id, { kod: pole(p, "kod"), zlsem: pole(p, "zlsem"), nazov: pole(p, "nazev"), kredity: kredity(pole(p, "kredity")), ukoncenie: ZPUSOB[zk] ?? zk, hodiny: hodinyKos(pole(p, "rozsah")), ...(pod && /zápoč|zkouš|klasifik/i.test(pod.slice(0, 300)) ? { podmienky: pod } : {}), ucia: [...osoby("garant", "garant"), ...(prednasa.length <= 8 ? prednasa : [])] }] as [string, { kod: string; zlsem: string } & Nacitane];
  }));
  const riadky = casti(x.slice(0, koniec), "blok").flatMap((b) => {
    const rola = pole(b.slice(0, b.indexOf("<skupiny>") + 1 || undefined), "role"), ty: Typ = rola === "P" || rola === "PO" || rola === "PP" || rola === "PS" || rola === "Z" ? "A" : rola === "PV" ? "B" : "C";
    return casti(b, "skupina").flatMap((sk) => [...sk.matchAll(/<predmet_id>(\d+)/g)].flatMap((m) => { const p = predmety.get(m[1]!); return p ? [{ id: m[1]!, p, r: [p.kod, ty, ...kedyKos(p.zlsem, pole(sk.slice(0, sk.indexOf("<predmety>")), "nazev"))] as VsZberRiadok }] : []; }));
  });
  return { nazov: pole(hlava, "nazev"), program: pole(hlava, "program"), typStudia: pole(hlava, "typstudia"), riadky };
}
async function cvut(s: Skola) {
  const B = "https://bilakniha.cvut.cz/cs/", uvod = (await text(`${B}index.html`)) ?? "";
  let n = 0;
  for (const f of [...new Set([...uvod.matchAll(/href="((?:f\d|mu|ku)\w*\.html)"/g)].map((m) => m[1]!))]) {
    const ft = (await text(B + f)) ?? "", fakulta = bezZnaciek(ft.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? f);
    // Stránka s priechodom štúdiom už typ štúdia neuvádza, určuje ho nadpis na stránke fakulty.
    let typF = 0; const typy = new Map<string, [typ: number, nazov: string]>();
    for (const m of ft.matchAll(/<em>([^<]+)<\/em>|href="(program\d+\.html)"[^>]*>([^<]*)/g)) if (m[1]) typF = /^Bakal/.test(m[1]) ? 1 : /^Navaz/.test(m[1]) ? 2 : /^Magist/.test(m[1]) ? 12 : 0; else typy.set(m[2]!, [typF, bezZnaciek(m[3]!)]);
    for (const [pr, [typPr, menoPr]] of typy) {
      if (!typPr) continue;
      const pt = (await text(B + pr)) ?? "", plany = [...new Set([...pt.matchAll(/href="stplan(\d+)\.html"/g)].map((m) => m[1]!))].sort((a, b) => Number(a) - Number(b));
      if (!pt.includes('href="pruchod')) for (const id of plany) {
        if (n >= len) return;
        const x = await text(`https://bilakniha.cvut.cz/api/2012/cs/plany/plan${id}.xml`); if (!x) continue;
        const pl = planKos(x), st = /^Bakal/.test(pl.typStudia) ? 1 : /^Navaz/.test(pl.typStudia) ? 2 : /^Magist/.test(pl.typStudia) ? 12 : 0;
        if (!st || pl.riadky.length < 5) continue;
        for (const { id: pid, p: { kod, zlsem: _z, ...p } } of pl.riadky) if (!s.predmety.has(kod)) s.predmety.set(kod, { ...p, url: `${B}predmet${pid}.html` });
        n++;
        const z = zloz(pl.riadky.map((y) => y.r)), meno = plany.length > 1 && pl.nazov !== pl.program ? `${pl.program}: ${pl.nazov}` : pl.program;
        s.pridaj({ id: s.idProgramu(f.replace(/\.html$/, ""), meno, st, id.slice(-6)), fakulta, program: meno, stupen: st, forma: /kombin/i.test(pl.typStudia) ? "kombinovaná" : "prezenční", roky: Math.max(st === 1 ? 3 : st === 2 ? 2 : 5, ...z.map((y) => y[2])), akademickyRok: AR, plan: `${B}stplan${id}.html`, predmety: z });
      }
      for (const m of new Map([...pt.matchAll(/href="(pruchod\d+\.html)">([\s\S]*?)<\/a>/g)].map((x) => [x[1]!, x[2]!]))) {
        if (n >= len) return;
        const t = await text(B + m[0]); if (!t) continue;
        const hl = bezZnaciek(t.slice(0, t.indexOf('<table class="stplan">'))), studium = hl.match(/Typ studia: (\S+) (\S+)/), stupen = /^Bakal/.test(studium?.[1] ?? "") ? 1 : /^Navaz/.test(studium?.[1] ?? "") ? 2 : /^Magist/.test(studium?.[1] ?? "") ? 12 : typPr;
        const program = bezZnaciek(t.match(/Studijní program:\s*<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? menoPr), plan = bezZnaciek(t.match(/href="stplan\d+\.html"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? m[1]).replace(/,? (?:od )?20\d\d(?:\/\d+)?$/, ""), riadky: VsZberRiadok[] = [];
        for (const cast of t.split(/(?=<p><b>\d+\. semestr<\/b>)/).slice(1)) {
          const sem = Number(cast.match(/<b>(\d+)\./)![1]);
          for (const tr of riadkyTab(cast)) {
            const b = bunky(tr), u = tr.match(/href="(predmet\d+\.html)"/)?.[1];
            if (!u || b.length < 7) continue;
            const kod = b[0]!.t;
            if (!s.predmety.has(kod)) {
              const ucia: VsOsoba[] = [...b[1]!.h.matchAll(/usermap[^>]*>([^<]+)<\/a>(\s*<sup class="garant)?/g)].map((x) => ({ meno: bezZnaciek(x[1]!), uloha: x[2] ? "garant" : "vyučujúci" }));
              s.predmety.set(kod, { nazov: bezZnaciek(b[1]!.h.match(/<a href="predmet[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? b[1]!.t), kredity: kredity(b[3]!.t), ukoncenie: ZPUSOB[b[2]!.t] ?? b[2]!.t, hodiny: hodinyKos(b[4]!.t), url: B + u, ucia });
            }
            riadky.push([kod, /povinně vol|^PV/i.test(b[6]!.t) ? "B" : /^povinn|^P$|^PO/i.test(b[6]!.t) ? "A" : "C", Math.ceil(sem / 2), sem % 2 ? "Z" : "L"]);
          }
        }
        if (riadky.length < 5) continue;
        n++;
        const z = zloz(riadky), meno = plan && !plan.toLowerCase().includes(program.toLowerCase()) ? `${program}: ${plan}` : plan || program;
        s.pridaj({ id: s.idProgramu(f.replace(/\.html$/, ""), meno, stupen, m[0].replace(/\D/g, "").slice(-6)), fakulta, program: meno, stupen, forma: studium?.[2] ?? "prezenční", roky: Math.max(1, ...z.map((x) => x[2])), akademickyRok: AR, plan: B + m[0], predmety: z });
      }
    }
  }
}

async function muni(s: Skola) {
  const W = "https://www.muni.cz", odkazy = new Map<string, number>();
  for (const [uvod, st] of [["/bakalarske-a-magisterske-studijni-programy", 1], ["/uchazeci/navazujici-magisterske-studium/studijni-programy", 2]] as const) {
    const t = (await text(W + uvod)) ?? "";
    for (const k of new Set([...t.matchAll(new RegExp(`href="(${uvod}/[a-z][^"?#]*)"`, "g"))].map((m) => m[1]!)))
      for (const m of ((await text(W + k)) ?? "").matchAll(/href="([^"?#]*\/(\d{4,}-[^"/?#]+))"/g)) if (!m[1]!.startsWith("/en/")) odkazy.set(m[1]!, st);
  }
  console.log(`muni: ${odkazy.size} programov`);
  let n = 0;
  for (const [cesta, st] of odkazy) {
    if (n >= len) break;
    const t = await text(W + cesta); if (!t) continue;
    const hl = bezZnaciek(t.match(/<h1[\s\S]*?<\/h1>/)?.[0] ?? ""), fakulta = bezZnaciek(t.match(/Zajišťuje<\/th>\s*<td[^>]*>([^<]*)/)?.[1] ?? ""), komb = /Kombinované studium/.test(t) && !/Prezenční studium/.test(t);
    // Plán je priamo na stránke, alebo sa načíta po kliknutí: courses_1 je jednoodborové štúdium (forma a jazyk), courses_2 jeho špecializácia.
    // Stovky dvojodborových kombinácií (courses_8, courses_32) sa neberú, sú to dvojice programov.
    const plany = [{ url: W + cesta, x: t as string | null, meno: hl, forma: komb ? "kombinovaná" : "prezenční", jazyk: "", kod: "" }];
    for (const m of t.matchAll(/href="\?plan=(courses_[12]_[\d_]+)"[\s\S]*?title__name"[^>]*>\s*([^<]+?)\s*</g)) {
      const nadpis = bezZnaciek(m[2]!), url = `${W}${cesta}?plan=${m[1]}`;
      plany.push({ url, x: await text(url), meno: m[1]!.startsWith("courses_2") ? `${hl}: ${nadpis}` : hl, forma: /^Kombinované/.test(nadpis) || komb ? "kombinovaná" : "prezenční", jazyk: /angličtině/.test(nadpis) ? "anglický" : "", kod: m[1]!.replace(/\D+/g, "-") });
    }
    for (const p of plany) {
      const riadky: VsZberRiadok[] = [];
      for (const cast of (p.x?.match(/id="predmety"[\s\S]*?(?=<footer|$)/)?.[0] ?? "").split(/<h[35][^>]*>/).slice(1)) {
        const sem = Number(cast.match(/^\s*(\d+)\. semestr/)?.[1] ?? 0);
        if (!sem) continue;
        for (const m of cast.matchAll(/href="https?:\/\/is\.muni\.cz\/predmet\/(\d+)\/([^"?]+)[^"]*"[^>]*>\s*<span title="([^"]*)">([\s\S]*?)<\/span>/g)) {
          const kod = decodeURIComponent(m[2]!);
          if (!s.predmety.has(kod)) s.predmety.set(kod, { nazov: bezZnaciek(m[4]!), skratka: kod, kredity: null, hodiny: null, url: `https://is.muni.cz/predmet/${m[1]}/${m[2]}` });
          riadky.push([kod, typ(html(m[3]!)), Math.ceil(sem / 2), sem % 2 ? "Z" : "L"]);
        }
      }
      if (riadky.length < 5) continue;
      const z = zloz(riadky), roky = Math.max(1, ...z.map((x) => x[2])), stupen = st === 1 && roky >= 4 ? 12 : st;
      s.pridaj({ id: s.idProgramu(skratkaFakulty(fakulta), p.meno, stupen, cesta.match(/(\d{4,})-/)![1]! + p.kod), fakulta, program: p.meno, stupen, forma: p.forma, roky, akademickyRok: AR, ...(p.jazyk ? { jazyk: p.jazyk } : {}), plan: p.url, predmety: z });
    }
    n++;
  }
}

async function tuke(s: Skola) {
  const U = "https://maisportal.tuke.sk/portal/studijneProgramy.mais";
  const uvod = (await text(U)) ?? "", ks = [...(uvod.match(/id="zvolenyARKS"[\s\S]*?<\/select>/)?.[0] ?? "").matchAll(/value="(\d+)"[^>]*>(\d{4}\/\d{4})/g)].find((m) => m[2] === AR)?.[1];
  const post = async (akcia: string, f: string, forma: string, st: string, p = "") => (await text(U, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ akcia, zvolenaFakultaId: f, zvolenyARKSId: ks ?? "", zvolenaFormaStudia: forma, zvolenyStupenStudia: st, zvolenyStudijnyProgramStudiaId: p }).toString() })) ?? "";
  let n = 0;
  for (const f of (uvod.match(/id="zvolenaFakultaId"[\s\S]*?<\/select>/)?.[0] ?? "").matchAll(/value="(\d+)"[^>]*>([^<]+)\(([^)]+)\)/g))
    for (const forma of ["DENNA", "EXTERNA"]) for (const [st, stupen] of [["PRVY", 1], ["PRVY_PROFES_ORIENTOVANY", 1], ["PRVY_A_DRUHY", 12], ["DRUHY", 2]] as const) {
      const zo = await post("zmen_fakultu", f[1]!, forma, st);
      for (const p of (zo.match(/name="zvolenyStudijnyProgramStudiaId">[\s\S]*?<\/select>/)?.[0] ?? "").matchAll(/value="(\d+)"[^>]*>([^<]+)/g)) {
        if (n >= len) return;
        const t = await post("zobraz_studijny_program", f[1]!, forma, st, p[1]!), riadky: VsZberRiadok[] = [];
        for (const tr of riadkyTab(t)) {
          const b = bunky(tr), r = b[0]?.t.match(/^(\d)\. rok (ZS|LS)/);
          if (!r || b.length < 8) continue;
          const m = b[2]!.t.match(/^(.*?)\s*\(([^()]*(?:\([^()]*\))?[^()]*)\)$/), kod = b[1]!.t, h: NonNullable<VsPredmet["hodiny"]> = { P: 0, C: 0, L: 0 };
          let ok = /za týždeň/.test(b[7]!.t);
          for (const x of b[7]!.t.replace("za týždeň", "").trim().split(/\s+/)) { const y = x.match(/^(P|S|C|V|CL|L|K)-(\d+(?:[.,]\d+)?)$/); if (!y) { ok = false; break; } const k = ({ CL: "L", V: "C" } as Record<string, string>)[y[1]!] ?? y[1]!; h[k as "P"] = (h[k as "P"] ?? 0) + Number(y[2]!.replace(",", ".")); }
          if (!s.predmety.has(kod)) s.predmety.set(kod, { nazov: m?.[1] || b[2]!.t, skratka: m?.[2] ?? null, kredity: kredity(b[4]!.t), ukoncenie: b[3]!.t.replace(/\s*\([^)]*\)$/, "").toLowerCase(), hodiny: ok ? h : null });
          riadky.push([kod, typ(b[5]!.title), Number(r[1]), r[2] === "LS" ? "L" : "Z"]);
        }
        if (riadky.length < 5) continue;
        n++;
        const nazov = html(p[2]!).trim(), skr = nazov.match(/\(([^)]*)\)$/)?.[1] ?? p[1]!, z = zloz(riadky), jazyk = skr.match(/_(en|sk)$/)?.[1];
        const program = nazov.replace(/\s*\([^)]*\)$/, "");
        s.pridaj({ id: s.idProgramu(f[3]!, program, stupen, skr), fakulta: html(f[2]!).trim(), program, stupen, forma: forma === "DENNA" ? "denná" : "externá", roky: Number(bezZnaciek(t).match(/Dĺžka štúdia (\d(?:\.\d)?)/)?.[1] ?? 3), akademickyRok: AR, ...(jazyk ? { jazyk: jazyk === "en" ? "anglický" : "slovenský" } : {}), plan: U, predmety: z });
      }
    }
}

async function vsb(s: Skola) {
  const W = "https://www.vsb.cz/cs/uchazec/studijni-programy/", E = "https://edison.sso.vsb.cz/cz.vsb.edison.edu.study.prepare.web/StudyPlan.faces?studyPlanId=";
  type P = { title: string; link: string; branches?: { title: string; link: string }[] };
  const uuid = ((await text(W)) ?? "").match(/pbsItems\.json\?uuid=[\w-]+/)?.[0];
  const j = JSON.parse((await text(`https://www.vsb.cz/shared/${uuid}`)) ?? "{}") as Record<string, P[]>;
  const zoz = Object.entries(j).flatMap(([k, z]) => (/doctor/i.test(k) || !Array.isArray(z) ? [] : z.flatMap((p) => (p.branches?.length ? p.branches.map((b) => ({ nazov: b.title === p.title ? p.title : `${p.title}: ${b.title}`, link: b.link })) : [{ nazov: p.title, link: p.link }]))));
  console.log(`vsb: ${zoz.length} programov`);
  let n = 0;
  for (const p of zoz) {
    const t = (await text(W + p.link.replace(/&amp;/g, "&"))) ?? "";
    for (const plan of new Set([...t.matchAll(/StudyPlan\.faces\?studyPlanId=(\d+)/g)].map((m) => m[1]!))) {
      if (n >= len) return;
      const x = await text(`${E}${plan}&locale=cs`); if (!x) continue;
      const hl = bezZnaciek(x.slice(0, x.indexOf("Setřídit") > 0 ? x.indexOf("Setřídit") : x.indexOf("<h3"))), fakulta = hl.match(/Fakulta ((?:Fakulta |Hornicko|Ekonomická).*?)(?= Specializace)/)?.[1] ?? "", forma = hl.match(/Forma studia (\S+)/)?.[1] ?? "prezenční", tt = hl.match(/Typ studia (\S+)/)?.[1] ?? "", ar = hl.match(/Akademický rok (\d{4}\/\d{4})/)?.[1] ?? AR;
      const stupen = /^bakal/.test(tt) ? 1 : /^navaz/.test(tt) ? 2 : /^magist/.test(tt) ? 12 : 0, riadky: VsZberRiadok[] = [];
      if (!stupen) continue;
      for (const cast of x.split(/<h3\b/).slice(1)) {
        const sem = Number(bezZnaciek(cast.slice(cast.indexOf(">") + 1, cast.indexOf("</h3>"))).match(/^(\d+)\. Semestr/i)?.[1] ?? 0);
        let ty: Typ = "C";
        for (const tr of riadkyTab(cast)) {
          const pov = bezZnaciek(tr).match(/^Typ povinnosti: (.+)/)?.[1];
          if (pov) { ty = typ(pov); continue; }
          let b = bunky(tr);
          if (b.length < 10 || !/SubjectVersion/.test(tr)) continue;
          // Niektoré plány majú pred kódom stĺpec navyše (skupina rovnocenných predmetov).
          const kde = b.findIndex((x) => /^[\w-]+\/\d+$/.test(x.t));
          if (kde > 2) b = [b[0]!, b[1]!, ...b.slice(kde)];
          const kod = b[2]!.t, r = b[7]!.t.match(/^(\d+)\+(\d+)$/), leto = sem ? sem % 2 === 0 : !/<img/.test(b[0]!.h);
          if (!s.predmety.has(kod)) s.predmety.set(kod, { nazov: b[4]!.t, skratka: b[3]!.t, kredity: kredity(b[8]!.t), ukoncenie: b[6]!.title.toLowerCase(), hodiny: r && forma === "prezenční" ? { P: Number(r[1]), C: Number(r[2]), L: 0 } : null, url: `https://edison.sso.vsb.cz/cz.vsb.edison.edu.study.prepare.web/SubjectVersion.faces?version=${kod}&locale=cs` });
          riadky.push([kod, ty, Number(b[5]!.t.match(/\d/)?.[0] ?? (sem ? Math.ceil(sem / 2) : 0)), leto ? "L" : "Z"]);
        }
      }
      if (riadky.length < 5) continue;
      n++;
      const z = zloz(riadky);
      s.pridaj({ id: s.idProgramu(skratkaFakulty(fakulta), p.nazov, stupen, `${forma[0]}${plan}`), fakulta, program: p.nazov, stupen, forma, roky: Math.max(1, ...z.map((y) => y[2])), akademickyRok: ar, plan: `${E}${plan}&locale=cs`, predmety: z });
    }
  }
}

const SKOLY: Record<string, [(s: Skola) => Promise<void>, string, string, string]> = {
  muni: [muni, "Masarykova univerzita", "MUNI", "https://www.muni.cz/bakalarske-a-magisterske-studijni-programy"],
  cvut: [cvut, "České vysoké učení technické v Praze", "ČVUT", "https://bilakniha.cvut.cz/cs/"],
  vut: [vut, "Vysoké učení technické v Brně", "VUT", "https://www.vut.cz/studenti/programy"],
  tuke: [tuke, "Technická univerzita v Košiciach", "TUKE", "https://maisportal.tuke.sk/portal/studijneProgramy.mais"],
  vsb: [vsb, "Vysoká škola báňská – Technická univerzita Ostrava", "VŠB-TUO", "https://www.vsb.cz/cs/uchazec/studijni-programy/"],
};
if (import.meta.main) {
  const kluc = process.argv[2] ?? "", s = SKOLY[kluc];
  if (!s) throw new Error(`škola: ${Object.keys(SKOLY).join(", ")}`);
  zacni(kluc);
  const skola = new Skola(slugSkoly(s[1]), s[1], s[2], s[3]);
  await s[0](skola);
  await skola.uloz();
}
