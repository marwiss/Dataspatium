[Svenska](../../README.md) · [Dansk](../da/README.md) · **Norsk bokmål** · [Norsk nynorsk](../nn/README.md) · [Suomi](../fi/README.md) · [Íslenska](../is/README.md) · [English](../en/README.md)

<img src="../../src/ui/design/icon-192.png" alt="" width="64" height="64" align="left">

# Dataspatium OpenCDE-klient

Dataspatium er et program for data, planer og bygningsmodeller som du åpner i den vanlige nettleseren din. Du henter inn en tabell,
et kart, en reguleringsplan, en IFC-modell eller statistikk fra en myndighet, bearbeider og kontrollerer den, lager diagrammer og
rapporter og deler resultatet. Alt skjer på din egen datamaskin, uten installasjon, konto eller server, og appen spør før den bruker
internett. Mot en OpenCDE-server som [Dataregium](https://github.com/marwiss/Dataregium) deler du modeller, dokumenter og saker med
et byggeprosjekt.

![Dataspatium i modusen Bearbeid med en tabell over Sveriges kommuner](../images/bearbeta.png)

## Last ned og kom i gang

1. **Last ned.** Hent ZIP-filen under *Assets* i den [siste utgivelsen](https://github.com/marwiss/Dataspatium/releases/latest).
2. **Pakk ut.** Høyreklikk og velg *Pakk ut alle* (Windows) eller dobbeltklikk (macOS). Appen virker ikke inne fra ZIP-filen.
3. **Åpne.** Dobbeltklikk på `index.html`, og velg Edge, Chrome eller Firefox hvis Windows spør. Første gang velger du språk, og
   deretter tilbys **Grunnkurs**, en gjennomgang av alle modusene med eksempeldata på omtrent ti minutter.
4. **Hent inn data.** I modusen *Hent* slipper du en fil på flaten eller velger *Example data* og klikker på *Importer*. En tabell
   viser først radene og deretter kolonnene med *Neste*.
5. **Arbeid videre.** Modusene øverst er stegene i arbeidet: *Håndter*, *Søk*, *Bearbeid*, *Kontroller*, *Analyser*, *Visualiser*,
   *Eksporter* og *Del*.

Datasettene lagres i nettleseren på datamaskinen din. Ta jevnlig en sikkerhetskopi under *Håndter > Arbeidsområde*; den er en ZIP-fil
som kan gjenopprettes på samme eller en annen datamaskin. Appen finnes også på nettet, <https://marwiss.github.io/Dataspatium/>, der
den kan installeres som egen app og deretter virker uten nett.

## Hva som kreves

- Edge eller Chrome 120 eller nyere, eller Firefox 128 eller nyere, på Windows, macOS eller Linux. Safari støttes ikke.
- Omtrent 300 MB disk og 4 GB minne (8 GB for store modeller). Ingen administratorrettigheter.
- Internett bare for det du selv velger, etter ditt samtykke: åpne API-er og kart, en server, GitHub, en AI-tjeneste og deler som
  hentes ved behov (Python, IfcOpenShell og flere R-pakker).

## Hva du kan gjøre

- **Hent** filer i mer enn femti formater (tabeller, geodata, planer, modeller, punktskyer, dokumenter og bilder), statistikk og
  geodata fra åpne API-er i Norden og Europa, databaser gjennom en bro på datamaskinen og data fra en telefon.
- **Håndter** datasettene i mapper og med tagger, på stedene nettleseren, en mappe på datamaskinen og en OpenCDE-server.
- **Søk** og list rader uten kode.
- **Bearbeid** tabeller, kart, planer, grafer, modeller, dokumenter og bilder med knapper. Hvert steg lagres i en oppskrift som kan
  angres og kjøres igjen på nye data.
- **Kontroller** tabeller mot regler, modeller mot IFC-skjemaet og IDS, kollisjoner mellom bygningsdeler, forskjeller mellom versjoner
  og planer mot forskriftene.
- **Analyser** med R, Python, SQL, regulære uttrykk og notatbøker, eller med statistikkskjemaer som skriver koden for deg.
- **Visualiser** med diagrammer, kart, dashbord og dokumenter fra maler (Word, PDF, HTML, PowerPoint, Markdown og LaTeX).
- **Eksporter** filer til datamaskinen og **Del** pakker, nettsider, GitHub, serveren og telefoner, alltid etter en gjennomgang av
  personopplysningene.

## Digitale planer

![En digital oversiktsplan i Bearbeid med områdene i kartet og planens lag ved siden av](../images/oversiktsplan.png)

- **Svenske detaljplaner** etter den nasjonale spesifikasjonen 4.1 hentes fra Lantmäteriets geodataplattform, en kommunes WFS eller en
  fil og vises som plankart med Boverkets farger, betegnelser og tegnforklaring. Bestemmelsene leses mot Boverkets katalog over
  planbestemmelser.
- **En ny detaljplan:** tegn plangrensen, arealformålene og egenskapsområdene med festing og nøyaktige mål, velg bestemmelsene fra
  katalogen og eksporter planen som en leveranse.
- **Planen i 3D:** hvert område blir et volum opp til høyeste tillatte høyde, på Lantmäteriets høydemodell og med ortofoto eller
  bakgrunnskart på terrenget. Andre datasett kan legges på terrenget, og områder markeres med et rektangel.
- **Oversiktsplaner** etter Boverkets modell: GeoPackage, planbeskrivelse og metadata holdes sammen som én plan. Velg et standpunkt,
  så markeres områdene, og klikk på et område, så vises standpunktene som gjelder der. En ny oversiktsplan kan bygges med AI ut fra
  en beskrivelse.
- **Kontroller** planen mot spesifikasjonens krav og katalogen, i appen og på serveren, og åpne den i QGIS med appens stiler. Planer
  fra de andre nordiske landene leses også.

![En detaljplan som plankart med Boverkets farger og betegnelser](../images/detaljplan.png)

## Bygningsmodeller og BIM

![En IFC-modell i 3D i Bearbeid med inspektøren og modelleringsverktøyene](../images/byggnadsmodell.png)

- **Se og forstå:** IFC2X3, IFC4 og IFC4X3 i 3D med etasjer, egenskaper, mengder, klassifikasjon, snitt, visningskube og gange gjennom
  huset, og filtre etter system, ansvarlig part og status. DXF-tegninger leses også.
- **Modeller:** vegger, dekker, dører, vinduer og typer med sjikt tegnes i en planvisning per etasje, med festing, nøyaktige mål og
  angre steg for steg. Inspektøren endrer egenskaper, materialer og klassifikasjon. De samme operasjonene finnes i Python
  (`dm_changeset`) og for AI-en. Hver endring forhåndsvises, kontrolleres og godkjennes av deg, og appen skriver native IFC med
  IfcOpenShell.
- **Kontroller:** mot IFC-skjemaet, IDS og buildingSMARTs regler, kollisjoner mellom bygningsdeler og forskjeller mellom versjoner.
- **Tomten og tillatelsen:** plasser bygningen på kartet, prøv den mot planen mens du modellerer (plassering, høyde og bebygd areal)
  og samle grunnlaget med *Ready for a building permit*.
- **Hele byggeprosessen:** klimaerklæring og materialkartlegging fra modellen, kontrollplanen etter den svenske plan- og bygningsloven
  som kontrollpunkter i modellen og telefonen på byggeplassen. Modellen kan åpnes i FreeCAD eller Bonsai og flettes tilbake.
- **AI:** spør om modellen, la AI-en foreslå endringer eller bygge ut fra en beskrivelse, med din egen nøkkel eller en modell på din
  egen datamaskin. AI-en foreslår; du godkjenner.

## Dataregium og OpenCDE

[Dataregium](https://github.com/marwiss/Dataregium) er serveren der et byggeprosjekt samler modellene, dokumentene og sakene sine, og den
er bygget sammen med appen. Med den:

- vises prosjektets informasjonscontainere etter ISO 19650 i *Håndter*, med id, status, revisjon og tilstand. Du henter en versjon,
  arbeider i appens kopi og sender tilbake en ny versjon eller et endringsforslag som serveren fletter;
- peker du ut problemer i 3D som saker, og telefonen oppretter saker med foto på byggeplassen;
- prøves modeller og planer mot prosjektets informasjonskrav, og kontrollplaner signeres på serveren;
- spør du serverens IFC-graf, henter prosjektets geodata og avslutter prosjektet med overlevering til forvaltningen.

Appen følger buildingSMARTs åpne OpenCDE-API-er og virker med enhver server som gjør det:

| API | Hva appen gjør |
|---|---|
| Foundation API 1.0 | Innlogging med OAuth2 og PKCE, og hva serveren tilbyr |
| BCF API 3.0 og 2.1 | Saker med kommentarer og visninger i 3D |
| Documents API 1.0 | Dokumenter og versjoner som datasett, og nye versjoner tilbake |

Dataregiums utvidelser vises bare når serveren oppgir dem. Serveren må tillate CORS fra appens opprinnelse og ha appen registrert som
offentlig klient.

## Nivåer og utgivelser

Appen har tre nivåer som bygger på hverandre: *Documents* (data, analyse, diagrammer og dokumenter), *BIM + GIS* (også kart, planer,
grafer, modeller og saker) og *Experimental* (også modellering, AI og det nyeste). Et lavere nivå skjuler funksjoner, men beholder alle
data. Utgivelsene er betaer fra én serie, og Dataspatium og Dataregium gis ut samme dag; en klient og en server på samme nivå virker
sammen. Appen sier fra når det finnes en nyere utgivelse.

## Hjelp, feil og forslag

Alt om hvordan appen brukes, står i håndboken i appen, på sju språk og med søk: trykk på **?** øverst til høyre eller **F1**. Der finnes
også grunnkurset, og **Ctrl+K** åpner kommandopaletten, som finner alt. Mange dialoger har sin egen ?-knapp til riktig avsnitt.

Rapporter feil og ønsker som *Issues* her på GitHub, med nettleser, Dataspatiums versjon (under ?) og hva du gjorde, men uten
personopplysninger og hemmeligheter. Hvordan bidrag tas imot, står i [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Sikkerhet og personopplysninger

- Ingen kall til nettet uten din handling og ditt samtykke per formål. Oppstarten spør aldri.
- Nøkler og passordfraser lagres bare kryptert, aldri i klartekst.
- Det du lagrer, blir i nettleseren til du eksporterer eller deler det. Alt som forlater appen, gjennomgås først, og personopplysninger
  kan beholdes, pseudonymiseres eller fjernes i kopien.
- Trusselmodellen og kontrollene står i håndboken under Sikkerhet. En sårbarhet rapporteres etter [SECURITY.md](../../SECURITY.md).

## Begrensninger

- Appen må åpnes fra en utpakket mappe eller en webserver.
- Nettjenester som ikke tillater kall fra nettlesere (CORS), nås bare gjennom broen.
- Minnet setter grensen: et par millioner rader per datasett, og svært store modeller kan være for tunge for nettleseren.
- Fra en mappe kan R og Python ikke avbrytes midt i en beregning, bare startes på nytt.
- Hele appen er laget for datamaskiner; på telefonen finnes Dataspatium Mobil, <https://marwiss.github.io/Dataspatium/m/>.

## Utvikling

- En statisk webapp uten byggetrinn og uten node.js, som kjører fra `file://` eller fra en hvilken som helst statisk webserver, for
  eksempel `python -m http.server 8080 --bind 127.0.0.1`.
- Hvert datasett er en SQLite-fil (sql.js) i IndexedDB. R kjører i WebR og Python i Pyodide, begge i workers, og IFC leses med web-ifc
  og IfcOpenShell.
- All appens egen kode er klassiske skript i rekkefølgen i `src/boot.js`; tredjepartsdeler hentes med `python tools/fetch_vendor.py`
  og `python tools/wrap_assets.py`.
- Testene kjøres med `powershell -File tools/run-tests.ps1` eller `tools/run-tests.sh` i headless Edge og Firefox og går aldri mot
  nettet.

## Lisens

Dataspatiums egen kode, dokumentasjon og forhåndsinnstillinger er lisensiert under [PolyForm Strict 1.0.0](../../LICENSE): fri til
bruk for ikke-kommersielle formål, også i myndigheter og offentlige institusjoner, men ikke til å endre eller spre videre uten skriftlig
tillatelse. Lisensgiver er opphavspersonen bak GitHub-kontoen [marwiss](https://github.com/marwiss). Innstillingsfilen
`dataspatium.config.js` har lisensen 0BSD. Tredjepartsdelene i `vendor/` har sine egne lisenser, se
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md); R og de GPL-lisensierte R-pakkene distribueres uendret.
