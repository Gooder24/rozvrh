import { expect, test } from "bun:test";
import { bezMenu, pouzitieDokumentu, rokDokumentu, rokNazvu, slovneZTextu, stupniceZTextu } from "./stupnica";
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

test("rok dokumentu", () => {
  expect(rokDokumentu("Klasifikačný poriadok, školský rok 2026/2027", 2026)).toEqual({ rok: 2026, od: null });
  expect(rokDokumentu("Poriadok nadobúda účinnosť dňa 1. septembra 2023. Podľa zákona 245/2008.", 2026)).toEqual({ rok: 2023, od: "2023-09-01" });
  expect(rokDokumentu("Platnosť od: 1.2.2025", 2026)).toEqual({ rok: 2024, od: "2025-02-01" });
  expect(rokDokumentu("Metodický pokyn č. 21/2011", 2026)).toBeNull();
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
  expect(pouzitieDokumentu("Kritériá hodnotenia ANJ")).toEqual(["cudzie jazyky"]);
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
  expect(rokDokumentu("Platný od 1. 9. 2026. Platnosť do 30. 6. 2027.", 2026)).toEqual({ rok: 2026, od: "2026-09-01" });
  expect(slovneZTextu("Úvod. Náboženská výchova Na hodine žiakov 1. až 4. ročníka sa hodnotí slovne.")).toBeNull();
  expect(slovneZTextu("V prvom ročníku je na 1. mieste slovné hodnotenie s atribútmi pozitívnosti.")).toBeNull();
});

test("tabuľka z webovej stránky, kde má každá bunka vlastný odsek", () => {
  const r = (z: number, x: string) => `<tr>\n<td><p>${z}</p>\n</td>\n<td>\n<p>${x}</p></td></tr>`;
  const html = `<table>${r(1, "100 – 90 %")}${r(2, "89 – 75 %")}${r(3, "74 – 50 %")}${r(4, "49 – 30 %")}${r(5, "29 – 0 %")}</table>`;
  expect(hranice(textStranky(html))).toEqual(BEZNA);
});
