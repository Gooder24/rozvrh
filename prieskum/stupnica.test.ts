import { expect, test } from "bun:test";
import { bezMenu, pouzitieDokumentu, sDokumentom, rokDokumentu, rokNazvu, slovneZTextu, stupniceZTextu } from "./stupnica";
import { textStranky } from "./znamkovanie";

const hranice = (t: string) => stupniceZTextu(t).map((s) => `${s.jednotka} ${s.riadky.map((r) => `${r.od}-${r.do}`).join(" ")}${s.pre ? ` (${s.pre})` : ""}`);
const BEZNA = ["% 90-100 75-89 50-74 30-49 0-29"];

test("stupnica po riadkoch v bežných zápisoch", () => {
  expect(hranice("výborný (1)   100 % – 90 %\nchválitebný (2)  89 % - 75 %\ndobrý (3) 74 % – 50 %\ndostatočný (4) 49 % – 30 %\nnedostatočný (5) 29 % – 0 %")).toEqual(BEZNA);
  expect(hranice("Percentuálna úspešnosť:\n100 - 90 %  = 1\n89 - 75 % = 2\n74 - 50 % = 3\n49 - 30 % = 4\n29 - 0 % = 5")).toEqual(BEZNA);
  expect(hranice("od 90 % do 100 % – výborný\nod 75 % do 89 % – chválitebný\nod 50 % do 74 % – dobrý\nod 30 % do 49 % – dostatočný\nmenej ako 30 % – nedostatočný")).toEqual(["% 90-100 75-89 50-74 30-49 0-30"]);
});

test("tabuľka naležato", () => {
  expect(hranice("Známka      1        2       3       4      5\n\nPercentá  100-90   89-75   74-50   49-30   29-0")).toEqual(BEZNA);
});

test("neúplná, deravá alebo dvojznačná stupnica sa neberie", () => {
  expect(hranice("1  100-90 %\n2  89-75 %\n3  74-50 %\n4  49-30 %")).toEqual([]);
  expect(hranice("1  100-90 %\n2  85-75 %\n3  74-50 %\n4  49-30 %\n5  29-0 %")).toEqual([]); // 86–89 chýba
  expect(hranice("1  100-90 %\n2  92-75 %\n3  74-50 %\n4  49-30 %\n5  29-0 %")).toEqual([]); // prekryv
  expect(hranice("1  100-90\n2  89-75\n3  74-50\n4  49-30\n5  29-0")).toEqual([]); // nevieme, či percentá alebo body
  expect(hranice("5. 9. 2026 – 10. 9. 2026\n1. ročník 20 – 30 žiakov")).toEqual([]);
});

test("viac stupníc podľa predmetov", () => {
  const s = (a: number) => `1 ${a}-100 %\n2 75-${a - 1} %\n3 50-74 %\n4 30-49 %\n5 0-29 %\n`;
  expect(hranice(`Matematika\n${s(90)}\nSlovenský jazyk a literatúra\n${s(92)}`)).toEqual(["% 90-100 75-89 50-74 30-49 0-29 (matematika)", "% 92-100 75-91 50-74 30-49 0-29 (slovenský jazyk)"]);
});

test("bunky tabuľky pod sebou, veta, viac stĺpcov", () => {
  const S25 = ["% 90-100 75-89 50-74 25-49 0-24"];
  expect(hranice("výborný\n1\n100% -90%\nchválitebný\n2\n89% - 75%\ndobrý\n3\n74% - 50%\ndostatočný\n4\n49% - 25%\nnedostatočný\n5\n24% - 0%")).toEqual(S25);
  expect(hranice("Známka\n100% - 90%\n1 ( výborný )\n  89% - 75%\n2 ( chválitebný )\n  74% - 50%\n3 ( dobrý )\n49% - 30%\n4 ( dostatočný )\n29% - 0%\n5 ( nedostatočný )")).toEqual(BEZNA);
  expect(hranice("Práce sú hodnotené: 100% - 90% = 1, 89% - 75% = 2, 74% - 50% = 3 ,\n49% - 25% = 4, 24% - 0% = 5")).toEqual(S25);
  expect(hranice("1 – výborný,100-85%\n2 – chválitebný,84-75%\n3 – dobrý,74-55%\n4 – dostatočný,54-45%\n5 – nedostatočný.44-0%")).toEqual(["% 85-100 75-84 55-74 45-54 0-44"]);
  expect(hranice("100 – 90 %   1\n89 – 75 %   2\n74 – 50 %   3\n49 – 25 %   4\n24 a menej %   5")).toEqual(S25);
  expect(hranice("100% - 90% - výborný\n89% - 75% - chválitebný\n74% - 50% - dobrý\n49% - 30%- dostatočný\n29% - nedostatočný")).toEqual(BEZNA);
  expect(hranice("0 – 1 chyba  = 1   100  – 90 % =  1\n2 – 4 chyby  = 2   89 – 75 % =  2\n5 – 7 chyby  = 3   74 – 50 % =  3\n8 – 10 chýb  = 4   49 – 25 % =  4\n11 a viac chýb = 5   24 – 0 %  = 5")).toEqual(S25);
  expect(hranice("1 – 100% – 90%   1 – 100% – 90%\n2 – 89% – 75%   2 – 89% – 75%\n3 – 74% – 50%   3 – 74% – 50%\n4 – 49% – 25%   4 – 49% – 30%\n5 – 24% – 0%   5 – 29% – 0%").sort()).toEqual([...S25, ...BEZNA].sort());
  expect(hranice("%   100-90%   89-75%   74-50%   49-30%   29-0%   body\nbody   1   2   3   4   5   55   55-50   49-41")).toEqual(BEZNA);
});

test("bodky medzi rozsahom a známkou, veta z poriadku", () => {
  expect(hranice("100% - 90%....................1\n0 chýb – 2 chyby ........... 1\n89% - 75% ......2\n74% - 50% ......3\n49% - 25% ......4\n24% - 0%.......5")).toEqual(["% 90-100 75-89 50-74 25-49 0-24"]);
  expect(hranice("100 – 90 %  -  1\n89 –  75 %  = 2\n74  –  50 %  = 3\n49  –  30 %  = 4\n29  – a menej %  -  5")).toEqual(BEZNA);
  expect(hranice("Hodnotenie z biológie a chémie: 100% - 90% výborný,\n89% - 75% chválitebný, 74% - 50% dobrý, 49% - 30% dostatočný, 29% - 0 % nedostatočný\n2. Ústne odpovede:")).toEqual(BEZNA);
});

test("cudzie tabuľky s percentami nie sú známky", () => {
  expect(hranice("Vynikajúca úroveň 91 % – 100 %\nVeľmi dobrá úroveň 61 % – 90 %\nŠtandardná úroveň 31 % – 60 %\nUspokojivá úroveň 11 % – 30 %\nNeuspokojivá úroveň 0 % – 10 %")).toEqual([]);
  expect(hranice("100% - 90%  1\n89,9% - 75%  2\n74,9% - 50%  3\n49,9% - 25%  4\n29,9% - 0%  5")).toEqual([]); // 25 až 29,9 patrí dvom známkam
  expect(hranice("100 % - 90 % = 20 b\n89 % - 75 % = 15 b\n74 % - 50 % = 12 b\n49 % - 30 % = 10 b\n29 % - 20 % = 5 b")).toEqual([]);
  expect(hranice("1\n100% - 90%\n2\n89% - 75%\n4\n74% - 50%\n3\n49% - 25%\n5\n24% - 0%")).toEqual([]);
});

test("rok dokumentu", () => {
  expect(rokDokumentu("Klasifikačný poriadok, školský rok 2026/2027", 2026)).toEqual({ rok: 2026, od: null });
  expect(rokDokumentu("Poriadok nadobúda účinnosť dňa 1. septembra 2023. Podľa zákona 245/2008.", 2026)).toEqual({ rok: 2023, od: "2023-09-01" });
  expect(rokDokumentu("Platnosť od: 1.2.2025", 2026)).toEqual({ rok: 2024, od: "2025-02-01" });
  expect(rokDokumentu("Metodický pokyn č. 21/2011", 2026)).toBeNull();
  expect(rokDokumentu("Metodický pokyn č. 22/2011 schválený MŠ SR s platnosťou od 1.5.2011.", 2026)).toBeNull();
  expect(rokDokumentu("na školský rok 2027/2028", 2026)).toBeNull();
});

test("slovné hodnotenie len z určitej vety o ročníkoch", () => {
  expect(slovneZTextu("Úvod. Žiaci 1. až 3. ročníka sú vo všetkých predmetoch hodnotení slovne. Ďalej.")).toContain("hodnotení slovne");
  expect(slovneZTextu("Žiak 1. ročníka môže byť hodnotený slovne, ak o tom rozhodne riaditeľ školy.")).toBeNull();
});

test("pokazená diakritika z PDF: stupnica sa prečíta, veta sa necituje", () => {
  const text = "1 – vyborny       100 % – 90 %        Ziák šplná\n2 – chválitebny   89 % – 75 %\n3 – dobry         74 % – 50 %\n4 – doštátocny     49 % – 30 %\n5 – nedoštátocny   menej áko 30 %     Ziák";
  expect(stupniceZTextu(text)[0]?.riadky.map((r) => r.od)).toEqual([90, 75, 50, 30, 0]);
  expect(slovneZTextu("V 1. rocníku prebiehá hodnotenie kombináciou klášifikácie á šlovneho hodnoteniá.")).toBeNull();
});

test("slovné hodnotenie: len veta, ktorá o škole niečo hovorí", () => {
  expect(slovneZTextu("Žiaci prvého ročníka sú hodnotení slovne vo všetkých predmetoch.")).toBe("Žiaci prvého ročníka sú hodnotení slovne vo všetkých predmetoch.");
  expect(slovneZTextu("12 3. Súhrnné hodnotenie v prvom až piatom ročníku sa vykonáva formou klasifikácie, slovného hodnotenia alebo ich kombinácie.")).toBeNull();
  expect(slovneZTextu("Predmet: Etická výchova cyklus ročník ročník ročník Priebežné hodnotenie slovné slovné slovné sa.")).toBeNull();
});

test("popis predmetu len z nadpisu, nie z vety ani z tabuľky", () => {
  const st = "\n1 90-100 %\n2 75-89 %\n3 50-74 %\n4 30-49 %\n5 0-29 %\n";
  expect(hranice(`Ročník sa ukončí účasťou na praktickom vyučovaní.${st}`)).toEqual(BEZNA);
  expect(hranice(`HODNOTIACA STUPNICA DIKTÁTOV, PREVIEROK A KONTROLNÝCH PRÁC${st}`)).toEqual(BEZNA);
  expect(hranice(`Matematika a práca    MAT, INF, STEM    SEN${st}`)).toEqual(BEZNA);
  expect(pouzitieDokumentu("Kritériá hodnotenia ANJ")).toEqual(["anglický jazyk"]);
  expect(pouzitieDokumentu("Hodnotenie jednotlivých predmetov 1.stupeň")).toEqual(["1. stupeň"]);
  expect(pouzitieDokumentu("Hodnotenie sk. rok 25-26 - I. cyklus.docx")).toEqual(["1. cyklus"]);
  expect(pouzitieDokumentu("Klasifikačný poriadok 2026/2027.pdf")).toEqual([]);
});

test("rok z názvu a stránka bez menu", () => {
  expect(rokNazvu("Smernica o hodnoteni 2026 2027 (PDF; 2 MB)", 2026)?.rok).toBe(2026);
  expect(rokNazvu("Skolsky poriadok 26 27", 2026)?.rok).toBe(2026);
  expect(rokNazvu("Školský poriadok EZŠ od 01. 09. 2026", 2026)?.rok).toBe(2026);
  expect(rokNazvu("Smernica č. 3/2023 (PDF; 12 MB)", 2026)).toBeNull();
  expect(rokNazvu("Školský poriadok 2027/2028", 2026)).toBeNull();
  const html = '<nav>Erasmus 2026/2027</nav><ul><li><a href="/x">Zápis 2026/2027</a></li></ul><p>platný od 1. septembra 2025</p>';
  expect(rokDokumentu(bezMenu(html).replace(/<[^>]+>/g, " "), 2026)).toEqual({ rok: 2025, od: "2025-09-01" });
});

test("ročník z názvu, platnosť do a citáty, ktoré nedávajú zmysel", () => {
  expect(pouzitieDokumentu("Systém hodnotenia a klasifikácie v 2.-4.r., platný od 01.9.2025")).toEqual(["2. – 4. ročník"]);
  expect(pouzitieDokumentu("System hodnotenia 1. - 2. rocnik 2026 27 (PDF; 203 KB)")).toEqual(["1. – 2. ročník"]);
  expect(pouzitieDokumentu("Hodnotenie a klasifikacia 2 a 4. rocnik.pdf")).toEqual(["2. a 4. ročník"]);
  expect(pouzitieDokumentu("Hodnotenie žiakov na 1. stupni ZŠ 2025-2026")).toEqual(["1. stupeň"]);
  expect(pouzitieDokumentu("Hodnotenie-ziakov 5.rocnik.pdf")).toEqual(["5. ročník"]);
  expect(pouzitieDokumentu("Evanjelické náboženstvo 1 9 2026 (PDF; 91 KB)")).toEqual(["náboženská výchova"]);
  expect(pouzitieDokumentu("Jazyk a komunikácia (PDF; 303 KB)")).toEqual(["jazyk a komunikácia"]);
  expect(pouzitieDokumentu("Hodnotenie žiakov II. stupňa (PDF; 2 MB)")).toEqual(["2. stupeň"]);
  expect(pouzitieDokumentu("Hodnotenie žiakov v 1. cykle")).toEqual(["1. cyklus"]);
  expect(pouzitieDokumentu("System_hodnotenia_1._a_2._stupen_SPOLU-3.pdf")).toEqual([]);
  expect(rokDokumentu("Platný od 1. 9. 2026. Platnosť do 30. 6. 2027.", 2026)).toEqual({ rok: 2026, od: "2026-09-01" });
  expect(slovneZTextu("Úvod. Náboženská výchova Na hodine žiakov 1. až 4. ročníka sa hodnotí slovne.")).toBeNull();
  expect(slovneZTextu("V prvom ročníku je na 1. mieste slovné hodnotenie s atribútmi pozitívnosti.")).toBeNull();
});

test("tabuľka z webovej stránky, kde má každá bunka vlastný odsek", () => {
  const r = (z: number, x: string) => `<tr>\n<td><p>${z}</p>\n</td>\n<td>\n<p>${x}</p></td></tr>`;
  const html = `<table>${r(1, "100 – 90 %")}${r(2, "89 – 75 %")}${r(3, "74 – 50 %")}${r(4, "49 – 30 %")}${r(5, "29 – 0 %")}</table>`;
  expect(hranice(textStranky(html))).toEqual(BEZNA);
});

test("bodovanie maturitnej skúšky nie je stupnica školy, percentá za ňou áno", () => {
  const body = "Stupnica hodnotenia úspešnosti:\n1   25 – 23 bodov\n2   22 – 19 bodov\n3   18 – 12 bodov\n4   11 – 7 bodov\n5   6 – 0 bodov\n";
  expect(stupniceZTextu(body)).toHaveLength(1);
  expect(stupniceZTextu(`Maturitná komisia hodnotí praktickú časť.\n${body}`)).toEqual([]);
  expect(hranice(`Maturitná komisia hodnotí praktickú časť.\nTesty:\n1   100 – 90 %\n2   89 – 75 %\n3   74 – 50 %\n4   49 – 30 %\n5   29 – 0 %\n`)).toEqual(BEZNA);
});

test("na čo je stupnica: predmet z nadpisu kapitoly, všetky predmety len keď to dokument píše", () => {
  const st = "\n1 90-100 %\n2 75-89 %\n3 50-74 %\n4 30-49 %\n5 0-29 %\n";
  const co = (t: string) => { const s = stupniceZTextu(t + st)[0]!; return s.vsetky ? "vsetky" : s.pre ?? null; };
  const veta = "Žiaci sú hodnotení ústne aj písomne, každá práca má vopred určený počet bodov.\n";
  expect(co(`3.2 Hodnotenie v predmete fyzika\n${veta.repeat(6)}1. Písomné práce\nStupnica:`)).toEqual(["fyzika"]);
  expect(co(`Dejepis, geografia, občianska náuka\n${veta.repeat(4)}Kontrolné práce:`)).toEqual(["dejepis", "geografia", "občianska náuka"]);
  expect(co("Hodnotiace stupnice humanitných predmetov na druhom stupni:\nStupnica hodnotenia písomných prác:")).toEqual(["humanitné predmety"]);
  expect(co("Stupnica hodnotenia: SJL, SSJ, DEJ, OBN")).toEqual(["slovenský jazyk", "dejepis", "občianska náuka"]);
  expect(co("NEMECKÝ JAZYK AKO 2. CUDZÍ JAZYK")).toEqual(["nemecký jazyk"]);
  // Po predmete začala iná kapitola, je to zoznam predmetov alebo veta: predmet nepoznáme.
  expect(co(`3.2 Fyzika\n${veta}3.3 Písomné práce\n${veta}`)).toBeNull();
  expect(co(`Náboženská výchova\n${veta}B.1.5 Percentuálna klasifikačná stupnica\n${veta}`)).toBeNull();
  expect(co(`Matematika\nFyzika\nChémia\n${veta.repeat(4)}`)).toBeNull();
  expect(co(`${veta}Záujem žiaka o predmet matematika sa prejavuje aj doma.\n${veta.repeat(4)}`)).toBeNull();
  expect(co("Škola uplatňuje jednotnú stupnicu pri všetkých písomných\nprácach v každom vzdelávacom predmete:")).toBe("vsetky");
  expect(co("Stupnica pre všetky predmety s výnimkou predmetov v bilingválnej sekcii:")).toEqual(["všetky predmety okrem výnimiek"]);
  // Tá istá stupnica pri predmete aj bez neho: predmety nemusia byť úplné.
  expect(stupniceZTextu(`Matematika${st}${"Iný text o škole.\n".repeat(50)}${st}`)[0]).toMatchObject({ pre: ["matematika"], ajInde: true });
  const s = stupniceZTextu(`Pre všetky predmety:${st}`)[0]!;
  expect(sDokumentom(s, ["1. cyklus"])).toMatchObject({ pre: ["1. cyklus"], vsetky: true });
  expect(sDokumentom(s, ["matematika"]).vsetky).toBeUndefined();
});

test("známka s vysvetlením, iná pomlčka a stupnica len zo spodných hraníc", () => {
  expect(hranice("100 % – 90 % stupeň výborný (1) – veľmi dobrá úroveň\n89 % – 75 % stupeň chválitebný (2) – dobrá úroveň\n74 % – 50 % stupeň dobrý (3) – priemerná úroveň\n49 % – 30 % stupeň dostatočný (4) – málo vyhovujúca úroveň\n29 % - 0 % stupeň nedostatočný (5) – nevyhovujúca úroveň")).toEqual(BEZNA);
  expect(hranice("1 (výborný) 100% – 90%\n2 (chválitebný) 89% ‐ 75%\n3 (dobrý) 74% ‐ 50%\n4 (dostatočný) 49% ‐ 30%\n5 (nedostatočný) 29% ‐ 0%")).toEqual(BEZNA);
  const od = stupniceZTextu("od 90% - výborný\nod 70% - chválitebný\nod 45% - dobrý\nod 25% - dostatočný\nmenej ako 25% - nedostatočný");
  expect(od[0]?.riadky.map((r) => r.od)).toEqual([90, 70, 45, 25, 0]);
  expect(od[0]?.riadky[1]).toEqual({ znamka: 2, od: 70, do: 90, menejAko: true });
  expect(stupniceZTextu("1 – výborný 90 % a viac\n2 – chválitebný od 75 % do menej ako 90 %\n3 – dobrý od 50 % do menej ako 75 %\n4 – dostatočný od 35 % do menej ako 50 %\n5 – nedostatočný menej ako 35 %")[0]?.riadky.map((r) => r.od)).toEqual([90, 75, 50, 35, 0]);
  expect(hranice("100 % - 90 %  1 - výborný  veľmi dobrá úroveň\n89 % - 75 %  2 - chválitebný  dobrá úroveň\n74 % - 50 %  3 - dobrý  priemerná úroveň\n49 % - 30 %  4 - dostatočný  málo vyhovujúca úroveň\n29 % - 0 %  5 - nedostatočný  nevyhovujúca úroveň")).toEqual(BEZNA);
  expect(stupniceZTextu("od 90% - výborný\nod 70% - chválitebný\nod 45% - dobrý\nod 25% - dostatočný\nmenej ako 10% - nedostatočný")).toEqual([]);
});
