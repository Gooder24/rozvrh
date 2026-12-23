# Rozvrhy škôl

Zvonenie a rozvrhy hodín základných a stredných škôl na Slovensku: https://rozvrh.dvoriste.xyz
(webová stránka, [API](https://rozvrh.dvoriste.xyz/api/) a MCP server).

- `prieskum/`: zber z registra škôl CVTI SR, verejných rozvrhov na EduPage a webov škôl
  (najviac 1 požiadavka za sekundu, podľa robots.txt; obnova každý druhý týždeň, `systemd/`).
- `web/`: zostavenie statického webu a dát, filter mien (`web/sukromie.ts`).
- `site/`: Cloudflare Worker s API a MCP.

Známkovanie (`prieskum/znamkovanie.ts`) je z klasifikačných poriadkov, ktoré školy zverejnili. Stupnica sa ukáže, len keď sa
dá prečítať celá; dokument, z ktorého nevyplýva, že platí tento školský rok, je označený ako neoverený.

Vysoké školy (`bun prieskum/vs.ts`, beta) sú z verejných študijných plánov a informačných listov predmetov: Strojnícka fakulta
UNIZA a Fakulta matematiky, fyziky a informatiky UK. Rok plánov UK sa berie podľa dátumu, spustiť raz ročne na jeseň. Mená vyučujúcich sú mimo gitu
v `data/vs/ucia/`, aby sa dali naozaj odstrániť. Vyradenie osoby: `bun web/vs.ts "Meno Priezvisko"` vypíše odtlačok, ten patrí
do `data/vs/vyradeni.json` ako `{"<odtlačok>": "<dátum žiadosti>"}`; po nasadení meno zmizne z webu aj z API.

Chyba pri škole, meno v údajoch alebo škola, ktorá si neželá byť v prehľade:
[napíšte issue](https://github.com/Gooder24/rozvrh/issues). Vyradené školy sú v `data/vyradene.json`.
