**Svenska** · [Dansk](docs/da/README.md) · [Norsk bokmål](docs/nb/README.md) · [Norsk nynorsk](docs/nn/README.md) · [Suomi](docs/fi/README.md) · [Íslenska](docs/is/README.md) · [English](docs/en/README.md)

<img src="src/ui/design/icon-192.png" alt="" width="64" height="64" align="left">

# Dataspatium OpenCDE-klient

Dataspatium är ett program för data, planer och byggnadsmodeller som du öppnar i din vanliga webbläsare. Du hämtar in en tabell,
en karta, en detaljplan, en IFC-modell eller statistik från en myndighet, bearbetar och kontrollerar den, gör diagram och rapporter
och delar resultatet. Allt händer på din egen dator, utan installation, konto eller server, och appen frågar innan den använder
internet. Mot en OpenCDE-server som [Dataregium](https://github.com/marwiss/Dataregium) delar du modeller, dokument och ärenden med
ett byggprojekt.

![Dataspatium i läget Bearbeta med en tabell över Sveriges kommuner](docs/images/bearbeta.png)

## Ladda ned och kom igång

1. **Ladda ned.** Hämta ZIP-filen under *Assets* i [senaste utgåvan](https://github.com/marwiss/Dataspatium/releases/latest).
2. **Packa upp.** Högerklicka och välj *Extrahera alla* (Windows) eller dubbelklicka (macOS). Appen fungerar inte inifrån ZIP-filen.
3. **Öppna.** Dubbelklicka på `index.html` och välj Edge, Chrome eller Firefox om Windows frågar. Första gången väljer du språk, och
   sedan erbjuds **Grundkursen**, en genomgång av alla lägen med exempeldata på ungefär tio minuter.
4. **Hämta in data.** I läget *Inhämta* släpper du en fil på ytan, eller väljer *Exempeldata* och klickar på *Importera*. En tabell
   visar först raderna och sedan kolumnerna med *Nästa*.
5. **Arbeta vidare.** Lägena högst upp är stegen i arbetet: *Hantera*, *Söka*, *Bearbeta*, *Kontrollera*, *Analysera*,
   *Visualisera*, *Exportera* och *Dela*.

Datamängderna sparas i webbläsaren på din dator. Ta regelbundet en säkerhetskopia under *Hantera > Arbetsyta*; den är en ZIP-fil som
kan återställas på samma eller en annan dator. Appen finns också på webben, <https://marwiss.github.io/Dataspatium/>, där den kan
installeras som egen app och sedan fungerar utan nät.

## Vad som krävs

- Edge eller Chrome 120 eller senare, eller Firefox 128 eller senare, på Windows, macOS eller Linux. Safari stöds inte.
- Omkring 300 MB disk och 4 GB arbetsminne (8 GB för stora modeller). Inga administratörsrättigheter.
- Internet bara för det du själv väljer, efter ditt samtycke: öppna API:er och kartor, en server, GitHub, en AI-tjänst och delar som
  hämtas vid behov (Python, IfcOpenShell och fler R-paket).

## Vad du kan göra

- **Inhämta** filer i fler än femtio format (tabeller, geodata, planer, modeller, punktmoln, dokument och bilder), statistik och
  geodata från öppna API:er i Norden och Europa, databaser genom en brygga på datorn och data från en telefon.
- **Hantera** datamängderna i mappar och med taggar, på platserna webbläsaren, en mapp på datorn och en OpenCDE-server.
- **Söka** och lista rader utan kod.
- **Bearbeta** tabeller, kartor, planer, grafer, modeller, dokument och bilder med knappar. Varje steg sparas i ett recept som kan
  ångras och göras om på nya data.
- **Kontrollera** tabeller mot regler, modeller mot IFC-schemat och IDS, krockar mellan byggdelar, skillnader mellan versioner och
  planer mot föreskrifterna.
- **Analysera** med R, Python, SQL, reguljära uttryck och anteckningsböcker, eller med statistikformulär som skriver koden åt dig.
- **Visualisera** med diagram, kartor, dashboards och dokument ur mallar (Word, PDF, HTML, PowerPoint, Markdown och LaTeX).
- **Exportera** filer till datorn och **Dela** paket, webbsidor, GitHub, servern och telefoner, alltid efter en granskning av
  personuppgifterna.

## Digitala planer

![En digital översiktsplan i Bearbeta, med områdena i kartan och planens lager bredvid](docs/images/oversiktsplan.png)

- **Detaljplaner** enligt den nationella specifikationen 4.1 hämtas från Lantmäteriets geodataplattform, en kommuns WFS eller en fil
  och visas som plankarta med Boverkets färger, beteckningar och teckenförklaring. Bestämmelserna läses mot Boverkets
  planbestämmelsekatalog.
- **Ny detaljplan:** rita plangränsen, användningsytorna och egenskapsytorna med fästning och exakta mått, välj bestämmelserna ur
  katalogen och exportera planen som en leverans.
- **Planen i 3D:** varje yta blir en volym upp till högsta tillåtna höjd, på Lantmäteriets höjdmodell och med ortofoto eller
  bakgrundskarta på marken. Andra datamängder kan läggas på marken, och områden markeras med en rektangel.
- **Översiktsplaner** enligt Boverkets modell: GeoPackage, planbeskrivning och metadata hålls ihop som en plan. Välj ett
  ställningstagande så markeras dess områden, och klicka på ett område så visas de ställningstaganden som gäller där. En ny
  översiktsplan kan byggas med AI ur en beskrivning.
- **Kontrollera** planen mot specifikationens krav och katalogen, i appen och på servern, och öppna den i QGIS med appens stilar.
  Planer från de andra nordiska länderna läses också.

![En detaljplan som plankarta med Boverkets färger och beteckningar](docs/images/detaljplan.png)

## Byggnadsmodeller och BIM

![En IFC-modell i 3D i Bearbeta, med inspektören och modelleringsverktygen](docs/images/byggnadsmodell.png)

- **Se och förstå:** IFC2X3, IFC4 och IFC4X3 i 3D med våningar, egenskaper, mängder, klassificering, snitt, vy-kub och gång genom
  huset, och filter per system, ansvarig part och status. DXF-ritningar läses också.
- **Modellera:** väggar, bjälklag, dörrar, fönster och typer med skikt ritas i en planvy per våning, med fästning, exakta mått och
  ångra steg för steg. Inspektören ändrar egenskaper, material och klassificering. Samma operationer finns i Python
  (`dm_changeset`) och för AI:n. Varje ändring förhandsvisas, kontrolleras och godkänns av dig, och appen skriver native IFC med
  IfcOpenShell.
- **Kontrollera:** mot IFC-schemat, IDS och buildingSMART:s regler, krockar mellan byggdelar och skillnader mellan versioner.
- **Platsen och lovet:** placera byggnaden på kartan, pröva den mot detaljplanen medan du modellerar (placering, höjd och
  byggnadsarea) och samla underlaget med *Redo för bygglov*.
- **Hela byggprocessen:** klimatdeklaration och materialinventering ur modellen, kontrollplanen enligt plan- och bygglagen som
  kontrollpunkter i modellen och telefonen på byggplatsen. Modellen kan öppnas i FreeCAD eller Bonsai och sammanfogas tillbaka.
- **AI:** fråga om modellen, låt AI:n föreslå ändringar eller bygga ur en beskrivning, med din egen nyckel eller en modell på den
  egna datorn. AI:n föreslår; du godkänner.

## Dataregium och OpenCDE

[Dataregium](https://github.com/marwiss/Dataregium) är servern där ett byggprojekt samlar sina modeller, dokument och ärenden, och den
är byggd tillsammans med appen. Med den:

- syns projektets informationscontainrar enligt ISO 19650 i *Hantera*, med id, status, revision och tillstånd. Du hämtar en version,
  arbetar i appens kopia och skickar tillbaka en ny version eller ett ändringsförslag som servern sammanfogar;
- pekar du ut problem i 3D som ärenden, och telefonen skapar ärenden med foto på byggplatsen;
- prövas modeller och planer mot projektets informationskrav, och kontrollplaner signeras på servern;
- frågar du serverns IFC-graf, hämtar projektets geodata och avslutar projektet med överlämning till förvaltningen.

Appen följer buildingSMART:s öppna OpenCDE-API:er och fungerar med varje server som gör det:

| API | Vad appen gör |
|---|---|
| Foundation API 1.0 | Inloggning med OAuth2 och PKCE, och vad servern erbjuder |
| BCF API 3.0 och 2.1 | Ärenden med kommentarer och vyer i 3D |
| Documents API 1.0 | Dokument och versioner som datamängder, och nya versioner tillbaka |

Dataregiums tillägg visas bara när servern anger dem. Servern ska tillåta CORS från appens ursprung och ha appen registrerad som
publik klient.

## Nivåer och utgåvor

Appen har tre nivåer som bygger på varandra: *Dokument* (data, analys, diagram och dokument), *BIM och GIS* (också kartor, planer,
grafer, modeller och ärenden) och *Experimentell* (också modellering, AI och det nyaste). En lägre nivå döljer funktioner men behåller
alla data. Utgåvorna är betor från samma serie, och Dataspatium och Dataregium släpps samma dag; en klient och en server av samma nivå
fungerar ihop. Appen säger till när det finns en nyare utgåva.

## Hjälp, fel och förslag

Allt om hur appen används står i handboken i appen, på sju språk och med sökning: tryck på **?** uppe till höger eller **F1**. Där
finns också grundkursen, och **Ctrl+K** öppnar kommandopaletten som hittar allt. Många dialoger har en egen ?-knapp till rätt avsnitt.

Rapportera fel och önskemål som *Issues* här på GitHub, med webbläsare, Dataspatiums version (under ?) och vad du gjorde, men utan
personuppgifter och hemligheter. Hur bidrag tas emot står i [CONTRIBUTING.md](CONTRIBUTING.md).

## Säkerhet och personuppgifter

- Inga anrop till nätet utan din åtgärd och ditt samtycke per ändamål. Start frågar aldrig.
- Nycklar och lösenfraser lagras bara krypterade, aldrig i klartext.
- Det du sparar stannar i webbläsaren tills du exporterar eller delar det. Allt som lämnar appen granskas först, och personuppgifter
  kan behållas, pseudonymiseras eller tas bort i kopian.
- Hotmodellen och kontrollerna står i handboken under Säkerhet. En sårbarhet rapporteras enligt [SECURITY.md](SECURITY.md).

## Begränsningar

- Appen måste öppnas från en uppackad mapp eller en webbserver.
- Webbtjänster som inte tillåter anrop från webbläsare (CORS) nås bara genom bryggan.
- Minnet sätter gränsen: ett par miljoner rader per datamängd, och mycket stora modeller kan vara för tunga för webbläsaren.
- Från en mapp kan R och Python inte avbrytas mitt i en beräkning, bara startas om.
- Hela appen är gjord för datorer; på telefonen finns Dataspatium Mobil, <https://marwiss.github.io/Dataspatium/m/>.

## Utveckling

- En statisk webbapp utan byggsteg och utan node.js, som körs från `file://` eller från vilken statisk webbserver som helst, till
  exempel `python -m http.server 8080 --bind 127.0.0.1`.
- Varje datamängd är en SQLite-fil (sql.js) i IndexedDB. R körs i WebR och Python i Pyodide, båda i workers, och IFC läses med web-ifc
  och IfcOpenShell.
- All egen kod är klassiska skript i ordningen i `src/boot.js`; tredjepartsdelar hämtas med `python tools/fetch_vendor.py` och
  `python tools/wrap_assets.py`.
- Proven körs med `powershell -File tools/run-tests.ps1` eller `tools/run-tests.sh` i headless Edge och Firefox och går aldrig mot
  nätet.

## Licens

Dataspatiums egen kod, dokumentation och förinställningar är licensierade under [PolyForm Strict 1.0.0](LICENSE): fria att använda
för icke-kommersiella ändamål, också i myndigheter och offentliga institutioner, men inte att ändra eller sprida vidare utan
skriftligt tillstånd. Licensgivare är upphovspersonen bakom GitHub-kontot [marwiss](https://github.com/marwiss). Inställningsfilen
`dataspatium.config.js` har licensen 0BSD. Tredjepartsdelarna i `vendor/` har sina egna licenser, se
[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md); R och de GPL-licensierade R-paketen distribueras oförändrade.
