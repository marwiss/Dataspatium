[Svenska](../../README.md) · **Dansk** · [Norsk bokmål](../nb/README.md) · [Norsk nynorsk](../nn/README.md) · [Suomi](../fi/README.md) · [Íslenska](../is/README.md) · [English](../en/README.md)

<img src="../../src/ui/design/icon-192.png" alt="" width="64" height="64" align="left">

# Dataspatium OpenCDE-klient

Dataspatium er et program til data, planer og bygningsmodeller, som du åbner i din almindelige browser. Du henter en tabel, et kort,
en lokalplan, en IFC-model eller statistik fra en myndighed, bearbejder og kontrollerer den, laver diagrammer og rapporter og deler
resultatet. Alt sker på din egen computer, uden installation, konto eller server, og appen spørger, før den bruger internettet. Mod en
OpenCDE-server som [Dataregium](https://github.com/marwiss/Dataregium) deler du modeller, dokumenter og sager med et byggeprojekt.

![Dataspatium i tilstanden Bearbejd med en tabel over Sveriges kommuner](../images/bearbeta.png)

## Download og kom i gang

1. **Download.** Hent ZIP-filen under *Assets* i den [seneste udgivelse](https://github.com/marwiss/Dataspatium/releases/latest).
2. **Pak ud.** Højreklik og vælg *Udpak alle* (Windows) eller dobbeltklik (macOS). Appen virker ikke inde fra ZIP-filen.
3. **Åbn.** Dobbeltklik på `index.html`, og vælg Edge, Chrome eller Firefox, hvis Windows spørger. Første gang vælger du sprog, og
   derefter tilbydes **Grundkursus**, en gennemgang af alle tilstande med eksempeldata på omkring ti minutter.
4. **Hent data ind.** I tilstanden *Hent* slipper du en fil på fladen eller vælger *Example data* og klikker på *Importér*. En tabel
   viser først rækkerne og derefter kolonnerne med *Næste*.
5. **Arbejd videre.** Tilstandene øverst er trinene i arbejdet: *Håndter*, *Søg*, *Bearbejd*, *Kontrollér*, *Analysér*,
   *Visualisér*, *Eksportér* og *Del*.

Datasættene gemmes i browseren på din computer. Tag jævnligt en sikkerhedskopi under *Håndter > Arbejdsområde*; den er en ZIP-fil, der
kan gendannes på samme eller en anden computer. Appen findes også på nettet, <https://marwiss.github.io/Dataspatium/>, hvor den kan
installeres som selvstændig app og derefter virker uden net.

## Hvad der kræves

- Edge eller Chrome 120 eller nyere, eller Firefox 128 eller nyere, på Windows, macOS eller Linux. Safari understøttes ikke.
- Omkring 300 MB disk og 4 GB hukommelse (8 GB til store modeller). Ingen administratorrettigheder.
- Internet kun til det, du selv vælger, efter dit samtykke: åbne API'er og kort, en server, GitHub, en AI-tjeneste og dele, der hentes
  efter behov (Python, IfcOpenShell og flere R-pakker).

## Hvad du kan

- **Hent** filer i mere end halvtreds formater (tabeller, geodata, planer, modeller, punktskyer, dokumenter og billeder), statistik og
  geodata fra åbne API'er i Norden og Europa, databaser gennem en bro på computeren og data fra en telefon.
- **Håndter** datasættene i mapper og med tags, på stederne browseren, en mappe på computeren og en OpenCDE-server.
- **Søg** og list rækker uden kode.
- **Bearbejd** tabeller, kort, planer, grafer, modeller, dokumenter og billeder med knapper. Hvert trin gemmes i en opskrift, der kan
  fortrydes og køres igen på nye data.
- **Kontrollér** tabeller mod regler, modeller mod IFC-skemaet og IDS, kollisioner mellem bygningsdele, forskelle mellem versioner og
  planer mod forskrifterne.
- **Analysér** med R, Python, SQL, regulære udtryk og notesbøger, eller med statistikformularer, der skriver koden for dig.
- **Visualisér** med diagrammer, kort, dashboards og dokumenter ud fra skabeloner (Word, PDF, HTML, PowerPoint, Markdown og LaTeX).
- **Eksportér** filer til computeren og **Del** pakker, websider, GitHub, serveren og telefoner, altid efter en gennemgang af
  personoplysningerne.

## Digitale planer

![En digital oversigtsplan i Bearbejd med områderne på kortet og planens lag ved siden af](../images/oversiktsplan.png)

- **Svenske detaljplaner** efter den nationale specifikation 4.1 hentes fra Lantmäteriets geodataplatform, en kommunes WFS eller en
  fil og vises som plankort med Boverkets farver, betegnelser og signaturforklaring. Bestemmelserne læses mod Boverkets katalog over
  planbestemmelser.
- **En ny detaljplan:** tegn plangrænsen, anvendelsesområderne og egenskabsområderne med fastgørelse og nøjagtige mål, vælg
  bestemmelserne fra kataloget, og eksportér planen som en leverance.
- **Planen i 3D:** hvert område bliver et volumen op til den højeste tilladte højde, på Lantmäteriets højdemodel og med ortofoto eller
  baggrundskort på terrænet. Andre datasæt kan lægges på terrænet, og områder markeres med et rektangel.
- **Oversigtsplaner** efter Boverkets model: GeoPackage, planbeskrivelse og metadata holdes sammen som én plan. Vælg en stillingtagen,
  så markeres dens områder; klik på et område, så vises de stillingtagener, der gælder der. En ny oversigtsplan kan bygges med AI ud
  fra en beskrivelse.
- **Kontrollér** planen mod specifikationens krav og kataloget, i appen og på serveren, og åbn den i QGIS med appens stilarter.
  Planer fra de andre nordiske lande læses også.

![En detaljplan som plankort med Boverkets farver og betegnelser](../images/detaljplan.png)

## Bygningsmodeller og BIM

![En IFC-model i 3D i Bearbejd med inspektøren og modelleringsværktøjerne](../images/byggnadsmodell.png)

- **Se og forstå:** IFC2X3, IFC4 og IFC4X3 i 3D med etager, egenskaber, mængder, klassifikation, snit, visningsterning og gang gennem
  huset, og filtre efter system, ansvarlig part og status. DXF-tegninger læses også.
- **Modellér:** vægge, dæk, døre, vinduer og typer med lag tegnes i en planvisning pr. etage, med fastgørelse, nøjagtige mål og
  fortryd trin for trin. Inspektøren ændrer egenskaber, materialer og klassifikation. De samme operationer findes i Python
  (`dm_changeset`) og for AI'en. Hver ændring forhåndsvises, kontrolleres og godkendes af dig, og appen skriver native IFC med
  IfcOpenShell.
- **Kontrollér:** mod IFC-skemaet, IDS og buildingSMART's regler, kollisioner mellem bygningsdele og forskelle mellem versioner.
- **Grunden og tilladelsen:** placér bygningen på kortet, prøv den mod planen, mens du modellerer (placering, højde og bebygget
  areal), og saml grundlaget med *Ready for a building permit*.
- **Hele byggeprocessen:** klimaerklæring og materialeopgørelse ud fra modellen, kontrolplanen efter den svenske plan- og byggelov som
  kontrolpunkter i modellen og telefonen på byggepladsen. Modellen kan åbnes i FreeCAD eller Bonsai og flettes tilbage.
- **AI:** spørg om modellen, lad AI'en foreslå ændringer eller bygge ud fra en beskrivelse, med din egen nøgle eller en model på din
  egen computer. AI'en foreslår; du godkender.

## Dataregium og OpenCDE

[Dataregium](https://github.com/marwiss/Dataregium) er serveren, hvor et byggeprojekt samler sine modeller, dokumenter og sager, og den
er bygget sammen med appen. Med den:

- vises projektets informationscontainere efter ISO 19650 i *Håndter*, med id, status, revision og tilstand. Du henter en version,
  arbejder i appens kopi og sender en ny version eller et ændringsforslag tilbage, som serveren fletter;
- udpeger du problemer i 3D som sager, og telefonen opretter sager med foto på byggepladsen;
- prøves modeller og planer mod projektets informationskrav, og kontrolplaner signeres på serveren;
- spørger du serverens IFC-graf, henter projektets geodata og afslutter projektet med overdragelse til driften.

Appen følger buildingSMART's åbne OpenCDE-API'er og virker med enhver server, der gør det:

| API | Hvad appen gør |
|---|---|
| Foundation API 1.0 | Login med OAuth2 og PKCE, og hvad serveren tilbyder |
| BCF API 3.0 og 2.1 | Sager med kommentarer og visninger i 3D |
| Documents API 1.0 | Dokumenter og versioner som datasæt, og nye versioner tilbage |

Dataregiums udvidelser vises kun, når serveren angiver dem. Serveren skal tillade CORS fra appens oprindelse og have appen registreret
som offentlig klient.

## Niveauer og udgivelser

Appen har tre niveauer, der bygger på hinanden: *Documents* (data, analyse, diagrammer og dokumenter), *BIM + GIS* (også kort, planer,
grafer, modeller og sager) og *Experimental* (også modellering, AI og det nyeste). Et lavere niveau skjuler funktioner, men beholder alle
data. Udgivelserne er betaer fra én serie, og Dataspatium og Dataregium udgives samme dag; en klient og en server på samme niveau virker
sammen. Appen siger til, når der er en nyere udgivelse.

## Hjælp, fejl og forslag

Alt om, hvordan appen bruges, står i håndbogen i appen, på syv sprog og med søgning: tryk på **?** øverst til højre eller **F1**. Der
findes også grundkurset, og **Ctrl+K** åbner kommandopaletten, der finder alt. Mange dialoger har deres egen ?-knap til det rette afsnit.

Rapportér fejl og ønsker som *Issues* her på GitHub, med browser, Dataspatiums version (under ?) og hvad du gjorde, men uden
personoplysninger og hemmeligheder. Hvordan bidrag modtages, står i [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Sikkerhed og personoplysninger

- Ingen kald til nettet uden din handling og dit samtykke pr. formål. Opstarten spørger aldrig.
- Nøgler og adgangssætninger gemmes kun krypteret, aldrig i klartekst.
- Det, du gemmer, bliver i browseren, indtil du eksporterer eller deler det. Alt, der forlader appen, gennemgås først, og
  personoplysninger kan beholdes, pseudonymiseres eller fjernes i kopien.
- Trusselsmodellen og kontrollerne står i håndbogen under Sikkerhed. En sårbarhed rapporteres efter [SECURITY.md](../../SECURITY.md).

## Begrænsninger

- Appen skal åbnes fra en udpakket mappe eller en webserver.
- Webtjenester, der ikke tillader kald fra browsere (CORS), nås kun gennem broen.
- Hukommelsen sætter grænsen: et par millioner rækker pr. datasæt, og meget store modeller kan være for tunge for browseren.
- Fra en mappe kan R og Python ikke afbrydes midt i en beregning, kun genstartes.
- Hele appen er lavet til computere; på telefonen findes Dataspatium Mobil, <https://marwiss.github.io/Dataspatium/m/>.

## Udvikling

- En statisk webapp uden byggetrin og uden node.js, der kører fra `file://` eller fra en hvilken som helst statisk webserver, for
  eksempel `python -m http.server 8080 --bind 127.0.0.1`.
- Hvert datasæt er en SQLite-fil (sql.js) i IndexedDB. R kører i WebR og Python i Pyodide, begge i workers, og IFC læses med web-ifc
  og IfcOpenShell.
- Al appens egen kode er klassiske scripts i rækkefølgen i `src/boot.js`; tredjepartsdele hentes med `python tools/fetch_vendor.py`
  og `python tools/wrap_assets.py`.
- Testene køres med `powershell -File tools/run-tests.ps1` eller `tools/run-tests.sh` i headless Edge og Firefox og går aldrig mod
  nettet.

## Licens

Dataspatiums egen kode, dokumentation og forudindstillinger er licenseret under [PolyForm Strict 1.0.0](../../LICENSE): frie at bruge
til ikke-kommercielle formål, også i myndigheder og offentlige institutioner, men ikke at ændre eller videredistribuere uden skriftlig
tilladelse. Licensgiver er ophavspersonen bag GitHub-kontoen [marwiss](https://github.com/marwiss). Indstillingsfilen
`dataspatium.config.js` har licensen 0BSD. Tredjepartsdelene i `vendor/` har deres egne licenser, se
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md); R og de GPL-licenserede R-pakker distribueres uændrede.
