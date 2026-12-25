# Kartor

En datamängd med geometri eller koordinater är en karta. I Bearbeta öppnas den som en karta att zooma och panorera
i, i Visualisera blir den en sparad **kartvy** med flera lager för dashboards, presentationer och publicering, och i
Analysera finns fliken **Geo** med geoverktyg utan kod. Kartorna i appen ritas med OpenLayers, exporten (SVG, PNG, PDF) av appen själv och publicerad HTML också med OpenLayers; geometrin räknas med Turf. Inget
hämtas från nätet förrän du väljer en bakgrundskarta och ger ditt samtycke.

## Vad som räknas som geodata

| Geodata | Känns igen på |
|---|---|
| Geometrikolumn | En textkolumn med GeoJSON eller WKT, oftast `geometry` (importer av GeoJSON, Shapefile, GeoPackage, KML, GPX, TopoJSON, CityJSON, CityGML, FlatGeobuf och OpenStreetMap XML ger den) |
| Koordinatkolumner | Två talkolumner för longitud och latitud (`lon`/`lat`, `longitud`/`latitud`, `x`/`y` med flera) |
| Projicerade koordinater | Räknas om till WGS 84 med filens koordinatsystem, eller som SWEREF 99 TM när filen inte anger något (se [Koordinatsystem](#koordinatsystem)) |

Datamängder med en geometrikolumn eller kolumner som heter longitud och latitud öppnas som karta direkt; för andra
koordinatkolumner (till exempel `x` och `y`) väljer du fliken *Karta* i tabellens huvud.

Geodata kan också hämtas direkt från öppna tjänster: *Geodatakälla* i Inhämta listar färdiga tjänster, *Egen geodatakälla*
gör en källa av adressen till en annan WFS-, OGC API Features- eller ArcGIS-tjänst, också en WFS som bara ger GML, och vyn *Geodataportalen* söker i den nationella katalogen och
hämtar det som listas: en tjänst blir en geodatakälla, en fil läses in och en WMS visas på kartan. Svaren får en
geometrikolumn och öppnas som karta. Se [kallor.md](kallor.md#öppna-geodata).

En GML-fil (.gml, eller GML sparad som .xml) läses in som en tabell med en rad per objekt och geometrin som GeoJSON, en
objekttyp i taget, i filens eget koordinatsystem. Axelordningen följer filens `srsName`, så att koordinaterna blir östlig
och nordlig koordinat (eller longitud och latitud) även när filen skriver dem i EPSG:s ordning.

Namnen räcker inte. Appen kontrollerar också värdena: en geometrikolumn måste innehålla en geometri, och koordinater måste ligga i grader eller i ett projicerat system. Kolumner som bara heter x och y räknas som koordinater när värdena är projicerade, eftersom små tal under de namnen oftast är något annat. En tabell med koordinater kan exporteras som GeoJSON med punkter.

Är koordinaterna i ett annat system än SWEREF 99 TM väljer du det när du importerar, till exempel RT 90 eller en UTM-zon. Appen lägger då till kolumner i grader och behåller originalen.

## Kartan i Bearbeta

Kartan, lagren i en geodatamängd, grafen och plankartan har samma huvud: slagets ikon, datamängdens namn, märkena och
verktygsraden, och under vyn samma smala vyrad. Raden visar bara de verktyg som vyn kan använda.

Kartan visar datamängdens objekt i appens färg. Överst står datamängdens namn och verktygsraden, kartan fyller resten av
arbetsytan, och längst ned står den smala raden med panorera, zooma, *Anpassa till allt* och *Avmarkera* (med pilarna, + och −,
F och Esc när kartan har fokus). Zooma med hjulet eller knapparna, panorera genom att dra (skalstocken nere till vänster visar
avståndet i meter; norrpilen står uppe till höger, och kartan vrids inte), och *Anpassa till alla lager* bredvid zoomknapparna visar
allt igen. Håll pekaren över ett objekt så visas dess etikett, och klicka på det så visar inspektören dess attribut; *Redigera i
tabellen* tar dig till raden i tabellen. Verktygsraden har bakgrundskarta (ingen, OpenStreetMap eller ett
[ortofoto](#ortofoton)) och *Spara som kartvy* (sparar kartan med lager och aktuell vy som ett diagram i Visualisera); fliken *Tabell* står bredvid
namnet. Allt du gör i tabellen (filtrera, rätta, ta bort rader) syns på kartan.

Kartan minns bakgrundskartan för varje datamängd, liksom plankartan (med WMS-tjänsten och koordinatsystemet) och kartan över
platsen för en ny byggnad: byter du datamängd och kommer tillbaka är samma bakgrundskarta vald igen, också efter en omladdning.
Efter en omladdning visas en bakgrundskarta från nätet bara om du har gett samtycket till bakgrundskartor för gott, och ett
ortofoto med nyckel bara när nyckeln redan är upplåst; annars börjar kartan utan bakgrundskarta och frågar ingenting. En karta som
kommit som fil (en visualiseringsfil, ett paket, en arbetsyta eller GitHub) frågar för sina egna adresser till kartbilder, WMS och
rutset för varje värd, också när bakgrundskartor är tillåtna, och svaret sparas per värd under Internetåtkomst; OpenStreetMap och
ortofotona är appens egna och frågar som förut.

Stora lager ritas som en bild medan kartan rör sig, så att den panoreras utan hack. Fler än 50 000 objekt per lager ritas
inte (gränsen kan höjas per lager i kartvyn).

Bildsamlingar med position har knappen *Visa på kartan*. Klicka på en plats så visar inspektören bilden. En tabell vars rader namnger bilder visar dem på samma sätt. *Använd det som syns* gör det kartan visar just nu till ett urval som följer med till de andra lägena. I en kartvy i Visualisera kan bildsamlingar, planer och raster (georefererade bilder, se [raster.md](raster.md)) vara lager.

### Flera datamängder i kartan

En digital översiktsplan kan visas tillsammans med andra geodata: Shapefile-filer, lager ur en GeoPackage, KML, ortofoton och
andra raster, tabeller med koordinater och andra planer. Medan Bearbeta visar en karta (en tabells karta, en plankarta eller ett
kartlager) har varje annan datamängd i listan till vänster som kan ritas på en karta ett öga, *Visa i kartan*. Klicka på ögat så
ritas datamängden ovanpå kartan, och klicka igen så tas den bort; datamängden själv ändras inte. Flera datamängder kan visas
samtidigt.

Ögat finns bredvid

- tabeller med en geometrikolumn eller koordinater (importerade GeoJSON-, Shapefile-, GeoPackage-, KML- och GPX-filer med
  flera), när värdena är platser;
- planer, kartlager och raster med en plats, till exempel ett ortofoto som har sparats som raster.

Kartans egen datamängd och datamängder utan platser har inget öga, och när tabellen visas finns inga ögon.

Så här visas de:

- Raster och ortofoton ligger under alla objekt och ovanpå bakgrundskartan.
- Varje datamängd är en egen grupp under *Fler datamängder i kartan* i inspektören, med egen färg ur appens palett och egna
  symboler, och har sina lager i teckenförklaringen. Lagren visas och döljs som i planvyn (*Visa alla*, *Dölj alla*, *Visa bara
  detta*). På en tabells karta är kartans egen datamängd den första gruppen.
- En plan behåller Boverkets färger där planen anger dem.
- Kartan zoomar till allt som visas, och *Anpassa till alla lager* gör detsamma.
- Klicka på ett objekt så visar inspektören dess attribut under *Markerat objekt i* och datamängdens namn. *Öppna datamängden*
  visar den i Bearbeta.

Kartan minns vilka datamängder som visas över den, för varje datamängd vars karta det är, också efter en omladdning. Det som
visas är arbetsytans egna datamängder, så inget hämtas från nätet och inget frågas när kartan öppnas igen eller när en länk
öppnas vid start. Tas en datamängd bort försvinner den från kartan, och ändras den ritas den om. Stora datamängder läses och
ritas i omgångar, så att appen svarar under tiden; högst 50 000 objekt ritas per tabell och 20 000 per plan eller kartlager.
En karta med flera lager som ska sparas, för dashboards och publicering, gör du som en kartvy i Visualisera.

## Ett nytt kartlager

*Nytt kartlager* under *Ny datamängd* i Hantera skapar ett tomt lager att rita i. Formuläret har:

- namnet;
- geometrin: punkter, linjer eller ytor. Ett lager har en sorts geometri;
- koordinatsystemet: SWEREF 99 TM om inget annat väljs, en av de lokala SWEREF 99-zonerna eller WGS 84. Koordinaterna sparas i
  det systemet, i meter eller grader;
- kolumnerna, en per rad: `art` eller `antal: heltal`, som för *Ny tabell*.

Lagret är en tabell med kolumnerna och en geometrikolumn, `geometri`. Det öppnas som karta i Bearbeta. I läget *Rita*, som
knappen *Rita* ovanför kartan öppnar, står ritraden framme:

- *Rita punkt*, *Rita linje* eller *Rita område* (lagrets sort): klicka i kartan för en punkt, eller klicka ut punkterna och avsluta
  med ett klick på den sista (en linje), på den första (en yta) eller med *Avsluta formen*; punkterna fäster på lagrets hörn och
  kanter när de är nära;
- klicka på ett objekt för att ändra dess värden (*Spara*), *Redigera formen* (dra i hörnen; Alt och ett klick tar bort ett hörn),
  *Flytta* (dra hela objektet, också en punkt; *Spara formen*) eller *Ta bort objektet*;
- varje ändring är ett steg i datamängdens logg: ett nytt objekt, en ny form eller plats, ett ändrat värde och ett borttaget
  objekt ångras med *Ångra* i ritraden, ett i taget.

Värdena kan också fyllas i i tabellen. Ritverktygen gäller lager som skapats med *Nytt kartlager*. Lagret kräver nivån BIM och
GIS, som kartvyn.

## Kartvyer i Visualisera

Under kartvyn står samma vyrad som i Bearbeta: panorera, zooma, *Anpassa till allt* och *Avmarkera* (med pilarna, + och −, F
och Esc när kartan har fokus). Kartan vrids inte, så raden har inga knappar för att rotera.

*Nytt diagram → Karta* skapar en kartvy med den valda datamängden som första lager. Inställningarna till vänster:

- **Bakgrundskarta**: ingen (standard), OpenStreetMap, ett [ortofoto](#ortofoton), eller en egen kartserver med en adressmall som
  `https://…/{z}/{x}/{y}.png` och källtext, eller en **WMS-tjänst** (adress, lager, bildformat och genomskinlighet; *Läs lager* hämtar tjänstens
  lagerlista), eller **kartrutor** från en tjänst med OGC API – Tiles (se nedan). Bakgrundskartor hämtas från nätet och frågar efter samtycke första
  gången (ändamålet *Bakgrundskartor* under Hantera → Internetåtkomst). Adressmallen måste vara en http(s)-adress, och källtexten för
  en egen kartserver eller en WMS-tjänst visas i kartans hörn som ren text.
- **Lager**: lägg till fler datamängder eller de medföljande gränserna (län och kommuner i Sverige, Danmark, Norge och
  Finland), ett **WMS-lager** (bilder från en karttjänst som ritas under objekten med valbar genomskinlighet; det har
  ingen teckenförklaring och följer inte med i export till SVG, PNG och PDF) eller **kartrutor** från OGC API – Tiles,
  som ritas på samma sätt. Varje lager har namn, synlighet, ordning, färg, fyllning, linjebredd och punktstorlek, geometri- eller
  koordinatkolumner, färg efter kolumn (kategorier med appens palett eller klasser med en sekventiell skala, antal
  klasser), etikett (visas som ren text när pekaren vilar på objektet) och högsta antal objekt. En kartvy som kommer utifrån (en
  importerad diagramfil, ett paket, en dashboard) behåller bara färger som är färger och tal som är tal; annat ritas med appens färger.
- **Vy**: *Spara aktuell vy* låser kartans mitt och zoom; annars anpassas kartan till lagren. Teckenförklaring och
  höjd kan ändras.

**Kartrutor från OGC API – Tiles** (till exempel GeoServer, ldproxy eller pygeoapi): välj
*Kartrutor (OGC API – Tiles)* som bakgrundskarta eller under *Lägg till lager*. Ange tjänstens landningssida (en samlings
adress fungerar också) och tryck *Läs tjänsten*; appen läser landningssidan, `/collections` och tjänstens rutuppsättningar
efter samtycke till bakgrundskartor. Välj sedan samling (eller hela tjänsten, när den har egna kartrutor) och
rutuppsättning. Kartan ritas i Web Mercator, så den rutuppsättning som visas är WebMercatorQuad eller en annan med samma
rutnät (appen läser definitionen under `/tileMatrixSets`). Rutorna hämtas på de zoomnivåer tjänsten har och förstoras
därutöver. Bildrutor (PNG, JPEG, WebP) och vektorrutor (Mapbox Vector Tiles) visas; vektorrutor ritas i appens färger,
linjer och konturer i accentfärgen och ytor lätt fyllda. Rutuppsättningar i andra koordinatsystem, till exempel SWEREF 99
TM, listas men kan inte visas, och dialogen säger varför. En tjänst vars samlingar inte länkar sina rutuppsättningar läses
på standardens sökväg `/collections/{id}/tiles` när dess konformans säger att den har dem. En adress på servern för en
OpenCDE-källa som du är inloggad på, till exempel projektets geodata på en Dataregium (`…/geo/1.0/projects/<id>`), läses med
den inloggningen, och rutorna hämtas med den; kartan sparar bara vilken källa den loggar in genom, aldrig token.
Vektorrutor följer inte med i publicerad HTML. Tjänstens källtext fylls
i och visas i kartans hörn som ren text. En tjänst som kräver inloggning får den med *Inloggning* (se [Inloggning till karttjänster](#inloggning-till-karttjänster)). I en plan som visas i
sitt eget system kan bakgrunden bara komma från en WMS-tjänst.

**WMTS** (Web Map Tile Service, till exempel Lantmäteriets, Kartverkets och GeoServers kartrutor) läses i samma dialog: ange
tjänstens adress eller dess `WMTSCapabilities.xml`. Appen läser tjänstens beskrivning efter samtycke till bakgrundskartor och
listar lagren och deras rutuppsättningar. En rutuppsättning i Web Mercators rutnät (EPSG:3857, som GoogleMapsCompatible) ritas,
med lagrets egen adressmall (REST) eller med GetTile-anrop (KVP); andra rutnät, till exempel SWEREF 99 TM, listas med skälet.

**Stil ur SLD-fil.** Ett lager med en datamängd kan få sin stil ur en SLD-fil (Styled Layer Descriptor från GeoServer, QGIS
eller ArcGIS): tryck *Stil ur SLD-fil* under lagret och välj filen. Den första regelns fyllning, linje, genomskinlighet och
punktstorlek blir lagrets stil; regler som skiljer objekten åt på en kolumns värden blir färger per kategori (lika med) eller
per intervall (mellan, större än, mindre än), och en etikett blir lagrets etikett. Ikoner, streckade linjer, skalgränser och
andra filter läses inte, och loggen säger vad som lämnades. Filen läses på datorn; inget hämtas.

Kartan till höger har samma kontroller som kartan i Bearbeta: zoomknapparna med *Anpassa till alla lager* bredvid, norrpilen,
skalstocken och etiketten när pekaren vilar på ett objekt. Inspektören visar teckenförklaringen och det objekt du klickat på. Kartvyn exporteras till SVG, PNG och PDF, körs i
batch per grupp, blir PowerPoint och kan läggas in i dokumentmallar med `{{diagram "Namn"}}`. Exporten ritar lagren
utan bakgrundskarta. I dashboards, presentationer och publicerad HTML är kartan interaktiv; publicerad HTML får
OpenLayers inbäddat och objekten som GeoJSON, och bakgrundskartan hämtas då av läsarens webbläsare.

## Ortofoton

Ett ortofoto är en flygbild som är rättad så att den ligger som en karta. Fyra öppna ortofoton finns i valet av bakgrundskarta i
Bearbeta, i kartvyerna i Visualisera, på plankartan och under platsen för en ny byggnad (se [cad-bim.md](cad-bim.md)):

| Ortofoto | Utgivare och tjänst | Koordinatsystem | Licens och källangivelse | Nyckel |
|---|---|---|---|---|
| Danmark: GeoDanmark ortofoto forår | Klimadatastyrelsen, WMS på `wms.datafordeler.dk` | Web Mercator, ETRS89 / UTM 32N (25832) | CC BY 4.0, "GeoDanmark ortofoto forår © Klimadatastyrelsen" | Gratis API-nyckel från Datafordeleren: skapa en användare med e-post på portal.datafordeler.dk och sedan en API-nyckel (gäller två år) |
| Finland: Ortokuva | Maanmittauslaitos, WMTS på `avoin-karttakuva.maanmittauslaitos.fi` | Web Mercator | CC BY 4.0, "Ortokuva © Maanmittauslaitos" | Gratis API-nyckel från Maanmittauslaitos: skapa ett konto i Oma tili (omatili.maanmittauslaitos.fi) och sedan en ny API-nyckel |
| Island: Grunnkort – Loftmynd | Náttúrufræðistofnun, WMS på `gis.natt.is` | Web Mercator, ISN93 (3057) | CC BY 4.0, "Grunnkort – Loftmynd © Náttúrufræðistofnun" | Ingen |
| Sverige: Ortofoto (STAC) | Lantmäteriet, molnoptimerade GeoTIFF-filer i STAC-katalogen på `api.lantmateriet.se/stac-bild`, filerna på `dl1.lantmateriet.se` | Web Mercator (omräknad), SWEREF 99 TM (3006) | CC BY 4.0, "Ortofoto © Lantmäteriet (år)", bearbetad för kartan | Konsumentnyckel och konsumenthemlighet från ett kostnadsfritt konto i Geotorget (geotorget.lantmateriet.se) där Ortofoto Nedladdning är beställd; samma nyckel som för höjdmodellen |

- Källangivelsen och licensen står i kartans hörn så länge ortofotot visas.
- Bilderna hämtas först när du väljer ett ortofoto, efter samtycke för *Bakgrundskartor*; frågan namnger tjänstens värd.
- Behöver ortofotot en nyckel frågar appen efter den när du väljer det. Nyckeln gäller sessionen eller sparas krypterad med lösenfras som
  appens andra nycklar, skickas bara till sin egen tjänst i bildernas adresser och sparas aldrig i kartvyn. Publicerad HTML tar bara med
  ortofoton som inte behöver nyckel.
- På plankartan i planens eget koordinatsystem finns de ortofoton vars tjänst ger det systemet (Danmark i UTM 32N, Island i ISN93).
- Islands mosaik täcker ännu inte hela landet och byggs ut varje år. Finlands öppna tjänst ger bilderna till zoomnivå 16 och förstorar
  dem därefter.
- Norge saknar öppen ortofototjänst: Norge i bilder är öppen bara för medlemmarna i Norge digitalt. Sverige saknar en öppen tjänst med
  rutor (Lantmäteriets Ortofoto Visning har en licensavgift), men Lantmäteriets ortofoton är öppna data som filer, och dem läser appen
  för en vy i taget (nedan).

### Sverige: Lantmäteriets ortofoton

- Välj *Ortofoto – Lantmäteriet (STAC)*. Det finns i valet av bakgrundskarta i Bearbeta, i kartvyerna i Visualisera, på plankartan (i
  Web Mercator eller SWEREF 99 TM) och, när platsen ligger i Sverige, under platsen för en ny byggnad.
- Appen söker i Lantmäteriets bildkatalog (STAC, samlingarna `orto-<område>-<år>`) efter de nyaste färgbilderna över det som kartan
  visar och läser bara det utsnitt som behövs ur filerna. Filerna är rutor om 2,5 × 2,5 km i SWEREF 99 TM med 16 cm per bildpunkt sedan
  2019 (25 eller 50 cm tidigare); en större vy läses ur en grövre översiktsnivå i filen. Där den nyaste flygningen slutar fyller den
  näst nyaste i.
- Bilden gäller den vy som du hämtade den för, högst 1 km² (för platsen för en ny byggnad platsen och 250 m runt den). Längsta sidan är
  högst 2 048 bildpunkter och aldrig finare än filen. Flyttar du kartan hämtar knappen *Hämta ortofoto för vyn* bilden för den nya vyn;
  en karta som ritas om över samma vy använder bilden som redan är hämtad. En större vy ger ett meddelande om att zooma in.
- På en karta i Web Mercator räknas bilden om bildpunkt för bildpunkt från SWEREF 99 TM, så att den ligger rätt (mindre än en bildpunkt
  fel); på plankartan i SWEREF 99 TM ligger den som i filen.
- Filerna kräver nyckel: konsumentnyckel och konsumenthemlighet från ett kostnadsfritt konto i Geotorget där produkten Ortofoto
  Nedladdning är beställd (Lantmäteriet prövar beställningen, och villkoren ska godkännas). Det är samma nyckel som källan *Lantmäteriet
  geodata med nyckel (STAC)* och höjdmodellen använder; saknas den frågar appen efter den när du väljer ortofotot, med en länk till
  Geotorget. Med nyckeln hämtar appen en åtkomsttoken från `apimanager.lantmateriet.se`, och token skickas bara till
  `dl1.lantmateriet.se`. Sökningen i katalogen går utan nyckel.
- Godtar `dl1.lantmateriet.se` inte token (svaret 401) frågar appen en gång om din inloggning i Geotorget, som Lantmäteriet också
  godtar för nedladdningen: ditt användarnamn och lösenord, eller för en organisation systemkontot som har beställt Ortofoto
  Nedladdning. Du anger den i samma nyckelpanel under *Inloggning till filservern*. Den gäller sessionen eller sparas krypterad med
  nyckeln, och den skickas bara till `dl1.lantmateriet.se`, som Basic-inloggning. Avbryter du frågar appen inte igen under sessionen;
  meddelandet har då knappen *Ange inloggning*.
- Inget hämtas förrän du väljer ortofotot eller trycker på knappen. Då frågar appen en gång om samtycke för *API-hämtning* och namnger
  värdarna. En sparad kartvy hämtar inget när den öppnas; den visar knappen.
- Källangivelsen i kartans hörn följer Lantmäteriets villkor: "Ortofoto © Lantmäteriet (år), bearbetad för kartan (CC BY 4.0)". Bilden
  följer inte med i export (SVG, PNG, PDF), sparade kartvyer eller publicerad HTML.
- *Spara ortofotot* bredvid knappen sparar bilden som visas som en datamängd av slaget raster, med källangivelsen och licensen men
  utan nyckel. Inget hämtas igen, och rastret visas sedan utan nät, till exempel under platsen för en ny byggnad. Se
  [raster.md](raster.md#spara-ortofotot).
- Rutorna avkodas, läggs samman och räknas om i en egen tråd (en worker), så att sidan inte låser sig. Sidan hämtar bara de byte som
  tråden ber om, med samma nyckel och samtycke, och tar emot den färdiga bilden; nyckeln och inloggningen stannar på sidan. En vy på
  1 km² tar några sekunder.

### Sverige: Lantmäteriets topografiska karta

- Välj *Topografisk webbkarta – Lantmäteriet (fil)* eller den nedtonade i grått, *Topografisk webbkarta nedtonad – Lantmäteriet
  (fil)*. De finns på samma ställen som ortofotot, i Web Mercator och SWEREF 99 TM.
- Kartan är Lantmäteriets *Topografisk webbkarta Nedladdning, raster* (CC BY 4.0), som ersätter den öppna visningstjänsten när den
  läggs ned vid årsskiftet 2026/2027. Den finns i Lantmäteriets kartkatalog (STAC, samlingen `topowebb`) som en GeoPackage-fil per
  koordinatsystem och utseende, var och en på 140–175 GB. Appen hämtar aldrig hela filen: den läser bara de delar av filen som vyns
  rutor behöver (filens register och rutorna själva), i den zoomnivå som passar kartans bildpunkter. Delar som redan är lästa används
  igen under sessionen, så nästa vy i samma trakt går fortare. Skulle servern skicka hela filen i stället för den del som behövs
  avbryter appen och säger det.
- Knappen heter *Hämta kartan för vyn*, och den fungerar som ortofotots: inget hämtas förrän du väljer kartan eller trycker, och
  kartan gäller den vy som du hämtade den för. Vyn får vara hur stor som helst; en stor vy läses ur en grövre zoomnivå.
- Nyckeln är densamma som för ortofotot och höjdmodellen, men produkten *Topografisk webbkarta Nedladdning, raster* ska vara beställd
  i Geotorget. Token skickas bara till `dl1.lantmateriet.se`, och Geotorget-inloggningen fungerar på samma sätt som för ortofotot.
- Källangivelsen i kartans hörn är "Topografisk webbkarta © Lantmäteriet (år), bearbetad för kartan (CC BY 4.0)". Kartan kan inte
  sparas som raster; det gör bara ortofotot.

## Inloggning till karttjänster

En WMS-, WMTS- eller kartrutetjänst som kräver inloggning, till exempel Lantmäteriets cachetjänst för den som har avtal eller en
kommuns egen tjänst, får sin inloggning med knappen **Inloggning** bredvid tjänstens adress: vid WMS-tjänsten och den egna
kartservern i kartvyns inställningar och i plankartans dialog för WMS. Välj **Användarnamn och lösenord (Basic)** eller **Token
(Bearer)**, och sedan *Använd i den här sessionen* eller *Spara krypterat* med samma lösenfras som appens andra nycklar. *Glöm
inloggningen* tar bort den.

- Inloggningen hör till en värd, till exempel `maps.example.se`, och skickas bara dit: bara över https (http bara till den egna
  datorn), aldrig vidare när tjänsten hänvisar till en annan adress och aldrig i en adress. Den lagras aldrig i klartext och följer
  aldrig med när en karta, ett paket eller en arbetsyta delas.
- Kartbilderna från en sådan värd hämtas med inloggningen och visas ur webbläsarens minne, och tjänstens lagerlista (*Läs lager*,
  WMTS och OGC API – Tiles) läses på samma sätt. Samtycket till bakgrundskartor gäller som förut.
- Tjänsten måste tillåta inloggning från webbläsare (CORS som släpper igenom rubriken Authorization). Gör den inte det visar kartan
  inga bilder från den.
- Svarar tjänsten att inloggningen saknas eller inte godtas säger appen det en gång per karta, med knappen *Inloggning*.

## Geoverktyg i Analysera

När en datamängd med geometri är vald får Analysera fliken **Geo** (efter Regex). Alla resultat är tabeller med en
kolumn `geometry` som kan sparas som datamängd med *Skapa datamängd* och öppnas som karta.

| Verktyg | Vad det gör |
|---|---|
| Mått | Area (km²), längd (km), mittpunkt (longitud, latitud) och utbredning för varje objekt |
| Punkter i områden | Räknar punkter per område (och summerar en värdekolumn), eller ger varje punkt områdets attribut |
| Närmaste | För varje objekt det närmaste objektet i en annan datamängd med avståndet i km |
| Buffert | Zoner på valt avstånd i meter runt varje objekt |
| Överlagring | Snitt mellan två områdesdatamängder (ett objekt per överlappande par med båda attributuppsättningarna och den gemensamma arean) eller skillnad (det som blir kvar av det första lagret) |
| Sammanslagning | Slår ihop områden med samma värde i en kolumn (eller alla) till ett objekt med antal och area |
| Förenkling | Förenklar geometrier med vald tolerans i meter och visar antal punkter före och efter |
| Höjdmodell | Lantmäteriets markhöjdmodell över datamängdens område (med en tiondels marginal) som höjdkurvor i ett intervall du väljer, annars omkring tio kurvor, och med *Markhöjd som raster* som ett raster på kartan, färgat efter höjd och skuggat från nordväst |

Verktygen arbetar i webbläsaren utan nät, utom *Höjdmodell*: den hämtar höjderna från Lantmäteriet först när du trycker på *Kör*, med nyckeln från Geotorget och samma samtycke som *Höjd ur markhöjdmodellen*. Ett område läses i högst 400 × 400 rutor; rutstorleken växer med området. Verktygen arbetar i omgångar så att sidan svarar; mycket stora datamängder (tiotusentals
komplexa polygoner) tar tid. Mått och koordinatomräkning finns också som receptsteg i Bearbeta (gruppen Geodata).

## Kartlager: en GeoPackage-fil med alla lager

En GeoPackage-fil med flera lager kan importeras hel som en datamängd av slaget *kartlager*. Välj **Hela GeoPackagen som en
datamängd (lagren väljs i efterhand)** i Inhämta, i stället för en tabell. Det gäller alla GeoPackage-filer, inte bara
planer. En GeoPackage-fil i ÖP-modellen blir fortfarande en plan med valet *Hela översiktsplanen som plan*; avslaget finns
båda de andra valen.

Datamängden har ett objekt per rad: `lager` (tabellen i filen), `fil`, `objektid` (objektets id i lagret), `geometrityp`,
`geometri` (GeoJSON i WGS 84), `egenskaper` (alla objektets attribut som JSON) och `ordning`. Lagren är tabellerna med
`data_type` *features* i `gpkg_contents`, med namnet därifrån; värdelistor och andra attributtabeller är inga lager. Tomma
lager tas inte med, men räknas i datamängdens uppgifter i Hantera. Originalfilen sparas i datamängden. Vilka lager som
visas på kartan väljs i efterhand.

I Bearbeta ritas alla lager på
samma karta, var och ett med sin symbol, och under *Lager* i inspektören listas de per fil: visa och dölj dem ett och ett, alla
på en gång eller bara ett (*Visa bara detta*). Teckenförklaringen visar de lager som visas. Listan, symbolerna och
teckenförklaringen är desamma som i planvyn, se [Planer](planer.md#lagren). Klicka på ett objekt så markeras det och inspektören
visar dess egenskaper. Kartan har samma verktygsrader som [kartan i Bearbeta](#kartan-i-bearbeta). Vilka lager som visas sparas per
datamängd, och tabellen är en knapp bort.

Kartlagren kan öppnas i QGIS genom bryggan och tas tillbaka som en ny version, se [Öppna i QGIS](planer.md#öppna-i-qgis).

## QGIS-projekt

Släpp en projektfil (`.qgs` eller `.qgz`) i Inhämta, gärna tillsammans med datafilerna (GeoPackage, GeoJSON,
Shapefile som ZIP). Dataspatium läser lagerordningen, synligheten och symbolerna (en symbol, kategorier eller klasser
med deras färger, linjebredder och punktstorlekar) och matchar varje lager mot en datamängd med samma filnamn (och
lagernamn för GeoPackage); medföljande filer som saknas importeras först. Resultatet är en kartvy i Visualisera.
Rasterlager, etiketter, effekter och regelbaserade symboler utöver den första regeln tas inte med.

## Koordinatsystem

En GeoPackage-fil, en shapefil (med `.prj`) och en GeoJSON-fil med `crs` anger sitt koordinatsystem. Appen använder det
när kartan ritas, när rumslig sökning letar efter platser och när datamängden exporteras med geometri; koordinaterna i
tabellen behålls som de står i filen. Anger filen inget system tas projicerade koordinater som SWEREF 99 TM. Appen räknar
om dessa system:

| System | EPSG |
|---|---|
| SWEREF 99 TM och de tolv lokala zonerna (SWEREF 99 12 00 till 23 15) | 3006, 3007–3018 |
| RT 90 2,5 gon V, med Lantmäteriets direktprojektion | 3021 |
| ETRS89 och WGS 84 / UTM 32–35 (Danmark, Norge, Finland) | 25832–25835, 32632–32635 |
| ETRS-TM35FIN och de finska GK-zonerna | 3067, 3873–3885 |
| ISN93 / Lambert 1993 (Island) | 3057 |
| Web Mercator | 3857 |
| WGS 84 och ETRS89 i grader | 4326, 4258 |

Omräkningen stämmer med PROJ (som QGIS använder) inom en millimeter; RT 90 2,5 gon V inom två decimeter, eftersom
direktprojektionen är en förenkling. Anger en fil ett annat system, till exempel RT 90 i en annan zon eller ett äldre
lokalt kommunsystem, säger Inhämta till och kartan ritar inte platserna, i stället för att rita dem fel; räkna om filen
till SWEREF 99 först, till exempel i QGIS. Kartorna här ritas i Web Mercator med norr uppåt; en plan kan också visas i sitt
eget system (se [planer.md](planer.md#koordinatsystem-och-höjder)).

## Kontrollera kartlager

I läget Kontrollera prövas ett kartlager (slaget *Kartlager*) på sina geometrier: objekt utan geometri, trasiga geometrier (en öppen
ring eller för få punkter), ytor som korsar sig själva och koordinater utanför ±180° och ±90° (oftast fel koordinatsystem), samma
geometri två gånger i ett lager och lager utan koordinatsystem. Att den yttre ringen går medurs sägs som en upplysning: GeoJSON
vill ha den moturs, men de flesta program läser båda. Ett valt fynd visar sina objekt, och ett objekt öppnas i kartlagrens vy.

## Begränsningar

- Bakgrundskartor och publicerad HTML med bakgrundskarta kräver nät; appen själv gör inga anrop utan samtycke.
- Koordinatsystem: de som står under [Koordinatsystem](#koordinatsystem). Andra måste räknas om före import (till exempel i QGIS);
  appen säger till och ritar dem inte.
- Exporten ritar lagren, inte bakgrundskartan, WMS-lager eller kartrutor.
- Raster över en plankarta i planens eget koordinatsystem visas inte; de ritas bara i Web Mercator.
- Kartrutor från OGC API – Tiles visas bara i Web Mercator. Vektorrutor ritas i en färg utan tjänstens stil, går inte att
  klicka på och följer inte med i publicerad HTML.
- Buffertar och överlagringar räknas med Turf på WGS 84-koordinater. Areor, längder och avstånd i Geo räknas för objekt inom 3
  grader åt varje håll i den lokala SWEREF 99-zonen för platsen, som *Mät* i planerna; större objekt, till exempel länder, mäts
  på jordklotet med Turf, med ett fel på några promille.
