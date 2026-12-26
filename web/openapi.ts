// Popis API (OpenAPI 3.1), zapisuje ho web/build.ts do /openapi.json. operationId a tvary odpovedí potrebujú nástroje, ktoré
// z popisu robia volania (akcie GPT, generátory klientov); popisy sú aj po anglicky, lebo podľa nich vyberá agent.
import { ADRESA } from "./stranky";

const text = { type: "string" }, cislo = { type: "integer" }, volitelne = (t: string) => ({ type: [t, "null"] });
const objekt = (properties: Record<string, unknown>, description?: string) => ({ type: "object", ...(description ? { description } : {}), properties });
const pole = (items: unknown) => ({ type: "array", items });
const odkaz = { type: "string", format: "uri", description: "Stránka pre človeka, uveďte ju ako zdroj (cite this URL)" };
const skola = { id: { type: "string", description: "EDUID, použite ho v ďalších volaniach" }, nazov: text, ulica: text, miesto: text };
const hodina = objekt({ n: { type: "string", description: "Číslo hodiny" }, od: { type: "string", examples: ["07:50"] }, do: { type: "string", examples: ["08:35"] }, pouzita: { type: "boolean", description: "false = rozvrh ju nepoužíva" } });

const id = { name: "id", in: "path", required: true, description: "id školy z hľadania (EDUID) alebo subdoména EduPage, napr. gvoza", schema: { type: "string", pattern: "^[a-z0-9-]{1,100}$" }, example: "gvoza" };
const chyba = { description: "Chyba", content: { "application/json": { schema: objekt({ chyba: text }) } } };
const ok = (description: string, properties: Record<string, unknown> = {}) => ({ description, content: { "application/json": { schema: objekt(properties) } } });
const limit = { ...chyba, description: "Príliš veľa požiadaviek z jednej IP adresy, skúste znova o 10 sekúnd" };
const get = (operationId: string, summary: string, parameters: unknown[], uspech: unknown, zle: 400 | 404) => ({ get: { operationId, summary, parameters, responses: { 200: uspech, [zle]: chyba, 429: limit } } });
const dopyt = (name: string, description: string, schema: unknown = { type: "string", maxLength: 100 }, example?: string) => ({ name, in: "query", description, schema, ...(example ? { example } : {}) });

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "Rozvrhy škôl SR (Slovak school bell times and timetables)", version: "1.1.0",
    description: "Zvonenie, rozvrhy tried, stupnice známok a voľno základných a stredných škôl na Slovensku, programy a predmety vysokých škôl SR a ČR. Bell times, class timetables, grading scales and days off of Slovak schools; university programmes and courses. "
      + "Postup: findSchools vráti id školy, ostatné volania ho použijú. null znamená, že údaj nepoznáme. Bez kľúča, CORS otvorený. Celé dáta naraz: /data/skoly.json, /data/skoly.csv, /data/skoly/{eduid}.json. Voľne na použitie s uvedením zdroja.",
  },
  servers: [{ url: ADRESA }],
  paths: {
    "/api/v1/schools": get("findSchools", "Nájde školy podľa názvu, ulice, obce alebo skratky (find a school by name, street or town)", [
      dopyt("q", "Názov alebo ulica a obec", undefined, "gymnázium okružná Žilina"),
      dopyt("mesto", "Obec; Bratislava a Košice zahŕňajú všetky mestské časti"), dopyt("kraj", "Kraj, napr. Žilinský"),
      dopyt("stupen", "SŠ stredná, ZŠ základná škola", { type: "string", enum: ["SŠ", "ZŠ"] }),
      dopyt("stav", "verejny_rozvrh: poznáme aj rozvrhy tried; nenajdene: nepoznáme ani zvonenie", { type: "string", enum: ["verejny_rozvrh", "len_zvonenie", "nenajdene"] }),
      dopyt("limit", "Najviac škôl v odpovedi", { type: "integer", minimum: 1, maximum: 500, default: 50 }),
    ], ok("Nájdené školy", { pocet: cislo, vytvorene: text, poznamka: { type: "string", description: "Keď sa nenašla presná zhoda" },
      skoly: pole(objekt({ ...skola, okres: text, kraj: text, stupen: text, stav: text, edupage: volitelne("string"), zaciatok: volitelne("string"), koniec: volitelne("string"), pocetHodin: volitelne("integer"), stranka: odkaz })) }), 400),
    "/api/v1/schools/{id}": get("getSchool", "Celý záznam školy vrátane rozvrhov všetkých tried; veľký, na jednu vec radšej volania nižšie (full record, large)", [id], ok("Škola", { ...skola, stranka: odkaz }), 404),
    "/api/v1/schools/{id}/zvonenie": get("getBellTimes", "Zvonenie a voľno školy (bell times and days off)", [id], ok("Zvonenie, jeho zdroj a voľno", { ...skola,
      zvonenie: { type: ["array", "null"], items: hodina }, obed: { type: ["object", "null"], properties: { od: text, do: text } },
      volno: { type: ["array", "null"], description: "Riaditeľské voľno a prázdniny zapísané školou, vrátane oboch krajných dní; null = škola ich neukazuje", items: objekt({ od: { type: "string", format: "date" }, do: { type: "string", format: "date" }, nazov: text }) },
      skontrolovane: text, stranka: odkaz }), 404),
    "/api/v1/schools/{id}/znamkovanie": get("getGradingScale", "Stupnica známok školy (grading scale, percent per mark, 1 best to 5 worst)", [id], ok("Stupnica zo zverejneného poriadku školy, inak odhad", { ...skola,
      znamkovanie: { type: ["object", "null"], description: "Údaj školy; null = nenašli sme ho", properties: { aktualne: { type: "boolean", description: "false = starší poriadok, nevieme, či ešte platí" }, skolskyRok: text, precitane: { type: "boolean", description: "Na čo je každá stupnica, sme zistili prečítaním dokumentu; bez poľa to určil program a môže sa mýliť" }, url: text,
        stupnice: pole(objekt({ jednotka: { type: "string", enum: ["%", "body"] }, max: { type: "number" },
          pre: { ...pole(text), description: "Predmety, pri ktorých dokument stupnicu uvádza. Bez pre, cast a vsetky dokument nehovorí, na čo je: nepíšte, že platí pre celú školu (subjects it applies to; if pre, cast and vsetky are all missing, the document does not say)" },
          cast: { type: "string", description: "Len pre túto časť školy, napr. 2. stupeň, 3. – 4. ročník, žiaci so znevýhodnením (only for this part of the school)" },
          ajInde: { type: "boolean", description: "Pole pre nemusí byť úplné: dokument má tú istú stupnicu aj bez určenia predmetu" }, vsetky: { type: "boolean", description: "Dokument ju uvádza všeobecne pre všetky predmety; s poľom cast len v tej časti školy (applies to all subjects, within cast if present)" }, riadky: pole(objekt({ znamka: cislo, od: { type: "number" }, do: { type: "number" } })) })) } },
      odhad: { type: ["object", "null"], description: "NIE JE údaj školy, len najčastejšia stupnica medzi školami rovnakého stupňa (an estimate, not the school's data)", properties: { upozornenie: text, percentaOd: { type: "object", additionalProperties: { type: "number" } } } }, stranka: odkaz }), 404),
    "/api/v1/schools/{id}/triedy": get("listClasses", "Triedy školy s verejným rozvrhom (list of classes)", [id], ok("Názvy tried", { id: text, nazov: text, stav: text, triedy: pole(text) }), 404),
    "/api/v1/schools/{id}/triedy/{trieda}/rozvrh": get("getClassTimetable", "Týždenný rozvrh triedy (weekly timetable of a class)", [id, { name: "trieda", in: "path", required: true, schema: { type: "string", maxLength: 50 }, description: "Napr. 4.A; IV.A je to isté", example: "4.A" }],
      ok("Bloky rozvrhu s časmi; viac blokov v jednej hodine sú skupiny, ktoré sa učia naraz", { skola: objekt(skola), trieda: text, platiOd: volitelne("string"),
        bloky: pole(objekt({ den: { type: "integer", description: "0 = pondelok" }, denNazov: text, hodina: text, trvanie: { type: "integer", description: "Počet hodín za sebou" }, od: volitelne("string"), do: volitelne("string"), predmet: text, skratka: text, ucebna: volitelne("string"), skupina: volitelne("string"), tyzden: volitelne("string") })), stranka: odkaz }), 404),
    "/api/v1/programs": get("findUniversityProgrammes", "Študijné programy vysokých škôl SR a ČR, ktorých predmety poznáme (find a university programme)", [
      dopyt("q", "Názov programu, škola, skratka školy či fakulty, stupeň", undefined, "informatika FMFI UK bc"), dopyt("limit", "Najviac programov v odpovedi", { type: "integer", minimum: 1, maximum: 500, default: 100 }),
    ], ok("Nájdené programy", { pocet: cislo, presne: { type: "boolean", description: "false = presná zhoda nie je, sú to najbližšie programy" }, poznamka: text, programy: pole(objekt({ id: text, skola: text, fakulta: text, program: text, stupen: text, forma: text, pocetPredmetov: cislo, stranka: odkaz })) }), 400),
    "/api/v1/programs/{id}": get("getProgrammeCourses", "Predmety programu: ročník, semester, kredity, kto učí, hodnotenie, zdroj (courses of a programme)", [{ name: "id", in: "path", required: true, description: "id programu z findUniversityProgrammes", schema: { type: "string", pattern: "^[a-z0-9-]{1,160}$" }, example: "uk-fmfi-informatika-bc" },
      dopyt("predmet", "Len jeden predmet podľa názvu alebo kódu; odpoveď je potom { program, predmet } (a single course)")],
      ok("Program a jeho predmety", { id: text, skola: text, fakulta: text, program: text, stupen: text, predmety: pole(objekt({ kod: text, nazov: text, typ: text, rocnik: { type: "integer", description: "0 = plán ho neurčuje" }, semester: text, kredity: volitelne("number"), ukoncenie: text, ucia: pole(objekt({ meno: text, uloha: text })) })), stranka: odkaz }), 404),
  },
};
