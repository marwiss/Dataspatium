[Svenska](../../README.md) · [Dansk](../da/README.md) · [Norsk bokmål](../nb/README.md) · **Norsk nynorsk** · [Suomi](../fi/README.md) · [Íslenska](../is/README.md) · [English](../en/README.md)

<img src="../../src/ui/design/icon-192.png" alt="" width="64" height="64" align="left">

# Dataspatium OpenCDE-klient

Dataspatium er eit program for data, planar og bygningsmodellar som du opnar i den vanlege nettlesaren din. Du hentar inn ein tabell,
eit kart, ein reguleringsplan, ein IFC-modell eller statistikk frå ei styresmakt, bearbeider og kontrollerer han, lagar diagram og
rapportar og deler resultatet. Alt skjer på din eigen datamaskin, utan installasjon, konto eller tenar, og appen spør før han brukar
internett. Mot ein OpenCDE-tenar som [Dataregium](https://github.com/marwiss/Dataregium) deler du modellar, dokument og saker med eit
byggjeprosjekt.

![Dataspatium i modusen Bearbeid med ein tabell over kommunane i Sverige](../images/bearbeta.png)

## Last ned og kom i gang

1. **Last ned.** Hent ZIP-fila under *Assets* i den [siste utgåva](https://github.com/marwiss/Dataspatium/releases/latest).
2. **Pakk ut.** Høgreklikk og vel *Pakk ut alle* (Windows) eller dobbeltklikk (macOS). Appen verkar ikkje inne frå ZIP-fila.
3. **Opna.** Dobbeltklikk på `index.html`, og vel Edge, Chrome eller Firefox om Windows spør. Første gongen vel du språk, og deretter
   blir **Grunnkurs** tilbode, ein gjennomgang av alle modusane med dømedata på om lag ti minutt.
4. **Hent inn data.** I modusen *Hent* slepper du ei fil på flata eller vel *Example data* og klikkar på *Importer*. Ein tabell viser
   først radene og deretter kolonnane med *Neste*.
5. **Arbeid vidare.** Modusane øvst er stega i arbeidet: *Handter*, *Søk*, *Bearbeid*, *Kontroller*, *Analyser*, *Visualiser*,
   *Eksporter* og *Del*.

Datasetta blir lagra i nettlesaren på datamaskina di. Ta jamleg ein tryggingskopi under *Handter > Arbeidsområde*; han er ei ZIP-fil
som kan gjenopprettast på same eller ei anna datamaskin. Appen finst òg på nettet, <https://marwiss.github.io/Dataspatium/>, der han
kan installerast som eigen app og deretter verkar utan nett.

## Kva som trengst

- Edge eller Chrome 120 eller nyare, eller Firefox 128 eller nyare, på Windows, macOS eller Linux. Safari er ikkje støtta.
- Om lag 300 MB disk og 4 GB minne (8 GB for store modellar). Ingen administratorrettar.
- Internett berre for det du sjølv vel, etter samtykket ditt: opne API-ar og kart, ein tenar, GitHub, ei KI-teneste og delar som blir
  henta ved behov (Python, IfcOpenShell og fleire R-pakkar).

## Kva du kan gjere

- **Hent** filer i meir enn femti format (tabellar, geodata, planar, modellar, punktskyer, dokument og bilete), statistikk og geodata
  frå opne API-ar i Norden og Europa, databasar gjennom ei bru på datamaskina og data frå ein telefon.
- **Handter** datasetta i mapper og med taggar, på stadene nettlesaren, ei mappe på datamaskina og ein OpenCDE-tenar.
- **Søk** og list rader utan kode.
- **Bearbeid** tabellar, kart, planar, grafar, modellar, dokument og bilete med knappar. Kvart steg blir lagra i ei oppskrift som kan
  angrast og køyrast att på nye data.
- **Kontroller** tabellar mot reglar, modellar mot IFC-skjemaet og IDS, kollisjonar mellom bygningsdelar, skilnader mellom versjonar og
  planar mot forskriftene.
- **Analyser** med R, Python, SQL, regulære uttrykk og notatbøker, eller med statistikkskjema som skriv koden for deg.
- **Visualiser** med diagram, kart, dashbord og dokument frå malar (Word, PDF, HTML, PowerPoint, Markdown og LaTeX).
- **Eksporter** filer til datamaskina og **Del** pakkar, nettsider, GitHub, tenaren og telefonar, alltid etter ein gjennomgang av
  personopplysningane.

## Digitale planar

![Ein digital oversiktsplan i Bearbeid med områda i kartet og laga i planen ved sida av](../images/oversiktsplan.png)

- **Svenske detaljplanar** etter den nasjonale spesifikasjonen 4.1 blir henta frå geodataplattforma til Lantmäteriet, WFS-en til ein
  kommune eller ei fil og viste som plankart med fargane, nemningane og teiknforklaringa til Boverket. Føresegnene blir lesne mot
  katalogen til Boverket over planføresegner.
- **Ein ny detaljplan:** teikn plangrensa, arealføremåla og eigenskapsområda med festing og nøyaktige mål, vel føresegnene frå
  katalogen og eksporter planen som ein leveranse.
- **Planen i 3D:** kvart område blir eit volum opp til høgaste tillatne høgd, på høgdmodellen til Lantmäteriet og med ortofoto eller
  bakgrunnskart på terrenget. Andre datasett kan leggjast på terrenget, og område blir merkte med eit rektangel.
- **Oversiktsplanar** etter modellen til Boverket: GeoPackage, planskildring og metadata blir haldne saman som éin plan. Vel eit
  standpunkt, så blir områda merkte, og klikk på eit område, så blir standpunkta som gjeld der, viste. Ein ny oversiktsplan kan
  byggjast med KI ut frå ei skildring.
- **Kontroller** planen mot krava i spesifikasjonen og katalogen, i appen og på tenaren, og opna han i QGIS med stilane til appen.
  Planar frå dei andre nordiske landa blir òg lesne.

![Ein detaljplan som plankart med fargane og nemningane til Boverket](../images/detaljplan.png)

## Bygningsmodellar og BIM

![Ein IFC-modell i 3D i Bearbeid med inspektøren og modelleringsverktøya](../images/byggnadsmodell.png)

- **Sjå og forstå:** IFC2X3, IFC4 og IFC4X3 i 3D med etasjar, eigenskapar, mengder, klassifikasjon, snitt, visingskube og gonge gjennom
  huset, og filter etter system, ansvarleg part og status. DXF-teikningar blir òg lesne.
- **Modeller:** veggar, dekke, dører, vindauge og typar med sjikt blir teikna i ei planvising per etasje, med festing, nøyaktige mål
  og angre steg for steg. Inspektøren endrar eigenskapar, material og klassifikasjon. Dei same operasjonane finst i Python
  (`dm_changeset`) og for KI-en. Kvar endring blir førehandsvist, kontrollert og godkjend av deg, og appen skriv native IFC med
  IfcOpenShell.
- **Kontroller:** mot IFC-skjemaet, IDS og reglane til buildingSMART, kollisjonar mellom bygningsdelar og skilnader mellom versjonar.
- **Tomta og løyvet:** plasser bygningen på kartet, prøv han mot planen medan du modellerer (plassering, høgd og bebygd areal) og
  samle grunnlaget med *Ready for a building permit*.
- **Heile byggjeprosessen:** klimaerklæring og materialkartlegging frå modellen, kontrollplanen etter den svenske plan- og
  bygningslova som kontrollpunkt i modellen og telefonen på byggjeplassen. Modellen kan opnast i FreeCAD eller Bonsai og flettast
  tilbake.
- **KI:** spør om modellen, la KI-en føreslå endringar eller byggje ut frå ei skildring, med din eigen nøkkel eller ein modell på di
  eiga datamaskin. KI-en føreslår; du godkjenner.

## Dataregium og OpenCDE

[Dataregium](https://github.com/marwiss/Dataregium) er tenaren der eit byggjeprosjekt samlar modellane, dokumenta og sakene sine, og han
er bygd saman med appen. Med han:

- blir informasjonscontainerane til prosjektet etter ISO 19650 viste i *Handter*, med id, status, revisjon og tilstand. Du hentar ein
  versjon, arbeider i kopien i appen og sender tilbake ein ny versjon eller eit endringsforslag som tenaren flettar;
- peikar du ut problem i 3D som saker, og telefonen opprettar saker med foto på byggjeplassen;
- blir modellar og planar prøvde mot informasjonskrava til prosjektet, og kontrollplanar blir signerte på tenaren;
- spør du IFC-grafen på tenaren, hentar geodata for prosjektet og avsluttar prosjektet med overlevering til forvaltinga.

Appen følgjer dei opne OpenCDE-API-ane til buildingSMART og verkar med alle tenarar som gjer det:

| API | Kva appen gjer |
|---|---|
| Foundation API 1.0 | Innlogging med OAuth2 og PKCE, og kva tenaren tilbyr |
| BCF API 3.0 og 2.1 | Saker med kommentarar og visingar i 3D |
| Documents API 1.0 | Dokument og versjonar som datasett, og nye versjonar tilbake |

Utvidingane til Dataregium blir berre viste når tenaren oppgir dei. Tenaren må tillate CORS frå opphavet til appen og ha appen
registrert som offentleg klient.

## Nivå og utgåver

Appen har tre nivå som byggjer på kvarandre: *Documents* (data, analyse, diagram og dokument), *BIM + GIS* (òg kart, planar, grafar,
modellar og saker) og *Experimental* (òg modellering, KI og det nyaste). Eit lågare nivå gøymer funksjonar, men held på alle data.
Utgåvene er betaer frå éin serie, og Dataspatium og Dataregium blir gjevne ut same dag; ein klient og ein tenar på same nivå verkar
saman. Appen seier frå når det finst ei nyare utgåve.

## Hjelp, feil og forslag

Alt om korleis appen blir brukt, står i handboka i appen, på sju språk og med søk: trykk på **?** øvst til høgre eller **F1**. Der
finst òg grunnkurset, og **Ctrl+K** opnar kommandopaletten, som finn alt. Mange dialogar har sin eigen ?-knapp til rett avsnitt.

Rapporter feil og ønske som *Issues* her på GitHub, med nettlesar, versjonen av Dataspatium (under ?) og kva du gjorde, men utan
personopplysningar og løyndomar. Korleis bidrag blir tekne imot, står i [CONTRIBUTING.md](../../CONTRIBUTING.md).

## Tryggleik og personopplysningar

- Ingen kall til nettet utan handlinga di og samtykket ditt per føremål. Oppstarten spør aldri.
- Nøklar og passordfrasar blir berre lagra krypterte, aldri i klartekst.
- Det du lagrar, blir verande i nettlesaren til du eksporterer eller deler det. Alt som forlèt appen, blir gått gjennom først, og
  personopplysningar kan haldast på, pseudonymiserast eller fjernast i kopien.
- Trugsmålsmodellen og kontrollane står i handboka under Tryggleik. Ein sårbarheit blir rapportert etter [SECURITY.md](../../SECURITY.md).

## Avgrensingar

- Appen må opnast frå ei utpakka mappe eller ein vevtenar.
- Nettenester som ikkje tillèt kall frå nettlesarar (CORS), blir berre nådde gjennom brua.
- Minnet set grensa: eit par millionar rader per datasett, og svært store modellar kan vere for tunge for nettlesaren.
- Frå ei mappe kan R og Python ikkje avbrytast midt i ei utrekning, berre startast på nytt.
- Heile appen er laga for datamaskiner; på telefonen finst Dataspatium Mobil, <https://marwiss.github.io/Dataspatium/m/>.

## Utvikling

- Ein statisk vevapp utan byggjesteg og utan node.js, som køyrer frå `file://` eller frå kva statisk vevtenar som helst, til dømes
  `python -m http.server 8080 --bind 127.0.0.1`.
- Kvart datasett er ei SQLite-fil (sql.js) i IndexedDB. R køyrer i WebR og Python i Pyodide, begge i workers, og IFC blir lesen med
  web-ifc og IfcOpenShell.
- All den eigne koden til appen er klassiske skript i rekkjefølgja i `src/boot.js`; tredjepartsdelar blir henta med
  `python tools/fetch_vendor.py` og `python tools/wrap_assets.py`.
- Testane blir køyrde med `powershell -File tools/run-tests.ps1` eller `tools/run-tests.sh` i headless Edge og Firefox og går aldri
  mot nettet.

## Lisens

Den eigne koden, dokumentasjonen og førehandsinnstillingane til Dataspatium er lisensierte under [PolyForm Strict 1.0.0](../../LICENSE):
frie å bruke for ikkje-kommersielle føremål, òg hos styresmakter og offentlege institusjonar, men ikkje å endre eller spreie vidare utan
skriftleg løyve. Lisensgjevar er opphavspersonen bak GitHub-kontoen [marwiss](https://github.com/marwiss). Innstillingsfila
`dataspatium.config.js` har lisensen 0BSD. Tredjepartsdelane i `vendor/` har sine eigne lisensar, sjå
[THIRD_PARTY_LICENSES.md](../../THIRD_PARTY_LICENSES.md); R og dei GPL-lisensierte R-pakkane blir distribuerte uendra.
