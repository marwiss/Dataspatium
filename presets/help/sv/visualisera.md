# Visualisera

Läget Visualisera gör diagram av datamängderna med tre motorer som alla använder appens palett, typsnitt och
talformat: en diagrambyggare (Vega-Lite), färdiga D3-mallar, R-skript (ggplot2) och Python-skript (matplotlib, plotly). Diagram sparas i
arbetsytan, kan exporteras som SVG, PNG och PDF, delas som filer och skapas i batch per grupp.

## Skapa ett diagram

1. Välj en datamängd i objektpanelen och tryck **Nytt diagram**.
2. Välj motor: **Diagrambyggare**, **D3-mall**, **R-skript** eller **Python-skript**.
3. Ge diagrammet ett namn i rubrikfältet och tryck **Spara**. Sparade diagram listas under Diagram i objektpanelen
   och i galleriet.

Förhandsgranskningen uppdateras medan du ändrar. Under diagrammet står hur många rader som användes; stora
datamängder aggregeras i SQL när diagrammet bara behöver summor, medelvärden eller antal, annars begränsas
antalet rader (standard 50 000, ändras under Fler alternativ).

Det som passar datamängden står först i dialogen. Ett diagramslag som inte kan fungera är grått och säger vad som behövs, till exempel en graf.

En graf kan ritas från sina kanter och en modell från sina egenskaper eller mängder. Välj *Tabell* i diagrammets rubrik, så byter byggaren kolumner.

Överst i dialogen visas **förslag** för den valda datamängden som riktiga bilder: en linje för en tidsserie, en karta för platser, staplar för det som går att räkna, en grafs nätverk eller en modells mängder. Klicka på ett förslag för att öppna det och arbeta vidare.

## Diagrambyggaren (Vega-Lite)

| Diagramtyp | Används för |
|---|---|
| Staplar, Liggande staplar | Jämföra kategorier, med valfri färguppdelning och stapling |
| Linje, Yta | Utveckling över tid eller ordnade kategorier |
| Punkter | Samband mellan två tal, färg och storlek som extra dimensioner |
| Histogram | Fördelning av ett tal i intervall |
| Värmekarta | Två kategorier med ett värde som färg |
| Låddiagram | Spridning per kategori |
| Cirkel | Andelar av en helhet (få kategorier) |
| Karta | Ytor färgade efter ett värde (koropletkarta) ur en geometrikolumn, se *Kartor* nedan |
| Punktkarta | Punkter ur longitud och latitud (eller SWEREF 99 TM) med storlek och färg efter värden, över kommun- eller länsgränser |

För varje kanal (X, Y, Färg, Storlek, Småbilder) väljer du kolumn, hur den ska tolkas (tal, kategori, ordnad
kategori, tid), beräkning (summa, medel, median, minsta, största, antal, antal unika), sortering, tidsenhet
och axelrubrik. Övriga inställningar: rubrik och underrubrik, talformat, höjd, förklaringens placering, stapling
(staplade, procent, överlappande), värdeetiketter på staplar och punkter på linjer. **Filter** begränsar raderna
med villkor på kolumner. Under **Fler alternativ** finns radgräns, färgskala (sekventiell eller divergerande)
och **Egen Vega-Lite-specifikation**: JSON-specifikationen kan redigeras direkt för allt som byggaren inte
täcker; data läggs in från datamängden när diagrammet renderas. Data och bilder med en egen adress i specifikationen
läses bara från `data:`-adresser (bilder från `data:image/`); en webbadress hämtas aldrig. Det som visas när du pekar på en
markering är text, och en bild där visas bara från en `data:image/`-adress. En länk i diagrammet (`href`) öppnas i en ny flik, utan koppling tillbaka till appen,
och bara till en http(s)- eller mailto-adress. Inställningar för inbäddningen i specifikationen (`usermeta.embedOptions`) används inte:
appen bestämmer själv över menyer, det som visas när du pekar, talformat och laddning.

Diagrammet sparas som byggarens tillstånd (eller den egna specifikationen) tillsammans med datamängdens namn, så
det kan återskapas på nya data med samma kolumner.

### Axlar och linjer

Avsnittet **Axlar och linjer** (alla diagramtyper utom cirkel och kartor) styr axlarna och lägger till linjer.
Tomma fält ger automatiska värden.

| Inställning | Vad den gör |
|---|---|
| Värdeaxelns minsta och största värde | Fasta gränser för värdeaxeln (Y, eller X i liggande staplar), till exempel 0–100 för procent eller samma skala i flera diagram. Det som hamnar utanför gränserna klipps bort |
| X-axelns minsta och största värde | Visas när X-axeln är ett tal (punkter och linjer), till exempel för att zooma in på ett intervall |
| Skala på värdeaxeln | Linjär, logaritmisk (för värden som spänner över flera tiopotenser; kräver positiva värden) eller kvadratrot |
| Börja värdeaxeln på noll | På som standard; stäng av för att låta axeln börja nära det minsta värdet, till exempel för temperaturer |
| Etiketternas vinkel | Automatiskt, 0°, 45° eller 90° för kategorier med långa namn |
| Stödlinjer | Rutnätet bakom diagrammet, på som standard |
| Referenslinje vid värdet | En streckad linje vid ett värde på värdeaxeln, till exempel ett mål eller ett riksgenomsnitt, med valfri text |
| Trendlinje | Punkter och linjer med ett tal på X-axeln: rät linje (linjär regression) eller utjämnad kurva (loess), en per färggrupp |
| Täckning | Hur ogenomskinliga punkter, ytor och staplar är (0,05–1), till exempel för många överlappande punkter |

Referens- och trendlinjer ritas inte i diagram med småbilder. Inställningarna sparas med diagrammet och följer med i
delade diagramfiler och batchkörningar.

**Lista** under filtren väljer en sparad sökning från Söka som raderna i diagrammet hämtas ur (valet visas bara när
datamängden har listor). Listan körs om varje gång diagrammet ritas, så diagrammet följer dagens data, och filtren
läggs ovanpå. Valet sparas med diagrammet och gäller även i dashboards och exporter.

## D3-mallar

- **Rangordning**: en rad per kategori sorterad efter värde, med punkt och linje. Välj kategori, värde,
  beräkning, antal och ordning.
- **Lutningsdiagram**: två perioder per kategori med en linje emellan; gröna linjer ökar, röda minskar.
- **Befolkningspyramid**: grupper (åldrar) som staplar åt två håll, till exempel kvinnor och män.

Mallarna är skrivna i D3 med appens stilmodul och ger vektorgrafik som exporteras oförändrad.

## R-skript

Skriptet körs i R-sessionen med datamängden inläst som `df`. Rita med ggplot2 eller basgrafik;
`theme_dataspatium()` och `dm_palette()` ger appens utseende. Det senaste diagrammet visas och sparas med skriptet.
Export sker via R (svglite för SVG, `png()` och `pdf()`), och batchkörningar kör skriptet en gång per grupp med
`df` filtrerat. Ctrl+Enter kör skriptet.

## Python-skript

Skriptet körs i Python-sessionen med datamängden inläst som `df` (pandas). Rita med matplotlib (`fig, ax =
plt.subplots()`) eller plotly (`fig.show()`); `theme_dataspatium()` sätts automatiskt. Det senaste diagrammet visas
och sparas med skriptet; ett plotly-diagram sparas dessutom som figur och visas interaktivt i dashboards och
publicerad HTML. Python startar på *Starta Python* eller *Kör* (hämtas första gången, se [python.md](python.md)).
Export och batch per grupp fungerar som för R-skript.

## Exportera

**Exportera** öppnar en dialog med format (PNG, SVG, PDF, PowerPoint), bredd, höjd, skala för PNG och filnamn.
PNG ritas i webbläsaren med appens typsnitt. SVG innehåller typsnittet inbäddat så att filen ser likadan ut på
andra datorer. PDF är vektorgrafik (jsPDF och svg2pdf.js); text sätts med PDF-standardtypsnittet Helvetica.
PowerPoint (pptx, via PptxGenJS) ger en presentation med en titelbild och diagrammet som bild i hög upplösning; i
läget Exportera finns dessutom **Alla diagram som PowerPoint**, en bild per sparat diagram. Diagrammen kan också
exporteras från läget Exportera, där alla sparade diagram listas.

## Batch per grupp

**Batch per grupp** skapar diagrammet en gång per värde i en grupperingskolumn (till exempel varje kommun eller
år), filtrerat på värdet och med värdet i rubriken, och packar alla filer i en ZIP tillsammans med `manifest.json`.
Välj kolumn, format (ett eller flera), filnamnsmönster (`{diagram}` och `{grupp}` ersätts), bredd och högsta
antal grupper. Körningen kan avbrytas. Grupper som misslyckas listas i manifestet. Formatet PowerPoint ger i
stället för en ZIP en enda presentation med en bild per grupp.

## Galleri och panel

**Galleri** visar alla sparade diagram som kort med miniatyr, datamängd och tidpunkt. Välj antal kolumner, och
tryck **Rendera alla (panel)** för att rita diagrammen live sida vid sida. Härifrån öppnas, exporteras och tas
diagram bort.

## Kartor
Utöver koropletkartan och punktkartan nedan finns diagramslaget **Karta**: en kartvy med flera lager, bakgrundskarta och zoom, ritad med OpenLayers (exporten och publicerad HTML ritas som förut). Den beskrivs i [kartor.md](kartor.md).

Under en kartvy, en graf och en 3D-modell står **vyraden**, samma smala rad som i Bearbeta. Den visar bara det vyn kan: kartan
panorerar, zoomar och visar allt; grafen kan också *Markera*, *Markera med rektangel* och *Avmarkera*; modellen kan dessutom
roteras, och kameran som raden lämnar sparas i diagrammet (*Anpassa till allt* glömmer den). Tangenterna gäller när vyn har fokus:
pilarna, + och −, F, R och Skift+R, B och Esc. Ett diagram ur diagrambyggaren, D3, R eller Python har ingen vyrad.

Två diagramtyper ritar kartor, båda utan kartserver: **Karta** (koropletkarta: ytor färgade efter ett värde)
och **Punktkarta** (punkter på koordinater, med storlek och färg efter värden). Kommun- och regiongränser för
Sverige, Danmark, Norge och Finland följer med appen, så en karta över kommunerna eller länen kräver ingen
nedladdning.

![Koropletkarta över folkmängd per kommun och punktkarta över mätstationer i en dashboard](../images/kartor.png)

### Koropletkarta (Karta)

1. Hämta gränserna: välj till exempel **Kommungränser (SCB)** eller **Kommungränser Norge (Kartverket)** under
   *Gränser för kartor* (Geodatakällor) i Inhämta och tryck **Importera gränser**. De blir datamängder med kod, namn och en
   geometrikolumn (`geometry`, GeoJSON i longitud och latitud). Koderna är de officiella: fyrsiffriga kommunkoder
   i Sverige, Danmark (DAGI, som `0101`; Danmarks Statistik skriver `101`) och Norge, tresiffriga i Finland (som
   `091`; StatFin skriver `KU091`). Skiljer sig koderna i statistiken går de att jämka i Bearbeta med *Fyll ut
   med inledande nollor* eller *Sök och ersätt*. Egna gränser importeras från GeoJSON, shapefile (till exempel SCB:s *Digitala gränser* i
   SWEREF 99 TM; förenkla gärna med toleransen 100 meter) eller GeoPackage.
2. Koppla värdena till gränserna i Bearbeta (*Koppla*) på kommunkoden eller länskoden, så att datamängden får
   både `geometry` och det värde som ska färgläggas. Alternativt har värdena redan importerats tillsammans med
   geometrin.
3. Välj *Karta* i diagrambyggaren. Geometrikolumnen hittas automatiskt (kolumnen `geometry`), etiketten är en
   textkolumn som visas när du pekar på en yta, och värdet styr färgen med appens sekventiella skala (välj
   divergerande under *Fler alternativ* för avvikelser kring ett mittvärde).

Geometrikolumnen får innehålla GeoJSON eller WKT (`POLYGON((...))`, `POINT(...)` med flera, även med
`SRID=...;`-prefix), så att exporter från GeoPackage, PostGIS och kalkylblad fungerar direkt.

### Punktkarta

Välj *Punktkarta* för en datamängd med koordinater, till exempel SMHI:s mätstationer eller adresser med
longitud och latitud. Kolumnerna hittas på namn (`longitude`/`latitude`, `lon`/`lat`, `x`/`y`, `öst`/`norr`)
och kan bytas. Koordinater i meter (SWEREF 99 TM) känns igen och räknas om till longitud och latitud.
**Storlek** och **Färg** tar värdekolumner (eller en kategori för färgen), **Etikett** visas när du pekar på en
punkt och **Bakgrund** väljer någon av de medföljande gränserna eller ingen bakgrund. Har datamängden ytor i stället
för punkter (till exempel kommuner) ger *Bearbeta > Geodata > Mittpunkt ur geometri* longitud och latitud för
varje yta, så att värden kan ritas som bubblor per kommun.

### Projektion och gränser

Projektionen väljs av koordinaterna: meter (SWEREF 99 TM) ritas som de är, longitud och latitud inom Europa
genom en transversal Mercator kring landets rutnätsmeridian (9° öst för Danmark, 15° öst för Sverige och Norge,
27° öst för Finland, efter var datan ligger) och övriga genom Mercator. De medföljande gränserna är förenklade för
tematiska kartor och inte avsedda för exakta gränsdragningar: SCB:s kommun- och länsgränser (CC0, version
februari 2026), DAGI 1:500 000 för Danmark, Kartverkets N1000 för Norge (klippt längs kusten, eftersom norska
kommuner annars sträcker sig ut till havs) och Statistikcentralens indelning 1:1 000 000 för Finland (se
`presets/geo/KALLA.md`). Kartor exporteras, delas, läggs i dashboards och körs i batch som alla andra diagram
i byggaren; filter i dashboards fungerar också på kartor. En datamängd med geometri kan exporteras som GeoJSON
från Exportera.

## Höjdprofil längs en linje

*Nytt diagram* visar valet **Höjdprofil längs en linje** för en datamängd med en geometrikolumn. Välj kolumnen, hur linjerna ska
namnges, hur många rader från början som ska ritas (högst 50) och steget i meter (förvalt 10). Appen tar en punkt per steg längs
varje linje, hämtar höjden ur Lantmäteriets markhöjdmodell med nyckeln i källan *Lantmäteriet geodata med nyckel (STAC)* (se [kallor.md](kallor.md)) och
sparar resultatet som en ny datamängd med kolumnerna `linje`, `avstand_m`, `hojd_m`, `ost` och `nord` (SWEREF 99 TM) och som ett
linjediagram med avståndet på x-axeln och höjden på y-axeln, en linje per rad. Punkter utanför modellen får ingen höjd, och
sammanlagt hämtas högst 5 000 punkter åt gången. Diagrammet och datamängden är vanliga: de kan ändras i diagrambyggaren, läggas i
en dashboard och exporteras.

## Bildsamlingar

En bildsamling (bilder från Inhämta, från insamling i fält eller från telefonen) blir diagrammet **Bildsamling**: miniatyrerna i
ett rutnät med bildtext, nyaste först efter kolumnen `datum`. Välj antal bilder, antal kolumner, vilken kolumn som blir bildtext
och ordningen. I en dashboard gäller dashboardens filter bildsamlingens rader som alla diagrams, till exempel en kamera eller ett
område. Exporterat som PNG, SVG eller PDF, och på en publicerad sida, följer miniatyrerna med inbäddade, så filen klarar sig själv.

## Dashboards

En dashboard är ett namngivet urval av sparade diagram i ett rutnät med gemensamma filter. Skapa en med **Ny
dashboard** i objektpanelen, ge den ett namn och klicka på **Lägg till diagram** för att välja bland de sparade
diagrammen. Varje kort kan göras bredare (en, två eller tre kolumner), flyttas upp eller ned, öppnas i byggaren
eller tas bort från dashboarden; antal kolumner i rutnätet och en beskrivning sätts i egenskapspanelen. Alla
ändringar sparas automatiskt.

**Filter** visar de kolumner som finns i alla datamängder som dashboardens diagram använder (text, heltal, datum
och ja/nej). Varje valt filter blir en väljare ovanför diagrammen, och valet gäller alla Vega- och D3-diagram
samtidigt (R- och Python-diagram visas som sparad bild, plotly-diagram interaktivt). Filtren läggs till diagrammens egna filter.

Dashboarden exporteras som fristående **HTML** (diagrammen som inbäddad SVG, med de aktiva filtren angivna), som
**PowerPoint** (titelbild plus en bild per diagram) eller delas som `*.dash.json`, en fil som innehåller
diagrammens definitioner. Vid import kopplas diagrammen till befintliga diagram med samma namn och datamängd; de
som saknas återskapas ur filen. Säkerhetskopian och den portabla mappen innehåller alla dashboards. Dashboards kan
också öppnas via kommandopaletten (Ctrl+K) och exporteras från läget Exportera.

**Presentera** visar dashboarden i hela fönstret, på en stor skärm eller projektor: knappen finns i dashboardens
rubrikrad och kommandot *Presentera: namn* i kommandopaletten. Översikten visar alla diagram; höger- och vänsterpil
(eller mellanslag och Page Up/Page Down) går ett diagram i taget i stor storlek, Home visar översikten igen, F
växlar helskärm där webbläsaren tillåter det och Esc avslutar. De gemensamma filtren finns kvar i raden överst och
gäller alla diagram. Inget ändras i dashboarden under presentationen.

**Korsfilter.** Klicka på en stapel i ett diagram så visar de andra diagrammen bara det värdet, om de har kolumnen. Diagrammet du klickade i behålls helt, så att du kan välja en annan stapel. Filtret står över diagrammen och tas bort med ett klick. Exporterar du dashboarden följer filtret med.

## Dela diagram

**Exportera konfiguration** laddar ned diagrammet som `*.viz.json` utan data. En annan användare lägger till filen
med **Importera diagram (fil)**; diagrammet kopplas till en datamängd med samma namn i den arbetsytan.
Säkerhetskopian av arbetsytan (Hantera) innehåller alla diagram som sådana filer.

## Begränsningar

- Diagrammen lever i webbläsaren; mycket stora datamängder utan aggregering begränsas till radgränsen.
- PDF använder Helvetica, inte Inter, för text.
- R- och Python-diagram körs i sin motor vid export, batch, dokument och PowerPoint; det tar några sekunder per diagram, och Python hämtas första gången.
- De medföljande gränserna är förenklade för tematiska kartor, inte exakta gränser; hämta exakta gränser från
  Lantmäteriet (eller motsvarande myndighet) och importera dem som GeoPackage eller shapefile.
- PowerPoint-export använder bilder (PNG) av diagrammen, inte redigerbara PowerPoint-diagram.
