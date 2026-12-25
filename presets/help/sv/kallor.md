# Källor: databaser, bryggan och länkade filer

Förutom filer, inklistrad text, webbadresser och de förinställda öppna API:erna (se
[api-konfiguration.md](api-konfiguration.md)) kan Dataspatium hämta data från databaser på tre sätt:
**Access-filer** läses direkt i webbläsaren, **databaser på den egna datorn eller i nätverket** nås genom en liten
lokal brygga, och **databastjänster över HTTP** (PostgREST, OData, GraphQL med flera) blir vanliga källor i
Inhämta. Filer som valts med datorns filväljare kan dessutom **länkas**, så att datamängden läses in igen från
disken med ett klick. Allt sker i webbläsaren; inget skickas någon annanstans än till den databas du själv anger.

## Källor och datamängder

En **källa** är där data finns: en fil på datorn, ett API, en databas, en geodatatjänst, en OpenCDE-server eller telefonen.
En källa innehåller datamängder. En **datamängd** är det du arbetar med i appen: en tabell, en digital detaljplan eller
översiktsplan, en IFC-modell, en federerad modell av flera IFC-filer, en dokument- eller bildsamling. En datamängd kan
alltså bestå av flera filer. En **plats** är där appen sparar datamängderna, till exempel webbläsaren eller en mapp på
datorn; i Hantera visas platserna överst i trädet.

I Inhämta ligger bara källorna, i grupper i vänsterkolumnen: *Vanliga källor* (Filer, Klistra in, Webbadress, OpenCDE och
Mobilen), *Databaskällor* (Extern databas, Databas via bryggan och Neo4j), *API-källor*, *Geodatakällor* (Geodatakälla, Egen
geodatakälla, Geodataportalen och Gränser för kartor), *Tillagda källor* och *Övriga källor* (Exempeldata och Guider). Det du
väljer visas i mitten. Formulären som lägger till en källa har sin hjälptext ovanför, och den nya källan öppnas där när den
är sparad. Samma formulär visas som dialog när det öppnas från ett annat ställe, till exempel Neo4j från en OpenCDE-servers
kort.

En ny, tom datamängd är ingen källa och skapas därför i Hantera med *Ny datamängd* (se nedan). *Sparade hämtningar*, listan
över datamängder som kommit från ett API eller genom bryggan, ligger också i Hantera, bredvid Flöden och Bibliotek.

## Ny datamängd

Knappen *Ny datamängd* (plustecknet först i verktygsraden ovanför trädet i Hantera, bredvid *Ny mapp*) öppnar en meny med
formulären för nya, tomma datamängder att bygga själv. Inget hämtas från nätet. Datamängden hamnar i mappen som var vald:
den enda mapp som är bockad i trädet, annars mappen där den öppna datamängden ligger, annars överst i Arbetsyta. Formuläret
säger var den hamnar. Med en tom arbetsyta finns knappen både ovanför trädet och på den tomma sidan. De gamla adresserna
(till exempel `#/inhamta/newtable`) och kommandona i paletten öppnar formulären i Hantera.

- *Ny byggnadsmodell*: en tom IFC-modell, se [cad-bim.md](cad-bim.md).
- *Ny översiktsplan* och *Ny detaljplan*: en tom digital plan att rita i planvyn, se [planer.md](planer.md#en-ny-översiktsplan)
  och [planer.md](planer.md#en-ny-detaljplan).
- *Nytt kartlager*: ett tomt lager med punkter, linjer eller ytor att rita i kartan, se [kartor.md](kartor.md#ett-nytt-kartlager).
- *Ny tabell*: en tom tabell att fylla i för hand.

### Ny tabell

Ange namnet och kolumnerna, en per rad: bara namnet (`plats`, som blir text) eller namnet och typen (`antal: heltal`). Typerna
är text, heltal, decimaltal, datum och sant/falskt, med appens namn eller de engelska (`integer`, `number`, `date`). *Skapa
tabellen* gör en tom tabell, och *Fyll i tabellen* öppnar den i Bearbeta:

- *Ny rad* lägger till en tom rad sist;
- dubbelklicka på en cell för att skriva i den.

Varje ny rad och varje ändrad cell är ett steg i datamängdens logg och ångras med *Ångra*. Samma kolumnrader används av *Ny
datamängd* i Insamling i fält och av *Nytt kartlager*.

## Access-filer (mdb, accdb)

Släpp filen på ytan i Inhämta som vilken fil som helst. Filen läses av mdb-reader direkt i webbläsaren, utan att
Access behöver finnas på datorn: tabellerna listas i steget *Inställningar*, du väljer en och får kolumnerna med de
typer Access anger (text, tal, datum, ja/nej). Frågor (queries), länkade tabeller och lösenordsskyddade filer kan
inte läsas på det här sättet; använd då bryggan nedan. dBase-filer (.dbf) läses via kalkylbladsimporten.

## Databasbryggan

Varför bryggan behövs: webbläsaren får inte öppna en anslutning till en databas, och inte läsa filer på datorn som du
inte själv har valt. Bryggan är ett litet skript som du startar på datorn när du behöver det, i samma anda som en lokal
webbserver. Den lyssnar bara på den egna datorn (127.0.0.1), kräver en token som visas i fönstret, är skrivskyddad om du
inte startar den med skrivning tillåten och låter dig godkänna varje skrivning. Appen hämtar tabeller genom bryggan; inget
lämnar datorn utom till den databas du själv anger. Den används för Access, Excel, SQLite, SQL Server och andra ODBC-källor,
för MySQL, MariaDB, PostgreSQL, Oracle och MongoDB, som den ansluter till själv med sina drivrutiner, och för att hämta från en
adress som stänger ute webbläsare (se *Hämta via bryggan* nedan). Vyn i Inhämta säger detsamma överst.

### Starta bryggan

- **Windows**: öppna PowerShell i appens mapp och kör `powershell -ExecutionPolicy Bypass -File tools\db-bridge.ps1`.
  Bryggan talar ODBC, OLE DB och SqlClient och når därmed Access (mdb och accdb via Microsoft ACE), Excel, SQL
  Server (även LocalDB och Express), Oracle, Paradox, dBase och alla ODBC-datakällor (DSN) som finns på datorn. MySQL,
  MariaDB och PostgreSQL väljer du direkt i formuläret; den här bryggan når dem genom deras ODBC-drivrutiner (MySQL
  Connector/ODBC, MariaDB Connector/ODBC, psqlODBC) när de är installerade. Inga administratörsrättigheter behövs.
- **macOS och Linux** (och Windows utan PowerShell): `python tools/db_bridge.py` (Python 3). SQLite-filer går alltid. Till
  MySQL och MariaDB, PostgreSQL, Oracle och MongoDB ansluter bryggan själv med sina drivrutiner, som du installerar en gång (bara
  de du behöver): `pip install pymysql pg8000 oracledb pymongo`. Med `pyodbc` (`pip install pyodbc`) når den även ODBC-källor. En
  drivrutin som saknas nämns när bryggan startar och i formuläret, med kommandot som installerar den. MongoDB nås bara genom
  Python-bryggan; PowerShell-bryggan säger det i formuläret.

Fönstret visar adressen (`http://127.0.0.1:<port>/`) och token. Tillval: `-Port` respektive `--port` väljer port,
`-AllowWrite` respektive `--allow-write` tillåter ändringar, `-MaxRows` respektive `--max-rows` begränsar antalet
rader per hämtning (standard 100 000) och `-AllowOrigins` respektive `--allow-origin` anger vilka appadresser som
får anropa bryggan. En sida öppnad från mappen har ursprunget `null`, som är tillåtet, liksom `localhost` och
appens adress på GitHub Pages. Stäng fönstret, eller tryck Ctrl+C, för att stoppa.

### Bryggans drivrutiner

Ingen drivrutin följer med appen, och bryggan importerar en bara när den är installerad. Alla har licenser som appen tillåter.

| Databas | Drivrutin i Python-bryggan | Licens | Installera | I PowerShell-bryggan |
|---|---|---|---|---|
| MySQL, MariaDB | PyMySQL | MIT | `pip install pymysql` | MySQL Connector/ODBC eller MariaDB Connector/ODBC |
| PostgreSQL, även PostGIS, TimescaleDB, CockroachDB och YugabyteDB | pg8000 | BSD-3-Clause | `pip install pg8000` | psqlODBC |
| Oracle (tunt läge, ingen Oracle-klient behövs) | python-oracledb | Apache-2.0 eller UPL-1.0 | `pip install oracledb` | ODBC-DSN eller OLE DB |
| MongoDB, även Atlas (`mongodb+srv://`) | PyMongo | Apache-2.0 (dnspython: ISC) | `pip install pymongo` | Nej, bara Python-bryggan |
| SQL Server och andra ODBC-källor | pyodbc med källans ODBC-drivrutin | MIT (pyodbc) | `pip install pyodbc` | SqlClient, ODBC och OLE DB (inbyggt) |

En databas anges med värd, port (3306, 5432 respektive 1521 när fältet är tomt), databas (tjänstnamnet för Oracle),
användarnamn, lösenord och kryptering. Krypteringen har databasernas egna namn: för MySQL och MariaDB `preferred` (krypterar när
servern kan, förval), `required`, `verify_identity`, `verify_ca` och `disabled`; för PostgreSQL `prefer` (förval), `require`,
`verify-full`, `verify-ca` och `disable`; för Oracle `disabled` (förval) och `verify_identity` (TCPS). Mot en server på en annan
dator väljer du `verify_identity` eller `verify-full`: då kontrolleras serverns certifikat mot datorns betrodda certifikat, och
värdnamnet. Med `required` och `require` avbryter bryggan anslutningen om servern inte krypterar.

Läsningar körs i en skrivskyddad transaktion (`SET SESSION TRANSACTION READ ONLY` i MySQL och MariaDB,
`default_transaction_read_only` i PostgreSQL, `SET TRANSACTION READ ONLY` i Oracle) som rullas tillbaka, och en tabell hämtas
med `LIMIT`, så att en stor tabell inte läses hel. En server som saknar inställningen (CrateDB, QuestDB) har kvar ordkontrollen
nedan. Geometrikolumner i PostGIS kommer som WKT med SRID (`ST_AsEWKT`), som Visualisera ritar på kartan; i egen SQL skriver du
`ST_AsEWKT(geom)` själv.

MongoDB anges med adressen (`mongodb://värd:27017/databas` eller `mongodb+srv://kluster.exempel.net`), databasen om den inte står i
adressen, användarnamn och lösenord. Lösenordet kan stå i ett eget fält i stället för i adressen; står det i adressen döljs det
(`***`) överallt utom i anropet till bryggan. Samlingarna blir tabeller och ett dokument en rad: fälten på översta nivån blir
kolumner, nästlade värden JSON, och ObjectId och datum text. Kolumnerna läses ur de första hundra dokumenten. En samling hämtas med
`find` och en gräns, och **Egen fråga** tar MongoDB:s eget kommando i JSON i stället för SQL:
`{"find": "kommuner", "filter": {"lan": "Västerbotten"}, "projection": {"namn": 1}, "sort": {"namn": 1}, "limit": 100}` eller
`{"aggregate": "kommuner", "pipeline": [{"$group": {"_id": "$lan", "antal": {"$sum": 1}}}]}`. Filter får skrivas i Extended JSON
(`{"_id": {"$oid": "…"}}`, `{"$date": "…"}`). Bryggan kör aldrig JavaScript (`$where`, `$function`, `$accumulator`) eller
ändringsströmmar (`$changeStream`), och en pipeline som skriver (`$out`, `$merge`) räknas som skrivning: den vägras när bryggan är
skrivskyddad och godkänns annars en i taget, som SQL.

### Använda bryggan i appen

1. Välj *Databas via bryggan* under *Databaskällor* i Inhämta, klistra in adressen och token och tryck på **Anslut**.
   Token gäller för sessionen; *Spara krypterat* lagrar den med samma lösenfras som API-nycklarna.
2. Beskriv källan: Access- eller Excel-fil (sökväg på datorn), SQL Server (server, databas och användare, eller
   Windows-inloggning i PowerShell-bryggan), MySQL, MariaDB, PostgreSQL eller Oracle (värd, port, databas, användare, lösenord
   och kryptering), MongoDB (adress och databas), ODBC-datakälla (välj bland datorns DSN) eller en anslutningssträng. Formuläret
   säger om bryggan har drivrutinen, och annars hur du installerar den. Tryck på **Hämta tabeller**.
3. Välj en tabell, se de första hundra raderna och tryck på **Importera**. Kolumntyperna kommer från databasen.
4. **Egen SQL** kör en fråga i databasens egen dialekt och importerar resultatet. SELECT visas direkt; andra satser
   kräver att bryggan startats med skrivning tillåten och godkänns en i taget i en dialog som visar satsen. För MongoDB heter
   kortet **Egen fråga** och tar ett JSON-kommando (se ovan).

Importerade datamängder minns källan: *Uppdatera* i Hantera, eller *Sparade hämtningar* i Hantera, hämtar om
tabellen eller frågan och spelar upp receptet. Lösenord sparas aldrig med datamängden. De hålls i sessionen som andra
nycklar, och *Spara krypterat* sparar dem med lösenfrasen tillsammans med token; efter en omstart låser du upp dem, eller öppnar
källan igen, innan datamängden uppdateras. *Koppla från* glömmer token och lösenorden. Fliken SQL i Analysera kan köra direkt mot
den källa som senast öppnades i bryggan (*Kör mot*).

### Hämta via bryggan

En tjänst som inte låter webbläsaren läsa sitt svar (ingen CORS) går inte att nå från appen, varken från en mapp eller från
webben. Bryggan kan hämta åt appen i stället. Det är ditt val och av som förval: slå på **Hämta via bryggan** under
*Internetåtkomst* i Hantera, och starta bryggan med de värdar den får hämta från:

```
python tools/db_bridge.py --allow-host api.exempel.se
powershell -ExecutionPolicy Bypass -File tools\db-bridge.ps1 -AllowHosts api.exempel.se
```

När en hämtning misslyckas som ett nätverksfel och en brygga är ansluten skickar appen samma begäran till bryggan (`POST
/fetch`), som hämtar den och lämnar tillbaka svaret. Bryggan hämtar bara över https och bara från de värdar du angett; sidan
kan aldrig lägga till någon. Den vägrar adresser som pekar på den egna datorn eller det lokala nätet, skickar bara några få
rubriker och inga kakor, följer högst tre omdirigeringar till tillåtna värdar och stannar vid `--max-fetch-mb` (50 MB som
förval). Bryggans logg visar värden och sökvägen, aldrig frågan, rubrikerna eller kroppen. Samtycket för ändamålet gäller som
förut.
En förinställning nås bara så: *Riksbanken räntor och valutakurser (SWEA)*. Källistan märker den *Kräver bryggan*, och en
hämtning utan brygga säger hur: starta bryggan med `--allow-host api.riksbank.se` för att hämta från den.

### Styra appen utifrån

Program på datorn kan köra appens kommandon genom bryggan: samma kommandon som flödena och AI-assistenten använder (läsa
datamängder, åtgärder i Bearbeta, export, R, Python, flöden). Det är av vid varje start och kräver två steg: starta bryggan med
`--allow-commands` (`-AllowCommands`) och slå på **Låt program på datorn styra appen via bryggan** under *Internetåtkomst* i Hantera,
där du bekräftar en gång för sessionen. Kommandon som bara läser körs direkt; allt som ändrar något visas i en dialog med kommandot och
dess argument och körs bara om du godkänner det. Ett ärende eller en kommentar till en server går därefter genom granskningen före
delning, om texten har personuppgifter. Statusraden visar en terminalikon medan styrningen är på.

Kommandoraden `tools/dataspatium.py` (Python 3, standardbiblioteket) använder bryggans adress och token (`--bridge` och `--token`, eller
`DATASPATIUM_BRIDGE` och `DATASPATIUM_TOKEN`):

```
python tools/dataspatium.py list
python tools/dataspatium.py run read_rows --args '{"dataset": "Befolkning", "limit": 5}'
python tools/dataspatium.py plan manadsrapport.json
python tools/dataspatium.py cancel c3-1a2b3c4d
python tools/dataspatium.py mcp
```

`list` visar kommandona med sina parametrar, `run` kör ett och skriver svaret som JSON, `plan` kör en flödesfil (samma form som
*Exportera* under Flöden ger) som en plan du godkänner en gång, och `mcp` gör kommandona till verktyg för ett AI-program på datorn
genom Model Context Protocol (över standardströmmarna). Bryggan håller kön i minnet, och ett kommando väntar på appen tills du
godkänt eller det gått fem minuter.
`cancel` avbryter ett kommando som väntar i kön eller körs i appen (Ctrl+C under `run` gör detsamma), och `POST /commands/<id>/cancel`
är vägen för andra program.
`python tools/check_bridge.py` prövar kön, kommandoraden och MCP utan webbläsare.

Ett AI-program på datorn kan på samma sätt modellera i en byggnadsmodell (IFC) med samma operationer som AI-panelen och Python i
appen ([Modelloperationer](modelloperationer.md)): `list_operations` med `group` `model` listar operationerna och läsverktygen, `describe_operation` ger var
och ens parametrar, `query_model` läser modellen (översikten, våningarna, elementen, platsens regler, prövningen mot detaljplanen och
reglerna), `check_model_changes` prövar steg utan att ändra något och `change_model` lägger in dem som ett ändringsset. Du ser stegen
i dialogen och godkänner dem; appen prövar dem först på en kopia och lägger bara in dem när schemakontrollen inte hittar några fel,
som ett steg i receptet som du kan ångra, med samma GlobalId som i prövningen. Inget av det når nätet: läsverktygen som frågar en
tjänst (Boverkets författningssamling, bSDD, serverns graf och bibliotek) ingår inte, och Python startar bara när du godkänt en
ändring.

### Öppna filer i FreeCAD, Bonsai och QGIS

Startad med `--allow-edit` (`-AllowEdit`) kan bryggan öppna en IFC-modell från Bearbeta i FreeCAD eller i Blender med Bonsai, och en
plan eller ett kartlager som GeoPackage i QGIS, på datorn och lämna tillbaka filen varje gång den sparas, som appen tar in som en ny
version när du svarar ja (se [Öppna i FreeCAD och Bonsai](cad-bim.md#öppna-i-freecad-och-bonsai) och
[Öppna i QGIS](planer.md#öppna-i-qgis)). Bryggan letar efter programmen på de vanliga platserna i Windows, macOS och Linux och tar
den nyaste QGIS när flera finns; ett program på en annan plats anger du med `--freecad <sökväg>`, `--blender <sökväg>` och
`--qgis <sökväg>` (`-FreeCAD`, `-Blender` och `-QGIS`). En bat-fil startas aldrig: för `qgis.bat` tar bryggan `qgis-bin.exe` bredvid.
När bryggan startar skriver den vilka program den hittade och var arbetsmappen ligger.

```
python tools/db_bridge.py --allow-edit
python tools/db_bridge.py --allow-edit --freecad "D:\Program\FreeCAD 1.0\bin\FreeCAD.exe"
python tools/db_bridge.py --allow-edit --qgis "C:\Program Files\QGIS 3.44.15\bin\qgis-ltr-bin.exe"
```

`POST /edit` {app: `freecad`, `bonsai` eller `qgis`, name, bytes, och för QGIS valfritt styles: [{layer, qml}]} skriver filen i en
egen mapp under arbetsmappen och startar programmet; QGIS får `OGR_SQLITE_JOURNAL=DELETE` och ett startskript (`--code`) som lägger
till filens lager. `GET /edit/<id>` ger läget (öppen eller stängd, sparad n gånger med tid och storlek), `GET /edit/<id>/file` den
sparade filen (med storleken på en `-wal`-fil bredvid, `wal`) och `POST /edit/<id>/close` avslutar redigeringen. Utan flaggan svarar vägarna 403.
`python tools/check_bridge.py edits` prövar dem utan att starta något program.

### Säkerhet

- Bryggan svarar bara på 127.0.0.1, kräver token i varje anrop och tillåter CORS bara för appens egna adresser.
- Skrivskyddad som standard: bara SELECT släpps igenom, och en SELECT eller WITH som ändrar något (INSERT, UPDATE, DELETE,
  INTO, FOR UPDATE med flera, utanför citattecken) räknas som skrivning. Med skrivning tillåten krävs ändå ditt godkännande
  per sats; bryggan svarar 428 tills appen skickar godkännandet.
- Bryggan loggar de senaste anropen (`GET /log`) med källans typ och början av satsen, aldrig adress, användare eller
  lösenord, och stannar när fönstret stängs.
- Token och lösenord lagras bara i sessionen eller krypterat med lösenfras, aldrig i klartext och aldrig i delade
  konfigurationer. Lösenordet till en databas lämnar appen bara i anropet till bryggan på 127.0.0.1 och stannar i bryggans
  process; om en drivrutin upprepar det i ett felmeddelande tar både bryggan och appen bort det.
- Med `--allow-edit` startar bryggan bara FreeCAD, Blender eller QGIS, utan skal och med en fast kommandorad; appen väljer bara mellan de
  tre och kan aldrig ange ett program, ett kommando eller en sökväg. Filnamnet rensas, filen skrivs bara i bryggans arbetsmapp, och
  bryggan stänger aldrig programmet.

### Felsökning

- *Provider cannot be found* eller *Dataleverantören hittades inte*: installera Microsoft Access Database Engine
  (ACE) i 64-bitarsversion, eller använd ett ODBC-DSN med 64-bitarsdrivrutin. Bryggan är 64-bitars när PowerShell är det.
- *Fel eller saknad token*: kopiera token från bryggans fönster igen; den byts vid varje start om du inte anger `-Token`.
- *Bryggan svarar inte*: kontrollera att fönstret är öppet och att adressen stämmer; prova en annan port.
- *Bryggan saknar drivrutinen*: installera den med kommandot i formuläret på datorn där bryggan körs och starta om bryggan.
  PowerShell-bryggan behöver en ODBC-drivrutin i samma bitversion som PowerShell.
- *Servern krypterar inte anslutningen*: välj `preferred` eller `prefer`, eller slå på TLS i databasen.
- Körpolicy: skriptet startas med `-ExecutionPolicy Bypass`, precis som appens testverktyg, så inga inställningar
  behöver ändras.
- IT-avdelningen kan granska skripten (`tools/db-bridge.ps1` och `tools/db_bridge.py`, omkring 700 respektive 1 500 rader) och
  starta dem med fast port och token. `python tools/check_bridge.py` prövar Python-bryggans drivrutiner mot låtsade drivrutiner,
  utan databaser.

## Databaskällor över HTTP

Valet **Extern databas** under *Databaskällor* i Inhämta öppnar ett formulär i mitten som skapar en vanlig API-källa av en
adress och en nyckel. Det gäller databaser som svarar över HTTP; MySQL, MariaDB, PostgreSQL, Oracle och MongoDB nås genom bryggan,
som ansluter till dem själv med sina drivrutiner, eftersom webbläsaren inte kan öppna en anslutning till dem, och formuläret har
en knapp dit. Appen frågar tjänsten efter dess tabeller (schemaupptäckt) och lägger en ändpunkt per tabell plus en allmän
där du anger tabellen själv. Källan fungerar sedan som de förinställda API:erna: parametrar, förhandsgranskning,
sidor som följs automatiskt och sparade hämtningar som uppdateras med ett klick.

| Familj | Autentisering | Upptäckt | Hämtning | CORS |
|---|---|---|---|---|
| PostgREST / Supabase | `apikey`-huvud (valfritt) | OpenAPI-roten | `select`, `order`, filter per rad; sidor med `limit`/`offset` | Tillåtet som standard |
| OData v4 | Basic (valfritt) | Tjänstedokumentet | `$select`, `$filter`, `$orderby`, `$top`; `@odata.nextLink` följs | Beror på tjänsten |
| GraphQL | Bearer (valfritt) | Ingen | Du skriver frågan; första listan under `data` blir tabellen | Beror på servern |
| CouchDB | Basic (valfritt) | `_all_dbs` | `_all_docs` med dokumenten; `skip`/`limit` | Slås på i CouchDB |
| ClickHouse | Basic (valfritt) | `SHOW TABLES` | SQL per tabell med `FORMAT JSON`; `add_http_cors_header=1` skickas | Via inställningen |
| Elasticsearch / OpenSearch | API-nyckel (valfritt) | `_cat/indices` | `_search` med `q`; `from`/`size`, högst 10 000 träffar | `http.cors.*` |
| SPARQL | Ingen | Ingen | Frågan som parameter; variablerna blir kolumner | Offentliga ändpunkter tillåter |
| InfluxDB v2 | Token | Hinkar | Flux-fråga; kommenterad CSV | Kontrollera servern |
| ArangoDB | Token från `/_open/auth`, eller Basic (valfritt) | Databaser och samlingar | AQL per samling i `/_api/cursor`; omgångarna följs (`hasMore`, `PUT /_api/cursor/{id}`) | Svarar själv |
| SurrealDB 1.x och 2.x | Basic eller token (valfritt) | `INFO FOR DB` | SurrealQL per tabell i `/sql`, med namnrymd och databas som rubriker | Tillåtet som standard |
| Google Sheets | Ingen | Ingen | Publicerat eller länkdelat ark som CSV | Google |
| Airtable | Personlig token | Metadata-API | Poster med `offset`; fälten blir kolumner | Tillåtet |

CORS betyder att databasens server måste tillåta anrop från webbläsaren. En sida öppnad från mappen skickar
ursprunget `null`; i serverläge appens adress. Hur det slås på står i respektive dokumentation (länk i dialogen).
Går det inte att ändra på servern återstår proxyinställningen (se [api-konfiguration.md](api-konfiguration.md))
eller *Hämta via bryggan*.

ArangoDB och SurrealDB tar frågor på sina egna språk, AQL och SurrealQL: varje samling eller tabell får en fråga som du kan ändra,
och den allmänna ändpunkten tar vilken fråga som helst (för ArangoDB i vilken som helst av användarens databaser). Svaret blir rader
med fälten som kolumner och nästlade värden som JSON; för SurrealDB blir den sista satsens resultat tabellen, och en sats som
misslyckas visas som tjänstens fel. Källan läser bara: en fråga med ett ord som ändrar databasen utanför strängar, kommentarer och
citerade namn skickas inte (i AQL `INSERT`, `UPDATE`, `REPLACE`, `REMOVE` och `UPSERT`; i SurrealQL `CREATE`, `INSERT`, `UPDATE`,
`UPSERT`, `DELETE`, `RELATE`, `DEFINE`, `REMOVE`, `ALTER`, `REBUILD`, `KILL`, `LIVE`, `ACCESS` och funktionerna `fn::`, `http::` och
`api::`). Kontrollen är ett skydd, inte en garanti: ge helst källan en användare som bara får läsa (i ArangoDB rätten `ro` på
databasen, i SurrealDB rollen Viewer).

ArangoDB loggar in med användarnamn och lösenord på `/_open/auth` och skickar sedan den token (JWT) som servern ger, så att
lösenordet bara går iväg när en ny token behövs; under *Fler alternativ* kan du välja Basic i stället. Servern svarar själv på
webbläsarens CORS-frågor med det ursprung som frågar. Appen skickar inga kakor, så `--http.trusted-origin` behövs inte (den gäller
bara anrop med kakor); en proxy framför servern måste släppa igenom `OPTIONS` och rubriken `Authorization`. En kantsamling har
fälten `_from` och `_to`; hämtad som tabell erbjuder Hantera att göra den till en graf (*Gör graf av tabeller*, med
dokumentsamlingen som noder och `_id` som id), se [grafer.md](grafer.md#graf-av-två-tabeller).

SurrealDB får namnrymd och databas i rubrikerna `Surreal-NS` och `Surreal-DB` (`NS` och `DB` i version 1.x, som du väljer under
*Fler alternativ*). Basic gäller en rotanvändare; en användare i en namnrymd eller databas loggar in med en token från `/signin`.
SurrealDB tillåter som standard anrop från alla ursprung; en proxy framför servern måste släppa igenom `OPTIONS` och rubrikerna
`Surreal-NS`, `Surreal-DB` och `Authorization`.

Nycklar och lösenord stannar i sessionen eller sparas krypterat; konfigurationen som skapas kan exporteras och
delas utan dem. Svarsformaten `graphql`, `sparql`, `influx-csv` och `surrealdb`, `lift` (lyfta upp ett nästlat objekt till
kolumner), `nested` (nästlade värden som JSON), sidbläddringen `cursor-id`, inloggningen `jwt` och kontrollen `readOnly` beskrivs
i [api-konfiguration.md](api-konfiguration.md) och kan användas i egna konfigurationer.

### Fler databaser och hur de nås

En databas med öppen källkod nås på något av tre sätt: direkt från webbläsaren över HTTP (Extern databas, Neo4j), genom bryggan
med en drivrutin, eller inte än.

| Databas | Väg | Skäl |
|---|---|---|
| PostgreSQL, PostGIS, TimescaleDB | Bryggan (pg8000); PostgREST eller Supabase över HTTP | PostGIS och TimescaleDB är tillägg i PostgreSQL; geometrin kommer som WKT |
| CockroachDB, YugabyteDB, CrateDB, QuestDB | Bryggan (pg8000) | Talar PostgreSQL:s protokoll; CrateDB och QuestDB saknar skrivskyddade transaktioner, så där gäller ordkontrollen |
| MySQL, MariaDB | Bryggan (PyMySQL) | |
| Oracle | Bryggan (python-oracledb i tunt läge) | Rent Python, ingen Oracle-klient behövs |
| SQL Server | Bryggan: SqlClient i PowerShell, pyodbc i Python | python-tds (MIT) läggs inte till: kryptering kräver pyOpenSSL och ett CA-certifikat, annars går inloggningen okrypterad |
| Firebird | Bryggan via ODBC (Firebirds ODBC-drivrutin) | firebird-driver (MIT) behöver Firebirds klientbibliotek installerat; ODBC räcker tills vidare |
| SQLite | Filer direkt i appen, eller bryggan | |
| Neo4j, Memgraph | Neo4j-källan (Bolt över WebSocket) | Memgraph talar Bolt; inte prövat mot en riktig Memgraph |
| Elasticsearch, OpenSearch, CouchDB, ClickHouse, InfluxDB 2 | Extern databas över HTTP | Servern måste tillåta CORS; ClickHouse nås också genom bryggan med MySQL- eller PostgreSQL-protokollet |
| InfluxDB 3 | Inte än | Frågas med SQL över `/api/v3/query_sql`; familjen läser InfluxDB 2 med Flux |
| ArangoDB, SurrealDB | Extern databas över HTTP | AQL i `/_api/cursor` och SurrealQL i `/sql`; källan läser bara, och en kantsamling i ArangoDB kan bli en graf |
| MongoDB | Bryggan (PyMongo, bara i Python-bryggan) | Samlingar blir tabeller, och frågor är MongoDB:s egna JSON-kommandon (`find`, `aggregate`); Atlas nås med `mongodb+srv://`, eftersom Atlas Data API över HTTP är nedlagt |
| Cassandra, ScyllaDB | Inte än | cassandra-driver (Apache-2.0) talar CQL utan DB-API, och det finns inget HTTP-gränssnitt utan tillägg |
| Trino, Presto | Inte än | trino (Apache-2.0) följer DB-API, men HTTP-protokollet saknar CORS och drivrutinen drar in fler paket |
| Redis, Valkey | Inte som tabellkälla | Nycklar och värden utan tabeller |
| H2, HSQLDB, Derby | Inte alls | Bara JDBC (Java); ingen drivrutin i Python med tillåten licens |

### Neo4j över Bolt

Valet **Neo4j** under *Databaskällor* ansluter till Neo4j Aura eller en egen server med Neo4j:s
drivrutin över WebSocket (`neo4j+s://…`, databas, användarnamn och lösenord; lösenordet sparas aldrig i klartext). Källan
öppnar en Cypher-redigerare: resultatet blir en tabell, eller en grafdatamängd när svaret innehåller noder och
relationer; frågor kan sparas på källan. Anslutningen kräver samtycke (ändamålet Neo4j) och omfattas inte av CORS; en
egen server utan TLS (`bolt://`) nås bara från en sida över http://. Se [grafer.md](grafer.md#neo4j-som-källa).

### OpenCDE-server (BCF och Documents API)

Valet **OpenCDE** under *Vanliga källor* ansluter till en server som följer buildingSMARTs
OpenCDE-API:er, till exempel [Dataregium](https://github.com/marwiss/Dataregium). Ange serverns adress. Lämna klient-id tomt när servern låter appen registrera sig själv (se nedan), annars det klient-id som
serverns administratör har registrerat för Dataspatium (en publik klient med omdirigeringsadressen
`http://127.0.0.1:8080/oauth-callback.html`, eller motsvarande för den adress appen servas på). Källan öppnar en vy där
du loggar in på servern (OAuth2 med PKCE i ett popup-fönster; från file:// klistrar du in adressen du hamnar på efter
inloggningen), väljer projekt och hämtar ärenden, kommentarer, viewpoint-komponenter (ett IFC-element per rad), händelser
och filer som tabeller. *Hämta dokument* öppnar serverns egen sida för dokumentval (Documents API); de valda filerna
hämtas och importeras som om du släppt dem i appen, så en IFC-modell blir en modelldatamängd. Åtkomsttoken finns bara i
sessionen och exporteras aldrig med källan. Anslutningen kräver samtycke (ändamålet OpenCDE-server) och att servern
tillåter anrop från webbläsaren (CORS).

En **lokal Dataregium** på den egna datorn (serverns on premise-läge, `opencde init --local`) svarar på `http://127.0.0.1:8000`.
Ange den adressen och lämna klient-id tomt: den lokala servern låter appen registrera sig själv, tillåter anrop från appen öppnad från
file:// och från `http://127.0.0.1:8080`, kräver PKCE som vanligt och svarar bara när adressen i anropet är den egna datorns. Appen ser
på adressen att servern är lokal; allt annat fungerar som mot en server på nätet. Öppnas appen från en adress på nätet, som GitHub
Pages, frågar Chromium-baserade webbläsare (Edge och Chrome) först om sidan får nå enheter i det lokala nätverket (*Local Network
Access*). Svara ja, annars stoppar webbläsaren anropen till 127.0.0.1 och appen säger att servern inte gick att nå. Ett tidigare nej
ändras i webbläsarens inställningar för webbplatsen. Servern måste också tillåta anrop från appens ursprung (för Pages
`https://marwiss.github.io`).

Appen talar BCF API 3.0 och 2.1. Den väljer den nyaste version som servern erbjuder, och en server med bara 2.1 fungerar också: en sådan
saknar ofta Foundation API och Documents API, så appen läser versionen ur `/bcf/versions` och inloggningsadresserna ur `/bcf/2.1/auth`, och
lämnar bort *Hämta dokument*. Under *Fler alternativ* i dialogen kan du välja version själv, och erbjuder servern flera kan du byta i källans vy.
I 2.1 listar *Filer i projektet* bara BCF-dokumenten, ärenden saknar serverns löpnummer och en viewpoint går inte att ta bort. I gengäld kan en
kommentar vara ett svar på en annan: knappen *Svara* i panelen *Ärenden*.

En server med bara Documents API, som en Dataregium på nivån Dokument, har inga BCF-projekt att välja. Källans vy visar då *Hämta dokument*
utan projektlista, och fliken *Till CDE* i Dela skickar genom Documents API, där serverns egen sida frågar efter projektet. Under nivån
BIM och GIS hoppar *Hämta dokument* över en BCF-fil bland de valda, säger varför i loggen och hämtar resten.

Kortet *Projektets medlemmar* visas när servern har projektadministration (Dataregiums tillägg). Den som är projektansvarig
(manager) i ett projekt, utan att vara serveradministratör, loggar in med *Logga in som projektansvarig* och ser sina projekt och
deras medlemmar med roll: läsare, bidragsgivare, redaktör eller projektansvarig. Du lägger till en person med det exakta
användarnamnet på servern, ändrar en roll, tar bort en medlem och byter projektets namn; varje ändring bekräftas först. Servern låter
inte projektet bli utan projektansvarig och säger till; projekt tas inte bort härifrån, och nya konton skapar en administratör.

Har projektet team visar kortet också dem: namn, ansvarig, medlemmar och det IDS-dokument vars specifikationer avgränsar
teamets del av modellen. Du lägger till ett team med namn, ansvarig (en redaktör eller projektansvarig), medlemmarnas användarnamn
och IDS-dokumentet, som väljs bland projektets filer eller anges med sitt id, och tar bort ett team; servern kontrollerar att de
angivna finns i projektet. En ändring som bara rör ett teams del godkänns av teamets ansvarige, inte av en projektansvarig (se
*Ändra med AI* i CAD och BIM).

Har serverns administratör slagit på spegling (Dataregium från steg 7) visar kortet också *Spegling till en kodplattform*: servern
speglar då projektets git-repo åt ett håll till ett tomt repo på en kodplattform, till exempel GitHub. Du anger repots https-adress,
en finkornig token för just det repot, när token går ut (högst ett år, ett år om du inte anger något) och den största fil som
plattformen tar (100 MiB hos GitHub; större filer lämnas utanför). Du bekräftar först att projektets filer, med de personuppgifter de
kan bära, lämnar servern. Token skickas en gång till din server, i anropets kropp och aldrig i adressen eller CDE-loggen, och sparas
aldrig i appen; servern låser in den och visar den aldrig igen. Kortet visar sedan speglingens läge: väntar, speglat, ändrat sedan
senaste speglingen eller fel med serverns ord, när den senast speglades, vilka grenar som speglats och vilka filer som lämnats
utanför. *Sluta spegla* tar bort speglingen; repot på plattformen står kvar.

Ärenden hämtas i sidor om 500. En lista som servern har kapat (Dataregium kapar vid 1 000 poster) läses till slut genom
serverns rubrik Link med rel="next", men bara på samma server, så att din token aldrig går någon annanstans.

Kortet *IFC-DB* (tidigare IFC-LPG) visas när servern har en graf, se [grafer.md](grafer.md#ifc-db-på-en-dataregium-server).

Under *Filer i projektet* listar källan de modeller och dokument som servern har för projektet. *Hämta* gör en datamängd av
filens eget slag, så en IFC-fil blir en modell och en CSV-fil en tabell, och datamängden minns vilken server, vilket projekt
och vilken version den kom från. I Hantera visar kortet *Från CDE* detta, och *Sök ny version* frågar servern om dokumentet
har en nyare version; den hämtas då som en egen datamängd bredvid den gamla. *Öppna på servern* öppnar serverns egen sida för
versionen (Dataregiums detaljsida med validering, skillnader och nedladdning) i en ny flik, där du är inloggad på servern. Sidan
*Servrar* i Hantera, under arbetsytan, listar de OpenCDE-servrar som lagts till som källor, om sessionen är inloggad, och det som
hämtats från var och en, med *Öppna på servern* och *Hämta från servern*; inget hämtas för att visa den. Har servern en git-historik per projekt
(Dataregium från fas 5.2) visar kortet också vilken commit versionen ligger i, och från fas 5.5 själva commiten: meddelandet med
dess trailers, vem som gjorde den och vem som lade in den, basversionen och, för en sammanfogad version, uppladdningen som den kom
eller förslagets prövning. Källan säger också vad du får göra i projektet,
till exempel skapa ärenden eller ladda upp dokument. När källan skapas frågar dialogen servern var man loggar in; svarar
servern inte då, frågar appen igen vid första inloggningen.

Medan serverns egen sida är öppen i ett popup-fönster (inloggning, dokumentval, uppladdning) visar appen knappen *Avbryt*, så att du kan sluta vänta om fönstret stängts eller kommit bort.

Medan serverns egen sida är öppen i ett popup-fönster (inloggning, dokumentval, uppladdning) visar appen knappen *Avbryt*, så att du kan sluta vänta om fönstret stängts eller kommit bort.

Tillåter servern det, registrerar appen sig själv som klient när du lämnar klient-id tomt, så ingen administratör behöver
dela ut något. Datamängder kan också gå tillbaka till servern: fliken *Till CDE* i Dela skickar en datamängd i valfritt format,
eller originalfilen, till ett projekt, antingen genom Documents API, där serverns egen sida frågar efter titel och version,
eller som BCF-dokument. En datamängd som hämtats från servern kan skickas som en ny version av sitt dokument.

För Dataregiums IFC-graf finns startkod i vyn: modellerna i grafen och den senaste färdiga per dokument, byggdelar per klass, väggarnas GTIN, ärenden per status,
ärenden och deras byggdelar, ärenden som rör en byggdel och en graf av ärenden, viewpoints och komponenter. Välj en fråga, ändra
och kör. Det förutsätter att den som driver servern har gjort Bolt åtkomlig; utvecklingsstacken gör det, en produktionsserver
gör det sällan.

Ett arbetsytepaket kan också gå genom servern: fliken *Till CDE* skickar det som dokument, och kortet med projektets filer visar
knappen *Ta emot* för paketfiler, som tar emot paketet precis som när filen släpps i Inhämta.

Kortet *Logg* längst ned i källans vy visar allt appen skickat till servern under sessionen: tid, metod, API (Foundation,
BCF eller Documents) och operation enligt specifikationen, status och tid. Ett klick på en rad visar rubrikerna (tokens och kakor
dolda), en förklaring av vad operationen gör med länk till specifikationen, och knappen *Kopiera som curl*. Slå på *Spara kroppar*
för att även se begärans och svarets innehåll (text, högst 64 kB; aldrig token-anrop). Loggen finns bara i minnet och skickas
aldrig; den kan sparas som JSON eller som en datamängd. Appen sätter rubriken X-Request-Id på varje anrop så att serverns egen
logg kan paras ihop med appens; nekar en server rubriken stängs den av för den källan.

Serverns sida beskrivs i Dataregiums dokumentation: [client-guide.md](https://github.com/marwiss/Dataregium/blob/main/docs/sv/client-guide.md) (hur en klient ansluter) och [deploy/local.md](https://github.com/marwiss/Dataregium/blob/main/docs/sv/deploy/local.md) (utvecklingsstacken och hur appen provas mot den).

Dataregium beskriver sina tillägg i `GET /.well-known/dataregium`; appen läser dokumentet när källan öppnas och skriver under rubriken
vilken server det är och vilka tillägg den har (självregistrering, begärandelogg, administration, IFC-DB, graffrågor). En server
utan dokumentet har inga tillägg, och allt enligt specifikationerna fungerar ändå. Serverns felkoder (`code` i svaret, till exempel
`reauthentication_required`) visas på ditt språk; okända koder visar serverns egen text. Länken *Öppna i Dataspatium* på serverns
sidor har formen `index.html#/inhamta/opencde?server=https://…` och öppnar dialogen för en ny källa med adressen ifylld. Finns servern redan som källa öppnas den direkt. Länken kan också peka ut ett projekt och ett dokument
(`&project=…&document=…&version=…`): projektet väljs och dokumentet hämtas som datamängd när du är inloggad. Sidor som Dataregium
öppnar i popup (inloggning, uppladdning, val av dokument) visas på appens språk.

**Administration.** Är du administratör på en Dataregium-server visar källans vy kortet *Administration* (när serverns kapabilitetsdokument säger att administrations-API:t är på). Knappen *Logga in som administratör* begär behörigheten `admin`; sedan finns flikarna Översikt (antal och serverns tillstånd), Användare (skapa, ändra, inaktivera, återställa lösenord, ta bort), Projekt (skapa, byta namn, medlemmar och roller, ta bort), Klienter (registrera, ändra, rotera hemlighet, återkalla token, ta bort), Sessioner (avsluta en eller alla för en användare), Revision, Inställningar och Hälsa, samt Graffråga när servern tillåter läsande Cypher mot IFC-grafen. Farliga handlingar kräver en färsk inloggning: servern svarar `reauthentication_required`, appen öppnar inloggningen igen och upprepar anropet. Engångsvärden (ett första lösenord, en klienthemlighet) visas en gång med knappen Kopiera och skrivs aldrig i loggen. Varje lista kan sparas som datamängd och hämtas igen från Hantera.

**Projektets geodata.** Har servern Dataregiums geodatamodul (`extensions.geo` i kapabiliteterna) visar källans vy kortet *Projektets geodata* när du är inloggad. Servern läser projektets GeoPackage- och GeoJSON-filer till kartlager och visar dem som OGC API Features. *Öppna som geodatakälla* gör det valda projektets lager till en geodatakälla av sitt eget slag, med en ändpunkt per lager, som öppnas i Inhämta som de andra geodatakällorna (se Öppna geodata nedan). Den loggar in genom OpenCDE-källan: inloggningens token skickas bara till serverns egen adress, i rubriken Authorization och aldrig i adressen, och anropen omfattas av samtycket för OpenCDE-servrar. Formuläret följer servern: filterfältet finns bara när serverns konformans har Basic CQL2, och datetime-fältet bara för ett lager vars utbredning har en tid. Ett lager med flera versioner har fältet *Version*, där tomt är den senaste och de äldre kan väljas (`?version=`, som följer med till varje sida). Raden under lagrets namn säger hur många versioner det har och om dess fid behålls mellan versionerna eller är radnummer. Under formuläret jämför *Jämför versioner* två versioner av lagret, som förval den senaste och den före den: resultatet är en tabell med de tillagda, borttagna och ändrade objekten, med de ändrade kolumnerna och geometrin, så att den kan sparas och öppnas som karta. Objekten paras på fid när båda versionerna behåller det, annars på sina egenskaper (lika egenskaper är samma objekt, och ett sådant med annan geometri är ändrat). En server med bara geodatamodulen, utan OpenCDE-modulen, har varken Foundation API eller BCF: appen hittar då inloggningen i serverns metadata (RFC 8414), och kortet listar de projekt du är medlem i, med antal lager, din roll och senaste inläsning. En äldre server utan listan ger i stället ett fält för projektets id. Där tar servern emot filerna själv. Kortet listar dem med hur inläsningen gick (väntar, läses in, inläst eller fel med serverns ord), och *Ladda upp till CDE:ns geodata* skickar en tabell eller plan som en granskad kopia i GeoPackage eller GeoJSON (genom granskningen före delning), eller dess originalfil i GeoPackage eller GeoJSON som den är efter en varning. Filen går med sin SHA-256 (`Content-Digest`) och en engångsnyckel (`Idempotency-Key`), så att ett nytt försök efter ett förlorat svar inte ger en fil till, och appen följer inläsningen tills servern är klar. *Ny version* skickar datamängden som filens nästa version i samma format, och *Ta bort* tar bort filen med alla versioner och lager efter en fråga, bara om den inte har ändrats sedan listan visades (`If-Match`). Bara redaktörer och projektansvariga får skicka och ta bort. På en server med OpenCDE-modulen kommer geodatan in som vanliga dokument (fliken *Till CDE* i Dela), och servern läser dem till lager efter några minuter. Lagren kan också visas som vektorrutor (MVT) utan att hämtas: ange projektets adress (`…/geo/1.0/projects/<id>`) under *Kartrutor (OGC API – Tiles)* i en kartvy i Visualisera, så läses och hämtas rutorna med inloggningen till källan (se [Kartor](kartor.md)).

## Öppna geodata

*Geodatakälla* under *Geodatakällor* är en lista över **färdiga geodatakällor**: öppna WFS-, OGC API Features-
och ArcGIS-tjänster från nordiska myndigheter och kommuner (SCB, SGU, Naturvårdsverket, SLU Artdatabanken, Riksantikvarieämbetet,
Skogsstyrelsen, Sundsvalls kommun, Kartverket, Miljødirektoratet, Riksantikvaren, Statistikcentralen, SYKE, Helsingfors, Väylävirasto,
Danmarks Miljøportal, Københavns Kommune, Plandata.dk, Landmælingar Íslands med flera), alla prövade från webbläsaren
hela vägen till ett hämtat objekt med geometri, också Kartverkets WFS-tjänster, som bara ger GML. En förinställd källa öppnas, övriga läggs till med ett klick och lagren läses från
tjänsten; filtrera på namn, land eller innehåll. Listan ligger i `presets/geodata/services.json`. En tjänst som inte står
i listan lägger du till under *Egen geodatakälla* (se nedan).

Hela svenska detaljplaner hämtas i läget **Hela detaljplaner** hos en WFS med Lantmäteriets NGP-lager (den färdiga källan
*Sundsvall med grannkommuner: detaljplaner i NGP-form (WFS)*, utan nyckel) och hos *Lantmäteriet geodataplattformen:
detaljplaner*: sök på namn eller beteckning och välj en plan, se [planer.md](planer.md#hela-detaljplaner-från-en-geodatakälla).

Tre källor hämtar nordiska planer: *Plandata.dk (WFS)* och *Skipulagsstofnun skipulagsgögn (ArcGIS)* har knappen **Hämta plan**
som läser en hel lokalplan respektive ett deiliskipulag (alla lager) med planens nummer och sparar den som plan, och
*Ryhti kaavatiedot (OGC API Features)* ger Finlands planindex. Se [planer.md](planer.md#planer-från-andra-nordiska-länder).
Boverkets Planbestämmelsekatalog finns som vanlig API-källa (*Boverket Planbestämmelsekatalogen*), se [planer.md](planer.md), och
modellen för digitala översiktsplaner som *Boverket ÖP-katalogen* (versionerna, den gällande versionens kategorier och underkategorier
med beskrivning och vägledning, nivåerna och datatyperna; öppen utan nyckel). *Boverket Ändamålskatalogen* ger ändamålen för
byggnader och mark (sök på ord, hela katalogen som träd eller ett begrepp på nummer och version, med kopplingen till INSPIRE).
*Boverket författningssamling* söker i föreskrifternas, ändringarnas och de allmänna rådens text (BFS och BOFS) och listar dem med
länk till dokumentet, alla eller en sort, en grundförfattnings ändringar, en författning på dess id eller dess fulltext.
*Boverket Begreppsbanken* ger Boverkets begrepp för plan, lov, bygg och byggregler med definitioner: sök på ord, ett begrepp på id
eller namn, ordlistorna och ämnesorden.

En geodatakälla, färdig eller egen, är en vanlig API-källa. Appen läser tjänstens lager och lägger en ändpunkt per lager
plus en allmän där du anger lagret själv. Svaren läses i WGS 84: datamängden får en geometrikolumn och öppnas som karta i Bearbeta (se
[kartor.md](kartor.md)). Arbetsytan visar källan så här, uppifrån:

- **Lager** och **Hela detaljplaner**: lägena, bara när källan har hela planer (se ovan). Utan planer finns bara lagren.
- **Sökrutan**: i *Lager* filtrerar den lagren medan du skriver, i *Hela detaljplaner* söker den bland planerna (se
  [planer.md](planer.md#hela-detaljplaner-från-en-geodatakälla)). Pil ned går till listan, Esc tömmer rutan. Bredvid står
  hur många lager filtret visar och **Läs om lagren**, som läser lagerlistan från tjänsten igen.
- **Valfritt lager**: ett lager som du anger själv, till exempel ett som inte står i listan.
- **Listan** med lagren, som fyller resten av arbetsytan och rullar för sig själv. Piltangenterna flyttar mellan lagren.

Välj ett lager så visas dess formulär i **Egenskaper** till höger, ovanför uppgifterna om tjänsten: begränsa gärna med ett
område (bbox), ange ett filter eller kolumner och välj **Hämta**. Svaret tar listans plats i arbetsytan: en liten karta
ovanför tabellen och knapparna som sparar det. *Öppna som karta* tar dig till den sparade datamängden, och **Alla lager**
överst går tillbaka till listan. Formuläret står kvar i Egenskaper, så att du kan ändra det och hämta igen. I ett smalt
fönster (under 1 100 px) är Egenskaper ett flak som öppnas när du väljer ett lager och stängs när du hämtar.

| Familj | Upptäckt | Hämtning | Nyckel |
|---|---|---|---|
| WFS 2.0 (GeoServer, MapServer, ArcGIS Server, Deegree) | GetCapabilities | GetFeature med det GeoJSON-format som kapabiliteterna anger (`application/json`, `GEOJSON` med flera) och `srsName=EPSG:4326`, eller med GML när tjänsten inte ger GeoJSON (se nedan); område (bbox), CQL-filter, kolumner; sidor med `startIndex`/`count`, aldrig större än tjänsten skickar (`CountDefault`) | Bearer (valfritt) |
| OGC API Features | `/collections` | `/collections/{id}/items` med bbox, datetime och filter; next-länkar följs; en samling som lagras i ett annat system och erbjuder CRS84 (Lantmäteriets geodataplattform) hämtas med `crs` och `bbox-crs` i CRS84 | Bearer (valfritt); OAuth2 för Lantmäteriets geodataplattform |
| STAC (SpatioTemporal Asset Catalog) | `/collections` | `/search` med `collections`, område och tid; next-länkar följs; varje post blir en yta med sina egenskaper, och tillgångarnas adresser blir kolumner `asset_<namn>` | Bearer (valfritt) |
| ArcGIS REST (FeatureServer, MapServer) | Tjänstens beskrivning eller hela katalogen med mapparna, och varje tjänsts lager utom grupp- och rasterlager | `/{lager}/query` med where, område, `f=geojson` och `outSR=4326`; sidor med `resultOffset`, aldrig större än `maxRecordCount`; en sida som tjänsten inte klarar (fel 500 för tunga ytor) hämtas igen en fjärdedel så stor | Token (valfritt) |

Fel som tjänsten själv rapporterar visas med tjänstens text och felkod, till exempel *Service WFS is disabled
(ServiceUnavailable)* från en avstängd WFS eller ett ArcGIS-fel, och en WFS som varken ger GeoJSON eller GML säger vilka
format den ger.

**GML.** En WFS som bara ger GML (Kartverket och andra INSPIRE- och deegree-tjänster) läses med appens egen GML-läsare. Den
klarar GML 3.2 (som WFS 2.0 skickar), GML 3.1.1 och GML 2.1.2 med enkla objekt: punkter, linjer, ytor och deras
multiformer, och de vanliga kurvorna förenklade (bågar och cirklar ritas som korta raka sträckor). Egenskaperna blir
kolumner; en egenskap som innehåller ett objekt ger kolumner med punkt i namnet, till exempel `identifikasjon.lokalId`,
och upprepade värden sätts ihop med semikolon. Appen ber om svaret i `urn:ogc:def:crs:EPSG::4326` och skickar området med
sitt system (`…,urn:ogc:def:crs:OGC:1.3:CRS84`), eftersom tjänstens eget system kan vara ett annat. Axelordningen följer
`srsName`: en EPSG-kod som URN (`urn:ogc:def:crs:EPSG::4326`) eller som `http://www.opengis.net/def/crs/EPSG/0/…` läses i
EPSG:s ordning, alltså latitud före longitud och nordlig före östlig koordinat i de system som EPSG definierar så (SWEREF 99,
RT 90, ETRS-TM), medan CRS84, `EPSG:4326` och `http://www.opengis.net/gml/srs/epsg.xml#4326` läses som x och y, som
deegree, GeoServer och MapServer skriver dem. En första koordinat som inte kan ligga i sitt system på det angivna sättet
läses åt andra hållet. Koordinaterna blir appens vanliga: longitud och latitud, eller östlig och nordlig koordinat.
Samma läsare läser en .gml-fil i Inhämta (se [format.md](format.md)).

Förinställda geodatakällor utan nyckel (CORS verifierat): SCB öppna geodata, SGU:s jordarter (berggrund, brunnar och
grundvattenmagasin finns i listan), Havs- och vattenmyndigheten, Riksantikvarieämbetets fornlämningar, Skogsstyrelsen,
Kartverkets administrativa enheter, fastighetskarta och ortnamn (Norge; GML) samt Statistikcentralen och
SYKE:s skyddade områden (Finland). Lagren läses från tjänsten första gången källan öppnas och kan läsas om med
*Läs om lagren*; listan sparas i din kopia av källan. Lantmäteriets geodataplattform (detaljplaner, byggnader, strandskydd, kulturhistoriska lämningar och gränsen för fjällnära skog) finns som nivå 2 med
en nyckel som alla kan få utan kostnad genom Geotorget, se [planer.md](planer.md#hela-detaljplaner-från-en-geodatakälla). Detaljplanerna öppnas som en
förinställd källa; byggnaderna, strandskyddet, lämningarna, gränsen för fjällnära skog och översiktsplanerna läggs till som egna källor med samma
inloggning, och nycklarna du angett för detaljplanerna i sessionen följer med.

**Trafikverkets NVDB** (*Trafikverket NVDB: vägdata*) ger 45 objekttyper ur Nationella vägdatabasen, som hastighetsgränser,
vägnummer, bärighet, antal körfält, gatunamn, korsningar och rastplatser, med en ändpunkt per objekttyp. Den kräver en
kostnadsfri nyckel från [data.trafikverket.se](https://data.trafikverket.se/), som skickas i begärans kropp och aldrig i
adressen. Ange området i WGS 84 som för de andra källorna; appen räknar om det till SWEREF 99 TM, och utan område hämtas hela
landet. Svaren läses i sidor om 5 000 objekt, och geometrin räknas om till WGS 84 så att datamängden öppnas som karta. Data
är CC0.

**Lantmäteriets STAC med nyckel** (*Lantmäteriet geodata med nyckel (STAC)*) söker i Lantmäteriets fyra kataloger: vektordata
(byggnader, marktäcke, ortnamn, fastighetsindelning och adresser), ortofoton, höjddata (markhöjdmodellen och laserdata) och
kartor. Välj samling och ange ett område; resultatet är filernas ytor som karta med adresserna till filerna. Kortet **Filer i
källan** i Hantera hämtar sedan filerna med nyckeln: vektorfilerna läses in som datamängder (en ZIP packas upp och en
GeoPackage ger en datamängd per lager), och raster, punktmoln och andra filer som appen inte läser sparas på datorn, högst 20
åt gången. Höjder i punkter ger åtgärden *Höjd ur markhöjdmodellen* i Bearbeta, som läser markhöjdmodellens rutor direkt.
Nyckeln är konsumentnyckeln och konsumenthemligheten från ett kostnadsfritt konto i
[Geotorget](https://geotorget.lantmateriet.se/); appen hämtar en åtkomsttoken med dem, och den skickas bara till
Lantmäteriets API och filservern dl1.lantmateriet.se.
En höjdprofil längs en linje ritar Visualisera (*Nytt diagram* → *Höjdprofil längs en linje*).

### Egen geodatakälla

**Egen geodatakälla**, direkt under *Geodatakälla* i *Geodatakällor*, gör en källa av adressen till en geodatatjänst som
inte står bland de färdiga, på samma sätt som databaskällorna. Välj familj (WFS, OGC API Features, STAC eller ArcGIS REST),
ange adressen och, om tjänsten kräver det, nyckeln (den sparas bara i sessionen), och välj *Lägg till källa*. Den nya
källan hamnar under *Tillagda källor* och öppnas med sina lager. Formuläret visas i mitten i Inhämta och som dialog när
det öppnas från ett annat läge, och det har adressen `#/inhamta/owngeodata` och ett kommando i paletten.

### Geodataportalen

**Geodataportalen** (geodata.se) är den nationella katalogen över myndigheters, regioners och kommuners geodata. Vyn
*Geodataportalen* under *Geodatakällor* i Inhämta söker i katalogen och visar en post per träff med titel, organisation,
beskrivning och det posten länkar till. Brytaren *Bara det som går att hämta* (på från början) visar bara poster med en
tjänst eller fil som appen kan hämta. Varje post har en åtgärd per slag av länk:

- **Lägg till som geodatakälla** för en WFS-, OGC API Features- eller ArcGIS-tjänst: formuläret *Egen geodatakälla* öppnas i
  arbetsytan med tjänsten och adressen ifyllda, och *Lägg till* gör källan.
- **Hämta lagret** för samma tjänster: källan läggs till direkt, och har tjänsten flera lager väljer du ett i posten och trycker
  *Hämta*. Lagrets första sida (det tjänsten skickar i ett svar) blir en datamängd som väljs i listan; fler objekt, eller de
  inom ett område, hämtar du från källan.
- **Hämta filen** för en nedladdning (ZIP, GeoPackage, GeoJSON, GML): filen hämtas och läses in som en fil från en adress,
  med förhandsgranskning och kolumner. Är länken ett INSPIRE ATOM-flöde läser appen flödet först och listar dess filer, och
  flöden för enskilda datamängder öppnas med *Öppna flödet*.
- **Visa på kartan** för en WMS: appen läser tjänstens lager och ritar det första som ett WMS-lager på en karta i posten,
  ovanpå länsgränserna; välj ett annat lager i listan. *Kopiera WMS-adress* ger adressen till en kartvy i Visualisera. En post
  med bara en WMTS visas på samma sätt, med lagrets kartrutor i Web Mercator.

Adresserna kommer från katalogen och inte från dig, så appen frågar innan den kontaktar varje ny värd (samtycke per värd),
också för varje senare hämtning från en källa som lagts till härifrån. Poster vars villkor kräver en nyckel, en licens eller ett
avtal (till exempel Lantmäteriets produkter eller INSPIRE:s begränsningar enligt artikel 13) märks *Kräver nyckel eller avtal*
med villkoren. Stänger en tjänst ute webbläsare (CORS, som många nedladdningar och ATOM-flöden gör) säger posten det och hur
bryggan på den egna datorn kan hämta det, med en knapp till bryggan. Träfflistan kan också hämtas som tabell under fliken
*Ändpunkter* i källan *Geodataportalen (sök geodata)*.

Geodatatjänster svarar ofta med många objekt: begränsa med ett område eller ett filter, och höj *Högsta antal sidor*
under *Fler alternativ* bara när det behövs. En egen tjänst måste tillåta anrop från webbläsaren (CORS) på samma sätt som
databaskällorna; de flesta myndigheters GeoServer och ArcGIS Server gör det.

## Gränser för kartor

*Gränser för kartor* under *Geodatakällor* är förenklade kommun- och regiongränser för tematiska kartor som följer med
appen: län och kommuner i Sverige (SCB, Digitala gränser, CC0), regioner och kommuner i Danmark (DAGI), fylken och kommuner
i Norge (Kartverket, CC BY 4.0) och landskap och kommuner i Finland (Statistikcentralen, CC BY 4.0). Välj en uppsättning,
läs var den kommer ifrån och under vilken licens, och tryck på **Importera gränser**. Den blir en datamängd med kod, namn
och geometri i longitud och latitud (WGS 84), som du kopplar till din statistik med koden och visar på en karta (se
[visualisera.md](visualisera.md)). Ingenting hämtas från nätet.

## Exempeldata

*Exempeldata* under *Övriga källor* är små öppna datamängder som följer med appen, så att du kan prova lägena utan egna
filer. Varje exempel säger vad det är, var det kommer ifrån, under vilken licens och vad som är ändrat; **Importera** gör
en ny datamängd av ett exempel och **Importera alla** av alla. Ett exempel som redan finns i arbetsytan märks och kan
öppnas direkt. Vid första starten, när arbetsytan är tom, länkar Filer hit, och i Hantera gör **Prova med exempeldata**
det. Ingenting hämtas från nätet.

Översiktsplanen, detaljplanen och huset ligger på samma plats, i Björred i Lomma kommun: huset står i detaljplanens
bostadsområde, och detaljplanen ligger i översiktsplanens utbyggnadsområde för bostäder.

| Exempel | Slag | Källa och licens | Verkligt eller exempel |
|---|---|---|---|
| Befolkning per kommun 2024 | Tabell: folkmängd och landareal för Sveriges 290 kommuner | SCB, Statistikdatabasen, CC0 | Verkligt |
| Översiktsplan Lomma 2020 | Plan (översiktsplan) i utbytesformatet för översiktsplaner (GeoJSON) | Lomma kommun, öppna data, CC0; kommungränsen från SCB, CC0 | Verkligt; Lommas lager är förda till ÖP-katalogens kategorier av Dataspatium |
| Detaljplan Björreds vångar etapp I | Plan (detaljplan) i Detaljplan 4.1 (GeoJSON) | Lomma kommun, öppna data, CC0 | Planområdet, namnet, syftet och diarienumret är verkliga; användningarna och bestämmelserna är ett exempel, inte kommunens planförslag |
| Hus i Björreds vångar (IFC) | Byggnadsmodell (IFC4) | buildingSMART International, Sample-Test-Files, CC BY 4.0 (© buildingSMART International Ltd.) | Verklig exempelmodell, georefererad på tomten av Dataspatium och utan personnamn |
| Färdigställda lägenheter per kommun 2024 (JSON) | Tabell ur SCB:s svar i JSON-stat 2.0 | SCB, Statistikdatabasen, CC0 | Verkligt |
| Kommungrannar (graf för Neo4j) | Graf: kommunerna och vilka som delar en gräns, som Cypher-skript | Uträknat ur SCB:s Digitala gränser, CC0 | Uträknat av Dataspatium |
| Kommungränser (SCB) | Kartlager: kommunernas ytor i WGS 84 | SCB, Digitala gränser, CC0 | Verkligt, förenklat för tematiska kartor |

Grafen räknar två kommuner som grannar när de delar en sträcka av gränsen, inte när de bara möts i en punkt. Gränserna
är förenklade och följer land, så kommuner som bara består av öar får inga grannar. Skriptet går också att köra i Neo4j,
och tabellerna går att koppla till gränserna med kommunkoden för en karta. Källorna, ändringarna och hur filerna byggs
står i `presets/exempeldata/KALLA.md`.

## Länkade filer

I Chrome och Edge finns knappen **Länka en fil på datorn** i Inhämta. Filen väljs med datorns filväljare och
importeras som vanligt, men datamängden behåller en länk till filen: **Uppdatera från disken** i Hantera läser
filen igen med samma inställningar, byter ut raderna och spelar upp receptet (rensningar, nya kolumner och
kopplingar görs om). Webbläsaren kan fråga om lov att läsa filen igen efter en omstart. Firefox saknar funktionen;
där importerar du filen på nytt. Format som läses via R (SPSS, Stata, SAS, PX, RDS, Parquet) kan inte länkas.

## WebSocket

Appen har ett anslutningssätt för WebSocket (samtycke per ändamål, JSON-ramar, fråga och svar parade på id). Det är tänkt för strömmande API:er; inga förinställningar använder det ännu. Neo4j går över Bolt med sin egen drivrutin.

## Begränsningar

- Bryggan körs på datorn där appen används; fjärrdatabaser nås via drivrutiner eller DSN på den datorn.
- Högst 100 000 rader per hämtning genom bryggan om inte `-MaxRows` höjs; stora tabeller avgränsas bäst med SQL.
- Access-filer i webbläsaren: inga frågor, länkade tabeller eller lösenord; mycket stora filer tar minne.
- Elasticsearch ger högst 10 000 träffar per sökning (`from` + `size`).
- Alla HTTP-källor kräver CORS; det kan inte kringgås från webbläsaren.
