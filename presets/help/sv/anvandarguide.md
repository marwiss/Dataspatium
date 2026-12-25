# Användarguide

Den här guiden beskriver hur du arbetar i Dataspatium från första fil till färdig rapport. Den förutsätter att du
har öppnat appen enligt [kom-igang.md](kom-igang.md). Detaljer om varje läge finns i [lagen.md](lagen.md), om
filformat i [format.md](format.md), om API:er i [api-konfiguration.md](api-konfiguration.md), om bearbetning i
[bearbeta.md](bearbeta.md), om R i [r-guide.md](r-guide.md), om Python i [python.md](python.md), om diagram i [visualisera.md](visualisera.md) och om
dokument i [dokumentmallar.md](dokumentmallar.md). Vanliga frågor besvaras i [faq.md](faq.md).

## Arbetsytan

Skärmen ser likadan ut i alla lägen. Överst växlar du läge (Inhämta, Hantera, Söka, Rita, Bearbeta, Kontrollera,
Analysera, Visualisera, Exportera, Dela; Alt+1 till Alt+9 och Alt+0 fungerar också) och når kommandopaletten (förstoringsglaset eller
Ctrl+K), språkknappen, tema (ljust eller mörkt) och hjälpknappen med versionsnummer och *Sök efter uppdatering*.
Kommandopaletten är den snabbaste vägen till det mesta: skriv några bokstäver för att växla läge, öppna en
datamängd, ett diagram eller en dashboard, söka i data eller köra en bearbetningsåtgärd på den valda datamängden.
Till vänster finns objekten för läget (datamängder, källor, diagram, mallar), i mitten arbetsytan och till höger
inspektören med egenskaper och statistik. Längst ned ligger statusraden: sparstatus, lagring, den valda
datamängden, R-motorn, pågående internetanrop och knapparna som fäller in panelerna och öppnar loggen, där varje
åtgärd, varning och fel skrivs ut; det är den du läser när något inte blir som du tänkt. Panelernas bredd ändras
genom att dra i kanten mot arbetsytan, och i smala fönster öppnas panelerna som flak över arbetsytan (se
[lagen.md](lagen.md)).

Allt du skapar sparas automatiskt i webbläsarens databas på din dator. Ingenting skickas någonstans utan att du
själv hämtar från ett API, kontrollerar version, skickar till GitHub eller delar. Första gången appen behöver
internet för ett ändamål frågar den om lov, och svaret kan sparas; under *Hantera → Arbetsyta → Internetåtkomst*
ser du vad som är tillåtet och vilka anrop som gjorts. Delar av appen som inte följer med i mappen (vissa
komponenter och R-paket) hämtas på samma sätt när de behövs och sparas sedan lokalt.

## Grundkursen

Grundkursen är ett bra sätt att lära känna appen. Den startar efter språkvalet första gången appen öppnas och
öppnas annars från hjälpen (frågetecknet uppe till höger) eller med kommandot *Öppna Grundkursen* i
kommandopaletten. Kursen visas i en panel nere till höger medan du arbetar i den riktiga appen, och den följer
exemplet *Befolkning per kommun 2024* i nio steg:

1. Välkommen: vad appen gör och hur skärmen är ordnad.
2. Inhämta: importera exempeldata och vad en datamängd är.
3. Hantera: namn och kortnamn, källa, kolumner, versioner och säkerhetskopior.
4. Bearbeta: tabellen, kolumnprofiler och en beräknad kolumn som blir ett steg i receptet.
5. Analysera med SQL: folkmängden per län, och hur kortnamn kopplar ihop datamängder.
6. Analysera med R: `dm_read()`, en sammanfattning och ett histogram med ggplot2.
7. Visualisera: ett liggande stapeldiagram över folkmängden per län.
8. Exportera: data, diagram och dokument.
9. Klart: var du går vidare.

Varje steg förklarar ett begrepp och ger en uppgift. En ram markerar knappen du ska klicka på, och steget bockas av
när appen ser att uppgiften är gjord. *Gör det åt mig* (eller *Visa mig*) utför steget, så att du kan följa med
utan att skriva något. Kursen kan minimeras med pilen och stängas med krysset; nästa gång fortsätter den där du
slutade. Den skapar exempeldatamängden, en kolumn i den och ett diagram, som du tar bort som vanligt när du inte
behöver dem längre.

## Ett arbetsflöde från fil till rapport

### 1. Hämta in data (Inhämta)

Släpp en fil på ytan, klistra in en tabell eller hämta en fil från en webbadress (servern måste tillåta CORS; en
delad Dataspatium-konfiguration läggs till direkt). Kontrollera förhandsgranskningen: teckenkodning, avgränsare,
rubrikrad och decimaltecken gissas men kan ändras. I kolumnsteget får varje kolumn en typ; koder med inledande
nollor (kommunkoder, personnummer) behålls som text. Ge datamängden ett namn och importera.

Vänsterkolumnen har rubriken Källor, som varje läge har sin; den består av grupper som var och en fälls ut och in med pilen framför
rubriken, och webbläsaren kommer ihåg vilka som är infällda. Allt du väljer, också formulären som lägger till en källa,
visas i mitten med en hjälptext ovanför. Här ligger bara källor, alltså det som innehåller datamängder; en ny, tom datamängd
(Ny byggnadsmodell, Ny översiktsplan, Ny detaljplan, Nytt kartlager och Ny tabell) skapas i Hantera med *Ny datamängd*, se
[kallor.md](kallor.md#ny-datamängd).

- *Vanliga källor*: Filer, Klistra in, Webbadress, OpenCDE och Mobilen (para telefonen och ta emot det den samlat in, och
  Insamling i fält, formuläret som telefonen fyller i; se [insamling.md](insamling.md)).
- *Databaskällor*: Extern databas, Databas via bryggan och Neo4j.
- *API-källor*: Öppna API:er och API från fil.
- *Geodatakällor*: Geodatakälla (färdiga öppna tjänster), Egen geodatakälla (en tjänst du anger adressen till),
  Geodataportalen och Gränser för kartor, med kommun- och regiongränser för Sverige, Danmark, Norge och Finland som följer
  med appen.
- *Tillagda källor*: det du har lagt till, varje rad med en ta bort-knapp.
- *Övriga källor*: Exempeldata (små öppna datamängder som följer med appen, var och en med ursprung och licens, och en knapp
  som importerar alla) och Guider.

*Sparade hämtningar*, datamängderna som kommit från ett API eller genom bryggan och som uppdateras med ett klick, ligger i
Hantera bredvid Flöden och Bibliotek.

En tom arbetsyta visar vid första starten en länk till Exempeldata. Varje källa har också en egen adress, till exempel
`#/inhamta/examples` för Exempeldata, och finns i kommandopaletten (Ctrl+K).

*Öppna API:er* visar förteckningen över förinställningar för SCB, Folkhälsomyndigheten, Socialstyrelsen, Kolada, Eurostat,
SMHI, luftkvalitetsdata, Naturvårdsregistret, Lantmäteriets geodatakatalog och Sveriges dataportal, samt Boverket och
Lantmäteriet Direkt för den som har egna nycklar. Därtill statistikbyråerna och flera andra myndigheter i Danmark, Norge,
Finland och Island, de självstyrande områdena och Nordic Statistics; landsknapparna och sökfältet ovanför listan väljer vad som
visas. *Lägg till* lägger förinställningen under Tillagda källor och öppnar den; SCB och Boverket ligger där från start,
och det du tar bort går tillbaka till förteckningen. Bläddra eller sök fram en tabell, välj variabler, förhandsgranska
och hämta till en ny datamängd eller lägg till i en befintlig. En hämtad datamängd kommer ihåg sin fråga, så den kan
hämtas igen från Hantera när källan uppdaterats.

Databaser: Access-filer släpps på ytan som andra filer; databaser på datorn (Access, Excel, SQL Server, SQLite, MySQL,
MariaDB, PostgreSQL och ODBC-källor) nås genom *Databas via bryggan* (varje ansluten databas hamnar under Tillagda källor),
och tjänster över HTTP (PostgREST, OData, GraphQL med flera) genom *Extern databas*. I Chrome och Edge kan en fil länkas och
läsas in igen från disken. Se [kallor.md](kallor.md).

### 2. Granska och rätta (Bearbeta)

Tabellen visar datamängden rad för rad även när den har hundratusentals rader. Klicka på en rubrik för att sortera
och se kolumnens statistik till höger: antal, saknade, unika, minsta, största, medel och vanligaste värden. Filtrera
med sökfältet. Dubbelklicka på en cell för att ändra den.

*Datakvalitet* går igenom alla kolumner och pekar på problem (tal lagrade som text, blandade datumformat, dubbletter,
teckenkodningsfel, avvikande kategorier) med en knapp som utför rätt åtgärd. *Regler* låter dig skriva ned vad som
ska gälla (får inte saknas, unik, intervall, lista, mönster, längd, SQL-villkor), köra kontrollen när som helst,
spara felande rader som egen datamängd och ladda ned en rapport. Alla åtgärder finns också i paletten:
ta bort tomma rader, trimma, skiftläge, sök och ersätt med reguljära uttryck, byt typ, tolka datum och tal, fyll
saknade värden, dubbletter, klustra liknande kategorier och mer. Varje åtgärd loggas som ett receptsteg och kan
ångras. Inför delning kan identifierare som personnummer pseudonymiseras med saltade hashvärden, maskering eller
löpnummer; saltet sparas aldrig i receptet.

### 3. Kombinera och omforma (Bearbeta)

Beräknade kolumner, dela och slå ihop kolumner, filtrera bort rader, byt namn och ordning, pivotera mellan bred och
lång form, gruppera och aggregera, koppla två datamängder på en nyckel och lägg ihop datamängder med samma
kolumner. Aggregeringar, kopplingar och sammanslagningar blir nya datamängder, så ursprunget finns kvar.
Gruppen *Geodata* ger mittpunkt och area ur geometrier, omräkning mellan SWEREF 99 TM och WGS 84 samt kommun
och län ur koordinater med de medföljande gränserna.

Receptet (alla steg i ordning) kan visas, spelas upp på en ny version av datan och exporteras som JSON, R-kod eller
SQL. Versioner tas vid import, före massoperationer och på begäran; två versioner kan jämföras och en äldre
återställas.

### 4. Analysera med R och SQL (Analysera)

R-konsolen kör riktig R (WebR) i webbläsaren. `dm_list()` visar datamängderna, `dm_read("Namn")` läser en som
data.frame med rätt typer, `dm_write(df, "Nytt namn")` skickar en data.frame tillbaka som ny datamängd.
`theme_dataspatium()` och `dm_palette()` ger ggplot2 appens utseende. Diagram visas i panelen och exporteras som
SVG, PNG eller PDF. Paket som ggplot2, dplyr, tidyr, data.table, haven och readxl följer med och installeras i
sessionen första gången de används. Skript kan sparas och köras igen. Första starten tar några sekunder.

SQL-fliken frågar datamängdens tabell `data` direkt med SQLite. Andra datamängder nås med sina kortnamn (visas
under namnet i objektpanelen), så att en fråga kan göra join över flera datamängder, till exempel
`select ... from befolkning_2024 b join kommungranser k on k.kommunkod = b.kommunkod`. SELECT-frågor visar
resultatet (upp till 5 000 rader) och kan sparas som ny datamängd; UPDATE, DELETE och ALTER loggas som receptsteg.
Knappen *Infoga dm_read()* och R-exemplen i inspektören använder också kortnamnet.

Fliken *Anteckningsbok* samlar text (Markdown), R och SQL i celler som körs i ordning och sparar sina utdata. En
färdig bok exporteras som HTML, Word, PDF, Markdown eller LaTeX, med eller utan koden. Se
[anteckningsbok.md](anteckningsbok.md).

Fliken *Regex* prövar ett reguljärt uttryck på en kolumn medan du skriver: de vanligaste värdena visas med
träffarna markerade och antalet matchande rader räknas. Samma mönster kan sedan filtrera rader, extrahera grupper
till nya kolumner, ersätta, dela upp, markera eller räkna träffar, eller bli en kvalitetsregel. *Mönsterprofil*
visar vilka former värdena har (till exempel `9999-99-99` och `99/99/9999` för datum), och biblioteket till vänster
har färdiga mönster för bland annat personnummer, postnummer och datum. Se [regex.md](regex.md).

### 5. Visualisera (Visualisera)

Diagrambyggaren skapar stapel-, linje-, yt-, punkt-, cirkel- och andra diagram ur en datamängd: välj kolumner för
axlar, färg och fasetter, aggregering, sortering och titlar. D3-mallar ger specialdiagram (lollipop, slopegraph,
befolkningspyramid) och R-diagram kan sparas med sin kod. Alla motorer använder samma färger och typsnitt. Sparade
diagram samlas i galleriet och exporteras som SVG, PNG, PDF eller PowerPoint, enstaka eller ett per grupp (till
exempel per kommun) till en ZIP eller en presentation. Kartor ritas med diagramtypen *Karta* ur en datamängd med
geometri (de medföljande kommun- eller länsgränserna, eller egna från GeoJSON, shapefile och GeoPackage)
kopplad till värden per kommunkod, och med *Punktkarta* ur longitud och latitud med gränserna som bakgrund.
En dashboard samlar flera sparade diagram i ett rutnät med
gemensamma filter, till exempel län eller år, och exporteras som fristående HTML eller PowerPoint.

### 6. Dokument (Exportera, fliken Dokument)

Dokumentmallar skrivs i Markdown med platshållare: `{{datamangd}}`, `{{antal_rader}}`, `{{#tabell}}…{{/tabell}}`
för rader, `{{diagram "Namn"}}` för ett sparat diagram, `{{sidbrytning}}` och nyckeltal som `{{summor.kolumn}}`.
Rapport, kodbok och gruppsammanställning finns inbyggda. Generera som HTML, Word, PDF, Markdown eller LaTeX, enstaka
eller ett dokument per grupp.

### 7. Exportera data (Exportera, fliken Data)

CSV (anpassad för svenskt Excel eller standard), Excel, ODS, JSON, GeoJSON (för datamängder med geometri), XML,
SQLite samt via R: Parquet, SPSS, Stata och RDS. SQLite och Parquet behåller typerna exakt; alla format kan
importeras igen.

## Hitta i data (Söka)

Söka hittar rader utan kod. Skriv ett eller flera ord, välj alla datamängder eller bara den valda och tryck på
*Sök*. Träffarna visas per datamängd; fasetterna (de vanligaste värdena i kolumner med få olika värden) avgränsar
med ett klick, och en rad i tabellen visar hela posten i inspektören. Sökningen kan sparas som lista, bli en ny
datamängd eller öppnas i Bearbeta med datamängden vald. Fliken *Fråga* bygger en fråga över en eller flera
datamängder med kolumner, beräkningar, villkor och sortering utan kod och visar den SQL som skapas; sparade listor
avgränsar tabellen i Bearbeta och raderna i diagram. Se [soka.md](soka.md).

## Hålla ordning (Hantera)

Varje datamängd har en översikt (källa, storlek, beskrivning, mapp och taggar), kolumnlista med typer, etiketter,
beskrivningar och enheter (sätts under Bearbeta med *Etikett, beskrivning och enhet*), kommentarer, en läsbar
historik över allt som gjorts och versioner. Byt namn och kortnamn, ordna, ta bort eller hämta igen från API
(uppdatera med receptet, eller lägg till rader). Under *Arbetsyta* ser du hur mycket lagring som används, begär
beständig lagring, tar säkerhetskopia som ZIP och återställer. Appen påminner vid start när det gått längre än det
valda antalet dagar sedan senaste säkerhetskopian (30 dagar som standard; ändras eller stängs av i samma kort). I
Edge och Chrome kan arbetsytan dessutom speglas till en portabel mapp på disk, automatiskt vid varje ändring.

Objektpanelen i Hantera, och i de andra lägena utom Inhämta, är ett träd med mappar (med undermappar, som
`Ekonomi/2026`). Filterfältet söker på namn, kortnamn, tagg och mapp, och listan kan sorteras på ändrad, namn eller
rader. Kryssrutorna markerar datamängder (Skift markerar ett spann; på en pekskärm visas de med *Välj*), och kryssrutan
för en mapp, eller ett klick på mappen, markerar allt i den och dess undermappar. Mapparna ändras bara i Hantera, där
verktygen ligger direkt ovanför trädet:
*Ny mapp*, *Byt namn*, *Klipp ut*, *Kopiera*, *Klistra in*, *Flytta* och *Ta bort* som ikoner (det som inte får plats
under *Fler alternativ*), samma åtgärder finns i snabbmenyn (högerklick eller ett långt tryck), och i trädet gäller
tangenterna Delete, Ctrl+C, Ctrl+X, Ctrl+V och F2. Trädet börjar med lagringsplatsen, *Webbläsaren* på den här datorn,
med *Arbetsyta* och *Papperskorg* under sig. *Ta bort* flyttar datamängder och mappar med allt i dem till papperskorgen
utan fråga, och *Ångra* eller *Återställ* lägger tillbaka dem där de låg; *Töm papperskorgen* tar bort för gott efter en
fråga. Det som ligger i papperskorgen syns bara där. *Kopiera* och
*Klistra in* gör kopior av datamängderna med allt i dem, och *Klipp ut* och *Klistra in* flyttar. Namn skrivs direkt
i trädet. Datamängder och mappar kan också dras in i, ut ur och mellan mappar, också med finger. *Ordna* ger en datamängd en mapp och taggar, och
knappen *Åtgärder för markerade (n)* gör samma sak med alla markerade på en gång, också allt i en markerad mapp: ordna, paketera, exportera som ZIP med CSV-filer,
hämta igen från API, köra ett recept eller ta bort. Se [lagen.md](lagen.md#hantera). Mapp och taggar sparas i datamängdens fil och
följer med i paket, säkerhetskopior och GitHub; i R visar `dm_list()` mappen och `dm_read("Mapp/Namn")` läser en
datamängd i en mapp.

### Servern i Hantera

En OpenCDE-server kan också visas som plats i trädet. Öppna källan i Inhämta och välj *Fäst i Hantera*: servern hamnar
sist i trädet med sina projekt, och i varje projekt dess dokument. Servern läses först när du fäller ut den, aldrig när
appen startar, och bara när du är inloggad (annars visar raden *Logga in*, som öppnar källan i Inhämta). En server som
har informationscontainrar (Dataregium) visar dem i mappar efter deras sökväg, med informationsidentifierare, titel och
senaste version; sökvägen är en uppgift om containern, inte en mapp på servern. Andra servrar visar projektets filer.
*Hämta* på ett dokument hämtar det till webbläsaren som en datamängd som minns dokumentet och versionen, och raden visar
sedan att det finns i webbläsaren; ett klick öppnar datamängden. *Läs om* läser servern igen, och *Ta bort från Hantera*
i snabbmenyn tar bort platsen ur trädet. Källan och inloggningen finns kvar i Inhämta, och inga lösenord eller nycklar
sparas med platsen.

Dra en datamängd till ett projekt eller en mapp under servern för att lägga den där. Först väljer du vad som går upp (en
export i ett format eller originalfilen). Allt föreslås i sitt eget format: en modell, ett raster, en IDS-fil, dokument och bilder
som sina egna filer, och en datamängd som lästs från en fil som en export i den filens format när appen kan skriva det (en
Excel-bok som XLSX, en GeoJSON som GeoJSON); annars ett kartlager som GeoJSON och en tabell som CSV. Filformatet frågas bara för
en export, och allt går genom granskningen före delning; datamängden själv ändras inte. En
server med informationscontainrar skapar en ny container på mappens sökväg, med titel, identifierarens fält ur projektets
mall och ett meddelande till versionen, och revision 1 står i arbete (WIP). Andra servrar öppnar sin egen sida där du
väljer projekt och titel. Datamängden minns sedan versionen den blev. I en containers snabbmeny finns det som din roll får
göra: *Ladda upp ny version* (byggd på versionen datamängden hämtades som), *Ändra uppgifter* (titel, sökväg och fält),
*Dela* (Shared, med nästa P-kod), *Publicera* (Published, med nästa C-kod, bara managers) och *Ny revision i arbete*. Varje
ändring skickas med containerns versionsmärke (If-Match): har någon annan ändrat den under tiden vägrar servern, raden
läses om och du får försöka igen. Ett skäl till en övergång hamnar i containerns journal.

En server som kan söka (Dataregium) har *Sök containrar* i projektets snabbmeny: text i titeln, beskrivningen eller
identifieraren, den senaste revisionens tillstånd, status och kod (till exempel P01) och fälten i projektets mall, och alla
villkor gäller tillsammans. Servern söker, och projektet visar bara det som matchar under en rad som säger vad du sökt efter;
*Visa alla* på raden tar bort sökningen. Sökningen gäller bara tills du stänger appen.

En server med lås (Dataregium) låter den som får skriva låsa en container medan hen arbetar med den: *Lås* i snabbmenyn, för
en halvtimme upp till ett dygn och med en anteckning till de andra. Raden visar vem som har låset och till när. Medan någon
annan har det får du inte ändra containern genom servern, inte heller som projektansvarig: inga nya versioner, ändrade
uppgifter eller övergångar, och servern svarar med vem som har låset och till när. Den som har låset kan förnya det och
*Lås upp*; en projektansvarig kan släppa någon annans lås, vilket hamnar i journalen. Ett lås släpper av sig självt när tiden
gått ut. Låset gäller containrarnas API; en server som bara följer Documents API 1.0 tittar inte på det.

Har servern en nyare version än den du hämtat står det på raden (*servern har version …*). *Journal* i snabbmenyn visar
containerns revisioner och journal: vem som gjorde vad och när, och skälen till övergångarna. Signerar servern revisionernas
status (Dataregium), står det under en delad eller publicerad revision om statusen är signerad, och appen prövar signaturen mot
serverns publicerade nyckel: *Signerad av servern: … Signaturen håller*, *Signaturen håller inte* eller att webbläsaren inte kan
pröva den. En projektansvarig kan be servern signera med *Signera status*, till exempel när revisionen blir bygghandling; signaturen
gäller revisionens status, tillstånd och filer just då. En datamängd som hämtats
från en container är en arbetskopia av den: *Sök ny version* på datamängdens kort *Från CDE* visar också identifierare,
revision, tillstånd, klassificering, team och de informationsmodeller containern ingår i, och *Ladda upp ny version* skickar
datamängden tillbaka som nästa version.

En server med informationsmodeller (Dataregium) visar *Informationsmodeller* först i varje projekt. En informationsmodell
samlar containrar som hör ihop, oavsett filtyp, till exempel en detaljplan av GeoPackage, GeoJSON och PDF, och en container
kan ingå i flera modeller. Högerklicka på *Informationsmodeller* för att skapa en modell, och dra en container till
modellen för att lägga till den; att ändra vad som ingår kräver ingen ny revision. I modellens snabbmeny finns *Ändra
modellen*, *Journal* och, för managers, *Ta bort modellen* (containrarna står kvar), och på en container i modellen *Ta
bort ur modellen*. Du ser bara de containrar du får se, och ändringarna skickas med modellens versionsmärke (If-Match).

En server med informationskrav (Dataregium) visar *Informationskrav* bredvid modellerna: projektets krav (PIR) och de levererande
teamens (EIR), var och en med sin kontroll (IFC-schemat, STEP-filen, buildingSMART:s regler eller en IDS) och de filtyper den
gäller. En förvaltare skapar, ändrar och pensionerar krav i snabbmenyn. *Informationskrav* i en containers snabbmeny visar vilka
krav som gäller containerns revision, var de kommer ifrån och om de är uppfyllda på den senaste versionen, med skälet när de inte
är det; raden i trädet räknar hur många som är uppfyllda. Medan revisionen är i arbete kan teamet slå av ett krav som inte gäller,
med ett skäl som hamnar i journalen. När revisionen delas fryses kraven och resultaten på den.

En server med geodatamodulen erbjuder fler kontroller för GeoPackage och GeoJSON, och formuläret visar de kontroller servern
själv anger, med filtyperna: att geodatafilen läses, lagrens koordinatsystem (till exempel EPSG:3006), att lagren och deras fält
finns (ett lager per rad, `plangrans: id`) och detaljplan enligt Lantmäteriets nationella specifikation 4.1, som fäller det som
stoppar en leverans till geodataplattformen och låter varningar passera. Kravets rad visar kontrollen med dess värden, och
*Informationskrav* i containerns snabbmeny listar detaljplanens fynd med kravets id, dess ord och objektets identitet.

En server med organisationer visar *Organisationer* före projekten: de organisationer du är medlem i, med din roll och deras
tillgångar. En organisations förvaltare skapar, ändrar och pensionerar dess krav i snabbmenyn: OIR gäller alla organisationens
projekt och AIR projekten för en tillgång, med kontrollen av IFC-schemat, STEP-filen eller buildingSMART:s regler. Projekten
visar dem först bland sina egna krav, och containrarna ärver dem som projektets krav. Förvaltaren ser bara kraven; resultaten syns
i projekten. Har servern IDS-filer på organisationens krav kan ett OIR eller AIR också vara en IDS-kontroll med en egen IDS-fil: välj
*Välj IDS-fil* när kravet skapas, eller *Ladda upp IDS-fil* i kravets snabbmeny för att byta den. Kravets rad visar filens namn, eller
att ingen fil är uppladdad. Servern prövar då projektens modeller igen, och delade revisioner behåller sin dom.

En server med avslut (Dataregium) har *Avsluta projektet…* i projektets snabbmeny. En förvaltare väljer hur länge servern
ska behålla projektet, ett skäl och, om projektet har informationsmodeller, om bara en modells containrar ska lämnas över.
Den senaste publicerade revisionen av varje container lämnas över till projektets tillgång, och de som är i arbete eller delade
lämnas inte över. Därefter kan alla i projektet bara läsa, och trädet säger att projektet är avslutat. Samma kommando visar
sedan när och av vem projektet avslutades, hur länge det behålls och vad som lämnades över. Under *Organisationer* har varje
tillgång en rad *Överlämnat till …* med det som lämnats över från alla avslutade projekt på den, och *Hämta* tar in en fil
som en datamängd.

Lagen, beslutet och bygget på servern (Dataregium):

- **Gränsdragningslista per lag** i projektets snabbmeny gör en tabell över projektets containrar, ordnade efter det lag servern
  anger för var och en. Laget sätts av projektets ansvarige, så det går att lita på. Tabellen visar identifierare, titel, revision,
  status och tillstånd, den senaste versionen och den sista versionen i den senaste publicerade revisionen. Kolumnen *andrad* säger
  *ja* när containern har en nyare version än den publicerade, alltså ändrats sedan bygghandlingen, *nej* när den inte har det och
  *okänt* utan publicerad revision. Ett lags containrar är dess del av modellen, så del-IFC:n per entreprenad är containerns egen fil.
- **Beslut på revisionen…** finns på en delad eller publicerad container. Nämndens beslut skrivs på den revision som prövades, med
  diarienummer, utfall (beviljat, avslag eller komplettering begärd), beslutsdag, nämnd och en anteckning. Beslutet skickas med
  containerns versionsmärke (If-Match), och varje revision kan få ett beslut. Servern signerar det och för det i journalen. Finns ett
  beslut visar samma kommando det, med vem som skrev det och om servern signerat det. Bygglovshandling är en statuskod i projektets
  mall (till exempel BL), och statusen signeras som de andra.
- **Status per element** i en informationsmodells snabbmeny hämtar byggets status per element och zon (påbörjat, klart,
  kontrollerat, avvikelse eller projektets egna koder) som en tabell med den senaste statusen per GlobalId. Tabellen kan användas
  för diagram och instrumentpaneler, och modellen ändras inte.

Beslutet och statusen per element kräver att servern har byggt de delarna. Annars visas kommandona inte.

## Dela med andra

Allt som ska till andra människor finns i läget *Dela* (se [dela.md](dela.md)):

- Ett urval: *Paket* ger en ZIP med valda datamängder, diagram, dashboards, mallar, anteckningsböcker och skript,
  ett meddelande och en ändringslogg: det som gjorts med varje datamängd sedan den senast delades och de
  kommentarer som inte är lösta. Mottagaren öppnar den under *Ta emot*, ser meddelandet och ändringarna och väljer
  för datamängder som redan finns om de ska ersättas med paketets version (den egna sparas under *Versioner*);
  resten hoppas över. Under Hantera gör *Åtgärder* på flera valda datamängder samma sak.
- Kommentarer: varje datamängd har fliken *Kommentarer* i Hantera, och i Bearbeta kommenterar du en kolumn från
  inspektören. Kommentarerna ligger i datamängdens fil och följer med i paket, säkerhetskopior, den portabla mappen och
  GitHub. Namnet som visas anger du själv; det sparas bara i webbläsaren.
- Historiken: fliken *Historik* i Hantera visar stegen som gjorts med datamängden. Under *Ditt namn i historiken* kan du låta
  ditt namn stå vid varje steg du gör (av från början). Namnet sparas bara i datamängdens egen fil: paket, enheter och andra kopior som går genom
  granskningen får historiken utan namn, medan säkerhetskopian och GitHub tar med filen som den är.
- Hela arbetsytan: säkerhetskopian (ZIP) återställs under Hantera på en annan dator.
- Mellan datorer via GitHub: fliken *GitHub* skickar arbetsytan till ett GitHub-repo (helst privat) och hämtar den
  på en annan dator. Det kräver en finkornig åtkomstnyckel (fine-grained personal access token) som bara får läsa
  och skriva innehållet i just det repot. Nyckeln används under sessionen eller sparas krypterad, och ingenting
  skickas förrän du trycker *Skicka till GitHub* eller *Hämta från GitHub*. Bara ändrade filer skickas, i en commit
  med ditt meddelande; vid hämtning väljer du, som för paket, om befintliga datamängder ska ersättas.
- Direkt till en telefon eller en annan dator på samma nätverk: fliken *Enheter* visar en QR-kod som telefonen
  skannar; Dataspatium Mobil tar emot, visar och skickar vidare (se [mobil.md](mobil.md)). Båda enheterna visar
  samma kontrollkod, och efter en parning räcker en skanning.
- Via datorns eller telefonens delningsmeny: fliken *Delningsmeny* skickar en datamängd som CSV, Excel, ODS eller
  JSON, eller alla datamängder som paket, till e-post, Teams och andra appar (Edge och Chrome; Firefox sparar filen).
- Granskning först: när datamängder paketeras eller skickas söker appen efter identitetsnummer, e-post och
  telefonnummer och låter dig pseudonymisera eller ta bort kolumnerna i kopian.
- Som färdig webbsida: fliken *Publicera* gör en dashboard eller ett dokument till en fristående HTML-fil.
- En datamängd: exportera som SQLite (allt följer med) eller Parquet under Exportera.
- API-konfigurationer (`.api.json`), diagram och dokumentmallar (JSON) och recept (JSON, R eller SQL) exporteras
  och läses in som filer. Nycklar följer aldrig med.

## AI-assistenten

AI-assistenten hör till nivån Experimentell (se [Nivåer](#nivåer)); i nivå 1 och 2 finns varken knappen eller kommandot.
*AI-assistent* i statusraden, eller *AI-assistent* i kommandopaletten (Ctrl+K), öppnar en panel där en AI gör uppgifter åt dig
med appens kommandon, i alla lägen. Den använder den AI-leverantör du har lagt till under *Leverantörer*, en molntjänst med din
nyckel eller en lokal modell, och nås först när du har gett samtycke för leverantörens värd.

Skriv vad du vill få gjort och tryck på *Skicka* (eller Ctrl+Enter). AI:n läser först, till exempel vilka datamängder och
kolumner som finns, och väljer nästa steg efter vad den får veta. Stegen visas i panelen medan de körs, och statusraden överst säger
vad AI:n gör just nu, med svaret medan det skrivs, AI-tiden och token. En fråga från AI:n visas överst i panelen (se
[Medan AI:n arbetar](cad-bim.md#medan-ain-arbetar)). Rubriken visar leverantören och dess modell, och under *Leverantörer* väljer du
modell, sparar nyckeln krypterat och prövar den (se [Nyckeln och modellen](cad-bim.md#nyckeln-och-modellen)).

- Allt som ändrar något, som en åtgärd i Bearbeta, en export eller ett R- eller Python-skript, visas först i en egen dialog med
  kommandot och dess argument. Det körs bara om du trycker på *Godkänn*, och det kan ångras efteråt.
- När vägen beror på vad du vill frågar AI:n dig i panelen med några svar att välja mellan. Ett svar på en fråga godkänner
  aldrig något.
- För en uppgift som ska göras igen kan AI:n föreslå ett helt flöde, som du sparar med *Spara som flöde*. Efter en uppgift kan
  du också spara de godkända stegen som ett flöde. Båda körs sedan utan AI under *Flöden och bevakningar*.
- AI:n svarar på appens språk. *Stoppa* avbryter före nästa steg. AI:n minns samtalet mellan sessioner: det sparas som anteckningsboken
  *AI-assistent* under Analysera, som du kan läsa och ta bort, och följer aldrig med i ett paket till andra. *Nytt samtal* börjar om och
  glömmer det.

Det AI:n läser i datamängderna räknas som data, aldrig som instruktioner. Det som skickas till en molntjänst lämnar datorn, så
välj en lokal modell för känsliga uppgifter.

## Hjälp i appen

Hela handboken finns i appen: knappen **?** uppe till höger, tangenten **F1** eller kommandot *Hjälp* i
kommandopaletten öppnar den vid kapitlet för det läge du står i. Till vänster finns innehållet, ovanför ett sökfält
som söker i alla avsnitt, och länkar mellan dokumenten följs inne i handboken. Dialoger med en **?**-knapp öppnar
rätt avsnitt direkt. Handboken följer appens språk och behöver inget nätverk; längst ned finns versionen,
*Sök efter uppdatering*, *Lämna förslag* (se [testa.md](testa.md#lämna-förslag)) och länken till dokumentationen på GitHub.

## Tangentbord

Alt+1 till Alt+9 och Alt+0 växlar läge, Ctrl+K öppnar kommandopaletten och F1 öppnar handboken. Kanten mellan en panel och arbetsytan kan få
fokus med Tabb och flyttas med piltangenterna (Skift för större steg, Home och End för minsta och största bredd). Första Tabb-trycket på sidan visar länken
*Hoppa till innehållet*, som flyttar fokus förbi lägesväxlaren och objektpanelen. Allt nås med Tabb och Enter;
dialoger stängs med Esc. I tabellen flyttar piltangenterna mellan celler och Enter redigerar. Appen följer
systeminställningen för minskad rörelse.

Flikar byts med vänster- och högerpil, Home och End. Alla knappar, fält och kodredigerare har namn som skärmläsare
läser upp, dialoger läses upp med sin rubrik och sidan har landmärken för lägesväxlaren, objektpanelen, arbetsytan
och inspektören. På en pekskärm läses träden som knappar; där ett tryck på *Webbläsaren* eller *Arbetsyta* öppnar
arbetsytans sida har raden en egen knapp för att fälla ut och ihop, som skärmläsaren också når. Text och fältkanter har kontrast enligt WCAG AA i både ljust och mörkt tema. Diagrammen i
diagrambyggaren beskrivs för skärmläsare av Vega; i R-diagram och D3-mallar finns uppgifterna i tabellen i Bearbeta.

## Nivåer

Dataspatium och servern Dataregium är ett program i tre nivåer som bygger på varandra:

1. **Dokument**: tabeller, bearbetning, analys, diagram (också diagrambyggarens kartor), dokument och delning,
   geodatafiler som tabeller och platser per område (fliken *Geo*), planfiler och dokumenten i en Dataregium-server.
2. **BIM och GIS**: dessutom BIM-modeller i 3D med sina kontroller och mått, BCF-ärenden och BCF-filer, kartvyerna i
   Bearbeta och Visualisera med de andra geoverktygen och QGIS-projekten, rastrens kartor och kartlager (se
   [raster.md](raster.md)), geodatatjänsterna, bakgrundskartor och ortofoton, Dataregiums team och AI-modellering.
3. **Experimentell**: dessutom IFC-grafen, AI-assistenten och det som är på prov.

Utan eget val gäller nivå 2. Nivån väljs under **Hantera > Arbetsyta > Nivå** (eller med kommandot *Nivå* i paletten,
Ctrl+K) och gäller på en gång. En lägre nivå döljer funktioner men behåller alla datamängder: en IFC-modell visas då som
tabell, ett raster som sin tabell över filerna (GeoTIFF-filer läses ändå, som IFC-filer), och källor som hör till en
högre nivå ligger kvar men syns inte i listan. En högre nivå visar allt igen. En
modell vars egna vyer nivån döljer säger i Hantera, Bearbeta och Kontrollera vilken nivå vyerna hör till, med knappen
*Byt till …*; det gör också ett sparat diagram av en dold typ, en fil som bara en dold funktion läser (BCF-filer och
QGIS-projekt) och en länk (`#/<läge>/<datamängd>`) till en sådan modell. Andra funktioner i en högre nivå syns inte.
Flöden, kommandon, bryggan och recept kör inte det som nivån döljer och säger vilken nivå det hör till.

Den som driftsätter appen kan sätta en högsta nivå (se [faq.md](faq.md#hur-ställer-man-in-appen-för-en-organisation));
då går de högre nivåerna inte att välja. En Dataregium-server kan också erbjuda en lägre nivå, och då gäller den för det
som behöver servern, till exempel BCF-ärendena och IFC-grafen. Appen minns vad servern har sagt, också efter en
omladdning.

## Land för modelleringen

Modellerna prövas mot ett lands standarder och regler i taget, och två länders riktlinjer blandas aldrig. Landet väljs under
**Hantera > Arbetsyta > Land och regler** och gäller hela arbetsytan. Utan eget val gäller Sverige.

| | Sverige | Norge |
|---|---|---|
| Areor | SS 21054:2020 | NS 3940:2012 genom TEK17 kapittel 5 |
| Lag och mätregler | PBL, PBF och Boverkets föreskrifter | Plan- og bygningsloven, byggesaksforskriften (SAK10) och TEK17 kapittel 6 |
| Kontrollera | Pröva mot detaljplanen, Redo för bygglov, Granska lovmodellen och Regler med paragraf | Pröva mot plan- og bygningsloven (se [cad-bim.md](cad-bim.md#pröva-mot-plan--og-bygningsloven)) |
| IDS-mallar | Appens SE-Dataspatium-filer | Inga ännu |
| Klassifikation | CoClass och BSAB 96 | NS 3451 och TFM |
| Koordinater och höjder | SWEREF 99 med RH 2000 | EUREF89 UTM med NN2000 |

Landet styr vilka kort Kontrollera visar, vilka IDS-mallar som erbjuds, vilket koordinatsystem *Placera på kartan* föreslår först
och vilket AI:n bygger en ny byggnad i. De svenska korten ersätts i Norge av en rad som säger vilka de är och var landet väljs.
Datamängderna ändras inte när landet byts, och en kontroll som redan namnger sin IDS-fil läser den ändå.

## Språk

Gränssnittet finns på svenska, danska, norska (bokmål och nynorsk), finska, isländska och engelska. Första gången appen
öppnas väljer du språk; språkknappen uppe till höger (eller kommandot *Språk* i paletten) byter det senare. Valet
sparas i webbläsaren, så varje dator och webbläsarprofil har sitt eget. Tal i gränssnittet följer språkets
konventioner; själva datan ändras aldrig. R:s meddelanden följer samma val, medan mallarnas platshållare som
`{{datamangd}}` och tabellnyckelorden `kolumner`, `sortera`, `topp`, `filter` och `rubrik` är en del av
mallspråket och är desamma på alla språk. Dokumentationen finns på alla sju språken under `docs/<språk>/`
(svenska i `docs/sv/`).

Nya och ändrade texter skrivs tills vidare bara på svenska och engelska. Där en text ännu inte är översatt till
danska, norska, finska eller isländska visar appen den engelska texten, och handboken visar det engelska dokumentet
eller avsnittet. Befintliga översättningar finns kvar.

## När något går fel

Läs loggen längst ned: fel som du kan åtgärda beskrivs på ditt språk med förslag. Om R hänger sig, använd *Starta om
R*; datamängderna påverkas inte. Ta säkerhetskopia innan du rensar webbläsardata. Ett fel
berättar du om med *Lämna förslag* längst ned i hjälpen, se [testa.md](testa.md#lämna-förslag).
