# Planer: digitala detaljplaner och översiktsplaner

Dataspatium öppnar digitala planer som planer: en detaljplan ritas som plankarta med Boverkets färger och
beteckningar, bestämmelserna listas och slås upp i Boverkets Planbestämmelsekatalog, och en översiktsplan visas
tema för tema. Planen är en datamängd av slaget *plan*: ett planobjekt per rad (planområdet och varje bestämmelse
eller innehållsobjekt) med geometri i WGS 84, planens uppgifter i metadata och originalfilen sparad i datamängden.
Tabellen är alltid en knapp bort.

## Format som läses

| Format | Känns igen på | Innehåll |
|---|---|---|
| Nationell specifikation Detaljplan (Lantmäteriet, version 4.1) | GeoJSON med `feature:mediatyp application/vnd.lm.detaljplan.v4+json` eller `feature:typ` (detaljplan, användningsbestämmelse, egenskapsbestämmelse, administrativ bestämmelse; även skrivna utan å, ä och ö) | Planområde, bestämmelser med katalogreferens, formulering, värden och motiv, geometrier som ytor, linjer, punkter och kroppar (med höjd i RH 2000), beslutsinformation (påbörjad, antagen, laga kraft, genomförandetid, diarienummer) och planbeskrivningens namn |
| Referensobjekt från Nationella geodataplattformen | STAC-objekt med `properties.detaljplan` och `properties.planbestammelse` (svaret från Lantmäteriets detaljplans-API) | Planens uppgifter, bestämmelsernas formulering, katalogreferens, kategori och värde |
| Nationell specifikation Översiktsplan (Lantmäteriet, version 2.0, testversion 5 av 2026-10-23) | GeoJSON med `feature:mediatyp application/vnd.lm.oversiktsplan.v2+json` eller `feature:typ` oversiktsplan, innehallOP, beslutOP | Planens uppgifter och beslut (fattat, laga kraft), innehållsobjekt med innehållstyp, tema efter ÖP-katalogens kategori, namn, precisering, planhändelse, sambandsnivå och kopplingar, även innehåll som bara beskrivs i text |
| Boverkets ÖP-modell (GeoPackage, databasmodell 0.4) | Tabeller `innehall_op_<tema>_<geometrityp>` och `oversiktsplan` | Alla innehållslager som en plan med tema per lager, planens beslut (`beslut_op`), underlag och dokument, kopplingar mellan innehåll och textdokumentets avsnitt (bokmärken), även till hela planen; med textdokumentet, se [Digital översiktsplan i flera filer](#digital-översiktsplan-i-flera-filer) |
| Detaljplan i GeoPackage | Tabellerna `detaljplan`, `bestammelse` och `anvandning_yta`, `egenskap_yta`, `egenskap_linje`, `egenskap_punkt` med den nationella specifikationens fältnamn | Planen som den sparas i planeringsverktyget: planområde, ytor, linjer och punkter med sina bestämmelser, beteckningar, färger, motiv och höjder, beslutsinformation och handlingar; ytor som ännu saknar bestämmelse visas som de är ritade |

Koordinater i SWEREF 99 TM och de lokala SWEREF 99-zonerna (EPSG:3006–3018, lästa ur `koordinatsystemPlan`) samt
Web Mercator räknas om till WGS 84. En GeoJSON-fil känns igen på innehållet, inte på filändelsen: släpp den i
Inhämta så visas planens uppgifter och knappen *Importera*. En GeoPackage-fil i ÖP-modellen får valet *Hela
översiktsplanen som plan*, och en detaljplan i GeoPackage valet *Hela planen som plan*; avslaget importeras
en tabell i taget som förut. Koordinatsystemet i en GeoPackage-fil läses ur filen, även när det bara står med namn
(till exempel *SWEREF99 15 00*).

När ett svar från ett API eller en geodatakälla är en enda plan som appen kan läsa är *Spara som detaljplan* eller *Spara
som översiktsplan* förvald, och *Spara som tabell* sparar svaret som en vanlig datamängd i stället; tipset på planknappen
säger vilket format svaret känns igen som. Som detaljplan sparas referensobjekt från Lantmäteriets geodataplattform (källan
*Lantmäteriet geodataplattformen: detaljplaner*, med en nyckel som alla kan få, se [Hela detaljplaner från en geodatakälla](#hela-detaljplaner-från-en-geodatakälla)), ett lokalplanslager från
Plandata.dk och ett deiliskipulag från Skipulagsstofnun; som översiktsplan Plandata.dk:s kommuneplanrammer och ett
aðalskipulag.

Ett svar med delar av flera planer, till exempel en kommuns lager *NGP_Detaljplan_yta* med alla detaljplanernas ytor, är
ingen plan utan en karta över planerna. Det sparas med *Spara som datamängd* och öppnas som karta, och en rad ovanför
knapparna säger hur många planer svaret har; en hel plan ur lagren hämtas i läget *Hela detaljplaner*, se nedan. Svenska översiktsplaner hämtas ännu inte från något API; de läses från filer
(GeoPackage enligt Boverkets ÖP-modell eller GeoJSON).

## Hela detaljplaner från en geodatakälla

En detaljplan i Lantmäteriets NGP-form ligger i flera lager: ett med planernas ytor (en rad per plan) och ett per slag av
bestämmelse. En geodatakälla med de lagren, och källan *Lantmäteriet geodataplattformen: detaljplaner*, har därför två lägen
överst i arbetsytan, **Lager** och **Hela detaljplaner**, så att du inte behöver välja lagren själv:

1. Välj **Hela detaljplaner** och skriv minst två tecken av planens namn eller beteckning i sökrutan, till exempel
   *Prästbordet* eller *22-HAV-1125*. Listan under rutan visar träffarna medan du skriver: beteckning, namn, status och
   datum (laga kraft, annars påbörjad). Sökningen skickas när du gjort en kort paus, och en ny tangent stoppar sökningen
   före den, så att tjänsten inte får en fråga per tangent. Retur söker direkt, utan text efter de första planerna; hos
   geodataplattformen kan du också välja en kommun bredvid rutan; kommunerna står med namn i bokstavsordning.
2. Välj en plan i listan (piltangenterna och Retur fungerar också). Planens uppgifter visas i **Egenskaper** till höger:
   beteckning, namn, status, datum och kommun. I ett smalt fönster öppnas Egenskaper som ett flak.
3. **Hämta hela planen** hämtar planområdet och alla bestämmelser och sparar dem som en detaljplan med Boverkets färger och
   beteckningar, och *Öppna i Bearbeta* visar plankartan. Förloppet visas lager för lager, och **Avbryt** stoppar
   hämtningen utan att något sparas.

**En kommuns WFS.** Läget finns när tjänsten har lagret `NGP_Detaljplan_yta` och ett eller flera `NGP_…bestammelse…`-lager
(användnings-, egenskaps- och administrativa bestämmelser), i vilken arbetsyta som helst (`RIGES:NGP_Detaljplan_yta`).
Planen hämtas ur planlagret och varje bestämmelselager med ett filter på planens identitet (`detaljplan.objektidentitet`):
med `CQL_FILTER` på GeoServer och annars med ett FES 2.0-filter. Tar tjänsten inte emot det ena prövas det andra, och tar
den inget av dem säger appen det. Ett lager som saknar fältet hoppas över och nämns i kortet. I sökningen matchar å, ä och ö
vilket tecken som helst, eftersom GeoServer annars kan missa planer med de bokstäverna. Den färdiga källan *Sundsvall med
grannkommuner: detaljplaner i NGP-form (WFS)* (Sundsvalls GeoServer, arbetsytan RIGES) har cirka 2 100 planer för Sundsvall,
Örnsköldsvik, Härnösand, Timrå, Ånge, Kramfors och Sollefteå och kräver ingen nyckel.

**Lantmäteriets geodataplattform.** Källan *Lantmäteriet geodataplattformen: detaljplaner* söker med `POST /search` bland
alla kommuners planer eller i den kommun du väljer, med svaret i WGS 84. Har planen sin fil enligt den nationella
specifikationen (Detaljplan 4.1) hämtas den och sparas som planens original; annars, eller om filen inte går att läsa,
hämtas planens referensobjekt sida för sida. Nyckeln skickas bara till Lantmäteriets egen server, aldrig till en fil på en
annan värd.

**Översiktsplaner från geodataplattformen.** Under *Geodatakälla* lägger *Översiktsplaner (geodataplattformen)* till
Lantmäteriets sökning för översiktsplaner (version 2, i WGS 84) som en egen källa med samma inloggning och nycklar som detaljplanerna.
Kommunernas samlingar blir lager, och ett lager hämtas som karta. Specifikationen för översiktsplaner är ännu ett test (Test 5), och
sökningen version 2 gick 2026-11-28 inte att prenumerera på i produktionens API-portal (bara GeodatakatalogSökning v1); finns den
i portalens lista, prenumerera på den också.
Verifieringsmiljön (api-ver.lantmateriet.se, egen portal och egna nycklar) kan ha testplaner när produktionen saknar dem.

**Nyckel till geodataplattformen.** Alla kan bli konsument utan kostnad: privatperson, företag, förening, kommun eller
myndighet. Skapa ett konto i Geotorget, ansök under *Nationella geodataplattformen* om att bli konsument och godkänn
villkoren (för en organisation tar kontot cirka två arbetsdagar). Logga sedan in i API-portalen (apimanager.lantmateriet.se)
med samma inloggning (en organisation med sitt systemkonto) och gör så här:

1. Välj *Applications* och *ADD NEW APPLICATION*, ge applikationen ett namn (till exempel *Dataspatium*), välj kvoten
   *Unlimited* och spara.
2. Välj *Subscriptions* och *SUBSCRIBE APIS*, och prenumerera på *GeodatakatalogSökning* (sökningen) och
   *GeodatakatalogNedladdning* (planens fil).
3. Välj *Application Keys* och *GENERATE KEYS*. Överst på sidan står *Consumer Key* och *Consumer Secret* (ögonikonen visar
   hemligheten).

Ange Consumer Key och Consumer Secret i källans nyckelfält; de lagras som andra nycklar, i sessionen eller krypterade med en
lösenfras. Appen hämtar en token från API-portalens tokenadress (`apimanager.lantmateriet.se/oauth2/token`) och söker med
den i GeodatakatalogSökning; planens fil hämtas genom GeodatakatalogNedladdning, som skickar vidare till filen. Lantmäteriet rekommenderar
OAuth 2.0; en privatperson kan också använda Basic med inloggningen till Geotorget, men källan använder OAuth 2.0. Data är
CC0. Se [Bli konsument som privatperson](https://www.lantmateriet.se/sv/nationella-geodataplattformen/konsument/bli-konsument-som-privatperson/) och [Bli konsument som organisation](https://www.lantmateriet.se/sv/nationella-geodataplattformen/konsument/bli-konsument-som-organisation/).

**En fil med flera planer.** Lantmäteriets referensobjekt för flera planer i en fil, till exempel en kommuns planytor, är
ingen plan utan en karta över planerna. Filen läses in som karta, och förhandsgranskningen säger hur många planer den har;
en fil med en plan läses in som detaljplan.

## Plankartan i Bearbeta

En plan öppnas som plankarta, ritad som en analog plankarta enligt Boverkets allmänna råd BFS 2020:6. Användningarna fylls med
Boverkets färger (bostäder gul, centrum brun, industri blågrå, gata ljusgrå, park ljusgrön, vatten blå och så vidare; nyanserna
kommer ur den fria QGIS-stilen *Detaljplaner (Bfs 2020:6)*, och översiktsplanernas användningar får samma nyanser där de motsvarar
varandra). Prickmark, korsmark och ringmark ritas som mönster. Gränslinjerna har de linjetyper BFS 2020:6 anger: planområdesgräns,
användningsgräns, egenskapsgräns och sekundär egenskapsgräns, och en egen linje där egenskapsgräns och sekundär egenskapsgräns
sammanfaller. En lägre gräns ritas inte där en högre ligger, så en användningsgräns döljer egenskapsgränsen under sig och
planområdesgränsen döljer båda. Linjer med symboler, som *Utfart får inte finnas* och *Stängsel ska finnas*, ritas med sina cirklar.

I mörkt tema vänds plankartan och teckenförklaringen: svart bläck blir vitt mot svart botten, och varje färg blir mörk i sin egen
nyans, så att ljusgrönt blir mörkgrönt och ljusgult mörkgult. Bakgrundskartan OpenStreetMap mörkas på samma sätt, medan ortofoton
och WMS-kartor visas som de är. Det gäller planvyn i Bearbeta. En sparad karta i Visualisera, exporterna som SVG, PNG och PDF,
publicerade sidor och QGIS-stilarna har alltid papperets ljusa färger.

Beteckningarna står som på en analog plankarta. Användningen står stort mitt i ytan, med egenskapernas beteckningar i rader under och
höjden i en romb. Index skrivs nedsänkta (e₁, GATA₁). En detaljplan är juridiskt bindande, så antingen visas alla beteckningar som
syns i kartan eller inga. Appen försöker först placera varje beteckning inuti sin yta. Går det inte flyttas den en bit utanför med en
hänvisningslinje till ytan, och lite överlappning tolereras så länge texten går att läsa. En beteckning utanför sin yta står i en
ruta, och hänvisningslinjen slutar i en punkt inne i ytan, som på en analog plankarta; så läses till exempel u₁ vid ett smalt
markreservat som att den pekar på reservatet och inte gäller ytan den står på. Rutan läggs där den inte täcker någon annan beteckning och linjen inte korsar någon, om det finns plats inom räckhåll; först annars tolereras lite överlappning. Det gäller också kartbladet som PDF och SVG. Får någon beteckning inte plats visas inga,
och kartan säger *Zooma in för att se planens beteckningar*. En bestämmelse som gäller hela planområdet har ingen beteckning på
kartan. En översiktsplans etiketter visas var för sig där de får plats. Beteckningarna behåller sin storlek på skärmen när du zoomar;
**A−** och **A+** i raden under kartan (tangenterna < och >) gör dem ett steg mindre eller större, och storleken gäller sedan i
alla plankartor i webbläsaren. Större beteckningar får plats först när du zoomar in mer. Beteckningarna visas även när kartan är
en bit utzoomad och de överlappar varandra något; blir det för trångt gör du dem mindre med **A−**. Är kartan alltför utzoomad
döljs de fortfarande.

Överst i mittfältet står flikarna *2D*, *3D* och *Tabell* för en detaljplan (se [Planen i 3D](#planen-i-3d)), och *Plan* och
*Tabell* för en översiktsplan. Bredvid dem står planens namn med slag och status, och knapparna:

- *Spara som kartvy*, för Visualisera, dashboards och Publicera;
- *Planbestämmelser*, som öppnar planens bestämmelser i egenskapspanelen;
- *Rita*, som öppnar planen i läget Rita (se [Redigera planen](#redigera-planen));
- *Exportera*, med *Exportera som detaljplan* eller *Exportera som leverans* och *Planbestämmelser som Markdown*;
- *Fråga AI*, för en översiktsplan.

Kartan fyller ytan under raden utan marginaler. Den har zoomknapparna med *Anpassa till alla lager* bredvid, en skala och en norrpil.
Vrid kartan med Alt, Skift och dra (eller två fingrar), så följer norrpilen med. Ett tryck på norrpilen vrider norr uppåt igen.

En detaljplan som sparats som kartvy ritas med planvyns egna lager, symboler och beteckningar också utanför Bearbeta. I
Visualisera visas den i samma karta som här, med kartvyns bakgrundskarta. Exporten, miniatyren, dokumenten och de publicerade
sidorna ritar planen som en bild med skalstock och norrpil, och med planbestämmelserna till höger om kartan när
teckenförklaringen är på och bilden är minst 640 bildpunkter bred. Bakgrundskartan följer inte med i bilden. Lägger du till en
annan datamängd i kartvyn ritas kartan som vanliga lager i stället.

Längst ned i mittfältet finns en smal rad med samma knappar i alla kartvyer:

- panorera åt vänster, höger, uppåt och nedåt;
- zooma in och ut, och anpassa till allt;
- vrida medurs och moturs;
- *Markera*, *Markera med rektangel*, *Markera flera* och *Avmarkera*;
- medan planen redigeras: verktygen för formerna ([Verktygen under kartan](#verktygen-under-kartan)).

Varje knapp har ett tips med sitt kortkommando. Kortkommandona gäller när kartan har fokus: piltangenterna panorerar, + och − zoomar,
F anpassar, R roterar (Skift+R åt andra hållet), V markerar, B markerar med rektangel, M slår på och av Markera flera och Esc avmarkerar.

Bakgrundskartan står underst i vänsterpanelen som ett eget kartlager. Där väljs kartans koordinatsystem (webbkarta eller planens
eget, med norr uppåt som på plankartan) och tjänsten. Bakgrundskartan visas först efter samtycke.

Andra datamängder kan visas över plankartan med ögat *Visa i kartan* i listan till vänster, som på de andra kartorna i Bearbeta (se
[Flera datamängder i kartan](kartor.md#flera-datamangder-i-kartan)): raster och ortofoton ligger under planen, och andra datamängders
objekt ovanpå den. Klicka på ett sådant objekt, så visar inspektören dess uppgifter under datamängdens namn, och planens val släpps;
klicka på planen igen, så väljs dess område.

Klicka på ett objekt, så visar egenskapspanelen dess uppgifter och vad Planbestämmelsekatalogen säger om bestämmelsen: kod, typ,
giltighet och katalogens formulering. Det som ligger överst där du klickar väljs: en beteckning (klicka på B i ett block så väljs
användningen, på e₁ så väljs den egenskapsbestämmelsen), en linje- eller punktbestämmelse som en utfart, en gränslinje eller annars
området. En gränslinje visas med sin typ och vad den avgränsar enligt BFS 2020:6. Det du klickade på markeras också under
*Planbestämmelser*: rubrikerna över det fälls ut och raden visas, så att du kan läsa bestämmelsen. Klicka en gång till för att släppa
valet.

Överst i egenskapspanelen står alltid listan *Utpekade och markerade*. När du klickar med *Markera* listas allt som ligger under
punkten: områden, linjer och punkter, till exempel två egenskapsområden i ett kvarter och en utfart, med det som ligger överst i
kartan först. Det som klicket valde är ikryssat. Kryssa i för att markera något också, och kryssa ur för att avmarkera det; kartan
följer med och listan står kvar. *Markera med rektangel* listar på samma sätt allt som rektangeln rör, och allt är ikryssat. Med
*Markera flera* eller Skift läggs det nya till i listan, och listan står alltid i kartans ordning. Planområdet listas när punkten eller rektangeln rör det men är aldrig
ikryssat från början; du markerar det med dess kryssruta. Ett nytt klick i kartan ger en ny lista, och Esc eller *Avmarkera
områdena* tömmer den.

Listan har en rubrik per nivå i kartan. I en detaljplan är det *Linjer och punkter*, *Egenskapsområden*, *Användningar* och
*Planområde*, i den ordningen uppifrån, så att en användnings färg aldrig täcker egenskapsområdenas mönster. I en översiktsplan är
det teckenförklaringens grupper, i den ordning de ritas, och i varje grupp ligger punkterna över linjerna och linjerna över
områdena.

När du redigerar planen har varje rad i listan två pilar. *Lägg överst* lägger objektet över det som står ovanför i listan, och
*Lägg underst* under det som står nedanför, så att du bestämmer vad som ligger överst där två objekt ligger på varandra. Bytet blir
ett steg i planens historik och kan ångras. Pilarna flyttar bara inom en rubrik och aldrig så att ordningen ovan bryts. Ordningen
sparas i planens kolumn `ordning`.

Kartan ritar alltid nivåerna efter reglerna, vilken ordning planens fil än har. Men ett annat program, till exempel QGIS, ritar
filens ordning, och en plan som kommer utifrån kan ha en användning efter ett egenskapsområde i filen. Ligger några av de listade
så, säger listan det. När du redigerar planen lägger *Rätta ordningen* dem i kartans ordning i filen, nivå för nivå och i samma
ordning som förut inom varje nivå, som ett steg som kan ångras. Vill du rätta hela planen: dra en rektangel med *Markera med
rektangel* runt hela planen och tryck på *Rätta ordningen*.

Ett objekt kan också ligga under fel rubrik för att det har fel slag, till exempel en egenskapsbestämmelse som lagts in som
användning, eller ett område i en översiktsplan med fel tema. Nivån följer alltid av slaget, så att flytta objektet till en annan
rubrik är detsamma som att byta dess slag, och det går åt båda hållen:

- **Från listan.** När du redigerar flyttar en pil förbi en rubrik objektet till den rubriken och byter dess slag. I en detaljplan
  blir en användning en egenskapsbestämmelse eller tvärtom, och du väljer den nya bestämmelsen i katalogen; objektet behåller sin
  form och sitt id. I en översiktsplan flyttar området till gruppen ovanför eller nedanför, temat byts och innehållstypen väljs ur
  gruppens katalog. Där slaget inte kan bytas, till exempel planområdet, linjer och punkter i en detaljplan eller planens gräns, är
  pilen av, och dess tips säger varför.
- **Från inspektören.** I en detaljplan gör *Gör till egenskapsbestämmelse* eller *Gör till användningsbestämmelse* samma byte. I
  en översiktsplan väljer du gruppen under *Grupp*. Objektet flyttar då till sin nya rubrik i listan och sin nya nivå i kartan.

Bytet är ett steg i planens historik och kan ångras. När en användning blir en egenskapsbestämmelse tas länkarna till den bort från
de egenskapsbestämmelser som gällde den.

Egenskapspanelens avsnitt (*Valt objekt*, *Om planen*, *Lager* och *Planbestämmelser*) fälls
ut och in, och appen kommer ihåg hur de var fällda. Under *Lager* slås lagren av och på per typ, och *Beteckningar* slår av och på
beteckningarna.

Katalogen skriver vissa beteckningar som mallar. En äldre plans våningsantal är `[romerska siffror:text]`, och appen visar då
antalet med romerska siffror, till exempel II. En variabel som leveransen inte ger ett värde visas inte i beteckningen. I
formuleringen står den kvar som leveransen lämnade den, till exempel *Bestämmelsen har inte tolkats [orsak:text]*, eftersom det
är planens uppgift som saknas.

*Planbestämmelser* listar en detaljplans bestämmelser som på en analog plankarta, med samma symboler som kartan ritar:

- standardmeningarna;
- *Gränsbeteckningar*, med de gränser som finns i planen;
- *Användning av mark och vatten*, under rubrikerna *Allmän plats*, *Kvartersmark* och *Vattenområden*, som färgade rutor med
  beteckningen;
- *Egenskapsbestämmelser för allmän plats*, *för kvartersmark* och *för vattenområde*, under sina kategorier i kursiv, med
  beteckningar, mönster och symboler för höjd och utfart;
- *Administrativa bestämmelser* och *Genomförandetid* sist. Genomförandetiden står som i Boverkets katalog, till exempel
  "Genomförandetiden är 5 år från den dag planen vinner laga kraft." Den nationella specifikationen anger den i månader (60 är 5 år;
  lagen tillåter 5–15 år), och den börjar den dag planen vann laga kraft om planen inte anger en egen dag. Under *Om planen* står
  den med sin första och sista dag och om den har gått ut. Ett värde som bara upprepar formuleringen skrivs inte en gång till.

Varje rubrik och varje kategori fälls ut och in för sig. Klicka på en bestämmelse, så markeras dess områden på kartan.

En översiktsplan ritas med översiktsplanens egna symboler: mark- och vattenanvändningen fylld per användning, ny eller ändrad
användning skrafferad, riksintressen och övriga teman som skrafferade eller streckade ytor ovanpå, och planens gräns överst (se
[Teckenförklaringen och kartans symboler](#teckenförklaringen-och-kartans-symboler)).

Linjer (utfartsförbud, stängsel, utvecklingsinriktningar) och punkter (till exempel markens höjd) ritas som de är. En
bestämmelse som är begränsad i höjd ritas med sitt fotavtryck, och inspektören visar höjden i planens höjdsystem (RH 2000 i planer till NGP): underkant,
överkant eller båda. Inspektören visar också planens identitet (objektidentiteten, utan klamrar), en översiktsplans
planhändelse med datum, planens beslut (antagen, laga kraft, överklagad, genomförandetid,
diarienummer, beslutstyp), planbeskrivningens namn och handlingarna, och för det valda objektet övriga uppgifter som
giltighetstid, sekundär egenskapsgräns, vilka användningsbestämmelser en egenskap reglerar, sambandsnivå, vad
innehållet berör och var i planhandlingen det beskrivs. Innehåll som bara beskrivs i text, utan läge i kartan, listas
under *objekt utan läge i kartan* och kan väljas där.

### Plankartan som kartblad (PDF och SVG)

*Exportera > Plankarta (PDF)* och *Plankarta (SVG)* ger detaljplanen som en plankarta på papper, i skala och med samma symboler som
planvyn: användningarnas färger, gränslinjerna, prickmark, korsmark och ringmark, utfart och stängsel och beteckningarna med
nedsänkta index och höjder i romb, ritade av samma funktioner som kartan i Bearbeta. Kartbladet är alltid svart på vitt, också i
mörkt tema, och inget på det är genomskinligt. Formen följer svenska plankartor (Boverkets allmänna råd BFS 2020:6, Lantmäteriets
HMK och kommunernas plankartor):

- **Bladet** är det minsta av A3, A2 och A1 (liggande) där planen med omgivning ryms i 1:1000 eller större, som kommunerna gör:
  hellre ett större blad än en mindre skala. En större plan hamnar på A1. Ryms inte planbestämmelserna på bladet blir det ett
  större blad, och först på A1 fortsätter listan på ett blad till. Skalan är den största av 1:500, 1:1000, 1:1500 och
  1:2000 (för större planer 1:4000, 1:5000 och 1:10 000) där planområdet med 30 % omgivning ryms, så att planen syns i sitt
  sammanhang som på kommunernas plankartor (1:400 bara när den väljs). Skalan anges per format
  (*Skala 1:1 000 (A1), 1:2 000 (A3)*; på A2 bara den egna) med en skalstock i meter och en norrpil. Marginalerna är 20 mm till
  vänster och 10 mm runt om på A3, 30 och 15 mm på A2, 40 och 20 mm på A1. Bladet, skalan, handlingens status och dagen den
  upprättades kan väljas i Exportera, med en förhandsvisning av bladet.
- **Beteckningarna** är större på ett större blad, som på kommunernas plankartor: bladets storlek gäller i 1:1000 och större skala,
  och i mindre skala krymper de i samma mån som ytorna, ned till sin grundstorlek. Storleken på kartan i Bearbeta (A+) påverkar
  inte bladet.
- **Fler alternativ** i Exportera: *Beteckningarnas storlek* (efter bladet och skalan, mindre eller större), *Utsnitt* (hela planen
  med omgivning eller kartvyn i Bearbeta, det som syntes senast i plankartan under sessionen), *Grundkarta* (datamängderna över
  planen eller ingen), *Bakgrundskarta* (ingen eller den som visas i Bearbeta, nedtonad som bakgrundsbilden och märkt som
  bakgrund, inte grundkarta; den hämtas med samtycke till bakgrundskartor och ritas inte om tjänsten inte tillåter det),
  *Bladets riktning* (liggande eller stående) och *Koordinatkryss och koordinatvärden* (på eller av).
- **Kartan** har en ram med koordinatvärden (*N* och *E*) längs kanterna och kryss inuti, i planens koordinatsystem. I nedre
  vänstra hörnet står vad som är grundkarta med källa och datum, koordinatsystemet och höjdsystemet, och *Grundkartans
  beteckningar*.
- **Grundkartan** är de datamängder som visas över planen i Bearbeta (*Visa i kartan* i listan), till exempel fastigheter och
  byggnader från Lantmäteriet eller kommunen. De ritas nedtonade i grått under planens gränser och beteckningar, som HMK anger:
  byggnader och fastighetsindelning mörkgrå, annat ljusare, och fastighetsbeteckningar där datamängden har dem. Vilket slag ett lager
  är framgår av dess namn (byggnad, fastighet). Planer och rasterkartor blir inte grundkarta. Visas inget över planen säger rutan
  att kartan saknar grundkarta.
- **Bakgrundsbilden** är de rasterkartor som visas över planen, till exempel ett ortofoto eller en skannad karta. Den läggs under
  allt annat, i grått och så ljus att planen läses ovanpå, och rutan i nedre vänstra hörnet kallar den *Bakgrundsbild (inte
  grundkarta)* med datamängd, kreditering, licens och datum, eftersom en bild inte är en grundkarta. Bara de bilder som datamängderna
  själva har används; en bakgrundskarta från en tjänst ritas bara när den väljs under *Fler alternativ*.
- **PLANBESTÄMMELSER** står till höger, med samma innehåll och ordning som avsnittet *Planbestämmelser* i inspektören:
  inledningen, gränslinjerna, användningen av allmän plats, kvartersmark och vatten med färgrutor, egenskapsbestämmelserna under
  sina kategorier i bokstavsordning, de administrativa bestämmelserna och genomförandetiden. En egenskapsbestämmelse vars
  beteckning saknar index (till exempel *e* i stället för *e₁*, som i en del kommuners geodata) får ett i plankartan och i listan,
  numrerat per bokstav; datamängden ändras inte. På samma sätt skiljs en användning vars beteckning står för flera
  formuleringar åt (*GATA₁* Huvudgata, *GATA₂* Lokalgata), medan den som bara är användningens namn behåller sin (*C* Centrum
  bredvid *C₁*). Flera användningar på samma yta skrivs i bokstavsordning (*CH*), och egenskapsbeteckningarna i en användnings
  ruta i bokstavs- och nummerordning, högst fem på en rad. Ett plannamn som redan börjar med "Detaljplan för" får det inte två
  gånger, och en plan som vunnit laga kraft får ingen statusrubrik, bara sitt datum i tabellen.
- **Titelrutan** nere till höger har status (till exempel *Granskningshandling*), *Detaljplan för* och planens namn, kommun,
  diarienummer, dagen den skrevs ut, en tabell med instans och beslutsdatum för samråd, granskning, godkännande, antagande och
  laga kraft (de datum planen har, tomma rader för resten), vad som hör till planen, lagrummen och plats för arkivnummer.
- **Fler blad.** Ryms inte listan på A1 eller det valda bladet fortsätter den på *PLANKARTA 2(2)* (och fler blad om det behövs) med titelrutan igen, och
  blad 1 säger det.

Texten sätts i plankartans eget typsnitt, Liberation Sans, som har samma bredder som Arial och Helvetica. Planvyn använder samma
typsnitt, så beteckningarna tar lika stor plats på skärmen och på papperet. PDF:en har typsnittet inbäddat och är i rätt skala när
den skrivs ut i 100 %. SVG-filen är i millimeter och namnger typsnittet med Arial och Helvetica efter, för program där det saknas.
En översiktsplan exporteras som förut, som en karta med teckenförklaring.

### Planen i 3D

En detaljplan kan också visas i 3D. Flikarna *2D* och *3D* överst i mittfältet byter mellan plankartan och 3D-vyn i samma
yta, och *Tabell* visar planens objekt som tabell. Väljer du *3D* medan tabellen visas öppnas planen direkt i 3D. Varje användnings- och egenskapsområde står som en genomskinlig volym från marken upp till sin högsta tillåtna höjd, i
färgen för den användning det ligger i. Höjden läses ur bestämmelsen: *Högsta nockhöjd*, *totalhöjd* eller *byggnadshöjd* i
meter. Ett område utan höjd ligger platt på marken: en användning i Boverkets färg och ett egenskapsområde som en tunn hinna, så
att det går att klicka på. Planområdet och administrativa bestämmelser ritas inte i 3D.

Valet är detsamma som i kartan. Ett område som är valt i kartan är valt i 3D och tvärtom, och egenskapspanelen visar det. Klicka på
en volym eller en yta för att välja den, och Skift-klicka för att lägga till eller ta bort. Vyn börjar med samma del av planen som
kartan visade, och kartan visar den del du tittade på i 3D när du byter tillbaka. Raden under vyn har samma knappar som i kartan:
panorera, zooma, anpassa till hela planen, rotera kring den lodräta axeln, *Markera*, *Markera med rektangel*, *Markera flera*
och *Avmarkera*. Dra med musen för att vrida och luta vyn, och scrolla för att zooma. Efter *Markera med rektangel* (B) ritar
nästa drag en rektangel i stället för att vrida vyn, och alla områden som visas och som rektangeln rör väljs, med Skift läggs de
till. Lagren som är avslagna under *Lager* visas inte heller i 3D.

Färgerna är desamma som i plankartan. I mörkt läge får användningarna samma mörkare färger som i kartan, en gatukarta
(OpenStreetMap) blir mörk på samma sätt och en bakgrundskarta som visas nedtonad är nedtonad också i 3D.

Är en bakgrundskarta vald och godkänd läggs den på marken som en bild. Det är samma tjänst och samma adresser som plankartan
använder, och inga nya anrop görs utan ditt samtycke. Sveriges ortofoto läses för planens utbredning. En tjänst som inte tillåter
att bilden läses (CORS) ger en mark utan karta, och vyn säger det.

Andra datamängder som visas över plankartan (*Visa i kartan*) ligger på marken i 3D, ovanpå bakgrundskartan, med samma
symboler och färger som i kartan, och de lager som är avslagna visas inte. Slår du på eller av en datamängd medan 3D visas ritas
vyn om med samma del av planen. Rasterbilder visas bara i kartan.

Begränsningar i det här steget:

- Marken är plan (höjden 0). En höjd över nollplanet, till exempel *+45,0*, kräver markens egen höjd. Sådana områden visas platta,
  och vyn säger hur många de är. En höjdmodell för marken kommer i ett senare steg.
- Andra datamängder ligger platt på marken; rasterbilder visas bara i kartan.
- 3D finns inte medan planen redigeras, och inte för översiktsplaner, som saknar höjder.
- En byggnad prövas mot planen i Kontrollera, se nedan.

### Pröva en byggnad mot planen

I Kontrollera har en IFC-modell kortet **Pröva mot detaljplanen**. Överst visar kortet platsens prövningsgrund (se nedan). Välj en
detaljplan i arbetsytan och tryck på *Pröva*:

- **Placeringen** läses ur modellens georeferens: IfcMapConversion (östlig och nordlig koordinat, riktning, skala och höjd i ett
  SWEREF 99-system) eller annars IfcSite (latitud, longitud och höjd, med modellens norr). En modell utan georeferens kan inte prövas,
  och kortet säger det.
- **Byggnadsarean** räknas enligt SS 21054:2020 avsnitt 6 så långt modellen medger. Byggnadsdelarna ritas uppifrån på ett rutnät (rum,
  öppningar, tomten och terrängen räknas inte), så att en gård eller det inre hörnet i en vinkelbyggnad inte räknas med.
  - Utkragande delar, som balkonger och burspråk, och takutsprång räknas i sin helhet när deras lägsta punkt är under 3 m över
    marken och de når mer än 0,5 m ut från fasaden, eller när lägsta punkten är högst 5 m över marken och de når mer än 1,5 m ut.
    Högre än 5 m räknas de inte. Ett tak som står för sig (carport, skärmtak på stolpar) räknas som ett takutsprång. Taket läses ur
    filen: IfcRoof med sina delar, IfcSlab med ROOF och IfcCovering med ROOFING.
  - Yttertrappor och ramper med sina räcken (IfcStair, IfcRamp och IfcRailing där inget annat står) räknas inte, och inte heller
    delar vars högsta punkt är lägre än 0,6 m över marken och som inget tak täcker, som en låg trall eller ett ljusschakt.
  - Altaner och terrasser på stolpar och skärmtak över entréer räknas inte enligt standarden, men de går inte att skilja ut i
    modellen och räknas därför som andra delar. Bedöm dem själv.
  - Delar helt under mark räknas inte, och för prickmark bara när bestämmelsen säger att den gäller under mark.
  - Marken är terrängen under byggnadens mitt när du har läst in den i planens 3D-vy, annars byggnadens lägsta punkt.

  Kortet visar hur mycket som inte räknas: takutsprång, utkragande delar, delar under mark, låga delar och yttertrappor.
- **Höjden** är byggnadsdelarnas högsta punkt. Med modellens höjd (IfcMapConversion eller IfcSite) blir den också en höjd över havet
  (RH 2000, som planens höjder).
- **Per våning och byggnadsdel:** kortet visar byggnadsarean som varje våning (IfcBuildingStorey) och varje slag av byggnadsdel
  (IFC-klassen, till exempel IfcWall eller IfcSlab) täcker, och varje vånings överkant. Ytorna överlappar, eftersom våningarna står
  på varandra. En prövning som inte går igenom säger vilka våningar och byggnadsdelar som ligger i området, med sina m², och en höjd
  som inte går igenom säger vilka våningar som når över gränsen.

Prövningarna, var och en *Går igenom*, *Går inte igenom* eller *Okänt*, med bestämmelsens text, siffrorna och *Visa i detaljplanen*:

- **Användning:** byggnaden ska stå på kvartersmark, inte på allmän plats eller vattenområde och inte utanför planens användningar.
- **Prickmark:** marken får inte förses med byggnad. Det som avgör är byggnadsarean, så en balkong mer än 3 m över marken bryter
  inte mot bestämmelsen (Mark- och miljööverdomstolen, P 6928-17).
- **Höjd:** byggnadens höjd över marken mot områdets nockhöjd, totalhöjd eller byggnadshöjd, som högsta, lägsta eller exakt höjd.
  Har du läst in terrängen i planens 3D-vy räknas höjden från *markens medelnivå invid byggnaden*: medlet av marken längs
  byggnadens kontur, där varje punkt vägs med den längd den står för, med hörnens medel bredvid som jämförelse (PBF 1 kap. 3 §).
  Annars räknas den från byggnadens lägsta punkt, och kortet säger att det är ett antagande. Appen hämtar aldrig terrängen för
  prövningen. Står byggnaden närmare än sex meter från allmän plats räknas byggnadshöjden i stället från den allmänna platsens
  medelnivå mitt för byggnaden (sexmetersregeln); för nockhöjd och totalhöjd gäller det bara i planer som är äldre än BFS 2020:5,
  vilket kortet läser ur planens startdatum och säger är en tolkning. Höjderna mäts olika:
  - *nockhöjd* till takets högsta del (IfcRoof, IfcSlab av slaget ROOF och IfcCovering av slaget ROOFING), så att en skorsten
    inte räknas; har modellen inget tak står byggnadens högsta punkt för nocken, och kortet säger det;
  - *totalhöjd* till byggnadens högsta punkt;
  - *byggnadshöjd* (PBF 1 kap. 3 §) där fasadplanet skär ett plan som lutar 45° inåt och tangerar taket. Kortet räknar den mot
    var och en av byggnadens fyra fasader: fasadplanet ligger där det mesta av väggen står, så att små utsprång och indrag inte
    flyttar det, och taksprång, balkonger och skorstenar räknas inte. Det föreslår en långsida mot allmän plats, annars den högsta
    långsidan, och visar höjden mot varje fasad. Vilken fasad som är beräkningsgrundande avgör en människa efter vilken som har
    störst allmän påverkan.

    Höjer en takkupa eller en frontespis höjden mot den fasaden, står höjden både utan dem och med var och en, med delens bredd,
    dess andel av fasadens längd, hur långt in från fasaden den står, om den når nocken, takets lutning och ungefär hur stor del av
    fronten som är glas. En takkupa är ett IfcRoof i ett annat IfcRoof, så som IFC 4.3 och appens takkupor lägger den; en frontespis
    känns igen på sitt namn. Om delen får byggnaden att uppfattas som högre avgör en människa, och kortet visar exempel ur praxis som
    jämförelse.

    Är byggnaden sammansatt, i vinkel eller av flera kroppar, delas den också i kroppar: de största rektanglarna av byggnadens kropp.
    Varje kropp får sina egna fasader, där sidan mot en annan kropp inte räknas, sin föreslagna fasad och sin höjd från markens
    medelnivå längs sina egna fasader. Byggnaden räknas ändå odelad, eftersom uppdelning kräver särskilda skäl.
  Är höjden över gränsen med mindre än skillnaden mellan medelnivån och hörnens nivå blir den *Okänt*, med osäkerheten utskriven.
  Under varje höjd står antagandena: regelverket efter planens startdatum, att marken är den befintliga och inte den färdiga,
  om byggnaden är sammansatt och räknas odelad, vilka takdelar som räknas och att planens egna mätregler går före.

  Har modellen en egen terräng (IfcGeographicElement), till exempel markplaneringen för bygglovet, räknas höjden från den: den
  färdiga marken där den finns och planens terrängmodell runt omkring. Det gäller också utan plan.
- **Antal våningar:** *Högsta*, *Lägsta* eller exakt *Antal våningar*, också en romersk siffra i äldre planer (*II*, och *IIv* när
  vinden får inredas utöver antalet). Våningarna räknas enligt PBF 1 kap. 4 § från deras golv, IfcBuildingStorey:s höjd:
  - en våning som till största delen ligger under markens medelnivå är en källare, och den räknas bara när golvet ovanför ligger
    mer än 1,5 m över marken;
  - under ett lutande tak är en våning vars golv ligger mindre än 1,5 m under fasadens skärningslinje en vind, och den räknas bara
    när skärningslinjen ligger mer än 0,7 m över golvet och den kan inredas till bostadsrum eller arbetslokal;
  - en våning lägre än 1,9 m, som ett tak eller en grund som modellerats som våning, räknas inte.

  Om vinden kan inredas och om källaren ändå är en våning efter konstruktion och användning avgör en människa, och då blir fyndet
  *Okänt* med båda talen. Är byggnaden delad i kroppar räknas varje kropp för sig, och ingen kropp får ha fler våningar än planen
  medger. Utan terräng kan en källare inte skiljas ut. Fler våningar än planen medger kan inte vara en liten avvikelse.
  Våningarna står också i resultatet utan en sådan bestämmelse.
- **Höjd över nollplanet:** samma höjder mot en höjd som *+20,0*; *Okänt* när modellen inte anger sin höjd över havet.
- **Takvinkel:** takets brantaste del mot *Största takvinkel* och dess flackaste mot *Minsta takvinkel*, i grader. Takets ytor
  räknas med minst en kvarts kvadratmeter per halv grad, och ytor brantare än 80° räknas som kanter. *Okänt* när modellen inget tak har.
- **Största byggnadsarea:** den del av byggnadsarean som ligger i området mot värdet i m². En andel i procent räknas på bestämmelsens
  område, eftersom fastigheten inte finns i planen.
- **Bruttoarea:** våningarnas ytor sedda uppifrån, var och en med sin egen yta (också under mark och utanför byggnadsarean, inte
  takutsprång), i den del som ligger i området, mot *Största* eller *Minsta bruttoarea* i m² eller i procent av bestämmelsens område.
  Står det *ovan mark* räknas bara våningarna vars översta del ligger över marken. Det är en uppskattning: SS 21054 mäter till
  omslutande väggars utsida på varje våningsplan, och mellanbjälklag och vindar som inte är våningar skiljs inte ut. Talet är en övre
  gräns för BTA: standarden räknar bara den mätvärda delen av ett våningsplan (avsnitt 5 och 8, i regel minst 1,90 m fri höjd), och
  den delen under snedtak och i låga utrymmen bedöms av en människa. *Okänt* när modellens delar inte anger någon våning.
- **Avstånd till fastighetsgräns:** byggnadsareans yttre kontur mot närmaste fastighetsgräns, när en bestämmelse säger *minst …
  meter från fastighetsgräns* eller *inte närmare fastighetsgräns än …*. Gränserna läses ur kartlagren i arbetsytan som du hämtat i
  Inhämta, till exempel Lantmäteriets fastighetsindelning eller en inmätt gräns ur en nybyggnadskarta; kortet läser dem bara när
  planen har en sådan bestämmelse. Anger källan sin lägesosäkerhet blir ett avstånd inom den *Okänt*. Anger den det inte står det i
  fyndet, eftersom registerkartans linje inte är den lagligen utmärkta gränsen (SOU 2025:80). *Okänt* när arbetsytan inte har några
  fastighetsgränser vid modellen.
- **Avstånd till grannens gräns (BS 39 §):** i en plan som vann laga kraft före 1987-07-01 och inte anger något avstånd till gräns
  kan byggnadsstadgans 39 § gälla. Avståndet till grannens gräns ska då vara minst det största av 4,5 m och halva planens högsta
  höjd. Det är planens tillåtna höjd som gäller, inte den uppmätta, och gränser mot allmän plats räknas inte. Avståndet till andra
  byggnader på tomten prövas inte.
- **Lovbefriad komplementbyggnad:** slå på *Pröva också som lovbefriad komplementbyggnad* före prövningen. Kortet prövar då
  byggnadsarean och taknockshöjden mot PBL 9 kap. 4 § inom detaljplan (högst 30 m² och 4,0 m) och 5 § utanför (högst 50 m² och 4,5 m),
  också utan plan. Taknockshöjden mäts till takets högsta punkt från markens medelnivå, med sexmetersregeln och utan tolerans. Det
  modellen inte visar står som okänt: att byggnaden är mindre än huvudbyggnaden, att den står inom tomten och den sammanlagda arean
  på tomten. Bygglov kan ändå krävas enligt 9 kap. 8 §.

En andel under en procent av byggnadsarean räknas som att byggnaden bara nuddar gränsen. Plankartan visar konturen av varje byggnad som prövats mot planen, med den senaste prövningen för varje modell, så att flera
hus i samma plan syns tillsammans. *Visa i 3D* öppnar planen i
3D med byggnaden, grå när allt går igenom och röd när någon prövning inte gör det. Först visas det konvexa höljet av byggnadsarean upphöjt
till byggnadens höjd, och när modellens byggdelar är lästa visas byggnaden med sin egen form, stående på marken. En modell med fler
än 300 000 trianglar visas bara som höljet. *Underlag för grannehörande* i 3D-vyn sparar en sida med byggnaden i planen sedd
från söder, väster, norr och öster, planen, modellen, höjden, byggnadsarean och prövningens utfall. Sidan är en HTML-fil som
bär sina bilder, har inget skript och kan skickas och öppnas i en webbläsare. Den är underlag för hörandet, inget beslut.

**Volymmodell som IFC.** I planens 3D-vy gör *Volymmodell som IFC* en egen modell av byggrätten: varje område vars bestämmelse
ger en högsta höjd över marken blir en zon (IfcSpatialZone av typen RESERVATION), upphöjd från marken till höjden och med
bestämmelsens beteckning och text. Modellen är IFC 4.3 i meter, georefererad i SWEREF 99 TM, och blir en egen datamängd som
kan visas, prövas och exporteras som andra modeller. Planen säger inte var marken ligger, så marken är modellens höjd 0, och
en höjd över nollplanet tas inte med. Planen förblir planen: volymmodellen läggs aldrig in i en byggnads modell.

**Förslag till bestämmelser.** Efter prövningen visar kortet, som en volymstudie, de bestämmelser ur Boverkets
planbestämmelsekatalog som en ny detaljplan kan ge för byggnaden: högsta nockhöjd (när modellen har tak), högsta totalhöjd,
största byggnadsarea och största takvinkel (när taket har en lutning). Talen mäts som prövningen mäter dem och avrundas uppåt:
höjderna till halva meter, byggnadsarean till 5 m² och takvinkeln till hela grader. *Skapa planförslag* gör en ny detaljplan med
plangränsen tio meter runt byggnaden och bestämmelserna som egenskapsområde över byggnadsarean. Användningen ritar du själv i
planvyn. Förslaget är ett utkast att pröva och ändra, inget besked.

**Platsens förutsättningar.** Under prövningarna visar kortet vad kartlagren i arbetsytan säger om platsen: strandskydd,
fornlämningar och kulturhistoriska lämningar, skyddad natur (naturreservat, Natura 2000, nationalparker, biotopskydd),
riksintressen, översvämning, ras och skred och mark och geologi (jordarter, berggrund, grundvatten). Ett lager känns igen på sitt namn, så hämta
dem i Inhämta från till exempel geodataplattformens strandskydd, Riksantikvarieämbetets fornlämningar, Naturvårdsregistret, MCF:s
översvämningskartering och stabilitetskartering (MCF risker och skydd) eller
SGU:s jordarter. För varje lager står om byggnadens yta ligger i något av dess områden (*Inom*, med områdenas namn eller jordart),
hur långt bort det närmaste ligger när det är högst 100 m (*Nära*), eller *Utanför*, och vilket lager och vilken dag uppgiften kommer
ifrån. Det är upplysningar och inga besked: det är nämnden och myndigheterna som avgör. Ett hål i ett område, till exempel mark som är undantagen från strandskyddet, hör inte till området.

Finns ingen detaljplan i arbetsytan heter knappen **Pröva platsen**. Kortet visar då byggnaden och platsens förutsättningar, och att
nämnden prövar lokaliseringen mot 2 och 8 kap. PBL där detaljplan saknas. AI:n får samma förutsättningar med verktyget `check_plan`.

Där detaljplan saknas visar kortet också **byggnaderna runt omkring**, ur arbetsytans kartlager med byggnader: hur många som ligger
inom 50 och 150 meter från byggnadens yta, hur långt bort den närmaste ligger och om en befintlig byggnad står där den nya ska stå.
Det är underlag för frågan om byggnaden bildar en ny sammanhållen bebyggelse, som kräver detaljplan (4 kap. 2 § PBL). Lagen
menar bebyggelse på tomter som gränsar till varandra eller bara skiljs åt av en väg, gata eller parkmark (1 kap. 4 §), och det är
nämnden som avgör.

Är planen **områdesbestämmelser** prövas byggnaden mot dem i det de reglerar, till exempel höjd och byggnadsarea, som mot en
detaljplan. De ger ingen kvartersmark: användningen i dem är grunddragen för användningen, som nämnden bedömer, och visas därför
som okänd, och den del av byggnaden som ligger utanför dem är inget fynd. Kortet visar då också byggnaderna runt omkring och
platsens förutsättningar, eftersom nämnden utan detaljplan prövar lokaliseringen mot 2 och 8 kap. PBL (9 kap. 57 §). En plan
räknas som områdesbestämmelser när dess typ eller namn säger det.

När något inte går igenom eller är okänt sparar **Spara fynden som ärenden** en BCF-fil med ett ärende för varje sådant fynd:
rubriken, bestämmelsens text, det som antagits, planens namn och modellens fil i ärendets huvud, märkt *Planprövning*. Inget
skickas; öppna filen i Ärenden eller där projektets ärenden finns.

#### Situationsplan och areor

**Situationsplan (PDF)** sparar efter en prövning en situationsplan i A3, i skala 1:500 när byggnaden får plats med 25 m runt
om. Den visar byggnaden fylld på arbetsytans kartlager med byggnader och fastighetsindelning (inte lagren för platsens
förutsättningar), planens gräns och prickmark när byggnaden står i en detaljplan, och **måtten till fastighetsgränserna**: från
byggnaden till varje gräns av fastigheten den står på, inom 30 m, högst sex mått. Vid sidan står **areasammanställningen** enligt
SS 21054 så långt modellen medger: byggnadsarea (BYA), bruttoarea (BTA) i allt, ovan mark och per våning. Öppenarean (OPA) är
de rum på våningarna som modellen kallar yttre, genom IfcSpace med typen EXTERNAL eller egenskapen IsExternal i Pset_SpaceCommon,
med rummets mängd (NetFloorArea, annars GrossFloorArea) eller dess form sedd uppifrån. Vilka rum som är öppenarea avgör den som
modellerar: en balkong som bara är ritad som bjälklag räknas inte. Saknar modellen yttre rum står det så. Höjderna står över havet (RH 2000) när modellen anger sin höjd, annars som byggnadens höjd.

Titelfältet bär fastigheten, modellens fil och filens kontrollsumma (SHA-256), så att det går att visa att ritningen och modellen
säger samma sak. Måtten är tagna ur kartans gränser, som har kartans osäkerhet; bladet anger källan och noggrannheten, och en gräns
gäller där den är lagligen utmärkt. Inget hämtas och inget skickas. Bladet är underlag till en ansökan; nämnden avgör vilka
handlingar som behövs.

#### Platsens prövningsgrund

Överst i kortet står platsens **prövningsgrund**, alltså vad som gäller på platsen och därmed vad byggnaden kan prövas mot. Den
läses ur planerna i arbetsytan, vid modellens origo när kortet öppnas och vid byggnadens mitt efter en prövning. Inget hämtas.

- **Detaljplan:** en detaljplan i arbetsytan täcker platsen. Planens bestämmelser är bindande. Den nyaste planen som gäller väljs
  för prövningen tills du själv väljer en plan.
- **Områdesbestämmelser:** områdesbestämmelser i arbetsytan täcker platsen, men ingen detaljplan gör det. De är bindande i det de
  reglerar. I övrigt prövar byggnadsnämnden om platsen är lämplig (2 och 8 kap. PBL).
- **Planförslag – inte laga kraft:** ingen gällande plan täcker platsen, men ett förslag till detaljplan på samråd eller i
  granskning gör det. Förslaget används då som en detaljplan: kortet väljer det, planen ritas under våningen och i 3D, och
  *Hämta ur detaljplanen* tar dess gränsvärden. Så kan du se hur byggnaden skulle prövas om planen antogs som den är. Förslaget har
  ändå **inte vunnit laga kraft** och är inte bindande: det kan ändras eller avslås före antagandet. Därför står det med en
  varning överallt där det används: i prövningsgrunden, i kortet bredvid planvalet och över resultatet, under våningen och i 3D,
  i *Redo för bygglov*, i dokumenthänvisningen som *Hämta ur detaljplanen* skriver i IFC-filen och i det AI:n får veta. En gällande plan
  går alltid före ett förslag, och förslaget går före en bekräftelse av att platsen saknar plan.
- **Ingen plan:** du har bekräftat att kommunen säger att platsen saknar både detaljplan och områdesbestämmelser. Byggnadsnämnden
  prövar då om platsen är lämplig. Översiktsplanen och kartlagren är underlag för den bedömningen, inte gränser.
- **Okänt:** ingen gällande plan och inget planförslag i arbetsytan täcker platsen. Täcker en upphävd eller ersatt plan platsen,
  säger appen det och namnger planen med sin status; byggnaden prövas inte mot den. Att ingen
  plan hittas betyder inte att platsen saknar plan, eftersom Lantmäteriets
  geodataplattform bara har de planer som kommunerna har levererat. *Sök hos Lantmäteriet* söker detaljplaner inom 25 m från
  platsen i den nationella geodataplattformen (med samtycke och en kostnadsfri nyckel från Geotorget) och listar dem med status och
  kommun; *Hämta planen* sparar en av dem med alla bestämmelser i arbetsytan, och prövningsgrunden läses om. *Hämta planer* öppnar
  Inhämta, där också kommunernas egna planer finns. *Ingen plan enligt kommunen* bekräftar att kommunen har sagt att det inte finns
  någon plan.

Bekräftelsen sparas med dagens datum i modellens datamängd och gäller inom 100 m från platsen där den gavs. *Ta tillbaka
bekräftelsen* tar bort den. En plan i arbetsytan som täcker platsen går alltid före en bekräftelse.

Varje plan visas med namn och beteckning, status och datum (laga kraft, annars antagande), och med källan och dagen den kom till
arbetsytan. Planer som är upphävda eller ersatta gäller inte och väljs aldrig; ett förslag (samråd, granskning) väljs bara när
ingen gällande plan täcker platsen. Väljer du själv en sådan plan i kortet varnar kortet för att den inte har laga kraft.
Områdesbestämmelser känns igen på planens typ eller namn. Ett område i en översiktsplan som täcker platsen visas med tema och namn,
som vägledning: översiktsplanen är inte bindande.

Samma prövningsgrund står i *Placera på kartan*, vid mitten av modellen som den är placerad (se
[cad-bim.md](cad-bim.md#placera-på-kartan)).

## En digital översiktsplan: lager, ställningstaganden och filer

En digital översiktsplan levereras som en eller flera GeoPackage-filer i Boverkets ÖP-modell, planbeskrivningen (översiktsplanens
textdokument) som DOCX och ibland filerna `manifest.xml` och `metadata.xml`. Hela leveransen är en datamängd av slaget plan, och
planvyn i Bearbeta visar den samlat: kartan med lagren, planbeskrivningens ställningstaganden och leveransens filer. En enskild
DOCX-fil är fortfarande en dokumentsamling och ett enskilt lager en tabell, som förut.

### Lagren

Under *Lager* i inspektören listas lagren per GeoPackage-fil och därunder lager för lager, ett för varje tabell i filen (till
exempel mark- och vattenanvändning, utvecklingsinriktning som ytor och som linjer, riksintressen). En äldre plan utan uppgift om
källagret har ett lager per tema. Varje lager har en växel, sitt antal objekt och sin symbol.

- Alla lager visas från början, och flera kan visas samtidigt.
- *Visa alla* och *Dölj alla* överst gäller alla lager som filtret visar. Varje fil har egna knappar för att visa och dölja sina
  lager, och ögat vid ett lager (*Visa bara detta*) visar bara det lagret.
- Har planen fler än tolv lager finns ett filter som smalnar av listan på lagrets eller filens namn.
- Vilka lager som är dolda sparas per datamängd och gäller igen när du kommer tillbaka till planen, också efter en omladdning.

Lagren står i samma ordning som teckenförklaringen, fil för fil, och symbolen vid ett lager är den som de flesta av dess objekt
ritas med. Varje objekt ritas med sin egen kategoris symbol.

### Teckenförklaringen och kartans symboler

*Teckenförklaring* i inspektören är uppställd som på en tryckt plankarta. Grupperna står i den ordning som Boverkets föreskrifter
om översiktsplan har (BFS 2024:2 med ändringen BFS 2025:15, 3 kap. 2–7 §§): utvecklingsinriktning, mark- och vattenanvändning,
riksintressen (och kommunens ställningstagande till dem), miljökvalitetsnormer, övriga förhållanden av väsentlig betydelse,
bostadsförsörjning, mål, planer och program, LIS, särskilt värdefulla byggnadsverk och bebyggelseområden, klimatrelaterade
risker, avvikelse från regionplan, mellankommunala och regionala intressen, länsstyrelsens invändningar och konsekvenser.
Därefter kommer områden, underlag, övrigt och planens gräns.

- Varje kategori har samma symbol som i kartan: rutan i teckenförklaringen ritas av samma funktion och med samma mönster som
  kartan. Antalet står efter namnet, och för mark- och vattenanvändning även arean i hektar.
- Mark- och vattenanvändningen står i ordningen bebyggelse, infrastruktur, grönt, landsbygd och vatten. Ny eller ändrad
  användning (fältet användningsstatus) står efter samma användning.
- Tryck på en kategori för att markera alla dess områden i kartan, och tryck på den igen för att avmarkera dem. Flera kategorier
  kan vara markerade samtidigt: en ny läggs till det som redan är markerat. En markerad kategori har accentfärgens bakgrund, och
  inspektören visar områdenas ställningstaganden. *Avmarkera* överst i teckenförklaringen tar bort all markering.
- Ögat framför kategorin visar och döljer just den kategorin i kartan, oberoende av lagren. En dold kategori står kvar nedtonad i
  teckenförklaringen så att du kan visa den igen, och dess områden går inte att markera. *Visa alla* under *Lager* visar också
  alla dolda kategorier igen. Vilka kategorier som är dolda gäller tills du öppnar en annan plan.
- Ögat och kategorin är två egna knappar, minst 44 px stora på pekskärm och i smala fönster. Med tangentbordet nås de med Tab
  och trycks med Enter eller mellanslag.
- Under varje grupp listas de ställningstaganden som gäller gruppens synliga områden. Tryck på ett, så markeras dess områden i
  kartan och texten visas bredvid.
- Bara det som visas i kartan står i teckenförklaringen. Döljer du ett lager försvinner dess kategorier.
- Varje grupp fälls ut och in för sig, och det sparas i webbläsaren.

Symbolerna:

| Innehåll | Symbol |
|---|---|
| Mark- och vattenanvändning | Fylld yta per användning: bostäder gult, funktionsblandad bebyggelse brunt, service rosa, verksamheter lila, teknisk infrastruktur och vägar grått, grönområden och natur grönt, jordbruk och landsbygd beige, vatten blått. Samma nyanser som detaljplanernas användningar där de motsvarar varandra. Tunn grå gräns. |
| Ny eller ändrad användning | Samma färg med diagonal skraffering i en mörkare ton. |
| Utvecklingsinriktning | Skrafferad yta eller kraftig linje: bebyggelsestruktur tegelröd, grön- och blåstruktur grön, kommunikation mörkgrå. |
| Riksintressen | Skraffering snett nedåt med heldragen kant, en färg per slag: naturvård grön, Natura 2000 blågrön, friluftsliv gulgrön, kulturmiljövård brun, kommunikationer blågrå, energi orange, totalförsvaret mörkröd och så vidare. Punkter som kvadrater. |
| Kommunens ställningstagande till riksintresse | Samma färg, skraffering snett uppåt och streckad kant. |
| Övriga teman | Var sitt mönster och sin färg: miljökvalitetsnormer vågrätt, övriga förhållanden prickar, bostadsförsörjning lodrätt, LIS korsskraffering, särskilt värdefulla miljöer brun skraffering, översvämning blå vågrät, ras, skred och erosion röd och orange. Mål, planer och program, avvikelse från regionplan, mellankommunala intressen och konsekvenser som streckade kanter. |
| Länsstyrelsens invändningar | Röd korsskraffering med kraftig kant. |
| Planens gräns | Svart streck-punktlinje överst. |

Bär ett objekt ett färgnamn (kolumnen `farg`, med Planbestämmelsekatalogens färgnamn) ritas det i den färgen med sin kategoris
mönster. Planer i en annan modell, med lager som `sammanhangande_bostadsbebyggelse`, `risk_klimat` eller `riksintresse`, får
sina kategorier ur orden i lagrets namn, innehållstypen och ett fält `kategori`. Det som inte känns igen ritas som en streckad
kontur under *Övrigt*. Symbolerna har papperets färger vid utskrift och export och i ljust tema; i mörkt tema blir de mörka i sin nyans i planvyn,
som för detaljplanen ovan. Över en bakgrundskarta görs fyllningarna halvgenomskinliga.

#### Varför symbolerna ser ut så här

Boverket har inga färger eller symboler för översiktsplaner. ÖP-katalogen och GIS-databasmodellen innehåller inga, och den första
ÖP-modellen sa att färgerna bara var exempel. Det som är bestämt är innehållet och ordningen: tabellerna i Boverkets föreskrifter.
Därför följer teckenförklaringen föreskrifterna, och symbolerna följer god kartografi och vad kommunerna brukar göra:

- **Officiellt:** innehållet och dess ordning i BFS 2024:2 och BFS 2025:15
  ([Boverkets författningssamling](https://forfattningssamling.boverket.se/detaljer/BFS2024-2)), kategorierna och användningarna i
  ÖP-katalogen ([opkatalog.boverket.se](https://opkatalog.boverket.se/), version 2.4), och att grunddragen ska framgå av en karta
  och kommunens ställningstaganden av texten (plan- och bygglagen 3 kap. 3–5 §§, [PBL Kunskapsbanken: Översiktsplanens
  innehåll](https://www.boverket.se/sv/PBL-kunskapsbanken/oversiktsplan/innehall/) och [Digital översiktsplan](https://www.boverket.se/sv/PBL-kunskapsbanken/oversiktsplan/digital-oversiktsplan/)).
- **Rekommendationer:** Lantmäteriets HMK – Kartografi (utkast 2025): färger som man förknippar med det de visar, blått för vatten
  och grönt för växtlighet, mönster som komplement till färg för läsbarhetens och tillgänglighetens skull, skraffering för planerad
  markanvändning, linjemönster nära 45 grader och mellanrum som är bredare än linjerna.
- **Praxis:** kommunernas digitala översiktsplaner i webbkartor, till exempel Sjöbos och Ystads (fyllda ytor för markanvändningen,
  skraffering för ny användning och för riksintressen med en färg per slag, streckade gränser) och Kalmars (mark- och
  vattenanvändningen med sina ställningstaganden i samma vy, ställningstagandena ämnesvis).

Färgvärdena är appens egna och kan ändras när Boverket eller Lantmäteriet ger ut en symbolik.

#### Samma symboler utanför planvyn

En översiktsplan ser likadan ut överallt där appen ritar den: *Spara som kartvy* sparar planen som ett lager med
översiktsplanens symboler (i lagrets inställningar under *Färg efter* heter indelningen *Översiktsplanens symboler*), och kartan
ritas med samma fyllningar, skrafferingar, streckade kanter och punktformer och samma teckenförklaring i BFS-ordning i
Visualisera, i dashboards och presentationer, i export som SVG, PNG och PDF, i planens kartblad (Exportera) och i dokumentens
kartor. Mark- och vattenanvändningen ritas under de andra temana och planens gräns överst, som i planvyn.

Också en publicerad sida (Dela > Publicera) ritar planen så: den skrafferar med samma mönster som appen, och teckenförklaringen
har samma rutor. Visas planen över en annan karta i Bearbeta har listan över dess lager samma rutor. En detaljplan ritas som förut.

### Planbeskrivningen bredvid kartan

När planen har planbeskrivningens avsnitt eller leveransens filer delar kartan och planbeskrivningen på arbetsytan: kartan till
vänster och texten till höger, med en avdelare emellan. Dra i avdelaren, eller använd piltangenterna när den har fokus, för att
ändra bredden. Bredden sparas och gäller för alla planer, och ett dubbelklick återställer den. Under 1 100 px ligger texten under
kartan. Planbeskrivningen och *Filer* är flikar ovanför texten. Panelerna runt arbetsytan är desamma som förut.

Planbeskrivningen visar avsnitten med rubrik och text:

- *Gäller hela planen* överst: avsnitt som är kopplade till planen som helhet.
- Därefter ställningstagandena (avsnittstypen Ställningstagande), för en översiktsplan under det tema som de flesta av deras
  områden hör till och i teckenförklaringens ordning, med temats symbol. Ställningstaganden utan områden i kartan står sist.
- Sist övriga avsnitt, som beskrivningar och konsekvenser.
- Texten visas alltid som text, aldrig som HTML.
- *Visa 3 områden i kartan* (med avsnittets antal) markerar alla områden som avsnittet gäller, i accentfärgen och även om
  deras lager är dolda, och zoomar kartan till dem. Avsnittet markeras i texten, och inspektören visar det med sina områden,
  *Visa i planbeskrivningen* och *Avmarkera*.

### Områden och deras ställningstaganden

Tryck på ett område i kartan så markeras just det området, och inspektören listar överst under *I planbeskrivningen* de
ställningstaganden och andra avsnitt som gäller det, ställningstagandena först. Tryck på samma område igen så avmarkeras det.
Allt går med fingrarna på en surfplatta. Flera områden markeras så här:

- **Tryck länge** (ungefär en halv sekund) på ett område: det läggs till det som redan är markerat, eller tas bort om det redan
  var markerat. Rör du fingret mer än några pixlar, eller sätter ett andra finger på skärmen för att nypa och zooma, blir det
  inget långt tryck. Webbläsarens egen meny och textmarkering visas inte i kartan.
- **Markera flera** i verktygsraden under kartan (tangenten M): när knappen är intryckt lägger varje tryck på ett område till det
  eller tar bort det. Tryck på knappen igen för att stänga av.
- **Skift-klick** eller Ctrl-klick gör detsamma med mus och tangentbord på en dator.
- **Markera med rektangel** i verktygsraden: dra sedan en rektangel i kartan, så väljs alla områden som visas och som rektangeln rör.
  Planens gräns räknas inte. Skift och dra gör detsamma utan knappen och lägger till områdena till dem som redan är valda.
  Esc avbryter.

Med flera områden valda listar inspektören dem under *Valda områden* och därunder alla ställningstaganden och avsnitt som gäller
något av dem, ett avsnitt i taget med de valda områden det gäller (*Gäller Trossö, Lyckeby*). *Visa i planbeskrivningen*
bläddrar fram avsnittet i texten bredvid kartan och markerar det. *Avmarkera områdena* tömmer valet.

En koppling som bara finns i texten, för att texten nämner områdets namn men filerna inte kopplar dem, visas som *Nämnd i
texten* (se [Hur kopplingarna läses](#hur-kopplingarna-läses)). Kan inspektören inte lista något säger den varför: området
saknar objektidentitet, inget avsnitt gäller området, eller planen har inga kopplingar alls mellan kartan och texten.

### Filer

Fliken *Filer* visar först hur planens kopplingar mellan karta och text lästes: hur många och varifrån, hur många områden och
ställningstaganden som saknar koppling och, när det inte finns någon, varför. *Läs kopplingarna igen* läser dem på nytt ur
planens filer, på alla sätt appen känner till nu, till exempel för en plan som importerades med en äldre version. Därefter listas
leveransens filer med roll (plankarta, underlag, textdokument, bilaga, manifest, metadata eller övrigt) och storlek, och de
varningar som leveransen lästes med. Filer som leveransen nämner men som inte sparades står för sig.

- Bara en PDF eller en bild (PNG eller JPEG) vars innehåll stämmer med filändelsen öppnas i en ny flik. Alla andra filer laddas
  ned, så att en fil som utger sig för att vara något annat aldrig visas i appen.
- *Lägg till fil i planen* sparar filer från datorn med planen, till exempel ett granskningsyttrande.

En GeoPackage med många lager som inte är en plan kan på samma sätt bli en enda datamängd, se
[Kartlager](kartor.md#kartlager-en-geopackage-med-många-lager).

## En ny översiktsplan

*Ny översiktsplan* bland källorna i Inhämta skapar en tom digital översiktsplan att bygga med AI eller för hand, på samma sätt som
*Ny byggnadsmodell* gör för byggnader. Formuläret har:

- planens namn (annars *Översiktsplan* och kommunens namn);
- kommunen, ur kommungränserna som följer med appen. Med *Hela kommunen som planområde* blir kommungränsen planens plangeometri,
  så att kartan visar planområdet från början;
- koordinatsystemet: SWEREF 99 TM om inget annat väljs, eller en av de lokala SWEREF 99-zonerna. Det är systemet som AI:n läser
  och skriver koordinater i; leveransen skrivs alltid i SWEREF 99 TM;
- en beskrivning för AI:n, som sparas med planen.

*Skapa översiktsplanen* gör en plan i Boverkets ÖP-modell med en ny objektidentitet, tomma tabeller för planbeskrivningen och kopplingarna
och, med en kommun vald, plangeometrin. Inget hämtas från nätet. Planen öppnas i planvyn som en levererad plan: den kan redigeras,
byggas med AI och exporteras som leverans. *Bygg översiktsplanen med AI* öppnar den med AI-panelen i läget *Bygg från beskrivning* och
beskrivningen ifylld.

## En ny detaljplan

*Ny detaljplan* bland källorna i Inhämta skapar en tom digital detaljplan enligt den nationella specifikationen, i samma form som
de detaljplaner appen läser in. Formuläret har:

- planens namn (annars *Ny detaljplan*) och beteckning hos kommunen, till exempel DP 2026:4;
- kommunen, ur kommungränserna som följer med appen. Kommunkoden följer med planen och exporten;
- koordinatsystemet: SWEREF 99 TM om inget annat väljs, eller en av de lokala SWEREF 99-zonerna. Planen exporteras i det;
- planens syfte.

*Skapa detaljplanen* gör en plan med en ny objektidentitet och dagens datum som påbörjad, utan objekt. Inget hämtas från nätet. *Rita
detaljplanen* öppnar den i läget *Rita* med redigeringen på.

I redigeringsläget väljer raden ovanför kartan vad som ritas: *Plangräns*, *Användningsområde* eller *Egenskapsområde*.

- Plangränsen och användningsområdena är ytor; ett egenskapsområde kan också vara en linje (till exempel utfartsförbud) eller en
  punkt. Planen har en plangräns: ritas den igen får den befintliga den nya formen.
- För ett användnings- eller egenskapsområde väljs bestämmelsen ur Boverkets planbestämmelsekatalog (BFS 2020:5). Listan har de
  vanligaste bestämmelserna först: användningarna för kvartersmark, allmän plats och vatten (B, C, D, E, H, J, K, P, S, T, Z, W,
  GATA, TORG, PARK, NATUR) och egenskaperna prickmark, korsmark, största byggnadsarea, högsta nockhöjd och totalhöjd, största
  takvinkel, minsta fastighetsstorlek, utfartsförbud och upphävt strandskydd. *Sök i katalogen* söker bland alla gällande
  bestämmelser.
- Katalogen följer med appen (release 2025-12-01), så allt detta fungerar utan nät. En nyare release kan läsas från Boverket med
  källan *Boverket Planbestämmelsekatalogen* under Inhämta, efter samtycke.
- Under raden står planens struktur medan du ritar, med samma prövning som Kontrollera gör enligt BFS 2020:6: om plangränsen
  saknas, om ett användningsområde går utanför den, hur stor del av planområdet som saknar användning, om två användningsområden
  överlappar och om ett egenskapsområde ligger utanför användningsområdena. *Visa* väljer objekten det gäller i kartan. Överlapp
  prövas som under [Kontrollera planen](#kontrollera-planen).
- *Fyll luckan* under kartan och ett klick i en del av planområdet som saknar användning gör den delen till ett användningsområde med den
  valda bestämmelsen. Det får samma gränser som plangränsen och grannarna, så att inget glapp eller överlapp uppstår.

Ett nytt område får en ny objektidentitet och bestämmelsens katalogreferens, kod, kategori, användningsform, beteckning och färg.
Klicka på ett område för att ändra det i inspektören:

- byta bestämmelse;
- fylla i bestämmelsens värden, till exempel höjden i *Högsta nockhöjd är [höjd] meter*. Formuleringen fylls i med värdet, och
  mallen sparas med området;
- ändra beteckningen på plankartan (till exempel e1) och skriva motivet.

Formen ritas, ändras, flyttas, delas och tas bort med [verktygen under kartan](#verktygen-under-kartan), som för en översiktsplan.
*Slå ihop* gör valda områden av samma slag till ett: användningsområden med användningsområden och egenskapsområden med
egenskapsområden. Varje ändring är ett steg i datamängdens logg och ångras med *Ångra* under kartan.

### Flera användningar på ett område

Ett användningsområde kan ha flera användningar, till exempel bostäder och vård. Enligt Boverkets allmänna råd till BFS 2020:6
(2.5) visas en sådan kombination på plankartan med användningarnas beteckningar tillsammans, till exempel **BD**, och området
färgas med en av användningarnas färger; appen tar färgen för den användning som beteckningen nämner först (B i BD), också när
den lades till sist. Varje användning är en egen bestämmelse med egen
beteckning, formulering, motiv, värden, giltighetstid och vertikal avgränsning; kombinationen är ingen ny bestämmelse. Utan en
bestämmelse om fördelningen får området användas för vilken som helst av användningarna eller en blandning av dem. Fördelningen
regleras med egenskapsbestämmelser, till exempel *Byggnaders användning* (BFS 2020:5 7 kap. 11 §), som läggs på området som vanligt.

- Klicka på området. Inspektören visar *Användningar på området* med varje användning. Under listan står *Vald användning* med
  den markerade användningens bestämmelse, värden, beteckning och motiv. Klicka på en annan användning för att välja den. *Byt
  bestämmelse* och *Spara ändringen* ändrar den valda användningen och lägger inte till någon.
- *Lägg till användning* längst ned fäller ut en väljare med samma val som i redigeringsraden, och *Sök i katalogen* för andra.
  *Lägg till* lägger användningen som en egen bestämmelse på samma område.
- Redigeringsradens väljare *Rita* är bestämmelsen som nästa yta du ritar får; den ändrar inte den markerade ytan.
- Krysset bredvid en användning tar bort den från området; de andra står kvar. Den sista användningen kan inte tas bort ensam:
  byt dess bestämmelse, eller ta bort hela området med *Ta bort* under kartan.
- *Redigera hörn*, *Flytta*, *Dela med linje*, *Hål*, *Slå ihop* och *Ta bort* gäller hela området med alla dess
  användningar, i ett steg som ångras på en gång. I kartan är området ett område; ett klick väljer det.
- En användning som är avgränsad i höjdled (med en undre eller övre höjd, BFS 2020:5 3 kap. 2 §) skrivs inom parentes på
  plankartan, till exempel (B), som BFS 2020:6 3.5 tillåter. Användningar vars höjder inte möts, till exempel GATA upp till +5 och
  B från +5, överlappar inte varandra.

I filerna är kombinationen flera bestämmelser med samma geometri: i den nationella specifikationens GeoJSON en
användningsbestämmelse per användning, och i GeoPackage enligt Rita Detaljplans modell en yta i `anvandning_yta` med beteckningen
BD och en rad per bestämmelse i `bestammelse`. Båda läses in igen som ett område med samma användningar.

### Vilka användningar en egenskapsbestämmelse gäller för

Egenskapsbestämmelser ska digitalt kopplas till den eller de användningsbestämmelser som de gäller för (BFS 2020:5 2 kap. 7 §).
I filerna är det fältet `reglerarAnvandningsbestammelse`.

- En egenskapsbestämmelse som ritas eller läggs till i appen kopplas direkt till användningarna vars område den ligger i.
- Inspektören visar *Gäller för* med ett reglage per användning vars område bestämmelsen ligger i eller överlappar. Varje ändring
  sparas direkt som ett steg.
- Under den står *Användningar under området*. Ett klick i kartan väljer egenskapsområdet, som ligger överst; välj användningen i
  listan för att ändra den eller lägga till fler användningar på dess område.
- En egenskapsbestämmelse som bara gäller en del av ett områdes användningar säger det i inspektören och i listan
  *Planbestämmelser*, till exempel *gäller B*. Enligt BFS 2020:6 (2.5) ska det också stå i formuleringen, till exempel ”för
  bostäder”; appen ändrar inte formuleringen själv.
- Tas en användning bort försvinner den också ur egenskapsbestämmelsernas kopplingar, i samma steg. En ny användning på området
  läggs inte till i befintliga egenskapsbestämmelser av sig själv; den står utan bock i *Gäller för*.
- När ett område delas eller slås ihop kopplas egenskapsbestämmelserna till de delar de ligger i.
- En inläst plan behåller sina kopplingar. Kopplingen följer med i den nationella specifikationens GeoJSON och i GeoPackage, där den
  står i kolumnen `reglerarAnvandningsbestammelse` i `bestammelse` (en JSON-lista med användningsbestämmelsernas
  objektidentiteter), eftersom Rita Detaljplans modell saknar en egen kolumn för den.

*Exportera som detaljplan* i verktygsraden, och formatet *Detaljplan: nationell specifikation (GeoJSON)* i Exportera, sparar
planen som utbytesmodellen i GeoJSON (`application/vnd.lm.detaljplan.v4+json`):

- ett objekt `detaljplan` med planens uppgifter, plangränsen och beslutsinformationen;
- ett objekt per bestämmelse med katalogreferensen, formuleringen och värdena, motivet och geometrin.

Geometrin skrivs i planens koordinatsystem med millimeterupplösning. Filen läses in igen som samma plan, med samma objekt,
bestämmelser och värden. Kommunens namn kommer då ur kommungränserna, eftersom specifikationen bara anger koden. En plan utan
plangräns exporteras inte. Detaljplaner som lästs in från fil kan redigeras och exporteras på samma sätt, utom planer från de
andra nordiska länderna.

En svensk översiktsplan exporteras på samma sätt med formatet *Översiktsplan: nationell specifikation (GeoJSON)*, som
Lantmäteriets nationella specifikation Översiktsplan 2.0 (`application/vnd.lm.oversiktsplan.v2+json`): ett objekt
`oversiktsplan` med planens uppgifter, ett `beslutOP` med beslutets händelser (fattat, överklagat, laga kraft) och diarienummer
när planen har dem, och ett `innehallOP` per innehållsobjekt med innehållstyp och kategori, namn, precisering, planhändelse,
sambandsnivå och geometri i SWEREF 99. Innehåll utan geometri skrivs utan geometri. ÖP-katalogens id för värdena
(`vardereferens`) känner appen inte till; de lämnas utanför. Filen läses in igen som samma plan.

## Mät i planen

*Mät* i inspektören mäter i kartan, både när planen visas och när den redigeras. Välj ett läge och klicka i kartan; punkterna
fästs mot hörn, kanter och kanternas mittpunkter i planen och i de datamängder som visas över den.

- *Längd*: klicka punkterna längs sträckan och klicka på den sista igen eller dubbelklicka. Inspektören visar längden, varje
  delsträcka med sin riktning (grader medurs från nätnorr) och det raka avståndet mellan första och sista punkten.
- *Yta*: klicka hörnen och avsluta på det första. Inspektören visar arean, omkretsen och antalet hörn.
- *Vinkel*: klicka en punkt på det första benet, spetsen och en punkt på det andra benet.
- *Vinkelrätt*: klicka en punkt och sedan en kant. Avståndet är det vinkelräta till kanten; hamnar fotpunkten utanför kanten
  säger inspektören att avståndet gäller kantens förlängning.
- *Punkt*: punktens N och E i planens koordinatsystem, latitud och longitud och meridiankonvergensen.

Värdet står också som en kort etikett i kartan. *Kopiera* kopierar måtten som text, *Rensa* tar bort mätningen och Esc avslutar
läget. Ett av redigeringens verktyg avslutar också mätningen.

Under lägena mäter *Mät* det du har valt i kartan, utan att du klickar några punkter:

- **Ett objekt**: dess area, omkrets eller längd och antalet hörn, hål och delar.
- **Två objekt**: det kortaste avståndet mellan dem, som en linje i kartan. Rör, korsar eller ligger de i varandra är avståndet 0.
- **Ett objekt och ett i en datamängd över planen**: Skift-klicka (eller slå på *Markera flera* och tryck) på till exempel en
  fastighetsgräns i ett lager som visas över planen, så visas det kortaste avståndet dit. Har datamängden en kolumn för
  lägesosäkerhet (lägesosäkerhet, noggrannhet, accuracy) visas den, och ett avstånd inom den är okänt, som i *Pröva mot
  detaljplanen*: en gräns i registerkartan är registrets linje, och bara en inmätt gräns avgör.
- **Fler objekt**: summan av deras areor och längder.
- **Inget valt**: *Ytor per användning* räknar arean per användning, en detaljplans per beteckning och en översiktsplans per
  kategori av mark- och vattenanvändning, och planområdets area. En detaljplans egenskapsytor räknas för sig per bestämmelse
  (beteckning och formulering), eftersom de ligger över användningarna och kan överlappa varandra.

**Så mäts det.** Längder, areor och vinklar räknas i en lokal SWEREF 99-zon, där kartans meter är meter på marken med en
avvikelse under 0,01 promille. Ligger planen i en lokal zon mäts det i planens eget system. Ligger planen i SWEREF 99 TM mäts
det i den lokala zon som passar platsen, eftersom TM:s skala avviker upp till 1,7 promille i landets östra och västra delar;
koordinaterna visas ändå i planens system. Utanför de svenska zonerna mäts det i en transversal Mercator med skalan 1 längs den
närmaste meridianen. Inspektören säger varje gång vilket system måttet är räknat i. Måttet bygger på punkterna du klickat och blir
inte säkrare än det de fästs mot: en fastighetsgräns i kartan har kartans osäkerhet.

### Mät i 3D

I planens 3D-vy mäter *Mät* höjder. Läs först in marken med *Mark ur höjdmodellen*: verktygen tar höjderna ur Lantmäteriets
terrängmodell (RH 2000) i just de punkter som mäts, inte ur vyns grövre mark. Välj ett läge och klicka i vyn, på marken, på en
volym eller på en byggnad; ett klick mäter då i stället för att välja ett område. Ett klick nära ett hörn eller en kant på en
volym eller byggnad fästs där (inom tio bildpunkter, hörnen först), också när marken ligger under klicket och en byggnad står
intill. Inspektören säger när punkten fästs, och höjden blir hörnets eller kantens. Håll ned Alt för att mäta precis där du klickar.

- *Höjd i en punkt*: markens höjd, punktens höjd när den ligger på en volym eller byggnad, de högsta höjder planen tillåter där
  (meter över marken och höjden över nollplanet) och punktens N och E.
- *Höjdskillnad*: klicka två punkter. Inspektören visar höjdskillnaden, avståndet i plan och i 3D och lutningen i procent och
  grader.
- *Höjdprofil*: klicka punkter längs en linje och tryck *Klar*. Marken läses längs linjen (som tätast var meter, högst 300
  punkter), och inspektören visar höjden i början och slutet, lägsta och högsta höjd, stigning och fall sammanlagt och den
  brantaste lutningen. Profilen ritas som en linje över avståndet, och den som pekar på linjen ser höjden där. *Spara som
  datamängd och diagram* sparar punkterna som en ny datamängd (linje, avstand_m, hojd_m, ost och nord i SWEREF 99 TM) med ett
  linjediagram, på samma sätt som [Höjdprofil längs en linje](visualisera.md#höjdprofil-längs-en-linje); meddelandet öppnar
  diagrammet i Visualisera.
- *Höjder i en yta*: klicka ytans hörn och tryck *Klar*. Inspektören visar arean, lägsta, högsta och medelhöjd i ytan och
  markens medelnivå längs kanten.
- *Markens medelnivå invid* en byggnad: finns byggnader prövade mot planen får var och en en knapp. Byggnadshöjden mäts från
  markens medelnivå invid byggnaden (PBF 1 kap. 3 §), och nivån räknas som medlet av marken längs byggnadens kontur, där varje
  punkt vägs med den längd den står för. Medlet av hörnen står bredvid som jämförelse, och skiljer de mer än 0,3 m säger
  inspektören att marken lutar eller är ojämn och att nivån behöver bedömas.

Terrängmodellen är marken som den är i dag. Byggnadshöjden mäts från den färdiga marken efter bygget, och gropar, ramper och
trappor vid fasaden räknas inte; det, och vilken fasad som styr, bedömer en människa. Esc tar bort den senaste punkten och sedan
läget, och *Rensa* tar bort mätningen.

## Redigera planen

En digital översiktsplan kan redigeras i planvyn i läget *Rita*: planbeskrivningens avsnitt, områdena i plankartan och kopplingarna mellan
dem. Knappen *Rita* ovanför planen öppnar den där, med redigeringen på. Varje ändring sparas direkt som ett steg i
datamängdens logg och kan ångras med *Ångra* under kartan, en ändring i taget, och göras om med *Gör om*. Versioner fungerar som för andra
datamängder.

### Avsnitt och ställningstaganden

I redigeringsläget har varje avsnitt i planbeskrivningen knapparna *Ändra*, *Koppla markerade områden*, *Ta bort kopplingen
till markerade* och *Ta bort*.

- *Ändra* gör rubriken, texten och avsnittstypen redigerbara där avsnittet står. Texten är vanlig text: varje rad blir ett
  stycke, tomma rader och dubbla blanksteg tas bort, och ingen formatering eller HTML sparas.
- *Nytt ställningstagande* och *Nytt avsnitt* överst lägger till ett avsnitt sist i textdokumentet. Det får ett bokmärke som
  byggs av rubriken, till exempel `op_verksamheter_vid_hamnen`, och som följer utbytesmodellens regel: en bokstav och sedan
  högst 39 bokstäver (a–z), siffror eller understreck. Bokmärket kan ändras under *Fler alternativ* och måste vara unikt i
  planen. Är områden valda kan det nya avsnittet kopplas till dem direkt.
- *Ta bort* tar bort avsnittet och alla dess kopplingar, efter en fråga.

### Områden

Redigeringsraden ovanför kartan väljer var nya objekt hamnar: ett lager i planen eller ett tema ur ÖP-modellen. *Rita område*,
*Rita linje* och *Rita punkt* under kartan ritar i kartan: klicka ut hörnen och avsluta på det första hörnet, med ett dubbelklick eller med
*Avsluta formen*. Ett hörn som hamnar nära ett befintligt hörn eller en befintlig gräns fästs exakt på det, och ett hörn på en grannes gräns läggs in i grannen också, så att de delar hörnet. Hörnen fästs också mot hörn och kanter i de datamängder som visas över planen (*Visa i kartan* i
listan), till exempel fastighetsgränser och byggnader; *Fäst mot andra lager* under kartan slår av och på det. Medan du ritar visar
raden under kartans knappar måtten: en linjes längd, en ytas area och omkrets, och längden på sträckan från förra hörnet till
pekaren, räknade som i *Mät* (se Mät i planen). Med Skift låses riktningen i steg om 15° från förra sträckan (den första från norr). *Exakt inmatning* i raden ger
fält för hörnen: N och E i planens koordinatsystem och *Lägg till hörnet*, eller längd och riktning (grader medurs från norr) och
*Från förra hörnet*; för en punkt blir koordinaterna punkten. Ett lager tar bara sin sorts geometri, och temana Område och Plangeometri bara ytor. Det nya området får en
ny objektidentitet (UUID) och hamnar i temats tabell i plankartans GeoPackage-fil, till exempel `innehall_op_lis_point`, när
planen inte redan har ett sådant lager.

Klicka på ett område så kan inspektören ändra innehållstypen ur listan (ÖP-katalogens värden ur planens GeoPackage-fil, Boverkets
markanvändningar och de typer planen redan har) eller en annan under *Fler alternativ*, namnet och preciseringen; *Spara* sparar
dem. Formen ändras med verktygen under kartan.

Planens antal objekt per tema och per lager hålls aktuella.

### Verktygen under kartan

I redigeringsläget har verktygsraden under kartan, efter *Markera*, verktygen för formerna. De syns bara medan planen redigeras,
och under 1100 pixlars bredd samlas de i menyn *Redigera* så att navigeringen får plats. Ett verktyg som inte går att använda
just nu är grått, och det som pågår är intryckt; trycks det in igen, eller trycker du Esc, avslutas det. Tangenterna gäller när kartan eller raden har
fokus, inte i ett textfält.

| Verktyg | Tangent | Gör |
|---|---|---|
| *Rita område*, *Rita linje*, *Rita punkt* | O, L, P | Ritar ett nytt objekt i lagret eller temat som är valt ovanför kartan. |
| *Form från lager* | | Nästa klick i en yta i en datamängd som visas över planen, till exempel en fastighet i fastighetskartan eller ett område i en äldre plan, gör ytan till ett nytt objekt i lagret som är valt. Ligger flera ytor där tas den minsta. En fastighet blir på så sätt planområde med ett klick. |
| *Redigera hörn* | N | Låter dig dra det valda objektets hörn. Ett hörn som det delar med sina grannar flyttas i alla, och ett hörn som läggs på en delad gräns hamnar i båda. Alt och ett klick tar bort ett hörn. |
| *Flytta* | | Drar de valda objekten, ett eller flera, till ett nytt läge. |
| *Omforma gräns* | | Rita en linje från det valda områdets kant, ut eller in, och tillbaka till kanten. Linjen ersätter kanten emellan. Grannarna på samma nivå följer med: det området tar från en granne tas ur grannen, och det området släpper går till grannen när bara en granne gränsar till det. Allt är ett steg. |
| *Flytta gränslinje* | | Klicka på en kant av det valda området och skriv hur många meter den ska flyttas, positivt utåt och negativt inåt. Kanten flyttas vinkelrätt i planens koordinatsystem, så många meter på marken (räknat som i *Mät*), dess ändar glider längs kanterna före och efter, och varje grannes hörn på kanten följer med, så att en gata breddas två meter med ett grepp. |
| *Remsa längs gräns* | | I en detaljplan: klicka på en kant av det valda området, så läggs en egenskapsremsa längs kanten inne i området, till exempel prickmark fyra meter mot gatan. Bredden och bestämmelsen väljs ovanför kartan medan verktyget är intryckt, och verktyget är kvar för nästa kant. Bredden är meter på marken, räknad som i *Mät*. Remsans hörn läggs in i området och grannarna. |
| *Beteckningens placering* | | I en detaljplan: nästa klick inne i det valda området blir platsen för dess beteckning, som sparas med området (i `egenskaper`, som `beteckningLage`). *Automatisk placering* ovanför kartan släpper platsen igen. |
| *Dela med linje* | | Rita en linje över det valda området. Det delas längs linjen, som förlängs rakt ut från sina ändar, och varje del får områdets uppgifter och kopplingar; den första delen behåller områdets objektidentitet, de andra får nya. |
| *Hål* | | Rita en yta som tas bort ur det valda området, till exempel ett hål mitt i det eller ett hörn av det. |
| *Ta bort hål* | | Tar bort alla hål i det valda området. |
| *Slå ihop* | | Gör två eller fler valda områden till ett. Det får det först valda områdets uppgifter och allas kopplingar, och områdena måste dela en gräns. |
| *Fyll luckan* | | I en detaljplan: nästa klick i en del av planområdet som saknar användning gör den delen till ett användningsområde. |
| *Ta bort* | Delete | Tar bort de valda objekten och deras kopplingar, efter en fråga. |
| *Fler verktyg* | | Öppnar en meny med de verktyg som används mer sällan, se [Fler verktyg](#fler-verktyg). |
| *Fäst mot andra lager* | S | Slår av och på fästningen mot de datamängder som visas över planen. |
| *Spåra längs kanter* | T | Medan du ritar: klicka på en befintlig kant och sedan längre fram på samma kant, så följer det nya objektet kanten emellan, med alla dess hörn. Av från början. |
| *Ångra*, *Gör om* | Ctrl+Z, Ctrl+Y | Ångrar den senaste ändringen, eller gör om den som ångrades; Ctrl+Skift+Z gör också om. En ny ändring efter en ångring går inte att göra om. |

Hörnen fästs mot hörn, kanter och skärningar mellan kanter, till exempel där en användningsgräns korsar en fastighetsgräns.
*Fäst inom* under *Fler alternativ* ovanför kartan väljer hur nära pekaren ska vara, från 5 till 25 pixlar.

Planens regler avgör hur ett nytt område hamnar. I en detaljplan får användningsområdena inte överlappa varandra och ska ligga
inom plangränsen (BFS 2020:6), och i en översiktsplan gäller samma sak för mark- och vattenanvändningen. Ett nytt sådant område
klipps därför mot grannarna och plangränsen när det ritas: rita det grovt över grannen, så får det exakt grannens gräns utan
lucka eller överlapp. Faller det isär behålls den största delen. Egenskapsområden, fastighetsindelning och teman som får ligga
över andra klipps inte. En delning, ett hål och en omformning lägger sina nya hörn i grannarna som delar gränsen.

Inspektören har under *Hörn* det valda objektets hörn som N och E i planens koordinatsystem. Skriv nya värden och välj *Spara
hörnen*; ett hörn som delas med en granne flyttas i båda, och alla ändrade hörn är ett steg. En form med fler än 200 hörn ändras
med *Redigera hörn*. Med flera objekt av samma slag valda, användningar eller egenskapsområden i en detaljplan eller områden i
samma tema i en översiktsplan, ger *Sätt på alla* under *Samma bestämmelse på … objekt* i inspektören dem alla bestämmelsen
eller innehållstypen som väljs, i ett steg.

I en detaljplan visar kartan medan planen redigeras luckorna, delar av planområdet utan användning, med streckad kant, och
överlappen mellan användningsområden fyllda, båda i felfärgen. Det är samma luckor och överlapp som raden ovanför kartan räknar.

Medan *Redigera hörn* eller *Flytta* är intryckt står *Spara formen* och *Avbryt* i raden ovanför kartan. *Spara formen*, eller
verktyget en gång till, sparar alla objekt som ändrades som ett steg, och *Avbryt* släpper ändringen. Varje form som ritas,
flyttas, delas, omformas, slås ihop eller tas bort är ett steg som ångras på en gång.

#### Fler verktyg

Menyn *Fler verktyg* i raden under kartan har de verktyg som används mer sällan. Det som inte går att använda med det som är valt
är grått. Alla avstånd är meter på marken, räknade i den lokala SWEREF 99-zonen som i *Mät*, och vinklar är grader medurs som på
en karta med norr uppåt. Varje ändring är ett steg som ångras på en gång.

| Verktyg | Gör |
|---|---|
| *Rita rektangel* | Klicka i ett hörn och sedan i det motsatta hörnet. Rektangeln blir ett nytt objekt i det som är valt ovanför kartan. |
| *Rita cirkel* | Klicka i mitten och sedan på cirkelns kant; radien visas medan du drar. Cirkeln sparas som ett område med 64 hörn och radien på marken. |
| *Rita på frihand* | Håll ned knappen och dra. Formen följer pekaren, och hörn närmare än en halv bildpunkt från formen tas bort. |
| *Zon runt objektet* | Ett område på det avstånd du skriver runt det valda objektet, en punkt, linje eller yta, till exempel ett skyddsavstånd runt en anläggning. Zonen blir ett nytt objekt i det som är valt ovanför kartan och klipps efter planens regler som ett ritat område. |
| *Rotera* | Vrider de valda objekten det antal grader du skriver, runt mitten av dem alla. |
| *Flytta en sträcka* | Flyttar de valda objekten så många meter österut och norrut som du skriver; negativa tal flyttar västerut och söderut. |
| *Kopiera* | Lägger till en kopia av varje valt objekt med dess bestämmelse eller innehåll och kopplingar, flyttad så många meter österut och norrut som du skriver. Med 0 och 0 ligger kopian ovanpå originalet tills du flyttar den. |
| *Förenkla* | Tar bort hörn ur det valda området eller den valda linjen så länge inget hörn ligger längre från den nya formen än toleransen. Hörn som objektet delar med grannar står kvar, så att det inte uppstår glipor. Det passar gränser som hämtats ur fastighetskartan med många hörn. |
| *Flytta hörn i en rektangel* | Dra en rektangel över det valda objektet. Hörnen inom rektangeln flyttas så många meter österut och norrut som du skriver, och grannarnas hörn på samma plats följer med. |
| *Dela upp i delar* | Gör varje del av ett objekt med flera delar till ett eget objekt med samma uppgifter. |
| *Slå ihop till flera delar* | Gör två eller fler valda objekt av samma slag till ett objekt med flera delar, också när de inte gränsar till varandra. |
| *Vänd linjens riktning* | Vänder den valda linjen. |
| *Förskjut linjen* | Flyttar den valda linjen vinkelrätt, positivt åt vänster sett i linjens riktning och negativt åt höger. |
| *Förläng eller förkorta i början* eller *i slutet* | Ett positivt tal förlänger linjen längs den yttersta sträckan, ett negativt förkortar den längs linjen. |
| *Dela linjen där du klickar* | Nästa klick på den valda linjen delar den i två; den andra delen blir ett eget objekt med samma uppgifter. |
| *Slå ihop två linjer* | Gör två valda linjer som möts i en ände till en. |

Hörnen fästs också mot mittpunkten på varje kant medan du ritar och ändrar formen.

### Kopplingar

Områden väljs som annars i planvyn: klick, Skift-klick, *Markera med rektangel* eller Skift och dra. Med områden valda i
redigeringsläget finns *Koppla till ställningstagande* i inspektören, som kopplar dem till det ställningstagande eller avsnitt
som väljs i listan. Från avsnittets sida gör *Koppla markerade områden* detsamma, och *Ta bort kopplingen till markerade* tar
bort de valda områdenas kopplingar till avsnittet. I inspektörens lista över avsnitten som gäller de valda områdena tar *Ta
bort koppling* bort kopplingen.

En koppling som görs här sparas i `_section_links` med avsnittets typ och källan `redigerad`. *Läs kopplingarna igen* och
*Lägg till fil i planen* behåller de kopplingar och avsnitt som har gjorts här, men text som har ändrats i ett avsnitt som finns
i en Word-fil läses om ur filen. Exportera planen som leverans först om ändringarna ska finnas i filerna.

### Med AI

*Fråga AI* i planvyns verktygsrad öppnar AI-panelen i inspektören, med samma leverantörer och policy som för byggnadsmodeller (se
[Fråga AI om modellen](cad-bim.md#fråga-ai-om-modellen)). Modellen väljs, nyckeln prövas och statusraden visar vad AI:n gör som där (se
[Nyckeln och modellen](cad-bim.md#nyckeln-och-modellen) och [Medan AI:n arbetar](cad-bim.md#medan-ain-arbetar)). Panelen har tre lägen:

- *Fråga*: AI:n läser planen med verktyg och svarar. Den läser planens uppgifter, planbeskrivningens avsnitt i ordning, områdena
  med tema, innehållstyp, namn och läge, kopplingarna, det du har valt i kartan och objekten i andra datamängder som visas i
  kartan. *Välj n områden i kartan* väljer de områden som svaret bygger på. AI:n kan inte ändra något.
- *Ändra*: AI:n föreslår ändringar i avsnitten, områdena och kopplingarna.
- *Bygg från beskrivning*: AI:n planerar och bygger planen ur beskrivningen, med avsnitt som planens syfte och
  ställningstaganden, områden i plankartan och kopplingarna mellan dem. Saknas något väsentligt frågar den i panelen.

AI:n ändrar aldrig planen själv. I lägena *Ändra* och *Bygg från beskrivning* fyller den ett ändringsset med planens egna
redigeringar, samma som ovan. Panelen listar stegen, med texten i de nya och ändrade avsnitten under *Visa texten*.

- *Förhandsvisa* prövar ändringarna på en kopia av planen och ritar områdena i kartan: nytt grönt, ändrat gult och borttaget rött
  och streckat. Ett steg som inte går att göra visas med sitt fel, och då kan ändringssetet inte godkännas.
- *Godkänn* gör ändringarna till ett enda steg i datamängdens logg, med leverantör, modell och frågor. *Ångra* under kartan,
  eller i meddelandet som visas, tar bort dem på en gång.
- *Avvisa* släpper ändringssetet utan att röra planen.

Ett ändringsset som tar bort områden eller avsnitt bekräftas en gång till, och AI:n får bara ta bort något när du har bett om
det. Områdenas former anges i planens koordinatsystem. AI:n kan också kopiera formen från ett objekt i en annan datamängd som
visas i kartan (ögat i listan över datamängder), till exempel en detaljplan eller ett kartlager, eller från ett annat område i
planen. Formerna som AI:n ritar själv är utkast: justera dem med *Redigera hörn* och *Flytta*.

Till AI-leverantören skickas planens uppgifter, texter, namn och lägen och de objekt i andra datamängder som visas i kartan och som
AI:n läser, efter samtycke för leverantörens värd. AI-panelen hör till nivån BIM och GIS.

### Exportera som leverans

*Exportera som leverans* i verktygsraden, och formatet *Leverans: GeoPackage och planbeskrivning (ZIP)* i Exportera, laddar ned
en ZIP-fil med:

- plankartan som GeoPackage-fil i Boverkets ÖP-modell 0.4: en innehållstabell per tema och geometri
  (`innehall_op_<tema>_polygon`, `_line` eller `_point`, området och plangeometrin i egna tabeller) med Boverkets kolumnnamn i
  SWEREF 99 TM, och tabellerna `oversiktsplan` (med beslutet när det är känt), `dokumentavsnitt` (en rad per bokmärke och
  objekt; en koppling till hela planen pekar på planens objektidentitet), `avsnittsbokmärke`, `dokumentreferens_op` och
  `innehall_op_beror_annat_innehall`. Alla kopplingar skrivs, vilken källa de än har;
- planbeskrivningen som Word-fil, en per dokument som avsnitten finns i: varje avsnitt är en rubrik och dess stycken inom ett
  Word-bokmärke med avsnittets namn;
- planens övriga filer som de kom, till exempel bilagor, underlag och metadata. GeoPackage-filen som planen lästes från ersätts,
  och manifestet följer inte med, eftersom dess kontrollsummor inte längre stämmer.

Leveransen kan importeras igen i Inhämta och ger samma områden, avsnitt och kopplingar.

## Öppna i QGIS

En plan eller ett kartlager kan öppnas i QGIS på den egna datorn och ändras där, som en GeoPackage-fil med alla lager. Det går genom
[databasbryggan](kallor.md#databasbryggan) startad med `--allow-edit` (`-AllowEdit` i PowerShell-bryggan); utan flaggan, eller när
bryggan inte hittar QGIS, visas ingen knapp. Android och iOS har varken bryggan eller QGIS.

1. Starta bryggan med `python tools/db_bridge.py --allow-edit` och anslut den under Inhämta → Databas via bryggan. Bryggan letar
   efter QGIS på de vanliga platserna och tar den nyaste när flera finns: i Windows `qgis-bin.exe` (eller `qgis-ltr-bin.exe` för
   långtidsversionen) under `Program Files\QGIS …\bin`, i macOS `QGIS.app` under Program och i Linux `qgis`. En QGIS på en annan
   plats anger du med `--qgis <sökväg>`; anger du startfilen `qgis.bat` tar bryggan programmet `qgis-bin.exe` bredvid den, eftersom en
   bat-fil körs i ett skal.
2. Öppna planen eller kartlagret i Bearbeta och tryck på **Öppna i QGIS** i verktygsraden. Bryggan skriver GeoPackage-filen i sin egen
   arbetsmapp och startar QGIS med ett litet startskript som lägger till alla filens lager, också tabellerna utan geometri (till
   exempel bestämmelserna), i en grupp med filens namn.
3. Ändra lagren och spara lagerändringarna i QGIS som vanligt. Appen ser efter i bryggan varannan sekund och frågar efter varje
   sparning om filen ska bli en ny version av datamängden, med hur många objekt den sparade filen har och hur många datamängden har nu.

Det här lämnas till QGIS:

- En plan som kom som GeoPackage-fil, till exempel från RITA PLAN (Rita Detaljplan eller Rita Översiktsplan), får sin egen fil, så
  länge datamängden fortfarande har det som filen har. Har planen ändrats i appen sedan dess skriver appen i stället planen som
  GeoPackage, så att ändringarna finns med i QGIS, och säger till.
- En svensk detaljplan som kom på annat sätt, till exempel som leveransfil till NGP, skrivs i Rita Detaljplans modell med den
  nationella specifikationens fältnamn: plangränsen i `detaljplan`, ytorna, linjerna och punkterna i `anvandning_yta`,
  `egenskap_yta`, `egenskap_linje` och `egenskap_punkt` (bestämmelser på samma geometri delar en yta) och bestämmelserna i
  `bestammelse`, i SWEREF 99 TM. Administrativa bestämmelser och övergångsbestämmelser har ingen plats i den modellen; de lämnas
  utanför filen och behålls som de är.
- En översiktsplan skrivs som plankartan i leveransen, i Boverkets ÖP-modell 0.4 (se [Exportera som leverans](#exportera-som-leverans)).
  Underlag behålls som de är.
- Ett kartlager som kom som en GeoPackage-fil får sin egen fil, annars en tabell per lager med objektens egna id.

Svarar du **Ta in som ny version** läser appen filen som när den importeras och ersätter datamängdens objekt med filens, som ett steg
i historiken som du kan ångra; steget står inte i receptet. Ingen sammanfogning görs. Var det planens egen fil som öppnades ersätts
originalfilen också, så att *Ladda upp till CDE:ns geodata* skickar den nya filen; *Jämför versioner* fungerar som vanligt. Frågan
varnar när datamängden har ändrats i appen under tiden, när objekt behålls som filen saknar och när en `-wal`-fil med ändringar ligger
bredvid filen. *Inte nu*, **Ta in senaste sparningen** och **Avsluta redigeringen** fungerar som för [FreeCAD och
Bonsai](cad-bim.md#öppna-i-freecad-och-bonsai).

QGIS startas med `OGR_SQLITE_JOURNAL=DELETE`, så att en sparning skriver hela GeoPackage-filen och inga ändringar blir kvar i en
`-wal`-fil bredvid. Bryggan startar bara QGIS, utan skal, och appen
kan aldrig ange ett program, ett kommando eller en sökväg; filnamnet rensas och filen hamnar alltid i bryggans arbetsmapp, som tas
bort när redigeringen avslutas och QGIS är stängt, eller när bryggan stoppas.

### Samma utseende i QGIS

Appen skickar med en lagerstil (QML) för varje lager i planens GeoPackage-fil, skriven ur appens egna symboler, så att planen ser
likadan ut i QGIS som i appen:

- **Detaljplan:** planens gräns med plankartans streck och prickar, användningarna fyllda med appens nyanser av Boverkets färger
  (en regel per färgnamn i fältet `farg`) och användningsgränsens streck, prickmark, korsmark och ringmark som punktmönster med
  samma täthet som i appen (efter fältet `symbol` eller beteckningen), egenskapsgränsens streck, utfart och stängsel som ringar
  längs linjen och nollplanets kryss. Beteckningarna skrivs som i appen, användningens fet i 15 px och egenskapernas i 12 px med
  vit kant. Gränstyper som bara framgår av hur ytorna möts (sekundär egenskapsgräns, de två egenskapsgränserna tillsammans och att
  en lägre gräns döljs under en högre) och index under linjen visas bara i appen.
- **Översiktsplan:** varje tabell i ÖP-modellen får samma fyllningar, skrafferingar (linjemönster med samma vinkel, avstånd och
  bredd som appens), streckade kanter och punktformer som i planvyn, med en regel per kategori på tabellens fält
  `innehallstyp_varde` och `anvandningsstatus`. Ett lager i en annan modell får den symbol som de flesta av dess objekt har.
- Måtten är skärmpixlar (QGIS enhet *Pixel*), som i appen, så att kartan ser likadan ut i alla skalor på skärmen.
- Kartlager av slaget *Kartlager* och nordiska planer får ingen stil; QGIS visar dem med sina egna färger.

## Koordinatsystem och höjder

Detaljplaner till NGP görs i SWEREF 99 TM eller i kommunens lokala SWEREF 99-zon med höjder i RH 2000, och filen anger
båda (`koordinatsystemPlan` och `hojdsystem`). Översiktsplaner är oftast i SWEREF 99 TM. Inspektören visar planens
koordinatsystem och, för en plan med höjder, höjdsystemet; en GeoPackage-fil anger inget höjdsystem, och då står det så.

Plankartan ritas som webbkarta (Web Mercator med norr uppåt, där OpenStreetMap eller kartrutor från OGC API – Tiles kan vara bakgrund) eller i planens eget
system: välj det i verktygsraden, till exempel *SWEREF 99 16 30*. Då är rutnätets norr uppåt som på plankartan, och
varje objekt ligger på sina koordinater. Bakgrunden kan då komma från en WMS-tjänst som erbjuder samma system: välj
*WMS-tjänst* som bakgrundskarta och ange adress och lager (*Läs lager* hämtar tjänstens lagerlista och säger till om
lagret saknar systemet). OpenStreetMap finns bara som webbkarta. Bakgrunden hämtas efter samtycke, som andra
bakgrundskartor, och *Spara som kartvy* sparar en webbkarta.

En detaljplan som visas första gången i Bearbeta ritas som på plankartan: i planens eget system med norr uppåt, och med
planen och 30 % av omgivningen i bild, som på kartbladet. Bakgrundskartan är den du senast valde för samma system, i grått
och dämpad så att planens färger syns, när den kan ritas utan att appen frågar; annars ritas planen utan bakgrund. *Visa
bakgrundskarta* i verktygsraden lägger till den du senast valde för systemet, eller OpenStreetMap på en webbkarta, och
frågar om samtycke när den hämtas; finns ingen öppnas valet av bakgrundskarta i vänsterpanelen. En bakgrundskarta som du
själv väljer där visas i sina egna färger. Det du valt sparas per plan och gäller när du kommer tillbaka.

Anger planen inget koordinatsystem antar appen ett: kommunens zon går inte att veta, så det blir landets system (SWEREF 99
TM i Sverige). Appen varnar för det, och i vänsterpanelen väljer du ett annat under *Planens koordinatsystem (antaget)*. Valet
sparas med planen och används också när plankartan exporteras.

En plan i ett koordinatsystem som appen inte kan räkna om läses med alla sina objekt, men objekten ritas inte, eftersom
de skulle hamna fel: Inhämta och inspektören säger vilket system filen anger, och objekten listas under *objekt utan läge
i kartan*. Vilka system appen räknar om står i [kartor.md](kartor.md#koordinatsystem).

## Planer från planeringsverktyg

Planer som ritas i ett planeringsverktyg läses som alla planer av samma slag, vilket verktyg som än har gjort dem. Ett exempel är [Rita Detaljplan och Rita Översiktsplan](https://github.com/ritaplan), insticksprogram till QGIS. Det de sparar och levererar öppnas så här:

| Fil | Öppnas som |
|---|---|
| Detaljplanens leveransfil till NGP (JSON, Detaljplan 4.1) | Plankarta med beteckningar och färger ur Planbestämmelsekatalogen |
| Detaljplan i GeoPackage med den nationella specifikationens fältnamn | Plankarta med planens egna beteckningar och färger, motiven och höjderna |
| Översiktsplanens leveransfil till NGP (JSON, Översiktsplan 2.0) | Översiktsplan per tema med beslut |
| Översiktsplan i GeoPackage (Boverkets databasmodell 0.4) | Översiktsplan per tema med beslut, kopplingar och planhandlingens avsnitt |
| Arkivpaket (mapp eller ZIP-fil med `metadata/PREMIS.xml`) | Planen ur mappen `content` med handlingarna, och kontrollen av filerna |

Släpp filen i Inhämta, eller hämta den med *Webbadress* när den finns på webben (till exempel en plan som kommunen publicerar); en fil utan filändelse känns igen på sin innehållstyp. Ett arkivpaket släpps som mapp eller som ZIP-fil: appen läser planen ur mappen `content`
(GeoPackage-filen i första hand, annars leveransfilen), sparar paketets filer med planen och jämför varje fil med
kontrollsumman (SHA-256) i `PREMIS.xml`. Inspektören visar under *Arkivpaket* om filerna stämmer, vilka som har ändrats
eller saknas, och öppnar handlingarna (plankarta och planbeskrivning) i en ny flik. Bara PDF-filer och bilder (PNG, JPEG) vars filändelse
och innehåll stämmer öppnas i en flik; andra filer i paketet, till exempel XML, HTML och SVG, laddas ned i stället. En plats som pekar utanför paketet
kontrolleras inte och läses aldrig. En vanlig mapp med planens GeoPackage-fil och textdokument kan bli en plan (se nedan); avslaget öppnas handlingarna för sig, som dokument.

## Digital översiktsplan i flera filer

En digital översiktsplan levereras ofta som en mapp, en ZIP-fil eller några filer: en eller flera GeoPackage-filer
(plankartan i Boverkets ÖP-modell och kanske underlag), en eller flera Word-filer (textdokumentet och bilagor) och ibland
en `manifest.xml` och en `metadata.xml`. Släpp mappen, ZIP-filen eller filerna i Inhämta. Steget som sorterar filerna har då
valet **Digital översiktsplan (alla filer som en plan)**. Det är påslaget när en GeoPackage-fil följer ÖP-modellen eller på
annat sätt kopplar sina objekt till texten (se [Hur kopplingarna läses](#hur-kopplingarna-läses)); avslaget importeras varje fil
för sig som förut.

Påslaget blir alla filer en datamängd av slaget plan:

- **Filerna känns igen på innehållet**, inte på namnet: en GeoPackage-fil på sitt SQLite-huvud och sina tabeller, en
  Word-fil på sina delar i ZIP-filen och en manifest- eller metadatafil på sitt rotelement. Varje fil sparas i planen med
  sin roll: *plankarta* (GeoPackage-filen i ÖP-modellen, annars den som kopplar sina objekt till texten), *underlag* (andra
  GeoPackage-filer), *textdokument* (Word-filen som GeoPackage-filen hänvisar till med namn eller länk, annars den enda eller
  den med flest av planens bokmärken), *bilaga* (andra Word-filer
  och PDF-filer), *manifest*, *metadata* och *övrigt*.
- **Alla lager med objekt** blir rader i planen. Kolumnen `lager` säger vilken tabell i GeoPackage-filen raden kommer från
  och `fil` vilken fil. Lagren känns igen på `gpkg_contents` (värdelistor och kopplingstabeller är inga lager), med sina
  namn därifrån. Tomma lager tas inte med. Lager med ändelserna `_point`, `_line` och `_polygon` läses liksom `_punkt` och
  `_linje`.
- **Textdokumentets avsnitt**: varje bokmärke i Word-filerna blir ett avsnitt med sin text, även när bokmärket går över
  flera stycken, och den närmaste rubriken före det. GeoPackage-filen kopplar bokmärkena till objekten i kartan, se
  [Hur kopplingarna läses](#hur-kopplingarna-läses). Ett ställningstagande kan gälla flera områden, och ett område kan ha
  flera avsnitt. Ett avsnitt kan också gälla hela planen. Avsnittstypen (till exempel *Ställningstagande*) läses ur
  GeoPackage-filen, på ÖP-katalogens id eller på namnet.
- **Manifest och metadata** har ingen formell roll i en ÖP-leverans. De läses när de finns och krävs aldrig. Planens
  uppgifter läses alltid ur GeoPackage-filen. Kontrollsummor i filerna (SHA-1, SHA-256, SHA-384 och SHA-512) jämförs med
  filerna; andra algoritmer, till exempel MD5, sägs inte kontrollerade.
- **Varningar** sparas med planen och visas i Inhämta före importen. Det gäller till exempel ett bokmärke som GeoPackage-filen
  nämner men textdokumentet saknar, ett textdokument som GeoPackage-filen hänvisar till men som inte levererades, en
  kontrollsumma som inte stämmer och bokmärken vars namn inte följer utbytesmodellens regel. Ett sådant bokmärke läses ändå.
  Varningarna säger också hur många kopplingar som lästes, se nedan.

### Hur kopplingarna läses

Boverkets modell kopplar ett objekt till ett bokmärke i tabellen `dokumentavsnitt`. Filer från andra verktyg, eller skrivna
för hand eller av en AI, gör det på andra sätt. Appen läser kopplingarna i den här ordningen, och en svagare källa lägger bara
till kopplingar för objekt som ingen starkare källa har kopplat:

1. **ÖP-modellens `dokumentavsnitt`**, även när kolumnerna heter något annat, till exempel `objekt_id`, `omrade_id` eller
   `objektidentitet_omrade` för objektet och `bokmarke` för bokmärket.
2. **En annan tabell med kopplingar**: en tabell med en kolumn för objektets id och en för bokmärket eller avsnittet, till
   exempel `objektreferens` med `objekt_id` och `identitet_i_dokument`.
3. **Kolumner på områdena** som namnger deras bokmärken eller ställningstaganden, till exempel `bokmarke`, `stallning_id`,
   `stallningstaganden` eller `avsnitt`, med ett eller flera värden åtskilda med komma eller semikolon.
4. **Texten**: områden som ett avsnitt nämner vid namn, som "Kopplade områden: Trossö, Lyckeby" eller "gäller områdena A2 och
   A3". Bara avsnitt som ingen annan källa kopplar läses så. Kopplingarna är tolkade och visas som *Nämnd i texten*, aldrig som
   kopplingar ur filerna.

Id:n jämförs utan klamrar, citattecken och blanksteg och oberoende av versaler. Ett objekt hittas på sitt id, sina andra
id-kolumner, `<lager>:<fid>` eller en tabell som anger lager och objekt för varje id (som `kartobjekt`). Ett objekt utan
objektidentitet får `<lager>:<fid>` som id. Ett bokmärke hittas på sitt namn, oberoende av versaler, utan ett prefix som `op_`
eller på sin rubrik. En tabell med ställningstagandenas text (som `stallningstagande` med bokmärke och text) gör avsnitten till
ställningstaganden och ger texten när Word-filen saknas, och en tabell med nycklar och värden (som `planmetadata`) ger planens
id, kommun och status.

Planens varningar och fliken *Filer* säger hur många kopplingar som lästes och varifrån, hur många områden och
ställningstaganden som saknar koppling och, när planen inte har någon koppling, varför: inget textdokument, ingen tabell med
kopplingar, inga kolumner på områdena, inga namn i texten eller id:n som inget område har.

### Tabellerna och filer som läggs till

Avsnitten ligger i tabellen `_sections` (avsnitt, dokument, rubrik, text, typ, ordning) och kopplingarna i `_section_links`
(avsnitt, objektid, dokument, typ, kalla). Ett tomt objektid är hela planen, och kalla säger varifrån kopplingen lästes: modell,
tabell, attribut eller text. Båda kan läsas med SQL i Analysera.
En GeoPackage-fil i ÖP-modellen som importeras ensam med *Hela översiktsplanen som plan* får samma tabeller, med rubrikerna
ur GeoPackage-filen, och en varning om att textdokumentet saknas. Ett textdokument som läggs till i planen i efterhand läses
på samma sätt, och avsnitten och kopplingarna görs om; ett med samma namn som ett i planen ersätter det.

Ingenting i filerna körs och ingenting hämtas. Makron i en Word-fil körs aldrig, länkar till andra platser följs inte, och
texten visas bara som text. En XML-fil med en dokumenttypsdeklaration (DOCTYPE) läses inte. En del av en Word-fil som packas
upp till mer än 64 MB läses inte heller.

## Fliken Plan i Analysera

För en plan finns fliken **Plan** efter Regex:

- **Sammanfattning**: planens uppgifter, antal objekt per typ, katalogreferensernas status och planens användningsyta.
- **Bestämmelser**: alla bestämmelser som tabell med beteckning, formulering, kategori, värde, kod och
  katalogstatus; kan sparas som datamängd eller laddas ned som Markdown. För en översiktsplan: innehållet per tema.
- **Areor**: area per användning (summa av ytorna, räknad i SWEREF 99 TM) och andel av planens användningsyta.
- **Katalogkontroll**: varje katalogreferens slås upp i Planbestämmelsekatalogen: gällande, ersatt (och av vad),
  upphörd, okänd eller saknad referens, och om formuleringen följer katalogens mall.
- **Sök i katalogen**: fritextsökning bland katalogens 3 700 bestämmelser med filter på typ, användningsform och
  gällande; resultatet kan sparas som datamängd.

## Kontrollera planen

I läget Kontrollera prövas planen direkt när du väljer den. Fynden står på kort, och ett valt fynd visar sina objekt i inspektören;
ett objekt öppnas i planvyn.

- **Detaljplan, Planbestämmelsekatalogen:** bestämmelser utan katalogreferens, med en referens som inte finns, som är ersatta eller
  har upphört, och formuleringar som inte följer katalogens mall (samma kontroll som fliken Plan i Analysera).
- **Detaljplan, uppbyggnad enligt BFS 2020:6:** användningsområden utanför plangränsen, delar av planområdet utan användning,
  användningsområden som överlappar, egenskapsområden utanför användningsområdena, egenskapsbestämmelser utan koppling till en
  användningsbestämmelse eller kopplade till en användning vars område de inte ligger i (BFS 2020:5 2 kap. 7 §; en varning, så
  att äldre planer utan kopplingen inte underkänns), bestämmelser utan område och en beteckning som står för två olika
  formuleringar. Ytorna jämförs i SWEREF 99 TM med 5 cm tolerans vid gränser; luckor räknas på ett rutnät av punkter över
  planområdet.
- **Överlapp:** enligt Lantmäteriets vägledning till den nationella specifikationen för detaljplan (3.2.4–3.2.5) får
  bestämmelsernas geometrier överlappa helt eller delvis, och där gäller de tillsammans. Det som inte får finnas är små oavsiktliga
  överlapp och glapp mellan bestämmelser som ska ha gemensam gräns. Därför:
  - användningar med samma geometri är ett område med flera användningar (till exempel BD) och inget fynd;
  - användningar vars höjder inte möts överlappar inte;
  - ett överlapp under 5 m², eller som är smalt för sin längd (mer än 20 gånger så långt som brett), underkänns som troligen
    oavsiktligt;
  - ett större överlapp mellan användningsområden är en varning: där gäller båda användningarna, och fyndet föreslår att göra det
    gemensamma till ett område med flera användningar eller låta områdena dela gräns.

  Överlappets yta räknas på ett rutnät av punkter där områdena möts.
- **Översiktsplan:** vart och ett av temana i Boverkets föreskrifter (BFS 2024:2, tabell 1–14), med antal objekt eller sagt saknat,
  objekt utan kategori och objekt utanför planens gräns.
- **Översiktsplan, ÖP-katalogen:** innehållstyperna prövas mot den version av ÖP-katalogen som gällde när planen påbörjades
  (`datumPaborjat`), eftersom en plan får fortsätta i den versionen. Fyndet säger vilken version det blev och vilken som är den senaste.
  En innehållstyp som versionen saknar sägs med det namn den har där när en senare version har bytt namn (kategorierna känns igen
  på sitt UUID), med den version den kom i, eller som okänd. Saknas datumet prövas planen mot den senaste versionen.

## Planbestämmelsekatalogen

Appen har en inbäddad kopia av Boverkets Planbestämmelsekatalog (öppna data; release 20251201) så att uppslag,
färger och katalogkontroll fungerar utan nät. Källa ska anges: Boverket och Planbestämmelsekatalogen. Katalogen
finns också som källa i Inhämta (*Boverket Planbestämmelsekatalogen*): slå upp en bestämmelse på dess UUID, lista
releaser, färger, användningsformer, kategorier och symboler via Boverkets öppna API. Kopian uppdateras med
`python tools/plan_catalog.py` inför en ny utgåva.

## ÖP-katalogen

Appen har också en inbäddad kopia av Boverkets ÖP-katalog i alla publicerade versioner (0.1 till 2.4), med varje kategoris
UUID, nivå och namn per version (CC0 enligt användarvillkoren för API-tjänsten; ange Boverket och ÖP-katalogen som källa).
Den används för att pröva en översiktsplan mot den version som gällde när planen påbörjades. Katalogen finns också som källa
i Inhämta (*Boverket ÖP-katalogen*). Kopian uppdateras med `python tools/op_catalog.py` inför en ny utgåva.

## Planer från andra nordiska länder

Appen läser även grannländernas digitala planer och ritar dem som planer med respektive lands färgpraxis (nyanserna är
appens; kolumnen `farg` bär färgnamnet). Boverkets katalog gäller bara svenska planer, så fliken Plan visar
sammanfattning, bestämmelser och areor för dessa.

| Land | Detaljplan / översiktsplan | Så får du in dem |
|---|---|---|
| Danmark | lokalplan (delområder, byggefelter) / kommuneplanrammer | Källan *Plandata.dk (WFS)*: **Hämta plan** med planid eller plannummer hämtar lokalplanen med delområden och byggefelter; ett lager (t.ex. kommuneplanrammer) hämtas som karta och sparas med *Spara som översiktsplan*. GeoJSON-filer från Plandata känns igen på innehållet. Färg per generel anvendelse: bolig gul, erhverv lila, center brun, rekreativt grön, offentlige formål blå, tekniske anlæg grå, sommerhus orange, landområde ljusgrön. |
| Finland | asemakaava / yleiskaava | En plan i kaavatietomallen (Ryhti-JSON med `planObjects` och `planRegulationGroups`) importeras som fil: kaavakohteenas användningsbestämmelser får kartbeteckningen (AK, VP …) ur kodlistan RY_Kaavamaarayslaji (inbäddad kopia) och den finska plankartans färger; övriga bestämmelser blir egenskapsbestämmelser. Källan *Ryhti kaavatiedot* ger planindexet (gällande och pågående planer med länkar till handlingarna) som tabell och karta; Helsingfors avoindata-WFS har stadens planindex och kaavayksiköt. |
| Island | deiliskipulag / aðalskipulag | Källan *Skipulagsstofnun skipulagsgögn (ArcGIS)*: **Hämta plan** med skipulagsnúmer hämtar plangräns, tomter, byggrätter, restriktioner och trafik (fem lager); `ask:` före numret hämtar ett aðalskipulag med landnotkun-klasser (ÍB, M, VÞ …). En GeoPackage enligt Skipulagsstofnuns mall importeras hel med valet *Hela planen som plan*. |
| Norge | reguleringsplan / kommuneplan | Vektordata kräver Norge digitalt-avtal: ladda ned planen som GeoPackage, SOSI eller GML från Geonorge eller kommunen och importera den hel (tabellerna eller objekttyperna RpOmråde, RpArealformålOmråde, RpBestemmelseOmråde, hensynssoner med flera). SOSI-filen läses med sitt teckensnitt (UTF-8, ISO 8859-10, ND7 med flera), sitt koordinatsystem (KOORDSYS 21–25 = EUREF89 UTM 31–35), kurvor som vänds, hål och bågar; i plan-GML 5.0 hämtas planens namn och id ur objektet Arealplan; originalfilen sparas med datamängden; arealformål-koderna får namn ur den inbäddade kodlistan och färg per huvudformål (bebyggelse gul, sentrum brun, næring lila, samferdsel ljusgrå, grønnstruktur grön, LNFR ljusgrön, sjø blå). DiBK:s WMS `https://nap.ft.dibk.no/services/wms/reguleringsplaner/` kan läggas som bakgrund i kartvyn. |

Koordinater i ETRS89 UTM 32–35, ETRS-TM35FIN, de finska GK-zonerna och ISN93 räknas om till WGS 84. Begränsningar:
Ryhti innehåller planer godkända från 2024 (rikstäckande 2029); isländska planer före 2025 har bara plangräns;
Plandata lagrar bestämmelser som koder och tal, inte som löptext.

## Begränsningar

- 3D-vyn har en plan mark; höjder över nollplanet visas platta tills appen har en höjdmodell (se [Planen i 3D](#planen-i-3d)).
- Boverkets färger anges i föreskrifterna som namn; nyanserna i appen är egna. Symbolbeteckningar (prickmark,
  korsmark med flera) ritas som konturer med beteckning, inte med Boverkets symboler.
- Planbestämmelsebeskrivning, planeringsunderlag och beslutshandlingar följer bara med som text (motiv) respektive
  som uppgifter i planens metadata; dokumenten hämtas inte.
- Areor är planära beräkningar i SWEREF 99 TM; för planer i lokala zoner är felet försumbart.
- Lantmäteriets detaljplans-API kräver nyckel; sökningen och hämtningen därifrån är provade mot specifikationens exempel
  (version 2.2) med egna testdata, inte mot den riktiga tjänsten. Hela planer ur Sundsvalls WFS är provade mot tjänsten.
- Ett avsnitt utan koppling får ingen avsnittstyp i en exporterad GeoPackage-fil, eftersom ÖP-modellen har typen på kopplingen;
  rubriken och texten följer med i Word-filen.
- Exporten skriver avsnitten efter varandra; avsnitt vars bokmärken överlappade i det ursprungliga dokumentet upprepar då text.
- Beslutshandlingar, underlag och externa referenser i den ursprungliga GeoPackage-filen följer inte med i exporten, bara
  beslutets diarienummer och datum.
