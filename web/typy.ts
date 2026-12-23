// Typy údajov webu, API a MCP (bez kódu, aby ich mohol použiť aj Worker).
export type Hodina = { n: string; od: string; do: string; pouzita?: boolean };
export type Stav = "verejny_rozvrh" | "len_zvonenie" | "nenajdene";
export type Stupen = "SŠ" | "ZŠ";

/** Jedna hodina v rozvrhu triedy. den: 0 = pondelok. */
export type Blok = {
  den: number; hodina: string; trvanie: number; predmet: string; skratka: string;
  ucebna: string | null; skupina: string | null; tyzden: string | null;
};
export type Trieda = { nazov: string; bloky: Blok[] };

/** Stupnica známok z klasifikačného poriadku: riadky 1 až 5, rozsah vrátane oboch hraníc tak, ako je v dokumente. */
export type Stupnica = {
  jednotka: "%" | "body"; max: number; riadky: { znamka: number; od: number; do: number; /** „menej ako do“: horná hranica už do známky nepatrí. */ menejAko?: true }[];
  /** Predmety, pri ktorých ju dokument uvádza; bez poľa je bez určenia predmetu. */
  pre?: string[];
};
/** Ako škola známkuje, z jej zverejneného poriadku. `aktualne`: z dokumentu vyplýva, že platí v tomto školskom roku. */
export type Znamkovanie = {
  aktualne: boolean; skolskyRok: string; platiOd: string | null;
  stupnice: Stupnica[]; slovne: string | null;
  dokument: string; url: string; skontrolovane: string;
};

/** Riadok indexu: všetko, čo treba na zoznamy, hľadanie a mapu. */
export type SkolaKratko = {
  id: string; slug: string; nazov: string; stupen: Stupen; typ: string; druh: string;
  kraj: string; okres: string; miesto: string; ulica: string; mestoSlug: string; zriadovatel: string; ziaci: number;
  stav: Stav; edupage: string | null;
  /** Prvá a posledná použitá hodina (HH:MM), keď poznáme skutočné zvonenie. */
  zaciatok: string | null; koniec: string | null; pocetHodin: number | null;
};
/** Celý záznam školy (stránka školy a /api/v1/schools/{id}). */
export type Skola = SkolaKratko & {
  psc: string; web: string | null;
  zvonenie: { hodiny: Hodina[]; zdroj: string; url: string; predvolene: boolean } | null;
  rozvrh: {
    nazov: string | null; od: string | null; dni: string[]; triedy: number; ucebne: number;
    lekcie: number; karty: number; dvojhodiny: number;
  } | null;
  triedy: Trieda[];
  /** Klasifikačný poriadok; null = nenašli sme ho alebo sa nedal spoľahlivo prečítať. */
  znamkovanie: Znamkovanie | null;
  /** Podľa textu predmetu z rozvrhu: názov doplnený podľa iných škôl (odhad, beta) a farba predmetu (odtieň h 0–359, tón t 0/1). */
  predmety?: Record<string, { nazov: string; odhad: true }>;
  skontrolovane: string;
};

/** Riadok indexu študijných programov (/data/vs/programy.json). */
export type VsKratko = { id: string; skola: string; skratkaSkoly: string; fakulta: string; program: string; stupen: string; forma: string;
  roky: number; akademickyRok?: string; zdroj: string; stiahnute: string; pocetPredmetov: number; cesta: string };

/** Kto predmet učí, presne ako v informačnom liste (meno s titulmi a úloha). Mená sú len pri vysokých školách. */
export type VsOsoba = { meno: string; uloha: string };
/** Vysoká škola (beta): študijný program z informačných listov predmetov, data/vs/<id>.json (prieskum/vs.ts). */
export type VsPredmet = { kod: string; nazov: string; skratka: string | null; typ: "povinný" | "povinne voliteľný" | "výberový";
  ukoncenie: string; kredity: number; rocnik: number; semester: "zimný" | "letný"; /** Týždenne: prednáška, cvičenie, laboratórne cvičenie, seminár, kurz (prednáška s cvičením); null = list ich neuvádza. */
  hodiny: { P: number; C: number; L: number; S?: number; K?: number } | null;
  /** Informačný list predmetu a deň jeho poslednej zmeny (RRRR-MM-DD). */
  url?: string; zmenene?: string | null;
  /** Doslovný text podmienok z informačného listu; null = list ho nemá. */
  priebezne?: string | null; zaverecne?: string | null;
  /** Podmienky v celku, keď ich list nedelí na priebežné a záverečné. */
  podmienky?: string | null;
  vahy?: { co: string; percent: number }[];
  stupnica?: { znamka: string; rozsah: string }[];
  ucia?: VsOsoba[] };
export type VsProgram = { id: string; skola: string; skratkaSkoly: string; fakulta: string; program: string; stupen: string;
  forma: string; roky: number; zdroj: string; stiahnute: string; /** Akademický rok študijného plánu, keď ho zdroj uvádza. */ akademickyRok?: string;
  /** Študijný plán, keď je v inom dokumente ako informačné listy (zdroj). */
  plan?: string; poznamka?: string; predmety: VsPredmet[] };
