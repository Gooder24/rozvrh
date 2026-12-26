import { expect, test } from "bun:test";
import { csv } from "./vs-registre";
import { planSis, rozsahSis } from "./vs-sis";
import { podmienky, vahyPodielu } from "./vs-spolocne";
import { hodinyStag, menaStag } from "./vs-stag";
import { hodinyKos, hodinyVut, kedyKos, planKos } from "./vs-weby";

test("register MŠMT: nový riadok v bunke ani stredník v oblasti neposunie stĺpce", () => {
  const z = csv("DRUH;NOVÁ AKREDITACE;NÁZEV;TYP;\r\nSP;ANO;Aplikovaná fyzika;doktorský;3, 1\r\n;Fyzika;\r\nSP;ANO;Šport;bakalářský;1;Tělesná výchova a sport; kinantropologie;\r\n");
  expect(z.map((r) => r.slice(2, 5))).toEqual([["Aplikovaná fyzika", "doktorský", "3, 1"], ["Šport", "bakalářský", "1"]]);
});
test("SIS: týždenný rozsah a zakončenie", () => {
  expect(rozsahSis("2/2 Z+Zk")).toEqual({ hodiny: { P: 2, C: 2, L: 0 }, ukoncenie: "zápočet a skúška" });
  expect(rozsahSis("---, 12/0 Zk")).toEqual({ hodiny: null, ukoncenie: "skúška" });
  expect(rozsahSis("28/14 [HS] KZ")).toEqual({ hodiny: null, ukoncenie: "klasifikovaný zápočet" });
});
test("SIS: typ predmetu určuje nadpis skupiny", () => {
  const p = (kod: string, r: string, s: string) => `<tr class="row1"><td></td><td><a href="../predmety/redir.php?redir=predmet&amp;kod=${kod}">${kod}</a></td><td>Názov ${kod}</td><td>${r}</td><td>${s}</td><td>2/0 Zk</td><td></td><td>5</td></tr>`;
  const t = `<tr><td></td><td>Kód</td><td>Název</td><td>Doporučený ročník</td><td>Semestr</td><td>Rozsah, examinace</td><td>Rozsah za akademický rok</td><td>Body/E-Kredity</td></tr><tr><td>povinný předmět</td></tr>${p("A1", "1.", "zimní")}<tr><td>povinně volitelný předmět</td></tr>${p("B1", "2.–3.", "letní")}<tr><td>nepovinný předmět</td></tr>${p("C1", "", "oba")}`;
  expect(planSis(t).map((x) => [x.kod, x.typ, x.rocnik, x.semester, x.kredity])).toEqual([["A1", "A", 1, "Z", 5], ["B1", "B", 2, "L", 5], ["C1", "C", 0, "Z", 5]]);
});
test("STAG: iná jednotka ako hodín za týždeň sa neprepočítava, mená zostanú celé", () => {
  const h = { jednotekPrednasek: 2, jednotkaPrednasky: "HOD/TYD", jednotekCviceni: 1, jednotkaCviceni: "HOD/TYD", jednotekSeminare: 0, jednotkaSeminare: null };
  expect(hodinyStag(h)).toEqual({ P: 2, C: 1, L: 0 });
  expect(hodinyStag({ ...h, jednotkaPrednasky: "HOD/SEM" })).toBeNull();
  expect(menaStag("'Ing. Petr Nečesal, Ph.D.', 'RNDr. Jonáš Volek, Ph.D.'")).toEqual(["Ing. Petr Nečesal, Ph.D.", "RNDr. Jonáš Volek, Ph.D."]);
});
test("VUT a ČVUT: hodiny", () => {
  expect(hodinyVut("Přednáška - 26 hod. / Laboratorní cvičení - 13 hod.")).toEqual({ P: 2, C: 0, L: 1 });
  expect(hodinyKos("3P+1.4C+0.6L")).toEqual({ P: 3, C: 1.4, L: 0.6 });
  expect(hodinyKos("7dní")).toBeNull();
});
test("ČVUT: ročník a semester z čísla semestra alebo z názvu skupiny", () => {
  expect(kedyKos("4", "")).toEqual([2, "L"]);
  expect(kedyKos("Z", "5. B SI")).toEqual([3, "Z"]);
  expect(kedyKos("L", "BS P_RT 2. ročník")).toEqual([2, "L"]);
  expect(kedyKos("*", "Volitelné")).toEqual([0, "Z"]);
});
test("ČVUT: plán z XML spojí skupiny s predmetmi a vyučujúcimi", () => {
  const x = planKos(`<stplan-export><nazev>Plán</nazev><program>Strojní inženýrství</program><typstudia>Bakalářské prezenční</typstudia><bloky><blok><nazev>Povinné</nazev><role>P</role><skupiny><skupina><kod>1</kod><nazev>1. B SI</nazev><predmety><predmet_id>7</predmet_id></predmety></skupina></skupiny></blok></bloky><predmety><predmet><predmet_id>7</predmet_id><kod>2021028</kod><nazev>Fyzika I.</nazev><kredity>5</kredity><rozsah>3P+2C+1L</rozsah><zpuszak>Z,ZK</zpuszak><garant><ucitel_id>9</ucitel_id></garant><zlsem></zlsem></predmet></predmety><ucitele><ucitel><ucitel_id>9</ucitel_id><titul_pred>Ing.</titul_pred><jmeno>A</jmeno><prijmeni>B</prijmeni><titul_za>CSc.</titul_za><email>a@b.cz</email></ucitel></ucitele></stplan-export>`);
  expect(x.riadky.map((r) => r.r)).toEqual([["2021028", "A", 1, "Z"]]);
  expect(x.riadky[0]!.p).toMatchObject({ nazov: "Fyzika I.", kredity: 5, ukoncenie: "zápočet a skúška", ucia: [{ meno: "Ing. A B, CSc.", uloha: "garant" }] });
});
test("podmienky bez e-mailov, váhy len keď dajú 100 %", () => {
  expect(podmienky("Test 50 %.<br>\nPíšte na jan@skola.sk")).not.toContain("@");
  expect(vahyPodielu("40/60")).toEqual([{ co: "priebežné hodnotenie", percent: 40 }, { co: "záverečné hodnotenie", percent: 60 }]);
  expect(vahyPodielu("40/50")).toBeUndefined();
});
test("SIS: riadky bez bunky s ikonou sa čítajú správne a podnadpis skupiny nemení typ", () => {
  const riadok = (kod: string, nazov: string) => `<tr class="row1"><td><a href="redir.php?redir=predmet&amp;kod=${kod}">${kod}</a></td><td><a href="redir.php?redir=predmet&amp;kod=${kod}">${nazov}</a></td><td>1.</td><td>zimní</td><td>2/0&nbsp;Zk</td><td>&nbsp;</td><td>4</td></tr>`;
  const t = `<table><tr class="head1"><td></td><td>Kód</td><td>Název</td><td>Doporučený ročník</td><td>Semestr</td><td>Rozsah, examinace</td><td>Rozsah za akademický rok</td><td>Kredity/Body</td></tr>
    <tr><td colspan="13"><b>Povinný předmět</b></td></tr><tr><td></td><td colspan="13"><b>Společný základ, 1</b></td></tr>${riadok("ANR1", "Dějiny")}</table>`;
  expect(planSis(t)).toEqual([{ kod: "ANR1", nazov: "Dějiny", typ: "A", rocnik: 1, semester: "Z", rozsah: "2/0 Zk", kredity: 4 }]);
});
