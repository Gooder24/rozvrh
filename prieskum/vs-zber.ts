// Predmety všetkých vysokých škôl naraz: každá škola je vlastný proces a vlastný server, takže na školu ide stále 1 požiadavka za sekundu.
//   bun prieskum/vs-zber.ts            raz ročne na jeseň, medzi 7:00 a 21:00 (trvá pár hodín); potom web/build.ts
//   bun prieskum/vs-zber.ts cuni ou    len vybrané školy
// Záznamy sú v data/tmp/vs-<škola>.log. Zoznam škôl a programov z registrov obnoví bun prieskum/vs-registre.ts.
import { mkdir, rm } from "node:fs/promises";

const SKOLY: Record<string, string[]> = {
  stag: ["zcu", "uhk", "ju", "ujep", "ou", "utb", "tul", "upce", "umprum", "vfu"],
  ais2: ["uk", "upjs", "umb", "ucm", "tnuad", "ujs", "uvlf"],
  weby: ["muni", "cvut", "vut", "tuke", "vsb"],
  sis: ["cuni", "vscht"],
};
const len = process.argv.slice(2);
await mkdir("data/tmp", { recursive: true });
const vysledky = await Promise.all(Object.entries(SKOLY).flatMap(([typ, z]) => z.filter((k) => !len.length || len.includes(k)).map(async (k) => {
  await rm(`data/tmp/vs-${k}.log`, { force: true }); // Bun súbor prepisuje od začiatku a neskráti ho
  const log = Bun.file(`data/tmp/vs-${k}.log`), kod = await Bun.spawn(["bun", `prieskum/vs-${typ}.ts`, k], { stdout: log, stderr: log }).exited;
  const riadok = `${new Date().toTimeString().slice(0, 5)} ${k}${kod ? ` SKONČILO CHYBOU ${kod}` : ""}: ${(await log.text()).trim().split("\n").at(-1)}`;
  console.log(riadok);
  return kod;
})));
if (vysledky.some(Boolean)) process.exit(1);
