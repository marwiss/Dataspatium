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

## Planer, bygninger og byggeprocessen

- **Planer:** svenske detaljplaner og oversigtsplaner efter Boverkets specifikationer læses, tegnes, redigeres, vises i 3D på terrænet
  og eksporteres; nordiske planer læses også.
- **Bygningsmodeller:** IFC i 3D med egenskaber, mængder, snit og sammenligning mellem versioner. Du modellerer med musen i en planvisning
  pr. etage (vægge, dæk, døre, vinduer og typer), med kode i Python eller med AI, og appen skriver native IFC. Hver ændring forhåndsvises
  og kontrolleres, før du godkender den.
- **Grunden og tilladelsen:** bygningen placeres på kortet og prøves mod planen, mens du modellerer, og *Ready for a building permit*
  samler kontrollerne før en ansøgning.
- **Byggepladsen:** kontrolplanen efter den svenske plan- og byggelov bliver kontrolpunkter i modellen, og telefonen læser modellen fra
  serveren og opretter sager med foto på byggepladsen.
- **AI:** spørg om modellen, lad AI'en foreslå ændringer eller bygge ud fra en beskrivelse, med din egen nøgle eller en model på din egen
  computer. AI'en foreslår; du godkender.

## Mod en server

Dataspatium er en klient til buildingSMART's åbne OpenCDE-API'er og virker med enhver server, der følger dem:

| API | Hvad appen gør |
|---|---|
| Foundation API 1.0 | Login med OAuth2 og PKCE, og hvad serveren tilbyder |
| BCF API 3.0 og 2.1 | Sager med kommentarer og visninger i 3D |
| Documents API 1.0 | Dokumenter og versioner som datasæt, og nye versioner tilbage |

[Dataregium](https://github.com/marwiss/Dataregium) er serveren, der er bygget sammen med appen. Dens udvidelser (informationscontainere
efter ISO 19650, ændringsforslag til modeller, IFC-grafen, geodata, kontrolplaner og administration) vises kun, når serveren angiver dem.
Serveren skal tillade CORS fra appens oprindelse og have appen registreret som offentlig klient.

## Niveauer og udgivelser

Appen har tre niveauer, der bygger på hinanden: *Documents* (data, analyse, diagrammer og dokumenter), *BIM + GIS* (også kort, planer,
grafer, modeller og sager) og *Experimental* (også modellering, AI og det nyeste). Et lavere niveau skjuler funktioner, men beholder alle
data. Udgivelserne er betaer fra én serie, og Dataspatium og Dataregium udgives samme dag; en klient og en server på samme niveau virker
sammen. Appen siger til, når der er en nyere udgivelse.

## Håndbogen og hjælpen

Alt om, hvordan appen bruges, står i håndbogen i appen, på syv sprog og med søgning: tryk på **?** øverst til højre eller **F1**. Der
findes også grundkurset, og **Ctrl+K** åbner kommandopaletten, der finder alt. Mange dialoger har deres egen ?-knap til det rette afsnit.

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

## Fejl og forslag

Rapportér fejl og ønsker som *Issues* her på GitHub, med browser, Dataspatiums version (under ?) og hvad du gjorde, men uden
personoplysninger og hemmeligheder. Hvordan bidrag modtages, står i [CONTRIBUTING.md](../../CONTRIBUTING.md).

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
