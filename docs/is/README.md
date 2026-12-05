[Svenska](../../README.md) · [Dansk](../da/README.md) · [Norsk bokmål](../nb/README.md) · [Norsk nynorsk](../nn/README.md) · [Suomi](../fi/README.md) · **Íslenska** · [English](../en/README.md)

<img src="../../src/ui/design/icon-192.png" alt="" width="64" height="64" align="left">

# Dataspatium OpenCDE-biðlari

Dataspatium er forrit fyrir gögn, skipulag og byggingarlíkön sem þú opnar í venjulega vafranum þínum. Þú sækir töflu, kort,
deiliskipulag, IFC-líkan eða tölfræði frá stjórnvaldi, vinnur úr því og athugar það, gerir gröf og skýrslur og deilir niðurstöðunni.
Allt gerist í þinni eigin tölvu, án uppsetningar, aðgangs eða netþjóns, og forritið spyr áður en það notar netið. Gegnum
OpenCDE-netþjón eins og [Dataregium](https://github.com/marwiss/Dataregium) deilir þú líkönum, skjölum og málum með byggingarverkefni.

![Dataspatium í hamnum Vinna með töflu yfir sveitarfélög í Svíþjóð](../images/bearbeta.png)

## Sæktu og byrjaðu

1. **Sæktu.** Náðu í ZIP-skrána undir *Assets* í [nýjustu útgáfunni](https://github.com/marwiss/Dataspatium/releases/latest).
2. **Afþjappaðu.** Hægrismelltu og veldu *Extract all* (Windows) eða tvísmelltu (macOS). Forritið virkar ekki innan úr ZIP-skránni.
3. **Opnaðu.** Tvísmelltu á `index.html` og veldu Edge, Chrome eða Firefox ef Windows spyr. Í fyrsta sinn velurðu tungumál, og síðan
   er boðið upp á **Grunnnámskeið**, yfirferð um alla hamina með sýnigögnum á um tíu mínútum.
4. **Sæktu gögn.** Í hamnum *Sækja* sleppirðu skrá á flötinn eða velur *Example data* og smellir á *Flytja inn*. Tafla sýnir fyrst
   raðirnar og síðan dálkana með *Áfram*.
5. **Haltu áfram.** Hamirnir efst eru skref vinnunnar: *Umsjón*, *Leita*, *Vinna*, *Athuga*, *Greina*, *Myndgera*, *Flytja út* og
   *Deila*.

Gagnasöfnin eru geymd í vafranum í tölvunni þinni. Taktu reglulega afrit undir *Umsjón > Vinnusvæði*; það er ZIP-skrá sem má
endurheimta í sömu eða annarri tölvu. Forritið er líka á vefnum, <https://marwiss.github.io/Dataspatium/>, þar sem má setja það upp sem
sjálfstætt forrit og þá virkar það án nets.

## Hvað þarf

- Edge eða Chrome 120 eða nýrri, eða Firefox 128 eða nýrri, á Windows, macOS eða Linux. Safari er ekki stutt.
- Um 300 MB diskpláss og 4 GB minni (8 GB fyrir stór líkön). Engin stjórnandaréttindi.
- Netið aðeins fyrir það sem þú velur sjálf(ur), eftir samþykki þitt: opin API og kort, netþjónn, GitHub, gervigreindarþjónusta og
  hlutar sem sóttir eru eftir þörfum (Python, IfcOpenShell og fleiri R-pakkar).

## Hvað þú getur gert

- **Sækja** skrár á meira en fimmtíu sniðum (töflur, landupplýsingar, skipulag, líkön, punktaský, skjöl og myndir), tölfræði og
  landupplýsingar úr opnum API á Norðurlöndum og í Evrópu, gagnagrunna gegnum brú í tölvunni og gögn úr síma.
- **Umsjón** með gagnasöfnunum í möppum og með merkjum, á stöðunum vafrinn, mappa í tölvunni og OpenCDE-netþjónn.
- **Leita** og lista raðir án kóða.
- **Vinna** með töflur, kort, skipulag, net, líkön, skjöl og myndir með hnöppum. Hvert skref er geymt í uppskrift sem má afturkalla og
  keyra aftur á ný gögn.
- **Athuga** töflur gagnvart reglum, líkön gagnvart IFC-skemanu og IDS, árekstra milli byggingarhluta, mun milli útgáfa og skipulag
  gagnvart reglugerðum.
- **Greina** með R, Python, SQL, reglulegum segðum og minnisbókum, eða með tölfræðieyðublöðum sem skrifa kóðann fyrir þig.
- **Myndgera** með gröfum, kortum, mælaborðum og skjölum úr sniðmátum (Word, PDF, HTML, PowerPoint, Markdown og LaTeX).
- **Flytja út** skrár í tölvuna og **Deila** pökkum, vefsíðum, á GitHub, netþjóninn og síma, alltaf eftir yfirferð persónuupplýsinga.

## Stafrænt skipulag

![Stafrænt aðalskipulag í hamnum Vinna, með svæðin á kortinu og lög skipulagsins við hliðina](../images/oversiktsplan.png)

- **Sænsk deiliskipulög** samkvæmt landsforskrift 4.1 eru sótt af landupplýsingavettvangi Lantmäteriet, WFS-þjónustu sveitarfélags
  eða úr skrá og sýnd sem skipulagsuppdráttur með litum, táknum og skýringum Boverket. Ákvæðin eru lesin gagnvart ákvæðaskrá Boverket.
- **Nýtt deiliskipulag:** teiknaðu skipulagsmörkin, landnotkunarreitina og eiginleikareitina með festingu og nákvæmum málum, veldu
  ákvæðin úr skránni og fluttu skipulagið út sem afhendingu.
- **Skipulagið í 3D:** hver reitur verður rúmmál upp að hæstu leyfðu hæð, á hæðarlíkani Lantmäteriet og með loftmynd eða bakgrunnskorti
  á landinu. Önnur gagnasöfn má leggja á landið, og reiti má velja með rétthyrningi.
- **Aðalskipulög** samkvæmt líkani Boverket: GeoPackage, greinargerð og lýsigögn eru höfð saman sem eitt skipulag. Veldu stefnumið og
  svæði þess eru merkt; smelltu á svæði og stefnumiðin sem gilda þar eru sýnd. Nýtt aðalskipulag má byggja með gervigreind eftir
  lýsingu.
- **Athugaðu** skipulagið gagnvart kröfum forskriftarinnar og skránni, í forritinu og á netþjóninum, og opnaðu það í QGIS með stílum
  forritsins. Skipulög frá hinum Norðurlöndunum eru líka lesin.

![Deiliskipulag sem skipulagsuppdráttur með litum og táknum Boverket](../images/detaljplan.png)

## Byggingarlíkön og BIM

![IFC-líkan í 3D í hamnum Vinna, með skoðaranum og líkanagerðartólunum](../images/byggnadsmodell.png)

- **Sjá og skilja:** IFC2X3, IFC4 og IFC4X3 í 3D með hæðum, eiginleikum, magni, flokkun, sniðum, sýnarkubbi og göngu í gegnum húsið,
  og síum eftir kerfi, ábyrgum aðila og stöðu. DXF-teikningar eru líka lesnar.
- **Móta:** veggir, plötur, hurðir, gluggar og gerðir með lögum eru teiknuð í grunnmyndarsýn fyrir hverja hæð, með festingu,
  nákvæmum málum og afturköllun skref fyrir skref. Skoðarinn breytir eiginleikum, efnum og flokkun. Sömu aðgerðir eru í Python
  (`dm_changeset`) og fyrir gervigreindina. Hver breyting er forskoðuð, athuguð og samþykkt af þér, og forritið skrifar upprunalegt
  IFC með IfcOpenShell.
- **Athuga:** gagnvart IFC-skemanu, IDS og reglum buildingSMART, árekstra milli byggingarhluta og mun milli útgáfa.
- **Lóðin og leyfið:** settu bygginguna á kortið, prófaðu hana gagnvart skipulaginu meðan þú mótar (staðsetning, hæð og
  byggingarflötur) og safnaðu gögnunum saman með *Ready for a building permit*.
- **Allt byggingarferlið:** loftslagsyfirlýsing og efnisskrá úr líkaninu, eftirlitsáætlun samkvæmt sænskum skipulags- og
  byggingarlögum sem eftirlitsliðir í líkaninu og síminn á byggingarstaðnum. Líkanið má opna í FreeCAD eða Bonsai og sameina til baka.
- **Gervigreind:** spurðu um líkanið, láttu gervigreindina leggja til breytingar eða byggja eftir lýsingu, með þínum eigin lykli eða
  líkani í þinni eigin tölvu. Gervigreindin leggur til; þú samþykkir.

## Dataregium og OpenCDE

[Dataregium](https://github.com/marwiss/Dataregium) er netþjónninn þar sem byggingarverkefni safnar saman líkönum sínum, skjölum og
málum, og hann er smíðaður með forritinu. Með honum:

- sjást upplýsingagámar verkefnisins samkvæmt ISO 19650 í *Umsjón*, með auðkenni, stöðu, endurskoðun og ástandi. Þú sækir útgáfu,
  vinnur í afriti forritsins og sendir til baka nýja útgáfu eða breytingatillögu sem netþjónninn sameinar;
- bendir þú á vandamál í 3D sem mál, og síminn stofnar mál með ljósmynd á byggingarstaðnum;
- eru líkön og skipulög prófuð gagnvart upplýsingakröfum verkefnisins, og eftirlitsáætlanir eru undirritaðar á netþjóninum;
- spyrð þú IFC-net netþjónsins, sækir landupplýsingar verkefnisins og lýkur verkefninu með afhendingu til rekstrar.

Forritið fylgir opnum OpenCDE-API buildingSMART og virkar með hverjum netþjóni sem gerir það:

| API | Hvað forritið gerir |
|---|---|
| Foundation API 1.0 | Innskráning með OAuth2 og PKCE, og hvað netþjónninn býður |
| BCF API 3.0 og 2.1 | Mál með athugasemdum og sýnum í 3D |
| Documents API 1.0 | Skjöl og útgáfur sem gagnasöfn, og nýjar útgáfur til baka |

Viðbætur Dataregium eru aðeins sýndar þegar netþjónninn tilgreinir þær. Netþjónninn þarf að leyfa CORS frá uppruna forritsins og hafa
forritið skráð sem opinberan biðlara.

## Stig og útgáfur

Forritið hefur þrjú stig sem byggja hvert á öðru: *Documents* (gögn, greining, gröf og skjöl), *BIM + GIS* (líka kort, skipulag, net,
líkön og mál) og *Experimental* (líka líkanagerð, gervigreind og það nýjasta). Lægra stig felur aðgerðir en heldur öllum gögnum.
Útgáfurnar eru betur úr einni röð, og Dataspatium og Dataregium koma út sama dag; biðlari og netþjónn á sama stigi virka saman.
Forritið segir frá þegar nýrri útgáfa er til.

## Hjálp, villur og tillögur

Allt um hvernig forritið er notað er í handbókinni í forritinu, á sjö tungumálum og með leit: ýttu á **?** efst til hægri eða **F1**.
Þar er líka grunnnámskeiðið, og **Ctrl+K** opnar skipanaspjaldið sem finnur allt. Margir gluggar hafa eigin ?-hnapp að réttum kafla.

Tilkynntu villur og óskir sem *Issues* hér á GitHub, með vafra, útgáfu Dataspatium (undir ?) og hvað þú gerðir, en án
persónuupplýsinga og leyndarmála. Hvernig framlögum er tekið kemur fram í [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Öryggi og persónuupplýsingar

- Engin köll á netið án aðgerðar þinnar og samþykkis fyrir hvern tilgang. Ræsingin spyr aldrei.
- Lyklar og lykilsetningar eru aðeins geymd dulkóðuð, aldrei í ljósum texta.
- Það sem þú vistar er í vafranum þar til þú flytur það út eða deilir því. Allt sem fer úr forritinu er yfirfarið fyrst, og
  persónuupplýsingum má halda, gera þær gerviauðkenndar eða fjarlægja úr afritinu.
- Ógnarlíkanið og varnirnar eru í handbókinni undir Öryggi. Veikleiki er tilkynntur samkvæmt [SECURITY.md](../../SECURITY.md).

## Takmarkanir

- Forritið verður að opna úr afþjappaðri möppu eða af vefþjóni.
- Vefþjónustur sem leyfa ekki köll úr vöfrum (CORS) nást aðeins gegnum brúna.
- Minnið setur mörkin: nokkrar milljónir raða í gagnasafni, og mjög stór líkön geta verið of þung fyrir vafrann.
- Úr möppu er ekki hægt að stöðva R og Python í miðjum útreikningi, aðeins endurræsa.
- Allt forritið er gert fyrir tölvur; í símanum er Dataspatium Farsími, <https://marwiss.github.io/Dataspatium/m/>.

## Þróun

- Kyrrstætt vefforrit án smíðaskrefs og án node.js, sem keyrir frá `file://` eða af hvaða kyrrstæða vefþjóni sem er, til dæmis
  `python -m http.server 8080 --bind 127.0.0.1`.
- Hvert gagnasafn er SQLite-skrá (sql.js) í IndexedDB. R keyrir í WebR og Python í Pyodide, hvort tveggja í workers, og IFC er lesið
  með web-ifc og IfcOpenShell.
- Allur eigin kóði forritsins er klassísk skriftu í röðinni í `src/boot.js`; hlutar frá þriðja aðila eru sóttir með
  `python tools/fetch_vendor.py` og `python tools/wrap_assets.py`.
- Prófin eru keyrð með `powershell -File tools/run-tests.ps1` eða `tools/run-tests.sh` í headless Edge og Firefox og fara aldrei á
  netið.

## Leyfi

Eigin kóði, skjölun og forstillingar Dataspatium eru með leyfinu [PolyForm Strict 1.0.0](../../LICENSE): frjáls til notkunar í
óviðskiptalegum tilgangi, einnig hjá stjórnvöldum og opinberum stofnunum, en ekki til að breyta eða dreifa áfram án skriflegs leyfis.
Leyfisveitandi er höfundurinn að baki GitHub-aðganginum [marwiss](https://github.com/marwiss). Stillingaskráin `dataspatium.config.js`
er með leyfinu 0BSD. Hlutar frá þriðja aðila í `vendor/` hafa eigin leyfi, sjá
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md); R og GPL-leyfðir R-pakkar eru dreifðir óbreyttir.
