# De tio lägena

Dataspatium är uppdelat i tio lägen som följer arbetets gång, i samma anda som statistikproduktionens
samla in, bearbeta, analysera och sprida: Inhämta, Hantera, Söka, Rita, Bearbeta, Kontrollera, Analysera, Visualisera,
Exportera, Dela. Alla lägen har samma skelett: lägesväxlaren högst upp, objektpanelen till vänster (med lägets egen rubrik i panelhuvudet: Källor i Inhämta, Datamängder i de övriga), arbetsytan i mitten,
inspektören till höger och statusraden längst ned, med loggen infälld ovanför den. Panelerna byter aldrig plats.
Alt+1 till Alt+9 och Alt+0 växlar läge, i lägenas ordning. En tom arbetsyta öppnas i Inhämta, en arbetsyta med datamängder i Hantera.
Knapparna uppe till höger öppnar kommandopaletten, byter språk, byter tema (ljust, mörkt, följ systemet) och
öppnar hjälpen.

**Statusraden** visar sparstatus, hur mycket lagring arbetsytan använder, den valda datamängden (namn, rader och
kolumner; ett klick öppnar den i Hantera), R-motorns tillstånd (av, startar, redo, upptagen; ett klick startar
den), pågående internetanrop (ett klick visar loggen över anrop), knapparna som fäller in och ut objektpanelen,
inspektören och loggen samt antalet rader i loggen.

**Panelernas bredd** ändras genom att dra i kanten mellan panel och arbetsyta; dubbelklick återställer, och med
tangentbordet flyttar piltangenterna kanten (Skift för större steg, Home och End för minsta och största bredd).
Bredderna sparas. I smalare fönster (under 1 100 px) visar lägesväxlaren bara ikoner, med text på det aktiva
läget, och inspektören öppnas som ett flak över arbetsytan; under 760 px gör objektpanelen likadant. Ett flak
stängs med Esc eller ett klick i arbetsytan.

**Tips** visas för alla knappar när muspekaren vilar på dem eller när de får fokus med tangentbordet; på
pekskärm genom att hålla fingret på knappen.

Kommandopaletten (Ctrl+K eller förstoringsglaset högst upp) når allt från ett sökfält: växla läge, öppna en
datamängd, ett diagram eller en dashboard, köra en bearbetningsåtgärd på den valda datamängden, exportera, öppna
arbetsytan, söka i data, skapa ett paket, kopiera en länk hit, byta tema eller söka efter uppdatering. Länkar har
formen `index.html#/<läge>/<kortnamn>` (eller ett diagrams namn i Visualisera, en söktext i Söka) och fungerar
också från en mapp. Pil upp och ned väljer, Enter
kör och Esc stänger; de senast körda kommandona ligger överst.

Loggpanelens höjd ändrar du genom att dra i dess överkant, eller med piltangenterna när kanten har fokus. Dubbelklick återställer höjden, och höjden sparas.

## Inhämta

Här kommer data in: filer som släpps på ytan, inklistrad text, webbadresser och öppna API:er. Filimporten går i
steg: fil, inställningar med förhandsgranskning, kolumner med typer, klart. Format: CSV och annan avgränsad text,
text med fasta kolumnbredder, Excel, ODS, JSON (även JSON-stat och GeoJSON), XML, SQLite, GeoPackage, shapefile
samt via R: SPSS, Stata, SAS, PX, Parquet, RDS och RData (se
[format.md](format.md)); R-formaten importeras i ett steg utan förhandsgranskning.

Vänsterkolumnen har rubriken Källor i panelhuvudet, som i alla lägen. Grupperna fälls ut och
in med pilen framför rubriken, och webbläsaren minns hur de stod. Här ligger bara källor: en källa innehåller datamängder,
och en ny, tom datamängd skapas i Hantera med *Ny datamängd*.
*Vanliga källor*: Filer, Klistra in, Webbadress, OpenCDE och Mobilen. *Databaskällor*: Extern databas, Databas via bryggan
och Neo4j. *API-källor*: Öppna API:er och API från fil. *Geodatakällor*: Geodatakälla, Egen geodatakälla, Geodataportalen och Gränser för kartor. *Tillagda
källor*: det du lagt till, varje rad med en ta bort-knapp; från start ligger SCB:s och Boverkets öppna API:er där. *Övriga
källor*: Exempeldata och Guider. Allt öppnas i mitten, också formulären som lägger till en källa, med
hjälptexten ovanför; samma formulär visas som dialog när det öppnas från ett annat läge eller ett kort. Varje källa har en
egen adress (`#/inhamta/<källa>`, till exempel `#/inhamta/examples`) och ett kommando i paletten.

*Öppna API:er* visar förteckningen över förinställningar i arbetsytan, med landsknappar och sök: SCB (bläddra i
ämnesträdet eller sök tabell), Folkhälsomyndigheten, Socialstyrelsen, Kolada, Eurostat, SMHI, luftkvalitetsdata,
Naturvårdsregistret, Lantmäteriets geodatakatalog och Sveriges dataportal, samt Boverket och Lantmäteriet Direkt för den
som har nycklar, och därtill källor i Danmark, Norge, Finland, Island, Grönland, Färöarna och Åland samt Nordic
Statistics. *Lägg till* flyttar en förinställning till Tillagda källor och öppnar den; tar du bort den där går den tillbaka
till förteckningen och kan läggas till igen. Egna konfigurationer läggs till med *API från fil* och kan delas; en egen källa
som tas bort raderas med sina sparade nycklar. *Sparade hämtningar* i Hantera listar datamängderna som kommit
från ett API och uppdaterar dem med ett klick, en i taget eller alla. Första gången appen ska kontakta internet
för ett ändamål (API:er, webbadresser, GitHub, komponenter) frågar den om lov; svaret kan sparas. Se
[api-konfiguration.md](api-konfiguration.md).

*Databas via bryggan* öppnar bryggvyn, som först säger varför bryggan behövs och vad den används till (Access, Excel, SQL
Server, SQLite, MySQL, MariaDB, PostgreSQL och ODBC-källor på datorn genom ett litet lokalt skript); varje databas du ansluter
dyker upp under Tillagda källor och öppnar bryggvyn igen med den databasen vald. *Extern databas* gör en källa av en adress
och en nyckel (PostgREST, OData, GraphQL, CouchDB, ClickHouse, Elasticsearch, SPARQL, InfluxDB, Google Sheets och Airtable
över HTTP); MySQL, MariaDB och PostgreSQL nås genom bryggan. OpenCDE och Neo4j har egna val.
Access-filer läses dessutom direkt som filer,
och i Chrome och Edge kan en fil länkas så att datamängden läses in igen från disken. Se [kallor.md](kallor.md).

QGIS-projekt (.qgs, .qgz) blir kartvyer: lagerordning, synlighet och symboler följer med, lagren kopplas till datamängder med samma filnamn och datafiler som släpps tillsammans med projektet importeras först (se [kartor.md](kartor.md)).

*Geodatakälla* under Geodatakällor listar färdiga öppna geodatatjänster, och *Egen geodatakälla* bredvid gör en källa av
adressen till en annan WFS-, OGC API Features- eller ArcGIS-tjänst. Lagren hämtas som GeoJSON och öppnas som kartor, och
källan *Geodataportalen (sök geodata)* söker i den nationella geodatakatalogen och lägger till tjänster med ett klick. Förinställda geodatakällor finns för SCB, SGU, Havs- och
vattenmyndigheten, Riksantikvarieämbetet, Skogsstyrelsen, Kartverket, Statistikcentralen och SYKE, samt Lantmäteriets
geodataplattform för den som har nyckel. Se [kallor.md](kallor.md#öppna-geodata). *Gränser för kartor* bredvid är
kommun- och regiongränser för Norden som följer med appen, var och en med ursprung och licens, och *Exempeldata* under
Övriga källor är små öppna datamängder att prova appen med (se [kallor.md](kallor.md#exempeldata)).

Digitala planer importeras som planer: en detaljplan enligt den nationella specifikationen (GeoJSON) eller
Lantmäteriets referensobjekt, en översiktsplan enligt specifikationen eller Boverkets ÖP-modell (GeoPackage, valet
*Hela översiktsplanen som plan*). Filen känns igen på innehållet, planens uppgifter visas och planen öppnas som
plankarta i Bearbeta med Boverkets färger (se [planer.md](planer.md)).

Grafer (nätverk av noder och kanter) importeras som grafer från GraphML, GEXF, JSON med noder och kanter eller
Cypher-skript; filen känns igen på innehållet, grafens uppgifter visas och grafen öppnas som grafvy i Bearbeta
(se [grafer.md](grafer.md)). Två tabeller blir en graf med knappen *Gör graf av tabeller* i Hantera.

Byggnadsmodeller i IFC och ritningar i DXF blir datamängder av slaget modell. Filens uppgifter visas och modellen öppnas i 3D
eller som ritning i Bearbeta (se [cad-bim.md](cad-bim.md)).

**Mobilen** i källistan samlar allt från telefonen: fliken *Para och ta emot* parar telefonen och tar emot insamlade rader,
foton och filer direkt över det lokala nätet, och fliken *Insamling i fält* bygger ett formulär på en datamängds kolumner och
regler och skickar det till telefonen. Raderna kommer tillbaka som en ny version (se [insamling.md](insamling.md)).

Alla källor i listan ser likadana ut, med en symbol för sin typ och en rad under namnet.

**Appen säger först vad filen är**, till exempel en tabell med platser, en graf eller en byggnadsmodell, och visar den i sin egen form: en karta, bilderna, en skiss av grafen, ritningen eller första sidan. Är något värt att fråga om frågar den: koordinater som verkar ha bytt plats, vilket koordinatsystem de är i, och om en lista med kopplingar ska läsas som en graf. Inget ändras förrän du svarat, och kartan visar vad svaret gör.

**Flera olika filer** sorteras efter vad de är: bilder blir en samling, dokument en annan, och varje annan fil en egen datamängd. Du ser listan först och kan välja bort något. Du kan också släppa en eller flera mappar, och appen läser då alla filer i dem, också i mapparna längre ned; *Välj en mapp* under *Fler alternativ* gör detsamma med tangentbordet. En shapefil läses med sina filer bredvid (`.dbf`, `.prj`, `.cpg`). En fil som inte går att läsa hindrar inte de andra. Under ytan står formaten appen läser, grupperade efter vad de används till: byggnadsmodeller och ritningar, planer, geodata och kartor, tabeller, databaser, statistik, dokument, bilder och grafer (se [format.md](format.md#filer-och-mappar-i-inhämta)).

**Klistra in** tar vilken text som helst och känner igen formatet som för en fil utan filändelse: JSON, GeoJSON, XML, HTML, IFC, DXF, Markdown, CSV, TSV, SQL, LaTeX och fler, som vyn räknar upp grupperade på samma sätt. En tabell får välja avgränsare i nästa steg, och annan text blir ett textdokument (se [format.md](format.md#inklistrad-text)).

**Guider.** Under Guider finns fyra korta vägar från fråga till resultat med riktiga data: jämför kommuner via Kolada, en befolkningspyramid via SCB, väder över lång tid via SMHI och prisutveckling via Europeiska centralbanken. En guide hämtar, rensar och sparar ett diagram. Du får tabellen, diagrammet och stegen att bygga vidare på. Den hämtar från nätet bara när du trycker på *Kör guiden*.

**Datapaket.** En ZIP-fil med `datapackage.json` (Frictionless Data Package) läses in med typerna och titlarna från dess schema, och varje tabell blir en datamängd.

**Filer från ett CDE.** En OpenCDE-källa listar projektets modeller och dokument, och *Hämta* gör en datamängd av filens eget slag som minns var den kom från. Se [kallor.md](kallor.md).

**BCF-filer.** En BCF-fil (bcf, bcfzip) blir en tabell med ärenden, med kommentarer och komponenter bredvid. Se [format.md](format.md).

## Hantera

Datamängdernas hem. Objektpanelen är ett träd, och samma träd finns i alla lägen utom Inhämta: datamängder kan ligga
i mappar med undermappar (`Ekonomi/2026`) och ha taggar; ett filterfält söker på namn, kortnamn, tagg och mapp och visar
träffarna med sina mappar, och listan kan sorteras på ändrad, namn eller rader. Mappar och datamängder har samma
radhöjd; en datamängd har kortnamnet och storleken på en andra rad (den döljs i fönster smalare än 760 px). Pilen framför
en mapp fäller ihop och ut den, och trädet minns vilka mappar som är ihopfällda. Ett klick på en datamängd öppnar den.

**Lagringsplatsen.** Överst i trädet står var arbetsytan ligger: *Webbläsaren*, med raden *på den här datorn*, eller
mappens namn när arbetsytan sparas i en portabel mapp efter varje ändring. Under den ligger två noder: *Arbetsyta* med
mapparna och datamängderna, med indrag så att det syns vad som ligger var, och *Papperskorg* med det som tagits bort.
Trädet minns om noderna är ut- eller ihopfällda; papperskorgen är ihopfälld från början. Samma struktur syns i alla
lägen utom Inhämta, men den ändras bara i Hantera. I Hantera öppnar ett klick på *Arbetsyta* eller *Webbläsaren*
arbetsytans sida. Datan lagras i webbläsarens databas på den här datorn och följer inte med till en annan dator eller
en annan webbläsare, utom genom en säkerhetskopia, ett paket eller en portabel mapp.

**Känslighet.** I inspektören kan en datamängd märkas efter hur känslig informationen är (ISO 19650-5): *Öppen*, *Intern* eller
*Känslig*; från början är den *Inte bedömd*. Märkningen sparas i datamängdens fil, och granskningen före delning nämner en känslig
datamängd på alla vägar ut och en intern också när den publiceras för vem som helst (se [dela.md](dela.md#granskning-före-delning)).

**Platser utanför webbläsaren.** En datamängd kan också ligga i en mapp på datorn och läsas och sparas där den ligger. Tryck på
mappknappen vid *Webbläsaren* (eller *Lägg till plats: mapp på datorn* i dess snabbmeny). I Edge och Chrome väljer du mappen
själv; webbläsaren minns den men frågar efter en omladdning om appen får använda den igen: tryck då på nyckeln vid platsen
(*Ge åtkomst*). Där mappåtkomst saknas (Firefox) används bryggans mapp: starta bryggan med `--folder` och mappen, anslut den
under Inhämta › *Databas via bryggan* och lägg till platsen; sidan kan aldrig ange en sökväg, bara filnamn i den mappen. Platsen
står i trädet bredvid *Webbläsaren* med en egen *Arbetsyta* och en egen *Papperskorg*.

- Varje datamängd är en SQLite-fil i mappen, `<namn>__<id>.dataspatium.sqlite`, samma fil som appen annars har i webbläsaren,
  med originalfilerna inuti. Mappen kan därför öppnas på en annan dator: lägg till den som plats där, så läses dess
  datamängder in där de ligger.
- *Flytta till …* och *Kopiera till …* i en datamängds snabbmeny flyttar eller kopierar den mellan *Webbläsaren* och platsen.
  Det som flyttas ut ur en mapp läggs i mappens papperskorg. Versionerna ligger kvar i webbläsaren.
- *Ta bort* flyttar filen till mappens egen papperskorg, undermappen `Papperskorg`, aldrig till webbläsarens. Bara det som
  ligger där tas bort för gott.
- *Glöm platsen* tar bort platsen och dess datamängder ur listan; filerna ligger kvar i mappen.
- Statusraden säger var den valda datamängden ligger. Inget hämtas från nätet, och inga nycklar skrivs i mappen.

**Papperskorgen.** *Ta bort* flyttar datamängder och hela mappar med allt i dem till papperskorgen, utan någon fråga.
Datan ligger kvar, märkt med när den togs bort och var den låg. Loggen säger vad som flyttades, och *Ångra* i
meddelandet lägger tillbaka allt på samma plats. I papperskorgen står varje borttagen mapp med det den innehöll och varje
datamängd som togs bort för sig, den senaste överst, med var den låg och när. *Återställ* (knappen på raden, eller
snabbmenyn) lägger tillbaka den där den låg, också när mappen inte längre finns. *Ta bort för gott* i snabbmenyn, eller
Delete, tar bort en post efter en fråga. *Töm papperskorgen* (knappen på raden *Papperskorg*, snabbmenyn där eller
arbetsytans sida) tar bort allt efter en fråga som säger hur mycket det gäller; det går inte att ångra. Du kan också dra
datamängder och mappar till papperskorgen.

Det som ligger i papperskorgen syns inte i lägenas listor och val, i sökning, SQL, R, kartor och liknande, bara i
papperskorgen. Det räknas inte in i arbetsytans storlek i statusraden, som visar papperskorgens storlek för sig. En
säkerhetskopia tar med papperskorgen bara om du slår på *Ta med papperskorgen*, och då hamnar det i papperskorgen igen
när kopian återställs; i ett paket väljer du datamängder ur papperskorgen under *Papperskorgen* i dialogen. Den
portabla mappen har papperskorgen med sig.

**Markera.** Kryssrutorna står i en egen kolumn till höger om namnen, och pilen längst till vänster fäller ut och in en
mapp. Kryssrutorna markerar datamängder. Kryssrutan för en mapp, eller ett klick på mappen, markerar allt i mappen
och dess undermappar; en mapp där bara en del är markerad visar ett streck i rutan. Ctrl och ett klick markerar en rad
till, och Skift och ett klick markerar alla rader från den förra. På en pekskärm visas kryssrutorna först när du trycker
på *Välj* i panelens överkant; då markerar ett tryck i stället för att öppna, och *Klar* går tillbaka.

**Verktygen direkt ovanför trädet**: *Ny mapp*, *Byt namn*, *Klipp ut*, *Kopiera*, *Klistra in*, *Flytta* och *Ta bort*,
som ikoner på en rad med namnet i tipset. Det som inte får plats i en smal panel ligger under *Fler alternativ* (de tre
punkterna). Verktygen gäller det som är markerat, eller den valda datamängden när inget är markerat, och är tända när de
går att använda. Mapparna ändras bara i Hantera: verktygen, snabbmenyn, tangenterna för dem och dra och släpp finns bara
här. I de andra lägena visar trädet datamängderna och mapparna med filter, sortering och kryssrutor för lägets egna
åtgärder.

- *Ta bort* på en mapp flyttar mappen med allt i den, också undermapparna (tomma eller inte) och deras datamängder, till
  papperskorgen på en gång (se *Papperskorgen* ovan).
- *Kopiera* och sedan *Klistra in* gör kopior av datamängderna med allt i dem (rader, kolumner, filer, uppgifter och
  historik); en kopia i samma mapp heter *(kopia)*, och en kopierad mapp får sina undermappar med sig. *Klipp ut* och
  sedan *Klistra in* flyttar i stället. Det som är urklippt visas blekt tills det klistras in.
- *Klistra in* lägger i den markerade mappen, bredvid de markerade datamängderna, och annars i roten; tipset på knappen
  säger vart. En mapp som klistras in medan den själv är markerad hamnar bredvid sig själv.
- *Flytta* visar en lista med mappar direkt under verktygen; välj en och klicka på *Flytta hit*.
- *Ny mapp* och *Byt namn* skriver namnet direkt i trädet: Enter sparar och Esc avbryter. En ny mapp finns kvar, tom,
  tills något läggs i den.

**Snabbmenyn.** Högerklick på en rad, eller ett långt tryck på en pekskärm, öppnar en meny med samma åtgärder som
verktygen. Menyn gäller raden du tryckte på, eller allt som är markerat när raden är en av dem. Med tangentbordet öppnas
den med menytangenten eller Skift+F10.

**Dra och släpp.** Datamängder och mappar kan dras in i en mapp, ut ur den till en annan nivå eller till roten (släpp
på *Arbetsyta*, eller överst i panelen på filterfältet), med samma resultat som *Klipp ut* och *Klistra in*. Släpper du
på *Papperskorg* tas det du drar bort. Släpper du på en datamängd hamnar
det du drar i dess mapp. Den mapp som tar emot ramas in. En mapp kan inte dras in i sig själv. Med finger: håll kvar på
raden tills den markeras, och dra sedan; nära panelens över- eller underkant rullar den. *Flytta till …* i snabbmenyn
gör samma sak utan att dra.

**Tangenter i trädet** (som i andra träd, enligt WAI-ARIA): pil upp och ned går mellan raderna, Home och End till den
första och sista, pil höger fäller ut en mapp och går sedan in i den, pil vänster fäller ihop den eller går till mappen
ovanför, Enter öppnar, mellanslag markerar, Skift+pil upp och ned markerar medan du går, Ctrl+A markerar allt, `*`
fäller ut mapparna bredvid, och en bokstav hoppar till nästa namn som börjar på den. Delete flyttar till papperskorgen
(i papperskorgen tar Delete bort för gott, efter en fråga), Ctrl+C kopierar,
Ctrl+X klipper ut, Ctrl+V klistrar in i mappen där markören står (eller bredvid datamängden) och F2 byter namn, i
Hantera. Skärmläsare får trädet som ett träd med nivå, plats och ihop- eller utfällt läge; på pekskärmar, där skärmläsarna läser
träd ojämnt, är varje rad en knapp som säger om den är utfälld.

Stora träd (tusentals rader) ritar bara de rader som syns, så att rullningen går lika fort med 20 000 rader.

Knappen *Åtgärder för markerade (n)* i Hantera öppnar batchåtgärderna för de markerade: ordna (mapp och taggar),
paketera, exportera som ZIP med CSV-filer, hämta igen från API, köra ett recept och ta bort. En markerad mapp ger
åtgärderna allt i den, också i undermapparna, och *Ta bort* där gör detsamma som verktyget: en mapp som är markerad i
sin helhet flyttas till papperskorgen med sina undermappar. Mapp och taggar följer
datamängden i dess fil, i paket och i säkerhetskopior.

Filterfältet ligger direkt under panelens rubrik. Under trädet står hur många som är markerade och vad som är urklippt
eller kopierat, så att ingen rad flyttar sig när du markerar.

Översikten för en datamängd visar metadata, kolumnlista, kommentarer, historik över det som gjorts med
datamängden och versioner, och här byter du namn och kortnamn (kortnamnet används i SQL, R och diagramfiler),
ordnar, tar bort och hämtar igen från API. Arbetsytans sida (ett klick på *Arbetsyta* i trädet) säger var arbetsytan
lagras och vad det innebär, och visar hur mycket lagring som används (papperskorgen för sig), beständig
lagring, säkerhetskopiering till ZIP (med papperskorgen om du väljer det) och återställning, *Töm papperskorgen*, i
Edge och Chrome en portabel mapp (arbetsytan sparas som
vanliga filer i en mapp du väljer, automatiskt efter varje ändring om du vill, och kan läsas in på en annan
dator), *Internetåtkomst* (vilka ändamål som får kontakta internet, de värdar som Python-kod och plotly-figurer har fått
svar för, var och en med en knapp som tar bort svaret, och loggen över anrop) och *Komponenter* (delar
av appen och R-paket som hämtas när de behövs, med storlek, källa och knappar för att hämta i förväg eller ta
bort, och under *Fler alternativ* IFC-motorn). Paket och GitHub har flyttat till läget Dela.

En dokumentsamling eller bildsamling visas med antal dokument och sidor respektive bilder, med dokumentlistan eller de
första miniatyrerna på översiktsfliken, och med knappen *Läs* eller *Visa bilder* som öppnar läsvyn respektive
galleriet i Bearbeta (se [dokument.md](dokument.md)).

**Flöden och bevakningar** finns i objektpanelen: sparade kedjor som körs med ett klick eller vid start, och källor som säger till
när de har nya data (se [floden.md](floden.md)).

**Vad appen ser.** Översikten visar vad datamängden också kan användas som: platser på en karta, en tidsserie, regioner som kan färgas, ett nätverk eller löptext. Varje rad säger varför, och du kan stänga av det som inte stämmer eller slå på det appen missat. Valet sparas i datamängden, och lägena följer det. Under det står **Att se över**, med sådant som datamängdens slag behöver: sidor utan text, bilder utan position, kanter som pekar på noder som inte finns, element utan mängder eller rader utan plats.

**Urval.** Knappen *Använd som urval* finns i Söka och i Bearbetas vyer. Det du ser följer sedan med mellan lägena och står i statusraden. I Bearbeta visar du det via listvalet, i Exportera väljer du om bara urvalet ska med, och i paket kan du skicka bara urvalet. Från statusraden sparar du det som en lista, gör det till en datamängd eller rensar det. Ändras raderna i datamängden försvinner urvalet, eftersom det inte längre skulle betyda samma sak.

**Bild.** Översikten visar en bild av datamängden: första sidan, en karta över platserna, en skiss av grafen, ritningen, vad modellen består av, eller en linje över tid. En vanlig tabell har ingen bild.

**Flera datamängder.** Har du valt flera visar *Det här kan de göra tillsammans* vad som går: samma karta när alla har platser, en tabell när alla har samma kolumner, och en samling när alla är bilder eller alla är dokument. De valda ändras inte. Vid export får var och en sin egen form, till exempel bilder som ZIP och grafer som GraphML.

**Versioner** säger vad de innehåller i datamängdens egna enheter, och jämförelsen visar vilka bilder, dokument, noder, kanter eller element som tillkommit och försvunnit.

**Kodlistor.** Kolumner som håller koder ur en känd lista visas på översikten: SNI, SSYK, NACE, ISCED, COFOG, NUTS, de nordiska motsvarigheterna, länder och kommuner. Ett klick lägger till namnen som värdeetiketter, och värdena ändras inte. En kort kod räknas bara när kolumnens namn stämmer. Listorna följer med appen, och deras källor och licenser står i `presets/kodlistor/KALLA.md`.

**Beskrivning.** Fliken Beskrivning håller det en dataportal vill veta enligt DCAT-AP-SE: titel, utgivare, kontakt, tema, licens och period. Beskrivningen följer datamängden, säger vad som saknas och kan sparas som RDF/XML eller läsas in från en sådan fil. Inget skickas härifrån.

**Härkomst.** Fliken Härkomst visar var en datamängd kommer ifrån och vad den har blivit: källan, datamängderna den gjordes av, receptet och versionerna, och de datamängder, diagram, dashboards, dokument, anteckningsböcker, listor, flöden och delningar som bygger på den. Ett klick öppnar det du klickar på, och *Hämta som text* ger samma sak att lägga i en rapport.

**Bibliotek.** Under Bibliotek finns färdiga recept, mallar, skript och anteckningsböcker, var och en med sin licens. Du ser vad något gör innan du lägger till det. Fler bibliotek hämtas från en webbadress, och *Spara egna som biblioteksfil* gör en fil av det du själv har skapat, att lägga ut i ett GitHub-repo eller var som helst.

**Från CDE.** En datamängd som hämtats från en OpenCDE-server visar server, projekt och version, kan fråga efter en nyare version
och öppna modellens ärenden. *Publicering* visar om en version är publicerad på servern, och den som är projektansvarig kan
publicera den en gång efter en bekräftelse; arkivet med sin kontrollsumma kan sedan hämtas. För en modell ger *För in en byggnad*
en dialog där servern för in en byggnad ur en annan modell som nästa version: rapporten visar vad som följer med och vilka objekt
båda har, du väljer A:s, B:s eller båda för det som skiljer sig, en modell med annat schema eller annan längdenhet förbereds
först, och den som är projektansvarig startar sammanslagningen.

**Ärenden.** En tabell med ärenden från ett CDE får kortet Ärenden: läget per status, dashboarden Ärendeläge och vägen till modellen. Se [cad-bim.md](cad-bim.md).

**Processguide.** En modell har kortet Processguide med en checklista för den process modellen går igenom: *Ansökan om bygglov*
(georeferera, pröva mot detaljplanen eller platsen, Redo för bygglov, regler med paragraf, situationsplan, planer och sektioner,
ansökans paket), *Bygghandling* (IDS, kollisionskontroll, regler med paragraf, godkännanden per kontrollområde, jämförelse med förra
utgivna revisionen och utgivning på servern) eller *Kontrollplan* (upprätta, publicera, till telefonen, byggt enligt lovet och
sammanställning inför slutsamrådet) eller, för nämnden, *Granskning av lovansökan* (ta emot paketet, samma kontroller, ändrat
sedan förra inlämningen och beslutet). Ett steg markeras *Klart* när dess kontroll eller åtgärd har körts här och *Att åtgärda* när kontrollen inte gick
igenom; du kan också bocka av ett steg själv. *Öppna* går till läget och kortet där steget görs, med modellen vald. Guiden lägger inte
till några lägen, och markeringarna sparas i den här webbläsaren, inte i modellen.

## Söka

Hitta och lista utan kod. Fliken *Sök* söker i alla kolumner i en eller alla datamängder; varje ord måste finnas
på raden, oavsett skiftläge. Träffarna visas per datamängd med antal, fasetter (de vanligaste värdena i kolumner
med få olika värden, som avgränsar sökningen med ett klick) och en tabell där en rad öppnar hela posten i
inspektören. En sökning kan sparas som lista, bli en ny datamängd eller öppnas i Bearbeta. Fliken *Fråga* bygger
en fråga över en eller flera datamängder (kolumner, beräkningar, villkor, sortering) utan kod och visar den SQL som
skapas; den kan öppnas i Analysera, sparas som lista eller bli en datamängd. Fliken *Listor* samlar sparade
sökningar och frågor per datamängd och kör dem igen på dagens data; listor avgränsar också tabellen i Bearbeta och
raderna i diagram. Se [soka.md](soka.md).

## Rita

Här ändrar du formen i en byggnadsmodell, en ritning, en plan eller ett kartlager. Utan vald datamängd frågar läget vad du vill rita.
I en modell samlas ändringarna som steg i *Ändringar*, där du förhandsvisar och godkänner dem; först då skrivs en ny version. Se
[CAD och BIM](cad-bim.md), [planer](planer.md) och [kartor](kartor.md). Tabellens innehåll ändras i Bearbeta.

## Bearbeta

Allt man gör med tabellen via knappar och dialoger: redigera celler direkt i tabellen, sortera, filtrera och se
kolumnstatistik; åtgärder för rensning (sök och ersätt med reguljära uttryck, trimma, skiftläge,
teckenkodningsreparation, ersätt värde, fyll saknade, dubbletter, kategorirensning), typer (tal, datum, ja/nej),
struktur (beräknade kolumner, dela och kombinera, ta bort rader, pivotera) och nya datamängder (gruppera och
aggregera, koppla, lägg ihop). Datakvalitetsprofilen pekar på vad som bör rättas, och kvalitetsregler (får inte
saknas, unik, intervall, lista, mönster, längd, SQL-villkor) kontrollerar datan på begäran med rapport och felande
rader som egen datamängd. Allt loggas som recept som
kan ångras, spelas upp på en annan datamängd och exporteras som R- eller SQL-kod. Versioner sparar
ögonblicksbilder att gå tillbaka till. Se [bearbeta.md](bearbeta.md).

**Dokumentsamlingar** (PDF, Word, OpenDocument, Markdown, text) öppnas som läsvy: välj dokument, bläddra
sida för sida, visa PDF-sidan som bild, sök i hela samlingen och hämta originalet. **Bildsamlingar**
öppnas som galleri med miniatyrer, filter, sortering och bildens EXIF-uppgifter i inspektören, där beskrivningen kan
ändras. Fliken *Tabell* ger i båda fallen den vanliga tabellen med alla åtgärder. Se [dokument.md](dokument.md).

Datamängder med geometri eller koordinater öppnas som en **karta** att zooma och panorera i; klick på ett objekt visar attributen, bakgrundskarta efter samtycke, *Spara som kartvy* för Visualisera. Fliken *Tabell* ger tabellen, och *Lossa* lägger den över kartan (se [bearbeta.md](bearbeta.md#dokument-bilder-och-kartor) och [kartor.md](kartor.md)).

Ett urval från Söka markeras i 3D-modellen, och kameran riktas mot det.

**Läsa text i bilder.** Sidor i en skannad PDF och bilder i ett galleri kan läsas med textigenkänning, som körs i webbläsaren. Se [dokument.md](dokument.md).

**Ärenden.** Modellvyn visar projektets BCF-ärenden från ett CDE och markerar byggdelarna de pekar på. Se [cad-bim.md](cad-bim.md).

**Skriva ärenden.** Modellvyn skapar ärenden ur markeringen med vyn som viewpoint, kommenterar och byter status, och sparar projektets ärenden som BCF-fil. Se [cad-bim.md](cad-bim.md).

## Kontrollera

Pröva data mot krav. En tabell prövas mot enkla regler: varje kolumns typ och antal tomma värden (saknade eller bara mellanslag)
och antalet dubbletter bland raderna. En liten tabell kontrolleras så fort den väljs, en tabell med 10 000 rader eller fler först
när du trycker på *Kör kontrollen*. Inspektören visar det valda fyndet med dess andel av raderna, och *Öppna i Bearbeta* tar dig
dit för att rätta det. En IFC-modell visar kortet *Validera modellen* och panelen *Jämför versioner* (se
[cad-bim.md](cad-bim.md)). Ett rasters tabell över filerna prövas som en tabell (se [raster.md](raster.md)). En IDS-fil (slaget IDS, se
[format.md](format.md#filformat-som-stöds)) visar sina uppgifter och kortet *Pröva en modell mot IDS-filen*: välj en IFC-modell i
arbetsytan och tryck på *Kontrollera modellen*, så öppnas IDS-kontroll i Analysera för modellen med filen vald, och resultatet
visas där och på kortet *Validera modellen* (se [cad-bim.md](cad-bim.md)). Kortet *Informationsbehov (LOIN)* visar filens behov per
specifikation i ISO 7817-1:s tre delar mot det en modell har uppnått i sin senaste IDS-kontroll mot filen: det alfanumeriska är
specifikationens krav, räknat i element som klarar och inte klarar dem, och geometrin (detaljnivå, dimension, läge, utseende och
parametriskt beteende) och dokumentationen skriver du under *Informationsbehov (LOIN)* på varje specifikation i IDS-filens vy i
Bearbeta och bedömer själv, eftersom IDS 1.0 saknar plats för dem. Syfte och milstolpe kommer ur filens uppgifter. *Spara som tabell*
gör en datamängd av behovet och det uppnådda. Övriga slag har egna kontroller, som kort med fynd: en detaljplan mot Planbestämmelsekatalogen och mot hur planen ska vara uppbyggd, en översiktsplan mot temana i Boverkets föreskrifter, kartlager på giltiga geometrier, en graf på kanter och id, dokument på text och bilder på plats och tid. Välj ett fynd så visar inspektören dess objekt, och ett objekt öppnas i sin vy i Bearbeta (se [planer.md](planer.md#kontrollera-planen), [kartor.md](kartor.md#kontrollera-kartlager), [grafer.md](grafer.md#kontrollera-grafen) och [dokument.md](dokument.md#kontrollera-dokument-och-bilder)). AI-panelens fjärde läge, *Kontrollera*, prövar modellen mot foton av
skador och sparar fynden som tabell (se [cad-bim.md](cad-bim.md)). En sådan fyndtabell får kortet *Rapport och underhållsplan*,
vars knappar *Gör rapport* och *Gör underhållsplan* öppnar besiktningsrapporten och underhållsplanen under Exportera › Dokument
(se [dokumentmallar.md](dokumentmallar.md)).
Kortet *Topologi* läser modellens väggar med *Kontrollera topologin* (appens Python startar första gången) och visar per våning hur
många rum väggarna sluter, om våningen är sluten, väggändar som står lösa och ytterväggarna per väderstreck.
Kortet *Dubbletter mellan modeller* prövar modellen mot andra IFC-modeller av samma byggnad i arbetsytan: samma GlobalId i flera
modeller, samma byggdel i två modeller och våningar med samma namn på olika höjd, med fynden som tabell, markering i modellvyn och
BCF-ärenden (se [cad-bim.md](cad-bim.md)).
Kortet *Foto i modellen* placerar ett foto i modellen: du trycker där fotot togs på våningens plan och visar riktningen, modellen ritas
från samma kamera bredvid eller över fotot, och placeringen sparas som ett BCF-ärende med fotot (se [cad-bim.md](cad-bim.md)).
Kortet *Pröva mot detaljplanen* prövar byggnaden mot en detaljplan i arbetsytan: att den står på kvartersmark och inte på prickmark
eller allmän plats, att dess höjder, takvinkel, byggnadsarea, bruttoarea och avstånd till fastighetsgräns håller sig inom planens gränser. Varje fynd visar bestämmelsen och siffrorna,
*Visa i detaljplanen* öppnar plankartan vid området och *Visa i 3D* visar byggnaden på planen i 3D (se
[planer.md](planer.md#pröva-en-byggnad-mot-planen)). Överst står platsens prövningsgrund: detaljplan, områdesbestämmelser, ingen plan
eller okänt, med källa och datum. Att ingen plan i arbetsytan täcker platsen är okänt, inte ingen plan, tills du bekräftat kommunens
besked (se [planer.md](planer.md#platsens-prövningsgrund)).

## Analysera

Kod och statistik. Verktygen ligger i fast ordning: R, Python, SQL, Regex och sist Anteckningsboken, som fogar ihop
delar från de andra. Python-konsolen har pandas, matplotlib, seaborn och plotly och hämtas som komponent första gången du startar den
(se [python.md](python.md)). R-konsolen har ggplot2, dplyr, tidyr och
andra paket, sparade skript, diagram med export till SVG, PNG och PDF, och `dm_read()`/`dm_write()` för att
flytta data mellan appen och R (se [r-guide.md](r-guide.md)); paket som inte följer med appen hämtas från webR:s
paketförråd när koden behöver dem, efter att du gett lov. SQL-konsolen arbetar mot den valda datamängden
(`data`), där andra datamängder nås med sina kortnamn så att en fråga kan göra join över flera datamängder;
frågor visar resultat som kan sparas som ny datamängd, ändrande satser loggas som receptsteg (se
[bearbeta.md](bearbeta.md)). Fliken Regex prövar reguljära uttryck på en kolumn med träffarna markerade och
använder dem för att filtrera, extrahera, ersätta, dela upp, markera, räkna eller skapa en kvalitetsregel, med en
mönsterprofil och ett bibliotek med nordiska mönster (se [regex.md](regex.md)). Anteckningsboken blandar text
(Markdown), R och SQL i celler som körs i ordning och blir en rapport i HTML, Word, PDF, Markdown eller LaTeX (se
[anteckningsbok.md](anteckningsbok.md)). Senare: statistiska modeller.

När en dokumentsamling är vald finns fliken **Text** (ordfrekvens med stoppord, nyckelord i kontext, samförekomster
och en översikt per dokument) och när en bildsamling är vald fliken **Bilder** (översikt per typ, kamera, år eller
månad och dubbletter via bildhash). Båda ligger efter Regex och före Anteckningsboken, och varje resultat kan sparas
som en ny datamängd. Se [dokument.md](dokument.md).

För datamängder med geometri finns fliken **Geo** (efter Regex): mått, punkter i områden, närmaste, buffert, överlagring, sammanslagning och förenkling, med Turf i webbläsaren; resultaten blir datamängder som öppnas som kartor.

För grafer finns fliken **Cypher** direkt efter SQL (en Cypher-delmängd som översätts till SQL med SQL:en visad) och
fliken **Graf** efter Regex (sammanfattning, grad, komponenter, kortaste väg, delgraf, noder och kanter som tabeller).

Fliken **Statistik** efter Regex gör vanliga analyser med formulär som skriver och visar koden (se [statistik.md](statistik.md)).

Modeller och ritningar får fliken **Mängder** efter Regex (antal, längd, area och volym per typ, våning och material, ur filen
eller mätta på geometrin).

Analysera öppnar i det verktyg som passar datamängden: Text för dokument, Bilder för bildsamlingar, Graf för grafer, Mängder för modeller, Plan för planer, SQL för raster, Geo för tabeller med platser och annars Statistik. När du själv väljer en flik stannar du där. R startar först när du öppnar fliken R.

**Kod att börja från.** I R, Python och SQL finns en lista med kod skriven för den valda datamängden: en grafs kanter, en modells mängder, bilder per månad, summa per period eller platserna som punkter. Valet klistrar in koden där markören står. En ny anteckningsbok börjar på samma sätt. I SQL visas sidotabellerna med sina kolumner, och ett klick skriver en fråga om tabellen.

**Trend.** Statistik har verktyget *Trend*, som ger ett värde per period och en rät linje genom dem och säger hur mycket värdet ändras per period. En datamängd som är en tidsserie öppnar där.

**Räkna per område.** Under Geo räknar *Punkter i områden* platser per område, med yta och antal per kvadratkilometer. Platserna kan vara bilder med position, och områdena kan vara en plan, en tabell med ytor eller de kommun- och länsgränser som följer med appen.

**Ärenden.** Verktyget Ärenden i fliken Mängder räknar ärenden och byggdelar per status, typ, byggdelstyp eller våning. Se [cad-bim.md](cad-bim.md).

## Visualisera

Diagram med tre motorer och ett utseende: diagrambyggaren (Vega-Lite) med staplar, linjer, ytor, punkter,
histogram, värmekartor, låddiagram, cirklar och kartor (koropletkartor ur GeoJSON- eller shapefile-data); D3-mallar
för rangordning, lutningsdiagram och
befolkningspyramid; och R-skript med ggplot2. Sparade diagram kan exporteras som SVG, PNG, PDF och PowerPoint,
delas som viz-filer, visas i ett galleri och skapas i batch per grupp. Dashboards samlar sparade diagram i ett
rutnät med gemensamma filter och exporteras som HTML eller PowerPoint. Se [visualisera.md](visualisera.md).

Diagramslaget **Karta** är en kartvy med flera lager från datamängder med geometri eller koordinater och de medföljande gränserna, färg efter kategori eller klass, etiketter, sparad vy och bakgrundskarta efter samtycke; interaktiv i dashboards, presentationer och publicerad HTML, exporterad till SVG, PNG och PDF utan bakgrundskarta (se [kartor.md](kartor.md)).

**Ärendeläge.** Dashboarden Ärendeläge skapas ur en ärendetabell, och ett modelldiagram kan bära färger efter ärendestatus. Se [cad-bim.md](cad-bim.md).

## Exportera

Filer till den egna datorn, i tre flikar. **Data**: CSV (Excel-anpassad eller standard), Excel, ODS, JSON, XML,
SQLite samt via R: Parquet, SPSS, Stata och RDS. **Diagram**: sparade diagram och dashboards (även alla diagram
som en PowerPoint) som SVG, PNG och PDF, enstaka eller i batch per grupp till ZIP. **Dokument**: rapporter,
kodböcker och sammanställningar ur mallar i Markdown med platshållare, som HTML, Word, PDF, Markdown eller LaTeX,
enstaka eller i batch per grupp (se [dokumentmallar.md](dokumentmallar.md)). Det som ska till andra människor
finns i Dela.

En datamängd som är mer än en tabell delar upp formaten i **Hela datamängden** och **Bara tabellen**, och säger vad som inte följer med. Dokument kan hämtas som originalfiler eller ren text, bilder som en ZIP och grafer som två CSV-filer.

**Efter datamängdens slag.** Tabeller med platser kan sparas som KML, GPX och GeoPackage, i grader. I GPX blir punkter waypoints, och linjer och ytors konturer blir spår. Bildsamlingar kan bli en kontaktkarta i PDF med bilder och namn. En detaljplan kan bli en plankarta i skala i PDF eller SVG, med planbestämmelserna och titelrutan, och en översiktsplan en karta i PDF med teckenförklaring. En plan kan också ge planbestämmelserna i Word och originalfilen, om planen kom från en fil. En IFC-modell kan ge mängderna i Excel, med summor per typ och alla värden, och geometrin som glTF. Med IfcOpenShell, som startar Python, blir geometrin glTF med en nod per byggdel eller OBJ med material i en ZIP, båda med byggdelens GlobalId som namn (se [cad-bim.md](cad-bim.md)). En DXF-ritning kan bli PDF. Exporterar du flera datamängder i Hantera får var och en sin egen form.

**Batch per våning eller dokument.** Batch per grupp fungerar med vilken kolumn som helst. En modell delas på kolumnen `vaning`, och bilden av modellen visar då bara den våningen. Ett dokument delas på kolumnen `dokument`.

**Andra verktyg.** *Datapaket* ger en ZIP med CSV-filer och `datapackage.json`, som många verktyg kan läsa. En grafs kanter och en modells egenskaper följer med som egna tabeller. *Kvalitetsdeklaration* ger ett Word-dokument i den form SCB använder, ifyllt ur profil, regler, kommentarer, ändringar och beskrivning, med platser att skriva det bara en människa kan säga.

## Dela

Ge data till andra. **Paket**: en ZIP med valda datamängder, diagram, dashboards, mallar, anteckningsböcker och
skript, ett meddelande och en ändringslogg, som mottagaren öppnar under *Ta emot* och kan ersätta sina versioner
med. **GitHub**: arbetsytan som en mapp i ett repo, skicka och hämta, med en åtkomstnyckel som sparas krypterad.
**Delningsmeny**: datorns eller telefonens egen delningsmeny för en fil eller ett paket (e-post, Teams,
meddelandeappar). **Publicera**: dashboards och dokument som fristående HTML-filer. **Enheter**: direkt överföring till telefoner och andra datorer på samma nätverk med QR-kod, kontrollkod och
parning, och Dataspatium Mobil på telefonen (se [mobil.md](mobil.md)). **Ta emot**: paket från fil eller
webbadress, med avsändare och ändringar synliga innan något tas in. Datamängder som lämnar appen granskas först
för personuppgifter. Se [dela.md](dela.md).

**Till CDE.** En datamängd eller dess originalfil till ett projekt på en OpenCDE-server, genom Documents API eller som BCF-dokument. Se [dela.md](dela.md).

**Arbetsytepaket via CDE.** Fliken Till CDE skickar ett paket som dokument; mottagaren tar emot det i källans fillista. Se [dela.md](dela.md).
