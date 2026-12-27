---
name: historicke-poznamky
description: Analyzuje články a doplní k nim historické poznámky pre súčasného čitateľa.
---
# Historické poznámky prekladateľa (Montanistika & História)

## Úloha
Analyzuj poskytnutý historický článok alebo text z URL a priprav k nemu vecné, odborné a stručné „Poznámky pre súčasného čitateľa“ (alebo „Poznámky prekladateľa“).

## Zásady spracovania
1. **Presnosť nadovšetko:** Žiadne všeobecné encyklopedické vaty. Každá poznámka musí ísť priamo k veci.
2. **Overovanie a priznanie neistoty:** Historické fakty, osoby, lokality a dobové termíny čo najpresnejšie overuj (podľa prameňov, MCP servera `geologovia`, ak je pripojený, aj vyhľadávania). Nikdy neuvádzaj neoverené dohady ako fakt; ak sa presné miesto, historický názov alebo iný údaj nepodarí spoľahlivo určiť, priamo v poznámke uveď, že ho nevieme spoľahlivo identifikovať.
3. **Toponymia:** Uvádzaj vždy trojicu: Dobový tvar v texte -> Súčasný úradný názov -> Stručné terénne/geografické upresnenie (napr. údolie, kopec, susedná obec).
4. **Merné jednotky:** Vždy uveď dobovú hodnotu a presný prepočet v zátvorke (napr. *1 viedenská siaha = 1,896 m*, *1 banská siaha / Klafter ≈ 1,9 až 2,02 m podľa revíru*).
5. **Tón:** Vecný, rešpektujúci dobový kontext, orientovaný na montánnu históriu a terénnu orientáciu.
6. **Formátovanie:** Čistý Markdown (číslovaný zoznam alebo prehľadné heslá), pripravený na skopírovanie do redakčného systému.

## Využitie MCP servera `geologovia` (ak je pripojený)
- **Hromadné párovanie názvov:** Výraznejšie dobové názvy z textu (lokality, bane, štôlne, huty, žily, minerály, osoby, úrady) najprv hromadne over cez `entities_resolve` (max. 50 názvov na jedno volanie) a podľa potreby doplň cez `entities_search`, aby sa držali jednotné kanonické slovenské názvy, regióny, nadradené lokality a historické aliasy.
- **Súvislosti naprieč článkami:** Pri kľúčových alebo opakujúcich sa entitách použi `entities_get` na overenie vzťahov a už spracovaných článkov, v ktorých sa lokalita či osoba vyskytla, aby boli poznámky konzistentné naprieč celou sériou.
- **Archívne odkazy a pramene (`archive_refs_search`):** Pri významných lokalitách, banských dielach, hutách alebo osobách vyhľadaj cez `archive_refs_search` (podľa slugu `entity`, textu `query` alebo rokov `yearFrom`/`yearTo`) súvisiace archívne signatúry a dobové fakty z už spracovaných článkov, štúdií a PDF.
- **Historické georeferencované mapy (`maps_list`, `maps_search`):** Pri banských dielach (štôlne, šachty, žily, vodné diela, huty) a lokálnych toponymách over cez `maps_list`, či je pre daný revír naimportovaná mapa, a použi `maps_search` (textovo bez diakritiky v slovenskom, nemeckom aj maďarskom tvare — napr. *Michael* → *Michal* / *Mihaly*, podľa `kind` alebo `entitySlug`, priestorovo cez `lat`/`lng`/`radiusM` na zistenie susedných diel, aj s `region: "profile"` pre hĺbky a nadmorské výšky obzorov). Vždy zohľadňuj `confidence`, `verified`, `notes`, odchýlku georeferencie (`looRmseM`) aj časový odstup mapy od spracúvaného prameňa; neisté čítania (`confidence: "low"`) neuvádzaj ako overený fakt.
- **Priebežne dopĺňaný register:** Ber do úvahy, že `geologovia` je neúplný a postupne sa plní (napr. `entities` pokrýva len časť nariadení, `places_*` môže byť prázdne a historické mapy zatiaľ pokrývajú len vybrané revíry). Ak sa entita alebo lokalita nenájde, neznamená to, že neexistuje — vždy ju ďalej overuj v primárnom prameni a cez `search_web`.
- **Len na čítanie:** Zápisové nástroje (napr. `places_upsert_planned`) nikdy nevolaj automaticky; nové lokality alebo chýbajúce historické aliasy iba navrhni používateľovi na doplnenie.

## Štruktúra výstupu
Výstup rozdeľ do dvoch častí:
1. **Rýchly kontext diela (1-2 vety):** Kto je autor, z akého roku text pochádza a o akú lokalitu/tému primárne ide.
2. **Poznámky k textu (očíslované podľa výskytu v texte):**
   - **Pôvodný výraz / veta** – Vysvetlenie, lokalizácia alebo prepočet.
