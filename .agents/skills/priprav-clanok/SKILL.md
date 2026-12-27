---
name: priprav-clanok
description: >-
  Pripraví finálny historický článok zo surového výberu strán v Markdown súbore:
  odstráni značky strán, skontroluje a podľa nemeckého originálu či skenov opraví
  zlomy strán a OCR artefakty, a doplní poznámky pre súčasného čitateľa podľa
  skillu historicke-poznamky. Použi pri príkaze /priprav-clanok alebo keď
  používateľ žiada spracovať pracovný .md súbor so značkami ## Page:.
---

# Príprava článku z vybraných strán (`/priprav-clanok`)

Tento skill riadi spracovanie pracovného `.md` súboru (vytvoreného výberom strán zo slovenského prekladu) do čistého článku s historickými poznámkami. Využíva pomocný skript [extract-context.mjs](./scripts/extract-context.mjs) a pravidlá zo skillu [historicke-poznamky](../historicke-poznamky/SKILL.md).

## Vstup
Cesta k cieľovému `.md` súboru (napr. `data/sammlung-der-berggesetze/1579/155.md`). Ak používateľ neuvedie cestu priamo, použi aktívny `.md` súbor alebo sa opýtaj.

---

## Fáza 1: Zber podkladov
1. Spusť pomocný Node.js skript na extrakciu štruktúry strán, zlomov, nemeckého normalizovaného textu, ciest k skenom a zhôd v toponymách:
   ```powershell
   node .agents/skills/priprav-clanok/scripts/extract-context.mjs "<cesta-k-md>"
   ```
   *(Pri veľmi dlhých článkoch možno obmedziť objem nemeckého textu parametrom `--max-de-chars 30000`.)*
2. Načítaj celý cieľový `.md` súbor cez `read_file`.
3. Načítaj aktuálne pravidlá zo súboru `.agents/skills/historicke-poznamky/SKILL.md` (ak si ich ešte v konverzácii nečítal).
4. Ak je pripojený MCP server `geologovia`, vyber z textu kľúčové dobové názvy (miesta, banské diela, huty, žily, osoby, úrady) a hromadne ich spáruj cez `entities_resolve` (doplnené o `entities_search` / `entities_get` pre kľúčové alebo nejednoznačné položky). Pre hlavné lokality, banské diela a časové obdobie textu over aj archívne a pramenné odkazy cez `archive_refs_search`. Ak text spomína konkrétne banské diela, žily, vodné diela alebo lokálne toponymá, skontroluj cez `maps_list` dostupnosť historických máp daného revíru a over ich polohu, okolie (`lat`/`lng`/`radiusM`) a výškový profil (`region: "profile"`) cez `maps_search` (skúšaj slovenské, nemecké aj maďarské tvary mien). Ak sa k článku majú pripravovať aj štruktúrované metadáta (`articles.meta`), načítaj povolenú taxonómiu cez `taxonomy_get`. Zápisové nástroje (`places_upsert_planned`) nevolaj automaticky.

---

## Fáza 2: Kontrola a oprava zlomov strán + OCR artefaktov
1. Pre každý záznam v `pageBreaks`:
   - Porovnaj `skBefore` + `skAfter` s nemeckým originálom (`deFromTail` + `deToHead`).
   - Ak veta na prelome strán pokračuje, odstráň značku `## Page: <N>` vrátane prázdnych riadkov okolo nej a spoj vety jednou medzerou (alebo oprav chybný pád, roztrhnutú vetu či zle spojené slovo podľa nemeckého originálu).
   - Ak sa na začiatku novej strany začína nový odsek aj v origináli, ponechaj medzi odsekmi jeden prázdny riadok a odstráň iba `## Page: <N>`.
2. Skontroluj všetky položky v `suspectLines`:
   - Osamotené krátke fragmenty (napr. `od`, `von`), zátvorky `[Img:]` alebo slová rozdelené spojovníkom over voči `dePages` a príslušnému skenu `images/<N>.jpg` (sken otvor priamo cez `read_file`).
   - Ak ide o preukázateľný OCR artefakt (napr. priesvit z rubovej strany listu), odstráň ho.
   - Pri `[Img:]` podľa skenu posúď, či ide o ilustráciu/ozdobnú linku/pečať a primerane ju označ alebo odstráň prázdny zástupný text.
3. **Paralelizácia pri dlhých článkoch:** Ak má článok viac než 8 zlomov strán (`pageBreaks.length > 8`), rozdeľ kontrolu úsekov zlomov paralelne medzi viacerých subagentov (`invoke_subagent`, na mechanickú kontrolu stačí `Model: "flash"` alebo `"inherit"`) s príslušnými výrezmi `pageBreaks` a `suspectLines`, potom výsledky zjednoť.
4. **Zásada minimálneho zásahu:** Neprepisuj a neštylizuj pasáže, ktoré sú gramaticky aj významovo v poriadku.

---

## Fáza 3: Historické poznámky pre súčasného čitateľa
1. **Najvyšší model a dôsledné overovanie:** Historické poznámky spracúvaj vždy najvyšším dostupným modelom (ak hlavná konverzácia beží na nižšom/rýchlejšom modeli alebo túto fázu deleguješ cez `invoke_subagent`, explicitne nastav `Model: "pro"`). Využi `dePages`, `publication`, `toponymMatches` z výstupu `extract-context.mjs` a výsledky z MCP servera `geologovia` (kanonické slovenské názvy, nadradené lokality, revíry, vzťahy, odkazy na súvisiace články, archívne pramene z `archive_refs_search` a georeferencované polohy či výškové profily z `maps_search` so zohľadnením `confidence`, `verified` a časového odstupu mapy); položky, ktoré v `geologovia` zatiaľ chýbajú alebo sú nejasné, ako aj menej známe historické osoby, hrady, panstvá, staré toponymá či regionálne merné jednotky aktívne overuj cez `search_web`.
2. Striktne dodržuj všetky zásady zo skillu [historicke-poznamky](../historicke-poznamky/SKILL.md):
   - žiadna všeobecná encyklopedická vata — každá poznámka ide priamo k veci,
   - toponymia vždy v trojici: `Dobový tvar v texte -> Súčasný úradný názov -> Stručné terénne/geografické upresnenie`,
   - merné jednotky vždy s dobovou hodnotou a presným prepočtom v zátvorke,
   - vecný tón rešpektujúci dobový kontext, orientovaný na montánnu históriu a terénnu orientáciu,
   - čistý Markdown, očíslovaný podľa poradia výskytu v texte.
3. **Zákaz fabulácie a priznanie neistoty:** Neuvádzaj neoverené historické dátumy, životopisné detaily ani geografické lokalizácie. Ak sa konkrétne miesto, dobový názov, osoba alebo termín nedá ani po overení spoľahlivo identifikovať, nevymýšľaj si — uveď to otvorene priamo v danej poznámke (napr. *„presnú lokalizáciu / dobový názov sa nepodarilo spoľahlivo identifikovať“*) a zároveň na tieto miesta upozorni v záverečnom reporte v chate na ručnú kontrolu.
4. Poznámky pripoj na **koniec toho istého `.md` súboru** v tomto formáte:
   ```markdown
   ---

   ## Poznámky pre súčasného čitateľa

   ### Rýchly kontext diela
   ...

   ### Poznámky k textu
   1. **...** – ...
   ```

---

## Fáza 4: Zápis a report do chatu
1. Uprav pôvodný `.md` súbor pomocou `edit_file` (zachovaj pôvodné konce riadkov `crlf`/`lf`, aby zostal prehľadný diff zmien).
2. Over výsledok:
   - skontroluj obsah súboru, že v ňom nezostali žiadne značky `## Page:`,
   - spusti znovu `node .agents/skills/priprav-clanok/scripts/extract-context.mjs "<cesta-k-md>"` a potvrď, že vráti `pageBreaks: []` a `suspectLines: []` (prípadne len zámerne ponechané položky).
3. Do chatu vypíš stručný štruktúrovaný report:
   - spracovaný súbor, rozsah strán a použité podklady (`deSource`, skeny),
   - zoznam opravených zlomov strán a odstránených OCR artefaktov (vrátane prípadných jazykových opráv oproti nemčine),
   - stručný prehľad doplnených poznámok a prípadné miesta na manuálnu kontrolu používateľom,
   - ak bol použitý MCP server `geologovia`, stručne uveď spárované entity/súvisiace články, prípadné využité archívne odkazy a mapové nálezy (vrátane neistých čítaní `confidence: "low"`), a navrhni nové lokality či chýbajúce historické aliasy vhodné na neskoršie doplnenie (bez automatického zápisu do registra).
