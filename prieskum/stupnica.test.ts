import { expect, test } from "bun:test";
import { rokDokumentu, slovneZTextu, stupniceZTextu } from "./stupnica";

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
