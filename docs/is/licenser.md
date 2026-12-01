# Leyfi

Þetta er útskýring á íslensku. Allur leyfistextinn í [LICENSE](../../LICENSE) gildir. Textinn er ekki lögfræðiráðgjöf.

## Eigin kóði Dataspatium

Eigin kóði Dataspatium, skjölun og forstillingar (allt nema mappan `vendor/`) eru með leyfið **PolyForm Strict 1.0.0**
(<https://polyformproject.org/licenses/strict/1.0.0>). Leyfisveitandi er höfundur Dataspatium, sem næst í gegnum
GitHub-aðganginn [marwiss](https://github.com/marwiss).

Þetta máttu gera:

- Hlaða niður og nota forritið í óviðskiptalegum tilgangi: til einkanota, náms, rannsókna, kennslu og góðgerðarstarfa og innan
  stjórnvalda, sveitarfélaga, landshluta og annarra opinberra stofnana, óháð því hvernig starfsemin er fjármögnuð.
- Nota forritið á eins mörgum tölvum og þú vilt innan fyrirtækis þíns eða stofnunar.
- Búa til eigin gagnasöfn, uppskriftir, myndrit, R-skriftur, API-uppsetningar og skjalasnið með forritinu og deila þeim að
  vild. Þau eru þín eigin verk, ekki hluti af forritinu.

Þetta máttu ekki gera án skriflegs leyfis leyfisveitanda:

- Nota forritið í viðskiptalegri starfsemi, til dæmis í ráðgjafarverkefnum eða sem hluta af vöru eða þjónustu.
- Dreifa forritinu áfram, í heild eða að hluta, eða birta eigin afrit. (Notkunarskilmálar GitHub leyfa að geymslunni sé kvíslað
  á GitHub; það veitir engin réttindi umfram það.)
- Breyta kóðanum eða byggja eigin verk á honum.

Ef þú vilt nota Dataspatium á öðrum skilmálum skaltu stofna issue í geymslunni eða hafa samband við leyfisveitandann þar.

## Íhlutir þriðja aðila

Allt undir `vendor/` er kóði þriðja aðila með eigin leyfi sem leyfi Dataspatium hefur ekki áhrif á. Hvert safn, útgáfa þess og
leyfi eru í [THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md) ásamt leyfistextunum.

| Íhlutur | Leyfi | Hvað það þýðir |
|---|---|---|
| JavaScript-söfn (sql.js, Dexie, D3, Vega, PapaParse, SheetJS, docx, jsPDF, fflate, CodeMirror og fleiri) | MIT, BSD-3-Clause, Apache-2.0, ISC | Frjálst að nota og dreifa svo lengi sem leyfistexti og tilkynningar fylgja |
| Letrið Inter | SIL Open Font License 1.1 | Má fella inn í forritið; má ekki selja eitt og sér |
| Lucide-tákn (líka merki forritsins og favicon) | ISC | Eins og að ofan |
| webR (JavaScript-hlutinn) | MIT | Eins og að ofan |
| R (R.wasm og fleira) | GPL-2 eða GPL-3 | Frjáls hugbúnaður. Dreift óbreyttu á tvíundarformi; frumkóðinn fæst hjá R-verkefninu og webR-verkefninu í tilgreindum útgáfum |
| R-pakkar í `vendor/webr-repo` | Aðallega MIT; líka LGPL (DBI, RSQLite), MPL-2.0 (data.table), GPL (Rcpp, pxR, knitr, svglite og fleiri) | Dreift óbreyttum; frumkóðinn fæst á CRAN í tilgreindum útgáfum |
| Python (Pyodide, CPython og pakkar eins og numpy, pandas og matplotlib; sótt eftir þörfum, ekki í möppunni) | MPL-2.0 (Pyodide, micropip), PSF-2.0 (CPython), BSD-3-Clause (numpy, pandas), matplotlib-leyfið (byggt á PSF), MIT og sambærilegt fyrir hitt | Sótt óbreytt frá jsDelivr og vistað í vafranum; frumkóðinn er hjá Pyodide-verkefninu og á PyPI í þeim útgáfum sem skrá forritsins tilgreinir (Pyodide 0.29.5) |
| pdf.js 3.11 (les PDF-skrár) með staðalletri | Apache-2.0 (pdf.js), BSD-3-Clause (letur Foxit), SIL Open Font License 1.1 (Liberation Sans) | Frjálst að nota og dreifa með leyfistexta og tilkynningum; letrið má fella inn |
| Leaflet 1.9 (kort) og Turf 7 (landfræðitól) | BSD-2-Clause (Leaflet), MIT (Turf) | Frjálst að nota og dreifa með leyfistexta og tilkynningum |
| jsQR 1.4 (reads QR codes with the computer's camera where the browser has no reader of its own) | Apache-2.0 | Free to use and distribute with the licence text and notices |
| proj4js 2.22 (skipulagskortið í eigin hnitakerfi skipulagsins) | MIT | Frjálst að nota og dreifa með leyfistexta og tilkynningum |
| Cytoscape 3.34 með fcose, dagre og expand-collapse, sigma 3 og graphology (net) | MIT | Frjálst að nota og dreifa með leyfistexta og tilkynningum |
| neo4j-driver-lite 6.3 (Neo4j yfir Bolt) | Apache-2.0 | Frjálst að nota og dreifa með leyfistexta og tilkynningum |
| web-ifc 0.0.78 (rúmfræði úr IFC; óbreyttar skrár, frumkóði á https://github.com/ThatOpen/engine_web-ifc) | MPL-2.0 | Frjálst að nota og dreifa; breytingum á eigin skrám safnsins er deilt með sama leyfi |
| Skemu buildingSMART fyrir BCF-XML 3.0 og 2.1 (XSD; aðeins í prófunum undir `tests/fixtures/bcf-schemas/`, ekki í möppunni) | CC BY-ND 4.0, © buildingSMART International Ltd. | Afrituð óbreytt með uppruna og leyfi, og aðeins notuð til að prófa BCF-skrár forritsins; forritið sjálft notar þau ekki. Breytt skemu má ekki dreifa |
| three.js 0.187 (þrívíddarteikning), dxf-parser 1.1 (DXF) | MIT | Frjálst að nota og dreifa með leyfistexta og tilkynningum |
| Planbestämmelsekatalog Boverket (innbyggt eintak, `presets/plan/`) | Opin gögn frá Boverket | Frjálst að nota og dreifa; tilgreina skal Boverket og Planbestämmelsekatalogen sem heimild |
| Loftslagsgagnagrunnur Boverket (sóttur eftir þörfum frá api.boverket.se, ekki í möppunni) | Opin gögn samkvæmt notkunarskilmálum Boverket (dnr 5913/2024, byggja á sænska API-leyfinu) | Frjáls til notkunar; Boverket og loftslagsgagnagrunnurinn skulu tilgreind sem heimild, vörumerkið aðeins í heimildartilvísun, og gögnin eru notuð á eigin ábyrgð |
| Tesseract og tesseract.js-core (les texta í myndum; sótt eftir þörfum, ekki í möppunni), tungumálagögn úr tessdata_best | Apache-2.0 (Tesseract, tesseract.js-core, tungumálagögn) | Sótt óbreytt frá jsDelivr, fest við útgáfu og gátsummu, og vistað í vafranum |
| plotly.js (sótt eftir þörfum fyrir plotly-myndrit), seaborn og plotly (Python-hjól frá PyPI, sótt eftir þörfum) | MIT (plotly.js, plotly), BSD-3-Clause (seaborn) | Sótt óbreytt frá jsDelivr og PyPI, fest við útgáfu og prófsummu, og vistað í vafranum |
| IfcOpenShell 0.9.1 (les, sannprófar og breytir IFC-líkönum í Python; sótt eftir þörfum sem WebAssembly-wheel-skjöl úr skrá IfcOpenShell sjálfs, ekki í möppunni) með OpenCASCADE-kjarnanum auk lark og isodate | LGPL-3.0 (IfcOpenShell; frumkóði á https://github.com/IfcOpenShell/IfcOpenShell), LGPL-2.1 með undantekningu (OpenCASCADE), MIT (lark), BSD-3-Clause (isodate) | Sótt óbreytt, læst við útgáfu og prófsummu, og vistað í vafranum. IfcOpenShell keyrir sem sjálfstæður Python-pakki í vinnuþræði og má skipta út fyrir aðra útgáfu; kóði forritsins tengist því ekki |
| ifctester 0.9.0 (IDS-prófun úr IfcOpenShell; í möppunni undir `vendor/ifctester/` með vefforritið `ifctester/webapp` fjarlægt úr wheel-skjalinu af Dataspatium 2026-11-06), með xmlschema 4.3.2 og elementpath 5.1.4 | LGPL-3.0 (ifctester; frumkóði á https://github.com/IfcOpenShell/IfcOpenShell/tree/v0.9.0/src/ifctester), MIT (xmlschema, elementpath) | ifctester er breytt LGPL-verk: breytingin (aðeins fjarlæging vefforritsins, RECORD endurskrifað) er tilgreind hér og í vendor/vendor.json, leyfistextarnir fylgja og frumkóðinn er skrárnar í wheel-skjalinu; prófsumma upprunans er í vendor-src. Keyrir sem sjálfstæður Python-pakki í vinnuþræði og má skipta út; kóði forritsins tengist því ekki |
| Reglur buildingSMART, ifc-gherkin-rules (úrval flutt yfir í Python forritsins í `python/dataspatium.py`) | MIT, Copyright (c) buildingSMART International Ltd | Frjálsar til notkunar og breytinga; höfundarréttartilkynningin og leyfistextinn standa við kóðann í skránni |

Spjaldið Grunnupplýsingar byggir á reglum Praxi, leiðbeininga BIM Alliance, endursögðum með eigin orðum; engir textar, gildalistar eða sniðmát úr Praxi eru í forritinu. IDS-skrár forritsins í `presets/ids/` eru skrifaðar af Dataspatium og falla undir leyfi forritsins.

Kóði Dataspatium tengist ekki R. R keyrir sem sérstakur túlkur í worker og skiptist á R-kóða, SQLite-skrám og myndum við
forritið gegnum skilaboð; það er sú tegund samdreifingar („mere aggregation“) sem GPL leyfir, og R-hlutarnir halda öllum
GPL-réttindum sínum fyrir þig sem notanda. Sýnigögn í `presets/` koma frá opnum uppruna og halda upprunalegum leyfum sínum (CC0
eða CC BY eftir hverri stofnun). Sænsku sveitarfélaga- og lénamörkin í `presets/geo/` eru *Digitala gränser* SCB undir CC0 1.0,
umreiknuð í lengd og breidd. Dönsku mörkin eru DAGI 1:500 000 frá Geodatastyrelsen (nú Klimadatastyrelsen), frjáls gögn
sem nota má og deila með tilvísun í heimild; þau norsku koma úr N1000 Kartdata frá Kartverket og þau finnsku frá Hagstofu
Finnlands, bæði undir CC BY 4.0 (heimild „© Kartverket“ og „Tilastokeskus / Hagstofa Finnlands“). Sjá `presets/geo/KALLA.md`. Gögn sem sótt eru úr opnu vefþjónustunum falla undir leyfi hvers
útgefanda, sem birtist með upprunanum í forritinu.

Loftmyndirnar í vali á bakgrunnskorti fylgja ekki forritinu: vafrinn þinn sækir myndirnar frá þjónustum útgefendanna þegar þú
velur þær, eftir samþykki. Allar þrjár eru undir CC BY 4.0: GeoDanmark ortofoto forår frá Klimadatastyrelsen (heimild „GeoDanmark
ortofoto forår © Klimadatastyrelsen“), Ortokuva frá Maanmittauslaitos („Ortokuva © Maanmittauslaitos“) og Grunnkort – Loftmynd frá
Náttúrufræðistofnun („Grunnkort – Loftmynd © Náttúrufræðistofnun“). Heimildin og leyfið birtast í horni kortsins og eiga að fylgja
mynd af kortinu sem þú notar áfram. Forstillingarnar eru í `presets/geodata/orthophotos.json`; sjá [kartor.md](kartor.md#loftmyndir).

Loftmyndir Lantmäteriet (Svíþjóð) eru lesnar úr skrám Lantmäteriet með lyklinum þínum og fylgja ekki heldur með forritinu. Þær eru CC BY
4.0 samkvæmt notkunarskilmálum Lantmäteriet fyrir verðmæt gagnasöfn, sem biðja um vöruheitið, ©Lantmäteriet, að upplýsingarnar hafi
verið unnar og leyfið; horn kortsins sýnir því "Ortofoto © Lantmäteriet (ár), unnin fyrir kortið (CC BY 4.0)".

## Dataregium og Dataspatium

[Dataregium OpenCDE server](https://github.com/marwiss/Dataregium) er sjálfstætt verk undir AGPL-3.0 og enginn hluti af Dataspatium. Sama manneskja á höfundarrétt beggja verkanna og heimilaði 2026-11-05 tvennt milli þeirra: Dataregium endurgerir útlit Dataspatium (hönnunarbreyturnar í `src/ui/design/tokens.css` og stílar íhlutanna eru afritaðir þar undir AGPL, svo að þau tvö líti út sem ein vara), og Dataspatium má nota kóða og tilföng úr Dataregium, til dæmis prófunarskrár, sýnitexta og API-lýsingar. Leyfi hvers verks gilda að öðru leyti óbreytt; allt annað sem þau eiga sameiginlegt (orðalisti, README-uppbygging, villukóðar, getuskjal) er endurskapað sem staðreyndir í hverri geymslu.
