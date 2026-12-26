# Rozvrhy škôl

[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gooder24-rozvrh-ec398504/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gooder24-rozvrh-ec398504)

Zvonenie a rozvrhy hodín základných a stredných škôl na Slovensku: https://rozvrh.dvoriste.xyz
(webová stránka, [API](https://rozvrh.dvoriste.xyz/api/) a MCP server).

Bell times, class timetables, grading scales and school holidays for primary and secondary schools in Slovakia, plus study
programmes and courses of Slovak and Czech universities. Free website, REST API and MCP server for AI agents, no key needed.

| Čo hľadáte | Kde |
|---|---|
| Kedy zvoní, rozvrh triedy, známkovanie jednej školy | [hľadanie](https://rozvrh.dvoriste.xyz/) alebo priamo `https://rozvrh.dvoriste.xyz/hladat/?q=gymnázium okružná Žilina` |
| Študijné programy a predmety vysokých škôl SR a ČR | https://rozvrh.dvoriste.xyz/vysoke-skoly/ |
| REST API | `curl "https://rozvrh.dvoriste.xyz/api/v1/schools?q=gvoza"`, [popis](https://rozvrh.dvoriste.xyz/api/), [OpenAPI](https://rozvrh.dvoriste.xyz/openapi.json) |
| MCP server (Streamable HTTP, bez prihlásenia) | `https://rozvrh.dvoriste.xyz/mcp`, napríklad `claude mcp add --transport http rozvrhy-skol https://rozvrh.dvoriste.xyz/mcp` |
| Návod pre agentov | https://rozvrh.dvoriste.xyz/llms.txt |

## Ako je to urobené

- `prieskum/`: zber z registra škôl CVTI SR, verejných rozvrhov na EduPage a webov škôl
  (najviac 1 požiadavka za sekundu, podľa robots.txt; obnova každý druhý týždeň, `systemd/`).
- `web/`: zostavenie statického webu a dát, filter mien (`web/sukromie.ts`).
- `site/`: Cloudflare Worker s API a MCP.

Známkovanie (`prieskum/znamkovanie.ts`) je z klasifikačných poriadkov, ktoré školy zverejnili. Stupnica sa ukáže, len keď sa
dá prečítať celá; dokument, z ktorého nevyplýva, že platí tento školský rok, je označený ako neoverený.

Na čo je ktorá stupnica (predmety, stupeň), zistil agent prečítaním každého miesta v dokumente, výsledok je v
`data/znamkovanie-precitane.json` a platí, len kým má škola ten istý dokument. Po zbere nových dokumentov treba prečítať nové:
`bun prieskum/precitane.ts balik` pripraví výňatky do `data/tmp/citanie`, agent ku každému miestu `@riadok` zapíše do
`vysledok-1.txt` riadok `id@riadok|predmety alebo VSETKY|časť školy|druh prác|svvp, skuska, nie alebo vynimky` a
`bun prieskum/precitane.ts spoj` to zapíše. Čo z textu nevyplýva, ostáva prázdne. Dovtedy priraďuje predmety program a web to povie.

Vysoké školy (beta): zoznam všetkých škôl SR a ČR a ich akreditovaných programov je zo štátnych registrov (`bun prieskum/vs-registre.ts`),
predmety zbiera `bun prieskum/vs-zber.ts` z verejných systémov škôl (AIS2, IS/STAG, SIS a katalógy; raz ročne na jeseň, pár hodín).
Školy, ktoré automatické čítanie zakazujú, majú len zoznam programov; dôvod je na stránke školy (`web/vs.ts`). Podrobnejšie sú Strojnícka
fakulta UNIZA a Fakulta matematiky, fyziky a informatiky UK (`bun prieskum/vs.ts`), tie majú prednosť. Mená vyučujúcich sú mimo gitu
v `data/vs/ucia/`, aby sa dali naozaj odstrániť. Vyradenie osoby: `bun web/vs.ts "Meno Priezvisko"` vypíše odtlačok, ten patrí
do `data/vs/vyradeni.json` ako `{"<odtlačok>": "<dátum žiadosti>"}`; po nasadení meno zmizne z webu aj z API.

Chyba pri škole, meno v údajoch alebo škola, ktorá si neželá byť v prehľade:
[napíšte issue](https://github.com/Gooder24/rozvrh/issues). Vyradené školy sú v `data/vyradene.json`.
