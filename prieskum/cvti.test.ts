import { expect, test } from "bun:test";
import * as XLSX from "xlsx";
import { jeZoznam, najdiOdkaz, REGISTRE } from "./cvti";

const B = "https://skoly-obce.cvtisr.sk/wp-content/uploads/2026/12";
// Odkazy zo stránky CVTI z 22. 12. 2026 (iné zoznamy majú podobné mená, tie sa nesmú pomýliť).
const DNES = [["Základné školy", "zoznam_zakladne-skoly"], ["Špeciálne základné školy", "zoznam_specialne_ZS"], ["Gymnáziá", "zoznam_gymnazia_SSS"],
  ["Konzervatóriá", "zoznam_konzervatoria"], ["Stredné odborné školy", "zoznam_SOS"], ["Špeciálne stredné školy", "zoznam_specialne_SS"]]
  .map(([t, f]) => `<li><a href="${B}/${f}.xls">${t}</a></li>`).join("");

test("nájde všetky zoznamy na dnešnej stránke CVTI", () => {
  const vsetky = { ...REGISTRE["SŠ"], ...REGISTRE["ZŠ"] };
  expect(Object.values(vsetky).map((z) => najdiOdkaz(DNES, z)?.split("/").at(-1))).toEqual(
    ["zoznam_gymnazia_SSS.xls", "zoznam_konzervatoria.xls", "zoznam_SOS.xls", "zoznam_specialne_SS.xls", "zoznam_zakladne-skoly.xls"]);
});

test("staré mená súborov a premenovaný súbor podľa textu odkazu", () => {
  const z = REGISTRE["SŠ"].SOS_Z!;
  expect(najdiOdkaz('<a class="x" href="/docs/SOS_Z.xls">SOŠ</a>', z)).toBe("/docs/SOS_Z.xls");
  expect(najdiOdkaz(`<a href="${B}/sos-2027.xlsx"><span>Stredné odborné školy</span></a>`, z)).toBe(`${B}/sos-2027.xlsx`);
  expect(najdiOdkaz(`<a href="${B}/zoznam_specialne_SS.xls">Špeciálne stredné školy</a>`, z)).toBeNull();
});

test("súbor musí mať nadpis a stĺpce toho zoznamu", () => {
  const xls = (nadpis: string, stlpce: string[]) => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[nadpis], stlpce]), "a");
    return XLSX.write(wb, { type: "array", bookType: "xls" }) as ArrayBuffer;
  };
  const stlpce = ["rok", "kodsko", "eduid", "kraj", "okres", "nazov", "miesto", "adrwww", "ziaci"];
  const z = REGISTRE["SŠ"].SOS_Z!;
  expect(jeZoznam(xls("Počty žiakov na stredných odborných školách k 15. 9. 2026", stlpce), z)).toBe(true);
  expect(jeZoznam(xls("Počty žiakov na špeciálnych stredných školách k 15. 9. 2026", stlpce), z)).toBe(false);
  expect(jeZoznam(xls("Počty žiakov na stredných odborných školách k 15. 9. 2026", ["a"]), z)).toBe(false);
  expect(jeZoznam(new TextEncoder().encode("<html>údržba</html>").buffer as ArrayBuffer, z)).toBe(false);
});
