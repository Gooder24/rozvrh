// Typy údajov webu, API a MCP (bez kódu, aby ich mohol použiť aj Worker).
export type Hodina = { n: string; od: string; do: string; pouzita?: boolean };
/** Voľné dni vrátane oboch krajných (RRRR-MM-DD). */
export type Volno = { od: string; do: string; nazov: string };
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
  /** Predmety, pri ktorých ju dokument uvádza; bez polí pre, cast a vsetky dokument nehovorí, na čo je. */
  pre?: string[];
  /** Len pre túto časť školy: „2. stupeň“, „3. – 4. ročník“, „žiaci so znevýhodnením“. */
  cast?: string;
  /** Tú istú stupnicu má dokument aj na mieste, kde predmet nie je určený: „pre“ nemusí byť úplné. */
  ajInde?: true;
  /** Dokument ju uvádza všeobecne pre všetky predmety (s poľom cast len v tej časti školy). */
  vsetky?: true;
};
/** Ako škola známkuje, z jej zverejneného poriadku. `aktualne`: z dokumentu vyplýva, že platí v tomto školskom roku. */
export type Znamkovanie = {
  /** podlaSuboru: rok nie je v dokumente, je z dátumu vzniku súboru. */
  aktualne: boolean; skolskyRok: string; podlaSuboru: boolean; platiOd: string | null;
  /** Na čo je každá stupnica, sme zistili prečítaním dokumentu; bez poľa to určil program. */
  precitane?: true;
  stupnice: Stupnica[]; slovne: string | null;
  dokument: string; url: string; skontrolovane: string;
};

/** Odhad stupnice pre školu, ktorej vlastnú nepoznáme: najčastejšia medzi školami toho istého stupňa. Nie je to údaj školy. */
export type OdhadZnamkovania = {
  /** Od koľkých percent je 1, 2 a 3. */
  hranice: number[];
  /** Hranica medzi 4 a 5 sa medzi školami líši: rozmedzie, v ktorom býva. */
  patkaPod: [number, number];
  /** Koľko škôl toho istého stupňa so známou percentuálnou stupnicou má tieto hranice (ma zo zo). */
  ma: number; zo: number;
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
  /** obed: obedná prestávka, keď ju dokument školy menuje. */
  zvonenie: { hodiny: Hodina[]; zdroj: string; url: string; predvolene: boolean; obed?: { od: string; do: string } } | null;
  /** Voľno, ktoré si škola zapísala do EduPage (riaditeľské voľno, prázdniny); bez poľa ho neukazuje. */
  volno?: Volno[];
  rozvrh: {
    nazov: string | null; od: string | null; dni: string[]; triedy: number; ucebne: number;
    lekcie: number; karty: number; dvojhodiny: number;
  } | null;
  triedy: Trieda[];
  /** Klasifikačný poriadok; null = nenašli sme ho alebo sa nedal spoľahlivo prečítať. */
  znamkovanie: Znamkovanie | null;
  /** Len keď znamkovanie je null. */
  znamkovanieOdhad?: OdhadZnamkovania;
  /** Podľa textu predmetu z rozvrhu: názov doplnený podľa iných škôl (odhad, beta) a farba predmetu (odtieň h 0–359, tón t 0/1). */
  predmety?: Record<string, { nazov: string; odhad: true }>;
  skontrolovane: string;
};

/** Riadok indexu študijných programov (/data/vs/programy.json). */
export type VsKratko = { id: string; skola: string; skratkaSkoly: string; fakulta: string; program: string; stupen: string; forma: string;
  roky: number; akademickyRok?: string; jazyk?: string; pocetPredmetov: number; cesta: string };

/** Kto predmet učí, presne ako v informačnom liste (meno s titulmi a úloha). Mená sú len pri vysokých školách. */
export type VsOsoba = { meno: string; uloha: string };
/** Vysoká škola (beta): študijný program z informačných listov predmetov, data/vs/<id>.json (prieskum/vs.ts). */
export type VsPredmet = { kod: string; nazov: string; skratka: string | null; typ: "povinný" | "povinne voliteľný" | "výberový";
  ukoncenie: string; /** null = zdroj kredity neuvádza. */ kredity: number | null; /** 0 = plán ročník neurčuje. */ rocnik: number; semester: "zimný" | "letný"; /** Týždenne: prednáška, cvičenie, laboratórne cvičenie, seminár, kurz (prednáška s cvičením); null = list ich neuvádza. */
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
  forma: string; roky: number; jazyk?: string; zdroj: string; stiahnute: string; /** Akademický rok študijného plánu, keď ho zdroj uvádza. */ akademickyRok?: string;
  /** Študijný plán, keď je v inom dokumente ako informačné listy (zdroj). */
  plan?: string; poznamka?: string; predmety: VsPredmet[] };

/** Program v štátnom registri: stupeň 1 Bc., 2 Mgr./Ing., 3 PhD., 12 spojený 1. a 2. (magisterské po maturite). */
export type VsVRegistri = { nazov: string; fakulta: string; stupen: number; formy: string[]; roky: number; jazyk: string };
/** Vysoká škola zo štátneho registra so všetkými akreditovanými programami (prieskum/vs-registre.ts, data/vs/skoly.json). */
export type VsSkola = { id: string; stat: "SK" | "CZ"; nazov: string; web?: string; programy: VsVRegistri[] };

/** Zber predmetov jednej školy (data/vs/zber/<id>.json.gz, prieskum/vs-spolocne.ts). Predmet je tam raz, program ho uvádza kódom. */
export type VsZberPredmet = Pick<VsPredmet, "nazov"> & Partial<Pick<VsPredmet, "skratka" | "ukoncenie" | "kredity" | "hodiny" | "url" | "zmenene" | "podmienky" | "vahy">>;
/** Riadok plánu: kód, typ (A povinný, B povinne voliteľný, C výberový), ročník (0 = neurčený), semester. */
export type VsZberRiadok = [kod: string, typ: "A" | "B" | "C", rocnik: number, semester: "Z" | "L"];
export type VsZberProgram = { id: string; fakulta: string; program: string; /** Ako v registri: 1, 2, 12. */ stupen: number; forma: string; roky: number;
  akademickyRok: string; jazyk?: string; plan: string; predmety: VsZberRiadok[] };
export type VsZber = { id: string; skola: string; skratka: string; zdroj: string; stiahnute: string; programy: VsZberProgram[]; predmety: Record<string, VsZberPredmet> };
/** Riadok stránky školy: program z registra a jeho programy s predmetmi (špecializácie, formy); `programy` prázdne = predmety nemáme. */
export type VsRiadokSkoly = VsVRegistri & { programy: VsKratko[] };
