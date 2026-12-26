// Prečíta dokumenty škôl, ktoré nemajú text: naskenované PDF (tesseract, slovenčina) a staré Word súbory (LibreOffice).
//   bun prieskum/skeny.ts      všetky odložené z data/dokumenty/skeny, ktoré ešte nemajú .txt; potom znamkovanie.ts --z-kopie
// Bez siete. Beží naraz najviac na ôsmich jadrách a s nízkou prioritou.
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { SKENY } from "./dokumenty";

const STRAN = 40;
const spusti = async (prikaz: string[], ms = 120_000) => {
  const p = Bun.spawn(["nice", "-n", "15", ...prikaz], { stdout: "pipe", stderr: "ignore", timeout: ms, killSignal: "SIGKILL", env: { ...process.env, OMP_THREAD_LIMIT: "1" } });
  const t = await new Response(p.stdout).text();
  await p.exited;
  return t;
};

async function precitaj(f: string) {
  const dir = await mkdtemp("data/tmp/sken-");
  try {
    if (f.endsWith(".doc")) {
      await spusti(["soffice", "--headless", `-env:UserInstallation=file://${process.cwd()}/${dir}/profil`, "--convert-to", "pdf", "--outdir", dir, `${SKENY}/${f}`]);
      return await spusti(["pdftotext", "-q", "-layout", `${dir}/${f.replace(/doc$/, "pdf")}`, "-"]);
    }
    await spusti(["pdftoppm", "-r", "200", "-gray", "-png", "-l", String(STRAN), `${SKENY}/${f}`, `${dir}/s`], 240_000);
    const texty: string[] = [];
    // --psm 6: tabuľka ostane po riadkoch, percentá pri svojej známke.
    for (const s of (await readdir(dir)).filter((x) => x.endsWith(".png")).sort()) texty.push(await spusti(["tesseract", `${dir}/${s}`, "-", "-l", "slk", "--psm", "6"]));
    return texty.join("\n\f\n");
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const vsetko = await readdir(SKENY).catch(() => [] as string[]);
const hotove = new Set(vsetko.filter((f) => f.endsWith(".txt")).map((f) => f.slice(0, -4)));
const fronta = vsetko.filter((f) => /\.(pdf|doc)$/.test(f) && !hotove.has(f.replace(/\.\w+$/, "")));
console.log(`${fronta.length} dokumentov`);
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let f = fronta.shift(); f; f = fronta.shift()) {
    const text = await precitaj(f).catch(() => "");
    await Bun.write(`${SKENY}/${f.replace(/\.\w+$/, "")}.txt`, text);
    console.log(`${f} ${text.length} znakov`);
  }
}));
