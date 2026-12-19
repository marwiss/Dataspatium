# Licenser

Det här är en förklaring på svenska. Den fullständiga licenstexten i [LICENSE](../../LICENSE) gäller. Texten är ingen
juridisk rådgivning.

## Dataspatiums egen kod

Dataspatiums egen kod, dokumentation och förinställningar (allt utom mappen `vendor/`) är licensierade under
**PolyForm Strict 1.0.0** (<https://polyformproject.org/licenses/strict/1.0.0>). Licensgivare är Dataspatiums
upphovsperson, som nås via GitHub-kontot [marwiss](https://github.com/marwiss).

Undantaget är inställningsfilen `dataspatium.config.js` bredvid index.html, där den som driftsätter appen ställer in nivå, språk
och server. Den har licensen **0BSD** (Zero-Clause BSD): du får använda, ändra och sprida den fritt, med eller utan ändringar.
PolyForm Strict gäller resten av Dataspatium.

Det får du göra:

- Ladda ned och använda appen för icke-kommersiella ändamål: privat, för studier, forskning, utbildning och
  välgörenhet samt inom myndigheter, kommuner, regioner och andra offentliga institutioner, oavsett hur
  verksamheten finansieras.
- Använda appen på så många datorer du vill inom din organisation.
- Skapa egna datamängder, recept, diagram, R-skript, API-konfigurationer och dokumentmallar med appen och dela dem
  hur du vill. De är dina egna verk, inte en del av appen.

Det får du inte göra utan skriftligt tillstånd från licensgivaren:

- Använda appen i kommersiell verksamhet, till exempel i konsultuppdrag eller som del av en produkt eller tjänst.
- Sprida appen vidare, helt eller delvis, eller publicera egna kopior. (GitHubs användarvillkor tillåter att repot
  forkas på GitHub; det ger inga rättigheter utöver det.)
- Ändra koden eller bygga egna verk på den.

Vill du använda Dataspatium på andra villkor, öppna ett ärende (issue) i repot eller kontakta licensgivaren där.

## Tredjepartskomponenter

Allt under `vendor/` är tredjepartskod med egna licenser som inte påverkas av Dataspatiums licens. Varje bibliotek,
dess version och licens finns i [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md), tillsammans med
licenstexterna.

| Komponent | Licens | Vad det innebär |
|---|---|---|
| JavaScript-bibliotek (sql.js, Dexie, D3, Vega, PapaParse, SheetJS, docx, jsPDF, fflate, CodeMirror med flera) | MIT, BSD-3-Clause, Apache-2.0, ISC | Fria att använda och sprida så länge licenstext och notiser följer med |
| Typsnittet Inter | SIL Open Font License 1.1 | Får bäddas in i appen; får inte säljas för sig |
| webR (JavaScript-delen) | MIT | Som ovan |
| R (R.wasm med flera) | GPL-2 eller GPL-3 | Fri programvara. Distribueras oförändrad i binär form; källkoden finns hos R-projektet och webR-projektet i de versioner som anges |
| R-paket i `vendor/webr-repo` | Mest MIT; även LGPL (DBI, RSQLite), MPL-2.0 (data.table), GPL (Rcpp, pxR, knitr, svglite med flera) | Distribueras oförändrade; källkoden finns på CRAN i de versioner som anges |
| Python (Pyodide, CPython och paket som numpy, pandas och matplotlib; hämtas vid behov, ingår inte i mappen) | MPL-2.0 (Pyodide, micropip), PSF-2.0 (CPython), BSD-3-Clause (numpy, pandas), matplotlib-licensen (PSF-baserad), MIT och liknande för övriga | Hämtas oförändrade från jsDelivr och lagras i webbläsaren; källkoden finns hos Pyodide-projektet och på PyPI i de versioner som anges i appens katalog (Pyodide 0.29.5) |
| pdf.js 3.11 (läser PDF-filer) med standardtypsnitt | Apache-2.0 (pdf.js), BSD-3-Clause (Foxits typsnitt), SIL Open Font License 1.1 (Liberation Sans) | Fria att använda och sprida med licenstext och notiser; typsnitten får bäddas in. Liberation Sans är också plankartans typsnitt i planvyn och i den exporterade plankartan, där det bäddas in oförändrat |
| Turf 7 (geoverktyg) | MIT | Fria att använda och sprida med licenstext och notiser |
| jsQR 1.4 (läser QR-koder med datorns kamera där webbläsaren saknar egen läsare) | Apache-2.0 | Fri att använda och sprida med licenstext och notiser |
| OpenLayers 10.11 (kartorna i appen, också ritning och redigering av planer, och kartorna i publicerade sidor) | BSD-2-Clause | Fri att använda och sprida med licenstext och notiser |
| proj4js 2.22 (kartor i planens eget koordinatsystem) | MIT | Fri att använda och sprida med licenstext och notiser |
| Cytoscape 3.34 med fcose, dagre och expand-collapse, sigma 3 och graphology (grafer) | MIT | Fria att använda och sprida med licenstext och notiser |
| neo4j-driver-lite 6.3 (Neo4j över Bolt) | Apache-2.0 | Fri att använda och sprida med licenstext och notiser |
| web-ifc 0.0.81 (geometri ur IFC; oförändrade filer, källkod på https://github.com/ThatOpen/engine_web-ifc) | MPL-2.0 | Fri att använda och sprida; ändringar i bibliotekets egna filer ska delas under samma licens |
| IFClite 17.0.0 (`@ifc-lite/wasm`, geometri ur IFC och IFC5, förvald framför web-ifc; källkod på https://github.com/LTplus-AG/ifc-lite) | MPL-2.0 | JavaScript-delen ligger i mappen som ett klassiskt skript i `vendor/ifc-lite/`, ändrad maskinellt av `tools/wrap_assets.py` från ES-moduler och märkt med vad som ändrats; inget annat är ändrat. WebAssembly-delen (6,9 MB) ligger oförändrad i samma mapp, inslagen som web-ifc:s. De Rust-paket som ingår i den står i THIRD_PARTY_NOTICES.txt i samma npm-paket |
| IFClites läsare av IFC5 (`@ifc-lite/ifcx` 4.8.1 med `@ifc-lite/data`, `@ifc-lite/encoding` och `@ifc-lite/pointcloud`) och validering med schematabeller (`@ifc-lite/validate` 0.1.3 med `@ifc-lite/encoding`, för valideringen och IFC-grafen); källkod på https://github.com/LTplus-AG/ifc-lite | MPL-2.0 (`@noble/hashes` i läsaren: MIT) | Klassiska skript i `vendor/ifc-lite-ifcx/` och `vendor/ifc-lite-validate/`, ändrade maskinellt av `tools/wrap_assets.py` från ES-moduler och märkta med vad som ändrats; inget annat är ändrat. Av valideringen används paketets rot med det den importerar, utan zod-schemana. Läsaren av IFC5 ingår inte i mappen utan hämtas från appens adress på GitHub Pages efter ditt samtycke och kontrolleras mot sin kontrollsumma |
| buildingSMART:s scheman för BCF-XML 3.0 och 2.1 (XSD; bara i proven under `tests/fixtures/bcf-schemas/`, ingår inte i mappen) | CC BY-ND 4.0, © buildingSMART International Ltd. | Kopierade oförändrade med källa och licens, och används bara för att pröva appens BCF-filer; appen själv använder dem inte. Ändrade scheman får inte spridas |
| three.js 0.187 (3D-ritning), dxf-parser 1.1 (DXF) | MIT | Fria att använda och sprida med licenstext och notiser |
| Boverkets Planbestämmelsekatalog (inbäddad kopia, `presets/plan/`) | Öppna data från Boverket | Fri att använda och sprida; Boverket och Planbestämmelsekatalogen ska anges som källa |
| Boverkets ÖP-katalog, alla versioner (inbäddad kopia, `presets/plan/op-katalogen.json`) | CC0 1.0 (användarvillkoren för API-tjänsten, punkt 5.3) | Fri att använda och sprida; Boverket och ÖP-katalogen anges som källa |
| Boverkets klimatdatabas (hämtas vid behov från api.boverket.se, ingår inte i mappen) | Öppna data enligt Boverkets användarvillkor (dnr 5913/2024, bygger på Svensk API-licens) | Fri att använda; Boverket och klimatdatabasen ska anges som källa, varumärket bara i källhänvisningen, och data används på egen risk |
| Tesseract och tesseract.js-core (läser text i bilder; hämtas vid behov, ingår inte i mappen), språkdata från tessdata_best | Apache-2.0 (Tesseract, tesseract.js-core, språkdata) | Hämtas oförändrade från jsDelivr, låsta till version och kontrollsumma, och lagras i webbläsaren |
| laz-perf 0.0.7 (packar upp LAZ-punktmoln; hämtas vid behov, ingår inte i mappen; https://github.com/hobuinc/laz-perf) | Apache-2.0 | Hämtas oförändrad från jsDelivr, låst till version och kontrollsumma, och lagras i webbläsaren |
| plotly.js (hämtas vid behov för plotly-diagram), seaborn och plotly (Python-hjul från PyPI, hämtas vid behov) | MIT (plotly.js, plotly), BSD-3-Clause (seaborn) | Hämtas oförändrade från jsDelivr respektive PyPI, låsta till version och kontrollsumma, och lagras i webbläsaren |
| IfcOpenShell 0.9.1 (läser, kontrollerar och ändrar IFC-modeller i Python; hämtas vid behov som WebAssembly-hjul från IfcOpenShells egen förteckning, ingår inte i mappen) med OpenCASCADE-kärnan samt lark och isodate | LGPL-3.0 (IfcOpenShell; källkod på https://github.com/IfcOpenShell/IfcOpenShell), LGPL-2.1 med undantag (OpenCASCADE), MIT (lark), BSD-3-Clause (isodate) | Hämtas oförändrade, låsta till version och kontrollsumma, och lagras i webbläsaren. IfcOpenShell körs som ett fristående Python-paket i en worker och kan bytas mot en annan version; appens kod länkar inte mot det |
| ifctester 0.9.0 (IDS-kontroll ur IfcOpenShell; i mappen under `vendor/ifctester/` med webbappen `ifctester/webapp` borttagen ur hjulet av Dataspatium 2026-11-06), med xmlschema 4.3.2 och elementpath 5.1.4 | LGPL-3.0 (ifctester; källkod på https://github.com/IfcOpenShell/IfcOpenShell/tree/v0.9.0/src/ifctester), MIT (xmlschema, elementpath) | ifctester är ett ändrat LGPL-verk: ändringen (bara borttagningen av webbappen, RECORD omskriven) anges här och i vendor/vendor.json, licenstexterna följer med och källan är filerna i hjulet; originalets kontrollsumma står i vendor-src. Körs som fristående Python-paket i en worker och kan bytas ut; appens kod länkar inte mot det |
| buildingSMART:s regler, ifc-gherkin-rules (ett urval överfört till appens Python i `python/dataspatium.py`) | MIT, Copyright (c) buildingSMART International Ltd | Fria att använda och ändra; upphovsrättsnotisen och licenstexten står vid koden i filen |
| IFC Three-Way Merge 0.8.1, tidigare IfcMerge (sammanfogning av IFC-versioner; `presets/ifc3way/ifc3way.js`, oförändrad kopia av `src/ifc3way.js` ur repot marwiss/ifc-three-way-merge vid commit 54fc4296d8e818c2fb0f0a85f90195aaafd0cc9c (taggen v0.8.1), SHA-256 5398400a91f866b88df55f922c1d630e84b73776aa1d4775dd05d2f3ce12a695) | PolyForm Strict 1.0.0, som Dataspatiums egen kod | Skriven av Dataspatiums egen licensgivare, alltså ingen tredjepartskod; repot har licensen AGPL-3.0-or-later, och upphovspersonen låter Dataspatium använda kopian under Dataspatiums egen licens (IfcMerges README), så AGPL gäller inte kopian (se `presets/ifc3way/LICENSE`). Ingen kod ur ifcmerge (GPLv3) ingår; metoden följer dess whitepaper |
| ifc-model-ops 1.40.0 (modelleringens kärna: ändringsset, topologi och skyddet av STEP-id; `python/ifc-model-ops/ifc_model_ops.py`, oförändrad kopia av `ifc_model_ops.py` ur repot marwiss/ifc-model-ops vid commit 60ed1b78d73d1e647f9ba1c3fcde64d9bf42bd2d (grenen k12, som ska taggas v1.40.0), SHA-256 107f3eefb5d8ba03ff584ef5bfd7c8df19b3206a1384ecd635622cfec84271c3, med överensstämmelsefallet `conformance/provhuset.json` och katalogen `model-ops.json` 1.35.0 ur samma commit; `src/ai/model-ops.js` skrivs ur katalogen) | PolyForm Strict 1.0.0, som Dataspatiums egen kod | Skriven av Dataspatiums egen licensgivare, alltså ingen tredjepartskod; repot har licensen AGPL-3.0-or-later med tilläggsvillkor, och upphovspersonen låter Dataspatium använda kopian under Dataspatiums egen licens (repots README), så AGPL gäller inte kopian (se `python/ifc-model-ops/LICENSE`). Tilläggsvillkoret om erkännande gäller också Dataspatium: se stycket under tabellen |

**ifc-model-ops.** Uses ifc-model-ops, <https://github.com/marwiss/ifc-model-ops>, licensed under AGPL-3.0-or-later. Appens modellering (AI-panelens ändringsset, verktygen under Modellera och Python i Analysera) utförs av kärnan ur ifc-model-ops. Erkännandet står här på engelska, med länken, så som repots tilläggsvillkor kräver.

Kortet Grunduppgifter bygger på reglerna i BIM Alliances anvisningar Praxi, återgivna med egna ord; inga texter, värdelistor eller mallar ur Praxi ingår i appen. Appens IDS-filer i `presets/ids/` är skrivna av Dataspatium och omfattas av appens licens.

Dataspatiums kod länkar inte mot R. R körs som en separat tolk i en worker och utbyter R-kod, SQLite-filer och
bilder med appen via meddelanden; det är sådan samdistribution ("mere aggregation") som GPL tillåter, och
R-delarna behåller alla sina GPL-rättigheter för dig som användare. Exempeldata i `presets/` kommer från öppna
källor och behåller sina ursprungslicenser (CC0 eller CC BY enligt respektive myndighet). Kommun- och
länsgränserna i `presets/geo/` är SCB:s *Digitala gränser* under CC0 1.0, omräknade till longitud och latitud.
De danska gränserna är DAGI 1:500 000 från Geodatastyrelsen (nu Klimadatastyrelsen), fria data som får användas
och spridas med källangivelse; de norska kommer ur Kartverkets N1000 Kartdata och de finska från Statistikcentralen,
båda under CC BY 4.0 (källangivelse "© Kartverket" respektive "Tilastokeskus / Statistikcentralen"). Se
`presets/geo/KALLA.md`.

Exemplen i `presets/exempeldata/` (Inhämta: Exempeldata) är SCB:s statistik under CC0, Lomma kommuns öppna data
(Översiktsplan 2020 och pågående detaljplaner) under CC0 och buildingSMART:s exempelmodell *Building-Architecture* ur
Sample-Test-Files under CC BY 4.0 med källangivelsen "© buildingSMART International Ltd.". Dataspatium har bearbetat
dem: översiktsplanens lager förda till ÖP-katalogens kategorier, detaljplanens bestämmelser ritade som exempel i det
verkliga planområdet, och modellen georefererad till en tomt i planen med personnamnet borttaget; geometrin i modellen är
oförändrad. Grafen över kommungrannar är uträknad ur SCB:s gränser. Källorna, ändringarna och kontrollsummorna står i
`presets/exempeldata/KALLA.md`.

Exempelmodellerna (Inhämta: Exempelmodeller) är fria IFC-modeller i IFC4 och IFC4X3. Fem följer med appen i
`presets/exempeldata/`:

- KIT:s *AC20-FZK-Haus*, oförändrad. Karlsruher Institut für Technologie ger ut sina exempel "for unrestricted use" med
  källangivelsen "Institute for Automation and Applied Informatics (IAI) / Karlsruhe Institute of Technology (KIT)".
- Fyra delar av buildingSMART:s *Simple-Scene* i IFC4X3_ADD2 (konstruktion, ventilation, väg och bro) ur Sample-Test-Files
  under CC BY 4.0, "(C) buildingSMART International Ltd.". Dataspatium har ersatt personen i IfcPerson med en neutral
  användare utan namn och angett ändringen i filhuvudet; allt annat är oförändrat.

De övriga följer inte med i appen. Din webbläsare hämtar dem oförändrade när du ber om det, efter samtycke till Komponenter,
från en fast version (commit) på raw.githubusercontent.com eller media.githubusercontent.com, och kontrollerar dem mot sin
SHA-256 innan de används:

- Simple-Scenes övriga sex delar (CC BY 4.0, "(C) buildingSMART International Ltd.").
- *Old Faithful Interchange* och *Chesapeake Bay Bridge-Tunnel* ur buildingSMART Community Sample Test Files under MIT
  (Chesapeake: "Copyright (c) 2026 buildingSMART Community Projects"). Båda är påhittade modeller; vägar, marktäcke och
  geometri bygger delvis på OpenStreetMap ("© OpenStreetMap contributors", ODbL) och för Old Faithful på USGS 3DEP och
  FHWA NBI. Old Faithful är varken framtagen eller godkänd av National Park Service, trots att filhuvudet anger den.
- *Gymzaal Amersfoort* ur samma arkiv under CC BY 4.0, "(C) buildingSMART International Ltd.".
- *IfcOpenHouse* under Apache-2.0.
- KIT:s *AC20-Institute-Var-2* och *AC-20-Smiley-West*, med samma villkor och källangivelse som FZK-Haus, från Dataspatiums
  oförändrade spegel (ifcwiki.org kan inte nås från appen).
- Sex modeller ur *BIM4LCA* från samma spegel: "BIM4LCA BIM Files © 2024 by Nordic Innovation" under CC BY-SA 4.0
  (https://creativecommons.org/licenses/by-sa/4.0/), formgivna av Huvila Oy (arkitektur), Gravicon (konstruktion) och
  Granlund (installationer) med VTT som projektledare. En modell som du bearbetar får bara delas vidare under CC BY-SA 4.0,
  med en notering om vad som har ändrats.

Varje modell visar källan, licensen och källangivelsen när den erbjuds, och samma uppgifter står i datamängdens beskrivning
när den har importerats. Adresserna, kontrollsummorna och citaten ur villkoren står i `presets/exempeldata/KALLA.md`.

Ortofotona i valet av bakgrundskarta följer inte med i appen: din webbläsare hämtar bilderna från utgivarnas tjänster när du väljer
dem, efter samtycke. Alla tre är CC BY 4.0: GeoDanmark ortofoto forår från Klimadatastyrelsen (källangivelse "GeoDanmark ortofoto
forår © Klimadatastyrelsen"), Ortokuva från Maanmittauslaitos ("Ortokuva © Maanmittauslaitos") och Grunnkort – Loftmynd från
Náttúrufræðistofnun ("Grunnkort – Loftmynd © Náttúrufræðistofnun"). Källangivelsen och licensen visas i kartans hörn och ska följa med
en bild av kartan som du använder vidare. Förinställningarna står i `presets/geodata/orthophotos.json`; se [kartor.md](kartor.md#ortofoton).

Lantmäteriets ortofoton (Sverige) läses ur Lantmäteriets filer med din nyckel och följer inte heller med i appen. De är CC BY 4.0 enligt
Lantmäteriets användningsvillkor för värdefulla datamängder, som ber om produktnamnet, ©Lantmäteriet, att informationen har bearbetats
och licensen; kartans hörn visar därför "Ortofoto © Lantmäteriet (år), bearbetad för kartan (CC BY 4.0)".

Databasbryggans drivrutiner följer inte heller med i appen. Den som kör Python-bryggan installerar dem själv när de behövs (`pip
install pymysql pg8000 oracledb pymongo`), och bryggan importerar dem bara när de finns: PyMySQL (MIT), pg8000 (BSD-3-Clause),
python-oracledb (Apache-2.0 eller UPL-1.0) och PyMongo (Apache-2.0, med sitt bson och dnspython, ISC, som den drar in). PowerShell-bryggan använder de ODBC-drivrutiner som redan är installerade på datorn,
under sina egna villkor. Se [kallor.md](kallor.md#bryggans-drivrutiner).

## Dataregium och Dataspatium

[Dataregium OpenCDE server](https://github.com/marwiss/Dataregium) är ett eget verk under AGPL-3.0 och ingen del av Dataspatium. Samma person äger upphovsrätten till båda verken och har 2026-11-05 tillåtit två saker mellan dem: Dataregium återger Dataspatiums utseende (designvariablerna i `src/ui/design/tokens.css` och komponenternas stilar är avskrivna där under AGPL, så att de två ser ut som en produkt), och Dataspatium får använda kod och resurser ur Dataregium, till exempel testfiler, exempeltexter och API-beskrivningar. Licenserna för respektive verk gäller i övrigt oförändrade; allt annat som är gemensamt (ordlista, README-struktur, felkoder, kapabilitetsdokument) återskapas som fakta i vardera repot.
