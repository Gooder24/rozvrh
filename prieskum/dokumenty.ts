// Kópie stránok a dokumentov škôl zo zberu známkovania (data/dokumenty, mimo gitu): keď sa zlepší čítanie, dokumenty sa
// prečítajú znova bez jedinej požiadavky na školy. Skeny a staré Word súbory sa odložia celé pre prieskum/skeny.ts.
import { mkdir } from "node:fs/promises";
import { gunzipSync, gzipSync } from "node:zlib";
import { stiahni } from "./sonda";

export const DIR = "data/dokumenty";
export const SKENY = `${DIR}/skeny`;
const PLATNOST = 60 * 864e5; // kópia staršia ako dva mesiace sa stiahne znova
type Kopia = { ok: boolean; status: number; url: string; text: string; pdf: boolean; kedy: number; vznik?: string | null };
export const kluc = (url: string) => new Bun.CryptoHasher("sha1").update(url).digest("hex");
const bezSiete = () => process.env.ZNAMKOVANIE_BEZ_SIETE === "1";
const jeDoc = (d: Uint8Array) => d[0] === 0xd0 && d[1] === 0xcf && d[2] === 0x11 && d[3] === 0xe0;

/** Deň, keď súbor vznikol (PDF) alebo bol naposledy uložený (docx), z jeho vlastných údajov; inak null. */
async function vznik(d: Uint8Array): Promise<string | null> {
  const docx = d[0] === 0x50 && d[1] === 0x4b, subor = `data/tmp/${crypto.randomUUID()}`;
  await Bun.write(subor, d);
  try {
    const p = Bun.spawn(docx ? ["unzip", "-p", subor, "docProps/core.xml"] : ["pdfinfo", "-isodates", subor], { stdout: "pipe", stderr: "ignore", timeout: 15_000, killSignal: "SIGKILL" });
    const t = await new Response(p.stdout).text();
    return t.match(docx ? /<dcterms:modified[^>]*>(\d{4}-\d\d-\d\d)/ : /^CreationDate:\s*(\d{4}-\d\d-\d\d)/m)?.[1] ?? null;
  } finally { await Bun.file(subor).delete().catch(() => {}); }
}

/** Dokument z kópie, inak zo siete. Výpadok servera sa neukladá, aby sa to dalo skúsiť znova. */
export async function kopia(url: string): Promise<Kopia> {
  const subor = Bun.file(`${DIR}/${kluc(url)}.json.gz`);
  if (await subor.exists()) {
    const k = JSON.parse(new TextDecoder().decode(gunzipSync(await subor.bytes()))) as Kopia;
    if (bezSiete() || Date.now() - k.kedy < PLATNOST) return k;
  }
  if (bezSiete()) return { ok: false, status: 0, url, text: "", pdf: false, kedy: 0 };
  const r = await stiahni(url);
  // Starý Word (.doc) nie je text: odloží sa ako sken a ďalej platí za dokument bez textu.
  const doc = r.ok && jeDoc(r.data);
  const k: Kopia = { ok: r.ok, status: r.status, url: r.url, text: doc ? "" : r.text, pdf: r.pdf || doc, kedy: Date.now(), ...(r.ok && r.pdf && !doc ? { vznik: await vznik(r.data) } : {}) };
  if (r.ok || r.status === 404 || r.status === 410) {
    await mkdir(SKENY, { recursive: true });
    await Bun.write(`${DIR}/${kluc(url)}.json.gz`, gzipSync(JSON.stringify(k)));
    if (r.ok && k.pdf && k.text.trim().length <= 200) await Bun.write(`${SKENY}/${kluc(r.url)}.${doc ? "doc" : "pdf"}`, r.data);
  }
  return k;
}

/** Text skenu, ktorý už prečítal prieskum/skeny.ts; inak prázdny. */
export const prelozeny = async (url: string) => Bun.file(`${SKENY}/${kluc(url)}.txt`).text().catch(() => "");
