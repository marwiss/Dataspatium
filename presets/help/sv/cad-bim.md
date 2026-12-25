# CAD och BIM: byggnadsmodeller och ritningar

Dataspatium öppnar byggnadsmodeller i IFC och ritningar i DXF som ett eget slag av datamängd. Modellen ritas i 3D,
byggdelarna blir en tabell, och egenskaper och mängder går att söka i, räkna på och exportera. Allt sker i webbläsaren:
filen lämnar aldrig datorn. Originalfilen sparas i datamängden och följer med i paket och säkerhetskopior.

## Öppna en modell

Släpp en `.ifc`-, `.ifczip`-, `.ifcx`- eller `.dxf`-fil i Inhämta. Filens uppgifter visas (schema, projekt, program, våningar och
antal per typ), och *Importera* skapar datamängden. Stödet gäller IFC2X3, IFC4 och IFC4X3 i STEP-format. En modell på
cirka 50 MB tar ungefär en kvart minut att importera och öppnas sedan på några sekunder.

### IFC5 (IFCX)

En `.ifcx`-fil (IFC5, som ännu är ett utkast hos buildingSMART) läses med IFClites IFCX-läsare och görs om till en IFC 4.3-fil, så
att tabellerna, 3D-vyn, kontrollerna och Python-verktygen fungerar som för andra modeller. IFCX-filen följer med som bilaga i
datamängden, och uppgifterna visar att modellen kommer från IFCX. Läsaren (8 MB) hämtas första gången som komponent från appens egen
adress på GitHub Pages efter ditt samtycke, kontrolleras mot sin SHA-256 och syns sedan i listan över komponenter; den ingår inte i
ZIP:en. Filen skickas aldrig någonstans: läsningen sker i webbläsaren, och scheman som filen pekar på hämtas inte.

Det som följer med görs på IFC:s egna platser: projektet, platser, byggnader, våningar och rum, elementen med sin klass och sina
trianglar och färger, egenskaperna (IFCX:s egenskaper under `bsi::ifc::prop` blir klassens `Pset_…Common`), mängderna, materialen,
klassifikationer med kod och adress, och georefereringen. En klass som läsaren inte känner blir `IfcBuildingElementProxy` med klassen
som objekttyp. Typer, öppningar och punktmoln räknas men skrivs inte. Samma IFCX-fil ger samma GlobalId varje gång. Författaren i
IFCX-filens huvud skrivs aldrig in.

## Stora modeller från servern

En modell som är för stor att läsa i webbläsaren kan hämtas från Dataregium utan IFC-filen. I källans fillista under *Inhämta →
OpenCDE* har en modell knappen **Stor modell** när servern har geometri-API:t (`ifc_geometry`). Välj detaljnivå: *Hela geometrin* ger
byggdelarnas nät, *Lådor per byggdel* bara en låda var för en snabb överblick. Appen hämtar geometrin som binär glTF, läser den i en
bakgrundstråd och gör en modelldatamängd med en rad per byggdel (id, GlobalId, klass, namn och våning ur serverns namngivna frågor).
Geometrin sparas med datamängden, så 3D-vyn, markering, urval och ärenden fungerar som för en modell ur en fil. Egenskaper och mängder
följer inte med, och det som behöver IFC-filen, som kollisionskontrollen i appen och export av originalet, saknas; serverns krocktest
och frågor går som vanligt. Kortet i Hantera visar *Geometri: Från servern*. **Läs på servern** i inspektören hämtar det valda
elementets attribut från servern, och dess egenskaper där servern ger dem; inget hämtas förrän du trycker. Egenskaperna kommer i
serverns ordning, förekomstens före typens; ett listvärde visas som en lista, och ett sammansatt värde (gränser, tabell, referens)
sägs vara det. Har servern inte skickat alla egenskaper står det under dem.

## 3D-nät utan IFC

3D-nät ur OBJ, STL och glTF blir modeller i 3D utan IFC-fil, en byggdel per objekt (i glTF per nod med ett nät) (se [format.md](format.md)). Stadsmodeller ur CityJSON och CityGML
och terrängmodeller ur LandXML blir det också när du slår på *Som 3D-modell* i importsteget: i CityJSON och CityGML blir varje stadsobjekt en
byggdel med attributen som egenskaper, i den detaljnivå (LoD) du väljer, och i LandXML varje TIN-yta en byggdel med punkter,
trianglar och lägsta och högsta höjd som egenskaper. Ytorna sparas som binär glTF med datamängden och
ritas som en modell från servern: 3D-vyn, markering, urval, dolda byggdelar och export till glTF fungerar, medan mängder, IFC:s
verktyg och kollisionskontrollen i appen inte finns. Filen som lästes sparas med datamängden och exporteras som *Originalfilen*.
Koordinater långt från noll (ett koordinatsystems meter) flyttas till närheten av noll innan de ritas, och flytten står i modellens
fakta (`origin`). Kortet i Hantera visar formatet, till exempel *LandXML 1.2*.

## Punktmoln

LAS-filer (`.las`) blir modeller av punkter i 3D, en del per klass, i stället för en tabell med miljontals rader (se
[format.md](format.md)). Tabellen har en rad per klass med klassens nummer (kolumnen klassificering) och namn, och egenskaperna
antal punkter, visade punkter och lägsta och högsta x, y och z i filens koordinatsystem. I 3D-vyn ritas punkterna två pixlar breda
oavsett avstånd. Ett klick väljer klassen under pekaren, en rad i tabellen markerar klassens punkter, och en klass kan döljas och
färgas som en byggdel; dubbelklick vrider kring punkten närmast pekaren. Färgen väljs när filen läses: RGB, annars klass, annars
höjd, och modellens fakta säger vilken. Högst 2 miljoner punkter visas; fler glesas ut jämnt (var n:e punkt), och fakta säger
hur många som visas av hur många. Punkterna exporteras som glTF med punkter och färger. Mängder, IFC:s verktyg och
kollisionskontrollen finns inte för punktmoln. LAZ packas upp med laz-perf, som hämtas efter samtycke första gången (se
[format.md](format.md)).

## Modellen i Bearbeta

Här läser du modellen: vyerna, tabellen, filtren och uppgifterna. Formen ändras i läget *Rita*, som har samma vyer; knappen *Rita*
överst i vyn öppnar modellen där med samma sak markerad.

Modellen öppnas i en ram utan marginaler, som plankartan: överst namnet med flikarna *3D* (*Ritning* för en DXF-ritning) och *Tabell* och knapparna, sedan 3D-vyn med sin rad. Dra för att vrida, rulla för att zooma mot muspekaren och
högerdra eller Skift-dra för att flytta; på en pekskärm vrider ett finger, och två nyper och flyttar. Dubbelklicka på en byggdel
för att vrida runt just den punkten. *Anpassa till allt* i raden under vyn visar allt som visas; enstaka objekt långt från byggnaden räknas inte med.
Fler sätt att se modellen står under [Vyer och tangentbordet](#vyer-och-tangentbordet).

- **Markera**: klicka på en byggdel i modellen, eller på en rad i fliken *Tabell* eller i tabellen som *Lossa* lägger över vyn
  (se [Bearbeta](bearbeta.md#dokument-bilder-och-kartor)). Markeringen följer åt, och inspektören visar
  typ, våning, material, klassificering, egenskaper och mängder, samt yta och volym mätta på geometrin.
- **Filtrera**: välj typ eller våning, eller sök på namn, material eller egenskap; modellen visar urvalet. När
  modellen har dem kan du också välja system (IfcSystem, som IfcDistributionSystem och IfcBuildingSystem, genom
  IfcRelAssignsToGroup), part (en IfcActor genom IfcRelAssignsToActor, med organisationens namn, annars aktörens beteckning eller
  roll, aldrig en persons namn) och status (Status i byggdelens eller typens Pset_*Common, som NEW, EXISTING och DEMOLISH).
  *Genomskinligt* visar det som filtret lämnar utanför genomskinligt i stället för att dölja det, så att urvalet syns i sitt sammanhang.
- **Tabell**: fliken med alla kolumner som en vanlig tabell med Bearbetas alla verktyg, med den valda byggdelen som markerad rad.
- **Spara som diagram**: vyn med sitt filter och sin kameravinkel blir ett diagram i Visualisera.
- **Färga efter status** i inspektören: byggdelarna får färg efter Status i sin Pset_*Common, ny grön, befintlig i paletten,
  rivs röd och tillfällig gul, och andra värden som projektet använder, till exempel en produktionsstatus, i paletten. Förklaringen
  visar antalet per värde. Byggdelar utan status behåller sin färg, och modellen ändras inte.

Geometrin räknas fram ur originalfilen första gången modellen öppnas i en session, och den används bara för att rita och
mäta. Tabellerna finns kvar även om datorn saknar WebGL, och då visas ett meddelande i stället för 3D-vyn.

### Vyer och tangentbordet

- **Vy-kuben** i hörnet vrider sig med modellen. Klicka på en sida för att se modellen ovanifrån, framifrån, från höger, bakifrån,
  från vänster eller underifrån, och på knappen under kuben för att se den snett ovanifrån. Framifrån tittar längs modellens
  Y-axel, det vill säga mot norr när modellen är ritad med norr uppåt. Vyerna visar det som filtret visar.
- **Ortografisk vy**: knappen med kvadraten växlar mellan perspektiv och ortografisk vy, där byggdelarna inte krymper med
  avståndet. Ovanifrån blir då en planritning och framifrån en fasad. Ett diagram och en viewpoint minns vilken vy det var.
- **Snitt**: knappen med lagren öppnar snittet i inspektören. Dra reglagen för öst–väst, syd–nord och höjd för att skära bort det
  som ligger utanför en låda, eller välj en våning under *Snitt vid våning* för att se den från golvet upp till 1,2 m som en
  planritning. *Ta bort snittet* visar allt igen. Snittet följer med ett diagram och en viewpoint, och en viewpoint från ett annat
  program visar sitt snitt.
- **Zooma till markerade** visar de markerade byggdelarna, och **Visa bara markerade** döljer allt annat så att du kan vrida runt
  dem; klicka igen för att visa allt.
- **Tangentbordet** fungerar när 3D-vyn har fokus: klicka i den eller gå dit med Tabb.

| Tangent | Gör |
|---|---|
| Pilarna | flyttar vyn i små steg |
| Ctrl eller Skift och pilarna | vrider |
| + och − | zoomar |
| F | zoomar till de markerade |
| Home | visar allt |
| 1–7 | ovanifrån, framifrån, från höger, bakifrån, från vänster, underifrån, snett ovanifrån |
| O | växlar ortografisk vy |
| R och Skift+R | vrider modellen medurs och moturs |
| Esc | avmarkerar |

Under 3D-vyn finns samma smala rad som under plankartan: panorera åt vänster, höger, uppåt och nedåt, zooma in och ut,
*Anpassa till allt*, rotera medurs och moturs runt den lodräta axeln, *Markera* (ger 3D-vyn tangentbordet; klicka på en byggdel för
att markera den), *Markera med rektangel*, *Markera flera* och *Avmarkera*. Varje knapp har ett tips med sitt kortkommando.
Knapparna flyttar en tredjedel av vyn, medan pilarna i 3D-vyn flyttar i små steg. En DXF-ritning har en egen rad utan rotation och
markeringsverktyg: panorera, zooma, *Anpassa till allt* och *Avmarkera*.

Överst i egenskapspanelen står listan *Utpekade och markerade*, som i plankartan. När du klickar med *Markera* listas allt som
ligger under punkten genom hela modellen, som i en genomskärning, med det som ligger närmast dig först. Det närmaste är markerat
och ikryssat. *Markera med rektangel* gör att nästa drag ritar en rektangel i stället för att vrida vyn, och allt som rektangeln
rör, också det som ligger bakom, listas och markeras. Kryssa i för att markera något också och kryssa ur för att avmarkera det;
listan står kvar. Med *Markera flera* eller Skift läggs det du klickar på till, och listan växer. Det som är dolt av ett filter
listas inte, och ett snitt skär listan som det skär bilden. Ett nytt klick ger en ny lista, och Esc eller *Avmarkera elementen*
tömmer den. Är ett enda element markerat visas dess uppgifter under listan.

**Välj lika.** Bredvid *Ändra* för ett markerat element finns menyn *Välj lika*. Den markerar alla element som har något gemensamt
med det: *Samma klass*, *Samma typ* (klass och typnamn), *Samma material*, *Samma våning*, eller samma värde på en av dess egenskaper
eller mängder (upp till 15 står i menyn, till exempel Qto_WallBaseQuantities.NetVolume). Ett val som elementet saknar värde för är
grått. Bara det som filtret visar markeras, och en notis säger hur många. De markerade listas i *Utpekade och markerade* och kan
sedan ändras tillsammans med *Ändra de markerade*, användas i Modellera eller bli ett urval med *Använd som urval*.

**Detaljnivå för stora modeller.** Under modellens uppgifter i inspektören väljer *Detaljnivå* om de minsta delarna ska ritas:
*Alla detaljer*, *Utan de minsta delarna* (byggdelar som blir mindre än 2 bildpunkter på skärmen) eller *Bara större delar* (från 6
bildpunkter). Grafikkortet väljer bort delarna i varje bild utifrån byggdelens omslutande klot och avståndet till kameran, så att
skruvar, beslag och små installationsdelar långt bort inte kostar något, och de kommer tillbaka när du går närmare. Det som inte
ritas kan inte heller väljas i vyn. En modell med fler än två miljoner trianglar börjar utan de minsta delarna. Det gäller modeller
ur en fil och stora modeller från servern.

**Geometri: IFC-motorn eller IfcOpenShell.** För en IFC-modell ur en fil väljer *Geometri* i inspektören vem som gör trianglarna.
*IFC-motorn* (IFClite eller web-ifc, se nedan) är snabb och används från början. *IfcOpenShell* gör också det motorn missar, till exempel kantstenar och beläggningar
som sveps längs en linjeföring i IFC4X3, men startar Python (efter samtycke första gången komponenterna hämtas) och tar längre tid.
Mått, filter, markering, snitt och mängder fungerar likadant med båda. Ligger modellen långt från origo, som i SWEREF 99, flyttas
den nära origo för ritningen utan att tappa noggrannhet, och koordinaterna i vyn är fortfarande modellens. Element som IfcOpenShell
inte kunde göra räknas under valet. Valet gäller datamängden tills appen stängs.

**IFC-motor: IFClite eller web-ifc.** Appen har två motorer för geometrin, och båda följer med appen. IFClite, som också läser
IFC5 (IFCX), är förvald; web-ifc finns kvar som alternativ medan de två prövas i praktiken. Under *Hantera → Arbetsyta →
Komponenter → Fler alternativ* väljer *IFC-motor* vilken som gör trianglarna i 3D-vyn, krockkontrollen, dubbletterna och
planerna. En del filer ritas ändå olika: kroppar som ligger i en kontext för planer (Plan) ritar web-ifc men inte IFClite. Kortet
**Jämför motorerna** i Kontrollera gör modellens geometri med båda och visar tid, element, trianglar och minne sida
vid sida, och de element där motorerna skiljer sig: bara hos den ena, i en annan låda (mer än 2 mm isär) eller med en annan area
eller volym (mer än 1 %). Valet och kortet försvinner när web-ifc tas bort.

En stor fil (från 40 MB) delar IFClite in i flera arbetare på en gång, högst fyra, så många som datorns kärnor och minne räcker
till: filen läses igenom en gång och jobben delas ut. Varje arbetare tar ungefär tre gånger filens storlek i minne, så på en
installationsmodell på 176 MB gick det med fyra arbetare på 6–8 sekunder mot 13–14 med en, och web-ifc tog 8–9. När IFClite är
vald finns också *Indelning av rundade ytor*: *Grövre, snabbare* ger färre trianglar i rör och cylindrar (på samma modell en
femtedel färre och en dryg sekund snabbare). Ändringen gäller när en modell ritas nästa gång.

Sammanfattningen av en IFC4X3-modell visar vägen, bron, järnvägen eller hamnen när modellen saknar byggnad, och listar dess
byggdelar, till exempel IfcCourse och IfcKerb.

**glTF och OBJ genom IfcOpenShell.** I Exportera kan en IFC-modell ur en fil också bli *3D-modellen som glTF med byggdelarna
(IfcOpenShell)* eller *3D-modellen som OBJ (IfcOpenShell, ZIP)*. Båda startar Python och gör geometrin med IfcOpenShell, så att också
byggdelar längs en linjeföring kommer med. Varje byggdel blir en egen nod i glTF eller grupp i OBJ med GlobalId som namn, i glTF med
IFC-klassen och namnet som extras, och med en del per material och färg; OBJ:s material ligger i en .mtl-fil bredvid i ZIP:en. Y är
uppåt, som formaten förväntar sig. Ligger modellen mer än 10 km från origo, som i SWEREF 99, flyttas den med hela kilometer så att
millimetrarna behålls, och flytten står i filen: i glTF under `asset.extras.dataspatium.offset`, i OBJ på första raden. Den vanliga
glTF-exporten, en del per färg som i 3D-vyn, finns kvar och kräver inte Python. En stor modell från servern och ett 3D-nät utan IFC
har ingen IFC-fil, och då säger valet vad det kräver.

**Gå och flyg.** Listan *Rörelse* i modellens huvud växlar mellan *Vrid* (som ovan), *Gå* och *Flyg*. När du går står kameran i
ögonhöjd, 1,6 m över golvet under den, och följer golvet när det ändrar höjd: W, A, S och D eller pilarna går och vänder, Skift
springer, och ett drag med musen ser dig om. Utifrån börjar du på det lägsta golvet mitt i det som visas, inifrån där kameran står;
"mitt i" räknas på de flesta byggdelarna, så att en ensam byggdel långt bort inte ställer dig i tomrummet bredvid huset.
Försvinner modellen ändå, tryck F (*Anpassa till allt*).
När du flyger rör du dig fritt, och E stiger och Q sjunker. Väggarna stoppar inte kameran. Tillbaka i *Vrid* fortsätter vyn åt det
håll du tittade.

### Kalkylark

Menyn *Kalkylark* i modellens huvud tar elementen ut till ett kalkylark och läser tillbaka det du ändrat där, matchat på GlobalId.

**Till kalkylark** sparar en Excel-fil (*Till kalkylark (CSV)* en CSV-fil med semikolon och decimalkomma, som Exportera gör) på
din dator. Den tar de markerade elementen, och är inget markerat alla som filtret visar; menyn säger vilket. Varje element är en
rad: först `guid` (GlobalId), sedan `typ` (klassen), `namn`, `beskrivning`, `objekttyp`, `tagg` och `vaning` (våningen), därefter
en kolumn per egenskap med uppsättningen och egenskapens namn, till exempel `Pset_WallCommon.FireRating`. En egenskap från typen
visas där elementet inte har en egen. Kolumner inom hakparentes läses inte tillbaka: `[typnamn]`, mängderna (till exempel
`[Qto_WallBaseQuantities.NetVolume]`) och delarna av en sammansatt egenskap.

**Läs tillbaka** öppnar en dialog där du väljer en fil (Excel, OpenDocument eller CSV) eller en tabell i arbetsytan. Raderna jämförs
med modellen som den är nu, och en rad säger hur många element som ändras, i hur många steg, hur många som är oförändrade och hur
många rader som har ett GlobalId som modellen saknar (de hoppas över, liksom rader utan GlobalId). *Lägg i Ändringar* lägger
stegen i *Ändringar*, där du förhandsvisar och godkänner dem som annat du modellerar; modellen ändras först när du godkänner.

- En tom cell, "–" och "NA" ändrar ingenting, så en egenskap eller ett namn tas inte bort härifrån.
- En ändrad klass blir `change_class` (GlobalId behålls), ändrat namn, beskrivning, objekttyp eller tagg blir `set_attributes`,
  en ändrad våning `assign` och ändrade egenskaper `set_properties`. Element som får samma värden i samma uppsättning delar ett
  steg, med högst 500 element per steg.
- Ett tal förblir ett tal där egenskapen var ett tal (decimalkomma eller decimalpunkt). TRUE, FALSE, sant och falskt blir ja och
  nej. En ny kolumn med uppsättning och namn lägger till egenskapen.
- Ett ändringsset rymmer högst 200 steg. Blir det fler vägras hela kalkylarket; dela upp det eller godkänn det som redan står i
  *Ändringar* först.
- En kolumn som inte kan skrivas tillbaka, till exempel `material`, nämns i raden och läses inte.

## Ärenden ur ett urval

Markera byggdelar i 3D-vyn, till exempel genom ett urval i Söka, med rektangeln eller med *Markera flera*, och tryck **Ärenden till
BCF-fil** under Ärenden i inspektören. Det behövs ingen server. Skriv en rubrik och en beskrivning och välj de fält som granskningen
brukar ha (status, ansvarig part, tilldelad, skede och slutdatum); typen blir Issue. Utan *Ett ärende per byggdel* blir det
ett ärende med vyn som den är som viewpoint, med bilden av vyn och de markerade byggdelarna som komponenter. Med valet får varje
byggdel ett eget ärende vars rubrik följs av byggdelens typ och namn, med en kamera mot byggdelen och den som komponent; de 50 första
får en bild av byggdelen. Högst 500 byggdelar går åt gången. Filen är BCF 3.0 med modellens fil i huvudet och sparas på datorn; den
öppnas i Bonsai och andra BCF-program och kan läsas in i appen som en tabell med ärenden.

## Ärenden från ett CDE

En modell som hämtats från en OpenCDE-server, eller vilken modell som helst när en sådan server finns som källa, kan visa
sina ärenden: knappen *Ärenden* i modellvyn öppnar en panel i inspektören med projektets BCF-ärenden. De som pekar på
byggdelar i den här modellen står först, med status och antal byggdelar. Klicka på ett ärende, så markeras byggdelarna i
3D-vyn och panelen visar beskrivning, ögonblicksbild och kommentarer. Ärendena hämtas när du ber om det och lagras inte i
datamängden; för att räkna på dem sparar du dem som en tabell i Inhämta. Har ärendet en viewpoint med kamera går vyn dit, i perspektiv eller ortografiskt och med sitt snitt.

Med rättigheterna för det går det också att skriva. *Nytt ärende* skapar ett ärende på servern med titel, typ, status och
etiketter ur projektets listor, och vyn följer med som viewpoint: kameran (perspektiv eller ortografisk) med snittet, en ögonblicksbild och de markerade byggdelarna som
komponenter. I ett valt ärende kan du skriva en kommentar, byta status och lägga till den aktuella vyn som en ny viewpoint.
Innan något går till servern går det genom granskningen före delning: personuppgifter i det du skrivit (till exempel en
e-postadress eller ett telefonnummer) maskeras som förval eller behålls, och ögonblicksbilden av vyn följer med eller lämnas
utanför. Bilden granskas inte. En ny status är ett ord ur projektets egen lista, så där frågar granskningen ingenting.
**Foto** i dialogen tar ett foto med telefonens kamera eller väljer en bild (JPEG eller PNG); det följer med ärendet som en egen
viewpoint med de markerade byggdelarna, och fotots metadata (var, när och med vad det togs) tas alltid bort innan det skickas.
Går servern inte att nå sparas ärendet som utkast i webbläsaren, med det som redan kommit fram; panelen visar hur många utkast som
väntar, och *Skicka utkasten* skickar resten när nätet finns, utan att något skickas två gånger.
*Spara som BCF* ger alla projektets ärenden med kommentarer, viewpoints och ögonblicksbilder som en BCF-fil, som verktyg utan
API kan öppna. En BCF-fil går också att läsa in i Inhämta: ärendena blir en tabell, kommentarer och komponenter tabeller bredvid.

*Färga efter status* ger byggdelarna färgen hos sitt mest öppna ärende: rött för öppna, gult för pågående, grönt för avslutade,
med en teckenförklaring under listan. *Spara som tabell* ger projektets ärenden som en tabell med en rad per ärende och byggdel
(typ, namn och våning följer med), som Hantera känner igen som ärenden: kortet *Ärenden* visar läget och skapar dashboarden
*Ärendeläge* med status, typ, ansvarig, prioritet och månad bakom gemensamma filter, och knappen *Visa i modellen* går tillbaka
till panelen. Verktyget *Ärenden* i Analyseras flik Mängder räknar ärenden, öppna ärenden och byggdelar per status, typ,
prioritet, ansvarig, byggdelstyp eller våning ur en sådan tabell, och SQL-startkoden får frågor för kopplingen. *Spara som
diagram* sparar vyn med färgerna som ett modelldiagram, som dashboards, dokument och Publicera visar med teckenförklaring.

Modellens graf på servern ritas och frågas från *Inhämta*, och knappen *IFC-DB* (tidigare IFC-LPG) tar dig dit, se [grafer.md](grafer.md#ifc-db-på-en-dataregium-server).

Grafens modell, relationerna och frågorna från Dataspatiums sida finns i Dataregiums [ifc-db.md](https://github.com/marwiss/Dataregium/blob/main/docs/sv/ifc-db.md).

### Ärendets fält och modellfilen

*Nytt ärende* tar de fält som svensk granskningspraxis frågar efter, alla ur projektets egna listor: typ och status (alltid satta),
prioritet, etikett, ansvarig part, tilldelad, skede och förfallodatum. BCF har inget eget fält för ansvarig part, så den läggs till
som en etikett. Ögonblicksbilden är högst 1 500 bildpunkter på längsta sidan, som BCF anger. När servern låter dig knyter appen
ärendet till modellfilen (BCF API:s `PUT /topics/{guid}/files`): med projektets egen post för den version som modellen hämtades
från, och annars med filens namn, tidsstämpel och IfcProject ur IFC-filens rubrik.

### BCF-filer

Appen skriver BCF-filer enligt BCF-XML 3.0, buildingSMART:s format för ärenden:

- Varje ärende har typ och status, rubrik, datum och författare. Utan typ eller status blir de Issue och Open. Författaren är ditt
  konto på servern när du är inloggad, annars namnet du har angett för kommentarer (*Ditt namn*), annars Dataspatium; appen hittar
  aldrig på ett namn.
- Kommentarer och viewpoints ligger i ärendet, och etiketter, länkar, dokumentreferenser och relaterade ärenden i sina listor. Filen
  har `extensions.xml` med de typer, statusar, prioriteter, etiketter, tilldelade och skeden som den använder.
- Varje ärendes rubrik nämner modellfilen: namnet ur IFC-filens rubrik, filens tidsstämpel och IfcProjects GlobalId, och adressen för
  en modell från en server.
- Ögonblicksbilder är högst 1 500 bildpunkter på längsta sidan; en större bild ritas om i den storleken.
- Dokument, som AI-kontrollens foton, ligger i mappen Documents och står i `documents.xml`.

Appen läser BCF 3.0 och 2.1 från andra program och sina egna tidigare filer. Kommentarer, viewpoints med kamera och snitt,
ögonblicksbilder, markerade, dolda och färgade komponenter och dokument följer med. Läs in en BCF-fil i Inhämta: ärendena blir en
tabell med kommentarer och komponenter i tabeller bredvid, och filen sparas med ärendena så att bilderna och vyerna finns kvar.

### Granskning enligt svensk praxis

I svensk praxis för granskning av modeller med BCF har ett ärende en av sex statusar. Appen känner igen dem i projektets egen
statuslista och ger dem samma färger som andra statusar:

- *Ny kommentar* räknas som öppen, som Open.
- *Ska åtgärdas* och *Ny granskning* räknas som pågående, som In progress: ärendet ska åtgärdas, eller tas upp i nästa granskning.
- *Har åtgärdats*, *Avvisad* och *Godkänd* räknas som klara: Har åtgärdats som Resolved, de andra två som Closed.

Statusarna används bara när projektet på servern har dem i sin lista; appen föreslår dem inte själv. Ett projekt i Dataregium har som
förval Open, In progress, Resolved och Closed, som motsvarar dem som ovan. I Dataregium ställer en administratör in projektets
statuslista (`topic_status`) på projektets sida under `/admin`. Där ger knappen *Använd Praxis statusar* listan de sex statusarna
ovan och lämnar projektets övriga listor som de är. Fälten för ett granskningsärende finns i *Nytt ärende* och under *Fler
alternativ* i AI-kontrollen: rubrik, beskrivning, status, tilldelad, ansvarig part (som etikett), skede och förfallodatum, och
granskaren är den som är inloggad.

### Kontrollplan

Kontrollplanen kan läggas i modellen, så som plan- och bygglagen kräver den från 1 juli 2026 (10 kap. 6 §) och så som Boverket
föreslår i sin rapport om cirkulär ekonomi (förslag B1, ett digitalt kontrollsystem). Planen anger vilka kontroller som görs och
vilka krav de avser, vem som gör dem och hur, vilka anmälningar som görs till byggnadsnämnden och vilka arbetsplatsbesök nämnden bör
göra. Kolumnerna följer kommunernas mallar (till exempel Kalmar, Knivsta och Haninge).

**En kontrollpunkt** görs i 3D-vyn:

1. Öppna IFC-modellen i Bearbeta, markera byggdelarna i 3D-vyn och ställ vyn som den ska visas.
2. Välj *Kontrollpunkt* i verktygsraden och fyll i:
   - vad som kontrolleras (det kritiska momentet);
   - vilka egenskapskrav i 8 kap. 4 § PBL (1–11) kontrollen avser, till exempel 1 bärförmåga eller 2 brand;
   - kravet, till exempel BBR 6:5 eller EKS, och underlaget, till exempel ett ritningsnummer eller en AMA-kod;
   - metoden: okulärt, mätning, provning, provtryckning, foto, besiktning, jämförelse med standard eller egenkontroll;
   - vem som kontrollerar och i vilken roll, skedet och datumet;
   - dokumentationen som tas fram, till exempel mätprotokoll eller kontrollintyg.
3. Välj *Lägg till*. Punkten sparas i modellens datamängd med de markerade byggdelarna, kameran, en eventuell sektion och en bild av
   vyn.

**Riskbedömningen** är det planen bygger på. *Riskbedömning* på kortet går igenom egenskapskraven 1–11, vart och ett med frågan ur
Boverkets checklista för granskning av kontrollplaner, de byggdelar i modellen som hör dit (bärande delar, brandklassade delar, våtrum,
trappor och räcken, klimatskärmen, dörrar, installationer för vatten och avlopp med flera) och vanliga kritiska moment som förslag,
till exempel armering före gjutning, brandtätning av genomföringar, fuktmätning före inbyggnad eller lufttäthetsprovning. Ange för
varje krav om det har kritiska moment och varför inte, och välj de moment som ska bli kontrollpunkter; titeln går att ändra efteråt.
Momenten blir kontrollpunkter om de byggdelarna. Bedömningen sparas med planen, och *Kontroller av planen* säger till när den saknas
eller när ett krav med kritiska moment saknar kontrollpunkt.

**Kortet Kontrollplan** i Kontrollera samlar resten:

- *Projekt och organisation*: fastighet, diarienummer, åtgärd, när ansökan eller anmälan gjordes, start och klart, och personerna
  med roll, initialer, företag, certifikat och vad de projekterat. Datumet för ansökan avgör om lydelsen före eller efter 1 juli
  2026 gäller.
- Under organisationen finns länkar till certifieringsorganens register (Kiwa och RISE), där ett certifikat kan kontrolleras. Ingen
  av dem har något öppet API, så appen hämtar inget själv; sidan öppnas i en ny flik.
- *Kontroller av planen* säger vad som saknas: kontrollpunkter utan vem, hur, krav, egenskapskrav eller dokumentation, att det inte
  finns några anmälningar eller arbetsplatsbesök, att byggherren saknas, och om kontrollansvarig också har projekterat. En
  kontrollansvarig får inte kontrollera utförandet av det hen själv projekterat, så en kontrollpunkt som hen ska kontrollera
  markeras. Med den äldre lydelsen är hur och krav varningar, med den nya fel.
- Raderna med status: *Ej kontrollerad*, *Godkänd*, *Avvikelse*, *Avvikelse åtgärdad* eller *Utgår*.
- *Verifikat* antecknar resultatet: godkänt eller inte, mätvärde och enhet, metod, anmärkning, vem och när, och bilagor som foton,
  protokoll eller intyg. Ett godkänt verifikat gör punkten godkänd, ett underkänt gör den till en avvikelse.
- *Avvikelse* gör ett eget ärende kopplat till kontrollpunkten, med samma byggdelar och vy, åtgärden, vem som rättar och när. När
  avvikelsens verifikat är godkänt är den åtgärdad, och kontrollpunkten med den.
- *Anmälan till nämnden* och *Arbetsplatsbesök* lägger till dem, och ett verifikat på dem säger att de är genomförda, med
  iakttagelserna från besöket.
- *Visa i modellen* öppnar modellen i Bearbeta med punktens byggdelar markerade, sedda från punktens vy.

**Krav ur Boverkets författningssamling.** *Krav ur BFS* på en kontrollpunkt hämtar kravet ur Boverkets författningssamling (BFS)
via dess öppna API, efter ditt samtycke för ändamålet API och värden api.boverket.se. Listan visar författningarna som gällde den
dag ansökan eller anmälan gjordes (i dag om dagen inte är angiven under *Projekt och organisation*), med de som hör till punktens
egenskapskrav först. Ett ärende som söktes före 1 oktober 2026 får alltså Boverkets byggregler (BBR, BFS 2011:6), och ett nyare de
nya föreskrifterna per egenskapskrav, till exempel BFS 2024:7 om brand eller BFS 2026:9 om energihushållning. Övergångsbestämmelserna i
varje författning avgör vad som får tillämpas. Sök på ett ord, välj paragrafen och läs texten, och välj *Använd kravet*. Punkten får
författningen och paragrafen som krav, och texten följer med som vanlig text, med datum för ikraftträdande, när tjänsten uppdaterade
den och när den hämtades. Källan står under texten med en länk: Boverkets författningssamling. Texten i tjänsten saknar rättsverkan,
och den tryckta författningen gäller. I BCF-filen och på servern står texten och källan i beskrivningen, och länken till författningens
dokument som referenslänk.

*Ladda ned BCF* sparar planen som en BCF-fil med ett ärende per rad: typen Kontrollpunkt, Avvikelse, Anmälan till nämnden eller
Arbetsplatsbesök, etiketterna Kontrollplan, egenskapskraven, metoden och rollen, vyn och bilden, verifikaten som kommentarer och
bilagorna som dokument. En avvikelse är kopplad till sin kontrollpunkt. Det BCF saknar plats för står också på en maskinläsbar rad
sist i beskrivningen.

**Dokument och utbytesfil.** *Dokument* gör kontrollplanen som PDF eller Word i en av kommunmallarnas kolumner: Kalmar (vad, typ av
kontroll, kontrolleras mot, vem, dokumentation, skede, datum och signatur), Knivsta (kontrollpunkt, kontrolleras mot, metod, initialer,
dokument, resultat, anmärkning, kvitterat) eller Haninge (vad, kontrollant, metod, kontroll mot, signatur och datum, åtgärd och
resultat). Dokumentet har projektuppgifterna, organisationen, kontrollpunkterna, anmälningarna, arbetsplatsbesöken, avvikelserna,
kontrollerna av planen och ett stycke för byggherrens intygande. Mallarna finns också under Exportera, där de kan kopieras och
ändras. *Ladda ned JSON* sparar planen i utbytesformatet `kontrollplan.json`, som följer informationsmängden i Boverkets förslag om
digitala kontrollplaner (2023) tills ett nationellt format finns. Filen prövas mot sitt schema (`presets/kontrollplan/kontrollplan.schema.json`)
innan den sparas; bilagorna står där med namn, typ och storlek, och deras innehåll finns i BCF-filen. Båda går genom granskningen före
delning, där också namnen i organisationen kan behållas (förval), pseudonymiseras eller tas bort i kopian.

*Skicka till CDE* skickar raderna till en OpenCDE-server, till exempel Dataregium, som BCF-ärenden med vyn och bilden, verifikaten
som kommentarer och bilagorna som projektets dokument med en hänvisning från ärendet. Ärendets typ, status, etiketter, skede och
tilldelade person tas ur projektets egna listor; det som listorna saknar skrivs i beskrivningen i stället. En rad som redan finns på
servern får bara sin nya status, och ett verifikat skickas en gång. *Hämta status* läser ärendenas status på servern och ger raderna
den. Kommer modellen från samma projekt kopplas ärendena till modellens fil.

**Kontrollpunkter ur IDS.** *Ur IDS* gör en kontrollpunkt av varje specifikation i en IDS-fil i arbetsytan, med det den kräver
och metoden *Prövning mot IDS*. Kör IDS-kontrollen på modellen i Analysera (Mängder, IDS-kontroll) och välj sedan *Verifikat ur IDS*: varje
punkt vars specifikation prövades får ett verifikat, godkänt när ingen kontroll underkändes, med hur många som godkändes, när
kontrollen kördes och modellens version. Samma kontroll ger verifikat en gång. Finns ingen kontroll än öppnas den.

**Avfallshanteringsplanen.** *Avfallshanteringsplan* på kortet gör planen enligt 10 kap. 8 a § PBL ur modellens materialinventering
(se [Materialinventering för avfallshanteringsplanen](#materialinventering-för-avfallshanteringsplanen)) som en egen tabell: avfallet
per fraktion i avfallsförordningen med avfallskod ur avfallsförteckningen (kapitel 17), antal byggdelar, massa, volym och area,
byggprodukterna som kan återanvändas med tillverkare och GTIN, och de farliga ämnen modellen anger. Kolumnerna mottagare,
transportör, följesedel och datum fylls i när avfallet lämnas, som Naturvårdsverkets avfallsregister och en följesedel frågar efter.
Tabellen exporteras som andra tabeller, till exempel som Excel, PDF eller JSON. Varje fraktion får också en kontrollpunkt om sorteringen,
med planens massa som underlag; skriv den sorterade massan i kilogram i verifikaten, så säger *Kontroller av planen* till när den
avviker mer än en fjärdedel från planens.

**Byggnadsnämnden.** En kontrollplan som kommer som `kontrollplan.json` läses in under Inhämta. Filen prövas mot sitt schema och vägras
om den inte stämmer; annars blir den en tabell med en rad per kontrollpunkt, avvikelse, anmälan och besök, med projektet, organisationen
och planens egna kontroller sparade bredvid. I Kontrollera visar kortet *Nämndens granskning* frågorna i Boverkets checklista för
granskning av förslag till kontrollplan, var och en besvarad ur planen: riskbedömningen, egenskapskraven 1–11, vad, krav, vem och roll,
hur, när och dokumentation för varje punkt, anmälningar, arbetsplatsbesök och om kontrollansvarig kontrollerar sin egen projektering.
Punkterna som saknar något står under frågan, och antalet öppna avvikelser sist. Planen som BCF-fil läses in som andra BCF-filer, och
en nämnd som är medlem i projektet på servern läser och kommenterar där.

**Inför slutsamrådet.** Under *Dokument* finns också *Sammanställning inför slutsamråd*: alla verifikat med mätvärde, metod,
vem, datum, bilagor och signatur, avvikelserna med åtgärd och status, det som inte är kontrollerat, arbetsplatsbesöken med
iakttagelser och anmälningarna, och *Utlåtande från kontrollansvarig (utkast)*: ett utkast ur planen med den kontrollansvariges namn och
certifikat, hur många punkter som är godkända, avvikelserna och vad som inte är klart, och besöken. Utkastet är ett stöd; utlåtandet är
den kontrollansvariges eget och ska läsas igenom, ändras och undertecknas.

**På byggplatsen.** *Till telefonen*, *Från telefonen* och *QR-koder* tar kontrollplanen till Dataspatium Mobil och tillbaka, se [mobil.md](mobil.md#kontrollplanen-på-byggplatsen).

**Kontrollplaner i Dataregium.** En server som har Dataregiums tillägg för kontrollplaner (`extensions.kpl`) ger mer:

- Kortet visar din roll i projektet efter *Skicka till CDE* eller *Hämta status*, till exempel *utförare*, som bara når de
  kontrollpunkter som är tilldelade dig.
- Det som BCF saknar plats för sparas också på servern för varje kontrollpunkt: egenskapskraven, kravet med författning och paragraf,
  metoden, skedet, underlaget, dokumentationen, mätvärdet med enhet ur det senaste verifikatet och certifikatnumret för den som
  kontrollerar. Uppgifterna skickas bara när de skiljer sig från serverns, och med serverns version (ETag), så att en ändring som
  någon annan gjort under tiden inte skrivs över.
- Varje verifikat som skickas signeras av servern åt dig som skrev det, en gång. *Hämta status* prövar signaturen med serverns
  publicerade nyckel (Ed25519) och jämför det signerade med det appen skickade: kommentarens text, kontrollpunkten och nyckeln. Verifikatet
  får märket *Signerad och verifierad*, *Signaturen stämmer inte* eller, i en webbläsare utan Ed25519, *kan inte verifieras i den här
  webbläsaren*.
- En server som ger sina nycklar som en JWK-uppsättning signerar i öppna standarder i stället: servern lägger varje verifikats
  signatur som ett BCF-dokument (`<kommentarens guid>.jws`, en JWS med EdDSA) som ärendet refererar till. *Hämta status* hämtar den
  med BCF API och prövar den mot serverns nycklar, mot kommentarens text och mot bilagornas SHA-256. När modellen skickas som ny
  version med kontrollplanen gör appen först kontrollplanens eget ärende, med etiketten Kontrollplan och kontrollplanens GlobalId
  som guid, och servern signerar versionen där; *Hämta status* prövar också versionernas signaturer. Signaturen står sedan i
  modellens IFC vid verifikatets IfcApproval, så att de andra parterna kan pröva den med *Pröva signaturerna*, bara mot en server
  de är inloggade på. En signatur som inte stämmer förs inte vidare.
- En administratör kan göra ett nytt projekt med mallen *Kontrollplan PBL* under Administration, som ger projektet listorna för en
  kontrollplan.
- När modellens version publiceras kan byggnadsnämndens beslut följa med: diarienummer och beslutsdag.

Innan något lämnar appen, till servern eller i BCF-filen, går raderna genom granskningen före delning. Den visar hur många som går
och vart, och låter dig välja för kopian: namnen under Vem och i verifikaten pseudonymiseras (förval), tas bort eller behålls,
personuppgifter i texterna och anmärkningarna maskeras (förval) eller behålls, och bilderna och bilagorna följer med eller tas bort.
Bilderna och bilagorna granskas inte. Valen gäller bara kopian; kontrollplanen i modellen ändras inte. Ett pseudonymiserat namn
finns inte i projektets användarlista och skrivs därför i beskrivningen.

Namnen, verifikaten och bilagorna lagras bara i modellens datamängd. Delas datamängden visar granskningen före delning
kontrollplanens tabeller med personuppgifter, som du kan behålla, maskera eller ta bort i kopian.

## Tabellerna

| Tabell | Innehåll |
|---|---|
| `data` | En rad per byggdel, rum och våning: id, guid, typ, kategori (byggdel, rum, struktur), namn, beskrivning, objekttyp, tagg, vaning, typnamn, material, klassificering, egenskaper och mängder som JSON |
| `_properties` | En rad per egenskap: id, uppsattning, namn, varde, tal, enhet, kalla (objekt eller typ) |
| `_quantities` | En rad per mängd i SI-enheter: id, uppsattning, namn, varde, slag (langd, area, volym, vikt, tid, antal), enhet |
| `_entities` | Filens icke-geometriska entiteter med råa attribut: id, typ, attribut |

Egenskaper som bara finns på byggdelens typ räknas med och är märkta med `typ`. Mängder räknas om till meter,
kvadratmeter, kubikmeter och kilogram med hjälp av projektets enheter. Öppningar och anslutningsportar är inte byggdelar
och finns bara i `_entities`.

Tabellerna går att fråga med SQL i Analysera:

```sql
SELECT d.vaning, d.typ, count(*) AS antal, sum(q.varde) AS volym
FROM data d JOIN _quantities q ON q.id = d.id
WHERE q.namn = 'NetVolume'
GROUP BY 1, 2 ORDER BY 1, 2
```

I R och Python ger `dm_read()` byggdelarna, `dm_read_properties()` egenskaperna och `dm_read_quantities()` mängderna.

## Fliken Mängder i Analysera

- **Sammanfattning**: filens uppgifter och innehåll.
- **Mängder**: antal, längd, area, volym och vikt grupperat på typ, våning, material, typnamn eller klassificering.
  Källan *Filens mängder* tar ett värde per byggdel och slag: nettomått före andra och bruttomått sist, så att en vägg
  inte räknas två gånger. Källan *Mätt på geometrin* räknar på trianglarna och fungerar även när filen saknar mängder.
  Då ger den per grupp *längd* längs byggdelens huvudriktning (en väggs eller balks längd), *höjd* lodrätt (summerad blir den
  pelarnas längd), *sidoyta* som en sida av de lodräta ytorna (en väggs sidoarea, netto efter dörrar och fönster), *planyta* sedd
  uppifrån (ett bjälklags eller rums yta), *yta* som hela ytan runt byggdelen och *volym*. Huvudriktningen är den som de största
  lodräta ytorna står vinkelrätt mot, och längden läses längs en av 16 fasta riktningar, så den kan bli högst en halv procent för
  kort. Sneda och böjda byggdelar och öppna skal ger ungefärliga värden.
- **Mängdlista**: varje mängdnamn i filen per typ, med summa. Här ser du exakt vad filen anger.
- **Egenskaper**: vilka värden en egenskap har, och hos hur många byggdelar av varje typ.
- **Entiteter**: hur många entiteter av varje slag filen består av.
- **IFC-graf**: modellen som graf i IFC-DB:s form, gjord i webbläsaren, se *IFC-grafen utan server* nedan.
- **Klimatdeklaration**: en preliminär klimatdeklaration ur modellen per kategori och skikt, se *Preliminär klimatdeklaration* nedan.
- **Materialinventering**: underlag för avfallshanteringsplanen ur modellen, med byggprodukter som kan återanvändas, avfallet per
  fraktion och skikt och de farliga ämnen modellen anger, se *Materialinventering för avfallshanteringsplanen* nedan.

Varje resultat kan sparas som datamängd.

**Mängdlistan följer modellen.** En tabell ur *Mängder* som sparas som datamängd vet vilken modell, vilka grupper och vilken
källa den räknades ur, och modellfilens SHA-256. I Hantera har den kortet *Mängdlista ur modellen*, som säger om modellen har
ändrats sedan listan räknades. *Räkna om* räknar mängderna igen ur modellen som den är nu och kör stegen du lagt till i Bearbeta
igen, till exempel ett nytt kolumnnamn eller ett filter; listan behåller namn och logg. Mängder som kopieras till ett kalkylark
tappar sin version, men listan gör det inte.

**IFC-grafen utan server.** Fliken *IFC-graf* gör samma graf av modellen som IFC-DB gör i en servers databas, men här i
webbläsaren och utan server. Varje instans som inte är geometri blir en nod med sin klass och alla överklasser som etiketter, så
en IfcWallStandardCase hittas också som IfcWall, IfcProduct och Entity. Varje hänvisning blir en relation som heter som attributet
med versaler och understreck (`RELATED_OBJECTS`, med `position` i listan), och varje inverst attribut blir en relation åt andra hållet
(`IS_DECOMPOSED_BY`, `CONTAINS_ELEMENTS`, `IS_DEFINED_BY`). Typade värden får typen bredvid sig (`NominalValue__type`). Geometrin är
inte med; en hänvisning till den behåller STEP-numret, till exempel `Representation__step`. IfcOwnerHistory hänger bara på
IfcProject. Grafen sparas som en ny datamängd och väljs, så att fliken Graf visar den; där går samma Cypher som mot servern att ställa.
Tillbaka på modellen öppnar *Öppna grafen* den igen. Till exempel:

```cypher
MATCH (s:IfcBuildingStorey)-[:CONTAINS_ELEMENTS]->(:IfcRelContainedInSpatialStructure)-[:RELATED_ELEMENTS]->(e:IfcElement)
RETURN s.Name, count(*) AS byggdelar
```

Schemat (IFC2X3, IFC4 och IFC 4.3) läses ur IFClites schematabeller, som följer med appen i dess validering; IFC4X1 och IFC4X2 läses som IFC 4.3.
Grafen är en ögonblicksbild: ändras modellen gör du grafen igen.

## IfcOpenShell i appen

Appen kan läsa, kontrollera och ändra IFC-modeller med IfcOpenShell, samma bibliotek som Dataregium bygger på. Det
körs i Python i webbläsaren, hämtas första gången det används (cirka 13 MB, efter ditt samtycke för komponenter) och sparas
sedan i webbläsaren. Inget skickas någonstans; modellen lämnar inte datorn.

Ändringsseten (från AI-panelen och verktygen under *Modellera*), modellens topologi och skyddet av STEP-id utförs av en gemensam kärna,
[ifc-model-ops](https://github.com/marwiss/IFC-Model-Ops), som också Dataregium bygger på: samma steg ger samma modell i appen och på
servern. Uses ifc-model-ops, <https://github.com/marwiss/IFC-Model-Ops>, licensed under AGPL-3.0-or-later (se *Licenser*).

**I Analysera, fliken Mängder**, har en IFC-modell fem verktyg till:

- **Validering** kontrollerar modellen mot sitt IFC-schema: attribut, typer och referenser, valfritt även schemats regler.
  Fynden kan sparas som datamängd. Under *Motor* väljer du vem som prövar: *IFClite* gör det i webbläsaren utan Python, med alla
  regler i EXPRESS-schemana för IFC2X3, IFC4 och IFC 4.3 (WHERE-, UNIQUE-, INVERSE- och globala regler), och *IfcOpenShell* gör det
  i Python, som hämtas första gången. IFClite är förvalt. På 142 riktiga filer gav båda samma fynd för varje regel, utom att
  IfcOpenShell felaktigt underkänner vikterna i rationella B-spline-ytor och att IFClite dessutom hittar samma punkt två gånger i
  en lista som kräver unika punkter. Andra scheman, till exempel utkasten till IFC 4.3, prövas bara av IfcOpenShell.
- **Rumslig struktur** visar projekt, tomt, byggnad, våningar och rum som ett träd med antal element per del.
- **Egenskapsmängder** ger alla egenskapsmängder för en elementtyp som en bred tabell: en rad per element, en kolumn per
  egenskap (`Uppsättning.Egenskap`), valfritt även mängdsatserna.
- **IFC-urval** hämtar element med IfcOpenShells urvalsspråk, till exempel `IfcWall, Pset_WallCommon.FireRating=EI60` eller
  `IfcElement, material=Betong`.
- **Geometrimått** mäter volym, yta och omslutande låda per element på geometrin (OpenCASCADE). Långsamt för stora modeller.
- **IDS-kontroll** kontrollerar modellen mot en IDS-fil (buildingSMART Information Delivery Specification) med
  ifctester, IfcOpenShells egen kontrollant: välj .ids-filen, så får du en rad per krav och element med godkänd, underkänd eller
  ej tillämpligt och orsaken, samt en sammanräkning. Filen stannar i webbläsaren. ifctester följer med appen utan sin webbapp,
  så inget hämtas utöver Python självt.
  Under *IDS i appen* väljer du i stället en av appens egna IDS-filer, till exempel *Avfallshantering* (se *Materialinventering för
  avfallshanteringsplanen*), som prövas på samma sätt; *Spara IDS-filen* sparar den valda på datorn. En IDS-fil som hämtats i Inhämta (slaget IDS) står i
  samma lista, och Kontrollera öppnar verktyget med den vald.
  För en modell som hämtats ur ett projekt på en server hämtar *Projektets IDS* den IDS-fil som projektets krav (PIR) anger för
  modellens filtyp, i sin senaste version, och kör kontrollen med den; organisationens krav (OIR och AIR) som når projektet med en
  egen IDS-fil räknas med, och deras fil hämtas från organisationen, vilket kräver att du är medlem där. Har projektet flera sådana
  krav väljer du bland dem. Ingen
  hänvisning till kravet skrivs i IFC-filen: det är projektets krav som säger vilken IDS som gäller. Har projektet inget sådant krav
  säger appen det, och du väljer en IDS för hand.
  Den senaste IDS-kontrollen här, också den i *Redo för bygglov*, sparar vilka krav varje element inte uppfyller. När du väljer ett
  element i Bearbeta visar inspektören under **Krav som inte uppfylls** dess krav med orsaken, eller att det uppfyller dem, och vilken
  IDS-fil och när kontrollen kördes. Kör kontrollen igen efter en ändring; modellen ändras inte av den.

**I Bearbeta** har modellen två åtgärder under *Åtgärder* (knappen finns i modellvyn och i tabellvyn), i gruppen *Modell*:

- **Skriv tabell till modellen** skriver en tabells värden in i modellen. Raderna matchas på GUID; kolumnerna `Name`,
  `Description`, `ObjectType` och `Tag` (eller `namn`, `beskrivning`, `objekttyp`, `tagg`) blir attribut, och kolumner som
  `Pset_WallCommon.FireRating` blir egenskaper (uppsättningen skapas om den saknas). Arbetssättet: spara *Egenskapsmängder*
  som datamängd, redigera den i Bearbeta och skriv tillbaka.
- **Python på modellen** kör en funktion `step(model)` med IfcOpenShells API på hela modellen.

Båda är steg i receptet: den ändrade modellen blir datamängdens nya innehåll (originalfilen byts och tabellerna byggs om),
steget loggas och kan ångras, och originalfilen är alltid den aktuella versionen när du exporterar modellen eller skickar den
till ett CDE. En modell från Dataregium kan i stället skicka ändringarna som ett ändringsförslag, se [Dela](dela.md#till-cde).

**I Python** (fliken Python i Analysera och kodceller i anteckningsboken) öppnar `dm_ifc("namn")` modellen som en
`ifcopenshell.file`. Hjälparna `dm_ifc_elements`, `dm_ifc_psets`, `dm_ifc_tree`, `dm_ifc_validate`, `dm_ifc_select` och
`dm_ifc_geometry` ger tabeller, `dm_ifc_set(model, df)` skriver en tabell in i modellen och `dm_ifc_write(model, "namn")`
skickar modellen till appen som en ny datamängd; se [Python i Dataspatium](python.md). Verktygen i Analysera och Python ändrar
aldrig datamängden; bara åtgärderna i Bearbeta ger en ny version. `dm_changeset("namn")` bygger i stället steg med samma
operationer som AI:n, och `preview()` lägger dem i modellens ändringsset i Rita, där du förhandsvisar och godkänner dem; se
[Python i Dataspatium](python.md#ändringsset-med-modelleringens-operationer). Alla operationer med argument och gränser står i
[Modelleringens operationer](modelloperationer.md).

IfcOpenShell är LGPL-3.0 och hämtas oförändrat som pinnade hjul från IfcOpenShells egen förteckning, se [Licenser](licenser.md).

## Validera modellen

Kortet **Validera modellen** i Hantera samlar kontrollerna av en IFC-modell, med det senaste resultatet av varje.

- **Serverns kontroll** finns för en modell som hämtats som dokumentversion från ett CDE. Dataregium (från 3.0.0) kontrollerar
  varje uppladdad IFC-fil mot IFC-schemat och, när servern har dem installerade, mot buildingSMART:s regler (ifc-gherkin-rules), och
  lägger resultatet i versionens metadata. *Hämta serverns kontroll* läser det: inga fynd, fynd som bara är varningar, fynd med fel,
  väntar på kontroll eller kunde inte kontrolleras, och när och med vilka regler. Appen frågar servern först när du trycker på
  knappen. Finns det fynd visar *Visa fynden* serverns rapport: antal fynd och fel, vilka kontroller som gjordes och vilka regler som
  inte kunde köras, och varje fynd med sin regel, sin instans (`#123`) och elementets GlobalId. *Markera i modellen* markerar sedan
  elementen i modellvyn i Bearbeta, och *Spara som tabell* sparar fynden som en tabell med kolumnerna `kind`, `rule`, `severity`, `message`, `step_id`, `global_id` och `attribute`.
  Rapporten hämtas med samma inloggning från en adress som appen själv bygger på samma server; en adress ur metadata följs aldrig.
- **IDS-filer som gäller projektet**: kontrollerar servern också filen mot projektets IDS-dokument (den senaste versionen av varje dokument vars
  namn slutar på `.ids`), visar rapporten hur många specifikationer som godkändes, inte godkändes eller inte gällde filen, och vilka som
  inte godkändes, med dokumentets namn och antal fynd. Ett IDS-dokument som inte kunde läsas står bland reglerna som inte kunde köras.
  IDS-filerna i organisationens krav (OIR och AIR) som når projektet prövas med, och deras specifikationer står med kravets nivå, kod
  och rubrik.
- **Det som inget GlobalId når**: hittar serverns kontroll graph instanser som inget med ett GlobalId når, visar rapporten knappen
  *Ta bort det som inget GlobalId når*. Servern föreslår då, efter din bekräftelse, ett ändringsset som tar bort dem; förslaget
  blir ett ärende som prövas och godkänns som andra, och versionen behåller allt.
- **Kontroller här** visar den senaste *Validering*, *IDS-kontroll* och kollisionskontroll som körts i appen, och knapparna öppnar
  dem i Analysera. Resultaten sparas i appens inställningar, inte i datamängden.

Fynden gäller filen som den laddades upp, och servern stoppar aldrig en fil för dem. En fil vars fynd bara är varningar räknas som
giltig av buildingSMART:s valideringstjänst. Har servern ingen sådan kontroll säger kortet att servern inte har kontrollerat
versionen.

## Projektprofil

Kortet **Projektprofil** i källans vy under *Inhämta → OpenCDE* visar det valda projektets profil: projektets IDS-dokument (filer med
ändelsen `.ids` bland projektets filer) och de bSDD-ordböcker du valt för projektet, sparade i den här webbläsaren per server och projekt.

- **Skriv IDS med AI** skriver en Information Delivery Specification ur en beskrivning i ord. Välj leverantör, den modell kraven ska
  prövas mot och beskriv kraven. AI:n lämnar filen till appen, som kontrollerar den (först formen, sedan med ifctester mot modellen,
  i Python i webbläsaren) och svarar med felet att rätta eller med utfallet per specifikation. Det går varv för varv tills filen går
  att köra, högst fyra varv, och kraven mjukas aldrig upp för att gå igenom. Resultatet kan sparas som `.ids`-fil eller laddas upp
  till projektet som ett dokument.
- **Sök i bSDD** slår upp klasser i buildingSMART Data Dictionary efter samtycke för värden `api.bsdd.buildingsmart.org`, i de valda
  ordböckerna eller alla; *Ordböcker* listar ordböckerna så att du kan lägga till dem i profilen. bSDD svarar bara webbplatser som
  buildingSMART har registrerat, så uppslaget kräver bryggan på den egna datorn, startad med
  `--allow-host api.bsdd.buildingsmart.org`, och *Hämta via bryggan* under *Internetåtkomst* i Hantera. I *Ändra med AI* kan AI:n söka med
  verktyget `search_bsdd` och klassificera byggdelar med `set_classification`, som skrivs som `IfcClassificationReference` i
  ändringssetet du godkänner.
  `search_bsdd` söker bara i fria ordböcker vars licens har lästs (IFC 4.3, Uniclass 2015 och ETIM 10.1) och svarar med ordbok och
  licens för varje klass, och `set_classification` skriver systemets utgåva, utgivare och adress på dess `IfcClassification`.

Serverns buildingSMART-regler visas på kortet *Validera modellen* i Hantera; välj en regel i listan bredvid *Markera i modellen* för att
markera bara de byggdelar som den regeln träffar.

## Kollisionskontroll

Verktyget **Krockar** i Analysera (fliken Mängder) hittar byggdelar som går in i varandra eller kommer för nära varandra. Det
arbetar på samma trianglar som 3D-vyn visar, i en egen tråd, och behöver varken Python eller nät.

- **Mängd A och mängd B** är alla byggdelar eller en typ, till exempel kanaler mot balkar. B kan ligga i samma modell eller i en annan
  modell i samma projekt, och modellerna måste då dela koordinatsystem. Öppningar räknas inte.
- **På servern**: för en modell från Dataregium (från 3.0.0, när servern har kollisionskontrollen påslagen) väljer *Var* om appen
  räknar själv eller om servern gör samma kontroll av versionerna. Servern arbetar i en kö; appen väntar och visar rapporten som
  sin egen, med samma tabell, markering och BCF-fil, och *Skicka som ärenden* låter servern göra ärendena med en viewpoint var.
  Den andra modellen ska då vara en version i samma projekt.
- **Skärning** räknar par där det ena elementet når in i det andra djupare än toleransen (2 mm om inget annat anges). Djupet mäts som
  hur långt in i det andra elementet hörn och kanter når, så ytor som bara möts räknas inte. *Inneslutning* är ett element som ligger
  helt inne i ett annat.
- **Fritt avstånd** räknar par som är närmare varandra än avståndet (50 mm om inget annat anges), skärningar inräknade.

Resultatet är en tabell med båda elementens id, GlobalId, typ och namn, slaget, djupet eller avståndet i millimeter och en punkt i
modellens egna koordinater. Därifrån:

- *Markera i modellen* markerar elementen i modellvyn i Bearbeta.
- *Spara som BCF* sparar ett ärende per kollision i en BCF-fil, med en vy som tittar på punkten och båda elementen markerade och
  färgade. Kamera och punkt står i modellens koordinater med Z uppåt, så andra BCF-verktyg visar samma plats.
- *Skicka som ärenden* skapar ärendena direkt i projektet på servern genom BCF API, för en modell som hämtats från ett CDE. Där ser
  alla klienter dem, till exempel Bonsai.
- *Skapa datamängd* sparar tabellen.

Det senaste resultatet står på kortet Validera modellen i Hantera, med om det gjordes i appen eller på servern. Mätningen förutsätter slutna ytor: ett element med öppna eller
trasiga ytor kan ge osäkra djup. Böjda ytor är uppdelade i trianglar, så en tolerans under någon millimeter blir osäker. Element som 3D-vyn inte kan rita är inte med, och resultatet säger hur många de är; i en provmodell från Tekla gällde det alla armeringsjärn.

## Preliminär klimatdeklaration

Verktyget **Klimatdeklaration** i Analysera (fliken Mängder) räknar fram en preliminär klimatdeklaration ur modellen: klimatpåverkan för
A1–A3, A4 och A5 i kg CO₂e per kategori och per skikt i byggnaden. Det är ett underlag i projekteringen, inte en deklaration att
registrera hos Boverket.

**Kategori och skikt.** Varje byggdel får en av Boverkets fyra kategorier (bärande konstruktionsdelar – grundläggning, bärande
konstruktionsdelar – övriga, klimatskärm, innerväggar) eller *Ingår inte*, och ett av byggnadens sex skikt enligt Boverkets rapport
2024:26: 1 plats och grundläggning, 2 stomme och övriga bärande konstruktioner, 3 klimatskärm, yttertak och fasad, 4 tekniska
installationer, 5 innertak, innerväggar och ytskikt inomhus, 6 fast inredning. Reglerna läser bara IFC-klassen, PredefinedType
(byggdelens eller typens) och LoadBearing och IsExternal i Pset_*Common; ingen klassifikation läses. De följer Boverkets lista över
byggdelar som ingår: pålar, markarbeten, installationer, fast inredning, flyttbara innerväggar, invändiga ytskikt och solavskärmning
ingår inte; trappor, ramper och räcken är bärande; innertak, undertak och innerdörrar hör till innerväggarna. Kolumnen *Regel* visar
vad som avgjorde.

- **Osäker**: byggdelen ingår men kategorin är osäker, till exempel en innervägg utan LoadBearing eller en dörr utan IsExternal. Den
  räknas i den kategori som står och listas under *Att avgöra*. En yttervägg är klimatskärm oavsett LoadBearing.
- **Kan inte avgöras**: reglerna kan inte säga om byggdelen ingår, till exempel ett proxyelement eller solceller (som ingår bara när
  de är integrerade i tak eller fasad). Den räknas inte förrän du har avgjort den.
- **Härledd IsExternal**: när filen inte anger IsExternal får en dörr eller ett fönster värdet från väggen den sitter i. *Härled
  IsExternal* läser byggnadens topologi med appens Python, som startar då (första gången hämtas dess komponenter efter ditt samtycke):
  väggarna längs en vånings yttre gräns är yttre, och på en sluten våning är rummens övriga väggar inre. Regeln säger när ett värde är
  härlett.
- En sammansatt byggdel, till exempel ett tak av takplattor, räknas i sina delar, och en del som reglerna inte kan avgöra tar
  helhetens kategori. En glasvägg inne i byggnaden, en glasfasad (IfcCurtainWall) med IsExternal falskt i filen eller ur topologin,
  tar sina poster, reglar och glas med sig till innerväggarna, medan en del som reglerna lägger utanför klimatskärmen, till exempel
  en list eller en bärande stolpe, behåller sin kategori; i en yttre glasfasad, och i en utan IsExternal, är posterna, reglarna och
  glasen klimatskärm.

Under **Att avgöra** väljer du kategori för en hel grupp byggdelar med samma klass, typ och regel. Valet sparas per byggdel (GlobalId)
i webbläsaren tills du låter reglerna avgöra igen.

**Skriv i modellen** lägger de avgöranden som har en plats i IFC som steg i *Ändringar* i Rita, där du förhandsvisar och
godkänner dem: IsExternal som härletts ur topologin eller väggen, och det ditt val av kategori säger om IsExternal och LoadBearing i
byggdelens egen Pset_*Common. Ett värde skrivs bara där filen saknar det, och ett val bara när reglerna med värdet avgör samma
kategori säkert: en innervägg som du gör bärande får LoadBearing sant och IsExternal falskt, en dörr i klimatskärmen IsExternal sant.
Därefter avgör reglerna samma sak ur filen, också i andra program. Resursen du har valt i klimatdatabasen för ett material
blir materialets resurs i ett bibliotek (IfcLibraryReference, med databasens version i adressen), och produktens densitet blir
materialets MassDensity i Pset_MaterialCommon där filen saknar den. Val som IFC saknar plats för, som *Ingår inte*, stannar i
webbläsaren, liksom förslag som du inte har godkänt.

**Mängder.** Volym, area och vikt tas ur filens mängder, nettomått före bruttomått och väggens sidoarea. Har filen inga mängder räknas
volymen ur geometrin när byggdelen är en enkel extrudering: profilens area gånger djupet (rektangel, cirkel, I-profil, polylinje med
flera), också genom typens representation och före en klippning. Öppningar dras då inte av, och kolumnen *Mängdens källa* säger det.
Dörrar och fönster räknas per kvadratmeter ur sina mått. En byggdel med materialskikt delas per material efter skiktens tjocklek.
Annars har raden ingen mängd och räknas inte.

**Klimatdata.** *Hämta klimatdatabasen* hämtar Boverkets klimatdatabas (cirka 0,9 MB) från api.boverket.se efter ditt samtycke för
API-hämtning och sparar den i webbläsaren; inget om modellen skickas. Under *Material och resurser* väljer du en resurs för varje
material. Förslagen bygger först på materialets kategori i IFC (IfcMaterial.Category, till exempel concrete, steel, wood, glass eller
gypsum) och sedan på namnet; dörrar och fönster föreslås efter typens namn. *Godta förslagen* sparar förslagen som dina val, som
gäller alla modeller. Klimatpåverkan är massan (volymen gånger densiteten eller arean gånger vikten per kvadratmeter) gånger
databasens värden för A1–A3, A4 och A5 (spill). Boverket anger att klimatdata för byggprodukter är konservativt satta, cirka 25
procent över genomsnittet; verktyget räknar med det konservativa värdet och visar det typiska på begäran.

Varje vy kan sparas som datamängd. Källa: Boverket, klimatdatabasen (öppna data, se [licenser.md](licenser.md)).

## Materialinventering för avfallshanteringsplanen

Verktyget **Materialinventering** i Analysera (fliken Mängder) sammanställer det modellen vet som underlag för
avfallshanteringsplanen. Enligt PBL 10 kap. 8 a §, som gäller sedan den 1 juli 2026, ska byggherren se till att det finns en
avfallshanteringsplan med uppgifter om

1. vilka byggprodukter som kan återanvändas och hur de tas om hand, och
2. vilket avfall åtgärden kan ge upphov till och hur det tas om hand, särskilt hur byggherren avser att möjliggöra a)
   materialåtervinning av hög kvalitet och b) säker hantering och avlägsnande av farliga ämnen.

Planen behövs inte när det är uppenbart att den inte behövs, och kontrollansvarig har samma uppgift för den som för kontrollplanen.
Boverket föreslog planen i rapport 2024:26 under namnet resurshushållningsplan. Verktyget ger underlaget; planen och bedömningarna
är byggherrens. Vyerna följer bestämmelsens två punkter.

**1. Byggprodukter som kan återanvändas.** Byggdelarna med en typ, de med produktdata först: tillverkare (Manufacturer), modell
(ModelLabel) och GTIN (GlobalTradeItemNumber) ur Pset_ManufacturerTypeInformation, helst på typen, och serienummer (SerialNumber)
och streckkod (BarCode) ur Pset_ManufacturerOccurrence på byggdelen. GTIN:ets kontrollsiffra prövas enligt GS1; ett fel visas men
rättas aldrig. Varje rad har skiktet i byggnaden, materialen, fraktionerna och de farliga ämnen modellen anger. IFC2X3 har inget
GTIN.

**2 a. Avfall per fraktion och per skikt och fraktion.** Varje material i varje byggdel får en avfallsfraktion enligt
avfallsförordningen 3 kap. 10 §, som utöver farligt avfall kräver att trä, mineral (betong, tegel, klinker, keramik och sten),
metall, glas, plast och gips sorteras ut. Fraktionen tas först ur materialets kategori i IFC (IfcMaterial.Category, till exempel
concrete, steel, wood, glass, gypsum eller plastic) och annars ur materialets namn (betong, limträ, gipsskiva, isolerglas och
liknande, på de nordiska språken och engelska). Mineralull, glasull och stenull hör varken till mineral eller glas, och kompositer
som glasfiberarmerad plast, namn som anger flera fraktioner (trä/aluminium) eller ingen och byggdelar utan material blir *Övrigt /
avgörs*. Kolumnen *Regel* visar vad som avgjorde. Summorna ger byggdelar, rader, volym, area och massa per fraktion, och per skikt i
byggnaden (klimatdeklarationens sex skikt) och fraktion. Ingen klassifikation läses.

**2 b. Farliga ämnen.** Bara det en egenskap i modellen säger: en egenskap vars namn eller uppsättning gäller farliga ämnen eller
farligt avfall (till exempel Pset_EnvironmentalImpactValues.HazardousWaste, eller en egen uppsättning med asbest eller PCB) och vars
värde säger ja, på byggdelen, typen eller materialet. IFC 4.3:s uppsättning för risker, Pset_Risk, räknas när RiskType anger ett
ämne (asbest, bly, kemiska ämnen, farligt damm, kvartsdamm eller annat i materialet), så som fältet *Farligt ämne* i *Ändra* skriver
det; NatureOfRisk står då i samma rad. Risker i arbetet, till exempel fall, räknas inte. Appen gissar aldrig. Anger modellen inga
farliga ämnen säger verktyget det, och en inventering av farliga ämnen behövs ändå.

**Alla byggdelar och material** är raderna bakom summorna: mängden, materialets kategori, tjockleken, fraktionen med regeln,
skiktet, densiteten och massan.

**Mängder och massa.** Mängderna är klimatdeklarationens: filens mängder, annars geometrin för enkla extruderingar, och en byggdel
med materialskikt delas efter skiktens tjocklek; dörrar och fönster räknas här per material. Massan är filens vikt, annars volymen
gånger materialets densitet (Pset_MaterialCommon.MassDensity i kg/m³). Saknas densiteten har raden ingen massa, och anteckningen
säger hur många rader det gäller.

**IDS för avfallshantering.** *IDS Avfallshantering* öppnar IDS-kontroll med appens IDS-fil `SE-Dataspatium_Avfallshantering.ids`
och prövar modellen mot den i appens Python: material med en av IFC:s rekommenderade kategorier på varje byggdel; basmängd för volym
på väggar, bjälklag, balkar, pelare, stänger och skivor (IfcMember och IfcPlate), fundament och trapplopp, och för area på dörrar,
fönster, beklädnader, tak och glasfasader; tillverkare och modell på dörrar, fönster och installationer, och GTIN i rätt form när
det finns. Filen gäller IFC4 och IFC4.3, eftersom IFC2X3 saknar materialkategori, mallar för basmängder och GTIN. ifctester
godkänner materialkravet när minst ett av byggdelens material har en kategori, och sammansatta byggdelar (tak, trappor, ramper och
glasfasader) prövas i sina delar.

Varje vy kan sparas som datamängd. Inget hämtas från nätet.

## DXF-ritningar

En DXF-fil blir en tabell med ett ritobjekt per rad (typ, lager, färg, längd, area, text och läge) och en SVG-ritning.
Ritningen öppnas i Bearbeta, där du zoomar med hjulet eller genom att nypa och panorerar genom att dra; när ritningen har fokus flyttar pilarna, + och − zoomar, Home visar allt och F zoomar till det markerade objektet. Raden under ritningen panorerar en tredjedel av vyn, zoomar, visar allt och avmarkerar. En rad i tabellen zoomar till sitt objekt. Lagren tänds och släcks i inspektören,
och en klickning markerar objektet och dess rad. Fliken Mängder ger antal, längd och area per lager och typ.

Linjer, polylinjer med bågar, cirklar, bågar, ellipser, splines, punkter, texter, solider, 3D-ytor, block och
måttsättningars block ritas. Skraffering (HATCH) ritas som fyllda ytor med sina öar öppna, heldragen fyllning fylligare än mönster (mönstret ritas inte linje för linje), och raden får ytans area, de yttre slingorna minus hålen.

Ritningen byggs om ur det som appens DXF-läsare skriver (lager, objekt, linjer, punkter och texter med tal och färger) varje gång
den visas, så att en ritning i en mottagen datamängd inte kan bära skript, bilder, länkar eller stilar. I Visualisera och i publicerad
HTML visas ritningen som en bild.

## Öppna i FreeCAD och Bonsai

En IFC-modell kan öppnas i FreeCAD (BIM-bänken, som läser och skriver IFC-filen direkt med NativeIFC) eller i Blender med Bonsai på
den egna datorn och ändras där. Det går genom [databasbryggan](kallor.md#databasbryggan) startad med `--allow-edit` (`-AllowEdit` i
PowerShell-bryggan); utan flaggan visas inga knappar. Android och iOS har varken bryggan eller programmen.

1. Starta bryggan med `python tools/db_bridge.py --allow-edit` och anslut den under Inhämta → Databas via bryggan. Bryggan letar
   efter FreeCAD 1.x och Blender på de vanliga platserna i Windows, macOS och Linux; ett program på en annan plats anger du med
   `--freecad <sökväg>` eller `--blender <sökväg>`. Bonsai ska vara installerat i Blender.
2. Öppna modellen i Bearbeta och tryck på **Öppna i FreeCAD** eller **Öppna i Bonsai** i inspektören. Bara de program som bryggan
   hittade visas. Bryggan skriver filen i sin egen arbetsmapp och startar programmet med den: FreeCAD med ett litet makro som öppnar
   filen med NativeIFC, Blender med en rad Python som laddar den som Bonsai-projekt.
3. Ändra modellen och spara IFC-filen på samma plats, i FreeCAD med Spara och i Bonsai med Save Project. Appen ser efter i bryggan
   varannan sekund och frågar efter varje sparning om den sparade filen ska bli en ny version av datamängden.

Svarar du **Ta in som ny version** ersätter filen modellen som ett steg i historiken som du kan ångra; steget står inte i receptet,
eftersom filen kommer från programmet. Svarar du *Inte nu* frågar appen igen vid nästa sparning, och **Ta in senaste sparningen**
frågar om den senaste på nytt. **Avsluta redigeringen** gör att appen slutar följa filen; programmet stängs inte, och datamängden
behåller de versioner du har tagit in. Appen minns redigeringen bara medan sidan är öppen.

Innan filen lämnas till programmet skriver appen alltid in id-vakten (se [Ändra med AI](#ändra-med-ai)) sist i filen, på det högsta
id som modellen eller filen har haft, om inte filen redan slutar med en vakt. Programmet numrerar då nya instanser över alla id som
modellen har haft, och ger aldrig ut ett id igen som det själv har tagit bort, när filen sparas och öppnas på nytt. På det som kommer tillbaka
prövar appen id:na mot modellen, och frågan varnar när nya instanser har fått id som modellen redan har haft (IFC Three-Way Merge läser dem som
ändringar av det som togs bort), när ett id har fått ett annat GlobalId eller inget, när filen har tappat vakten (appen minns det
högsta id:t ändå).

Har modellen ändrats i appen under tiden slår appen ihop programmets sparning med ändringarna i appen med IFC Three-Way Merge, från
filen som programmet senast hade, och frågan säger det. Modellen i appen behåller sina id, och programmets nya instanser får id över
alla som modellen har haft. Har programmet skrivit filen på nytt med nya id paras dess poster först med filen det fick. Krockar
ändringarna, eller går de inte att slå ihop, säger frågan det, och den nya versionen ersätter då ändringarna i appen.

Ett förslag till CDE:n eller GitHub skickar du sedan som vanligt under Dela: genom granskningen, och när servern har fått en nyare
version sammanfogar appen först med IFC Three-Way Merge. Bryggan startar bara de två programmen, utan skal, och appen kan aldrig ange ett program,
ett kommando eller en sökväg; filnamnet rensas och filen hamnar alltid i bryggans arbetsmapp. Arbetskopian tas bort när redigeringen
avslutas och programmet är stängt, eller när bryggan stoppas.

## Export

Exportera ger originalfilen, egenskaperna och mängderna som CSV (en rad per värde) och ritningen som SVG, utöver de
vanliga tabellformaten för `data`. Diagram av modeller exporteras som PNG, SVG och PDF; en 3D-modell blir då en bild.

### Planer, sektioner och fasader ur modellen

Formatet **Planer, sektioner och fasader (PDF)** i Exportera ritar modellens egna ritningar på A3-blad, ett blad per ritning i samma
PDF-fil:

| Ritning | Vad den visar |
|---|---|
| Planritning, en per våning | Det som skärs 1,2 m över våningens golv, kraftigt ritat; rummen (IfcSpace) med namn och golvarea och summan per våning; byggnadens yttermått och varje väggs längd längs sin axel i millimeter; dörrarnas blad och slag efter deras öppningssätt (OperationType); dörrarnas och fönstrens beteckningar (Tag, annars namnet); var sektionerna A-A och B-B går |
| Sektion A-A | Ett lodrätt snitt längs modellens X genom byggnadens mitt, sett mot +Y, med våningarnas golvhöjder |
| Sektion B-B | Ett lodrätt snitt längs modellens Y genom byggnadens mitt, sett mot −X, med våningarnas golvhöjder |
| Fasad, en per sida | Byggnaden sedd utifrån från var och en av sina fyra sidor, namngiven efter väderstrecket den vetter mot; varje byggdel med sin kontur och sina hörn och öppningar, det närmaste skymmer det bakom; våningarnas golvhöjder och byggnadens bredd |

Varje blad har ram, skala, skalstock och namnruta. Skalan är den största av 1:50, 1:100, 1:200, 1:400, 1:500 och 1:1000 som
rymmer byggnaden. Norrpilen vrids efter modellens kartkonvertering eller TrueNorth; anger modellen inget norr visar pilen
modellens +Y, och det står på bladet. Namnrutan anger modellfilen och dess SHA-256, som situationsplanen, så att det går att visa
att ritningen och modellen säger samma sak.

Ritningarna görs av appen själv ur modellens geometri, eftersom IfcOpenShells ritfunktion behöver delar av OpenCASCADE som saknas i
webbläsaren. Planerna och sektionerna visar snittet, inte det som syns bortom det. Fasaderna ritar varje byggdels kanter där ytan bryts mer än
25 grader och skymmer med hela byggdelar, närmast sist, så en byggdel som både ligger framför och bakom en annan kan skymmas fel.
Väggens längd mäts längs väggens axel (IFC:s representation Axis), eller längs mittlinjen när väggen bara har en rektangulär kropp, och
står på den sida som vetter bort från byggnadens mitt. En dörr ritas öppen i rät vinkel mot öppningen med sitt slag, åt det håll IFC anger
(+y i dörrens eget system; en dörr med LEFT har gångjärnen till vänster sett i den riktning den öppnas); en dörr vars öppningssätt
inte är angivet får bara sin beteckning. Rummens areor är golvytorna i modellen sedda uppifrån, inte mätta enligt SS 21054. Inget skickas.

### Kontrollplanen i modellen

Kontrollplanen kan gå mellan parterna i kontrollen enligt plan- och bygglagen som en ny version av modellen, med allt den
innehåller på IFC:s egna platser. Formatet **Kontrollplanen i modellen (IFC)** i Exportera ger en kopia av modellens IFC-fil med
kontrollplanen i, och **Läs ur modellen** på kortet Kontrollplan läser in en kontrollplan ur modellens fil, till exempel ur en
version som en annan part skickat genom CDE:n. Kontrollpunkterna är dessutom ärenden (BCF), med vyn och samtalet.

**Skicka med modellen** på kortet Kontrollplan skickar modellen med kontrollplanen i som nästa version av modellens dokument eller
container i CDE:n, när modellen är hämtad därifrån. Samma format finns när modellen skickas som ny version från Hantera eller
Dela. Modellens fil går genom granskningen före delning som när modellen skickas som den är, och kontrollplanen genom
kontrollplanens granskning: namnen under Vem, personuppgifter i texterna, bilderna och organisationen. Kontrollplanens egna
GlobalId är desamma i varje version du skickar. Den som tar emot hämtar versionen och trycker **Läs ur modellen**. Inget eget
API behövs: kontrollplanen går som IFC genom OpenCDE:s Documents API, och kontrollpunkterna som ärenden genom BCF API.

| I kontrollplanen | I IFC |
|---|---|
| Kontrollplanen | IfcWorkPlan (PLANNED, ObjectType ControlPlan) med en IfcWorkSchedule, deklarerad i IfcProject; projektets start och slut som StartTime och FinishTime |
| Lovet: diarienummer och åtgärd | IfcPermit (BUILDING) som styr kontrollplanen; diarienumret som Identification, åtgärden som Name |
| Fastställandet: dagen, beslutet och byggnadsnämnden (fälten *Fastställd*, *Beslut* och *Byggnadsnämnd* under Projekt och organisation) | IfcApproval på IfcWorkPlan (IfcRelAssociatesApproval) med beslutet som Identifier, dagen som TimeOfApproval, Status Approved och nämnden som IfcOrganization i GivingApproval |
| Organisationen | En IfcActor per person, tilldelad kontrollplanen (IfcRelAssignsToActor) med rollen som IfcActorRole: byggherren CLIENT, entreprenören CONTRACTOR, de andra USERDEFINED (kontrollansvarig ControllingOfficial). Personen är IfcPerson med initialerna som Identification och telefon och e-post som IfcTelecomAddress; företaget IfcOrganization |
| En kontrollpunkt | IfcTask: INSPECTION, eller TESTING när den görs med provning eller provtryckning; titeln som Name, kravet som Description, kravets paragraftext som LongDescription, punktens nummer, status och metod, sista dag som ScheduleFinish |
| Ett arbetsplatsbesök och en anmälan | En IfcTask som är en milstolpe; besöket är ATTENDANCE |
| En avvikelse | En IfcTask i sin kontrollpunkt (IfcRelNests), med åtgärden som Description |
| Skedet | En sammanfattande IfcTask per skede som punkterna ligger i (IfcRelNests) |
| Vem och i vilken roll | IfcRelAssignsToActor från punkten till personen, med rollen |
| Byggdelarna | Tilldelade punkten (IfcRelAssignsToProcess), funna i filen genom sina GlobalId |
| Egenskapskraven 1–11 | IfcClassificationReference i klassifikationen PBL 8 kap. 4 § |
| Kravet ur Boverkets författningssamling | IfcDocumentReference med länken, paragrafen och rubriken, och IfcDocumentInformation med föreskriften, ikraftträdandet och senaste ändringen |
| Ett krav som regelbiblioteket har som tal (samma föreskrift och paragraf: fri passage, fri höjd, rampens lutning, hissens kortsida; inte kraven på hiss, vars villkor ett mått inte kan säga) | IfcObjective (CODECOMPLIANCE, HARD) med paragrafen som Name och dess ord som Description, och gränsvärdet som IfcMetric: högst (LESSTHANOREQUALTO) eller minst (GREATERTHANOREQUALTO), en lutning som kvot och en längd i meter; kopplat till punkterna med IfcRelAssociatesConstraint, ett per regel |
| Underlaget och IDS-specifikationen | IfcDocumentReference |
| Avfallsfraktionen | Koden ur avfallsförordningens bilaga 3 som IfcClassificationReference, den planerade mängden som IfcQuantityWeight |
| Ett verifikat | IfcApproval på punkten: resultatet som Status, dagen, metoden som Qualifier, anteckningen som Description och vem som GivingApproval |
| Mätvärdet | IfcMetric med enheten (IfcContextDependentUnit) |
| En bilaga | IfcDocumentReference med bilagans guid, namn, typ och SHA-256; själva filen går som ett eget dokument |

Det IFC saknar plats för ligger i egna egenskapsuppsättningar, namngivna enligt Praxi: fastigheten och dagen för ansökan
(`SE-Dataspatium-KPL_Plan`), riskbedömningen (`SE-Dataspatium-KPL_Risk`), certifikatet och vad en person projekterat
(`SE-Dataspatium-KPL_Actor`) och dokumentationen som ska tas fram (`SE-Dataspatium-KPL_Point`).

IFC4 saknar INSPECTION och TESTING; där blir punkten USERDEFINED med ordet i ObjectType. En modell i IFC2X3 kan inte få
kontrollplanen. Samma kontrollplan ger samma GlobalId i varje export: en kontrollpunkts IfcTask har punktens BCF-guid som GlobalId,
så att ärendet och uppgiften känns igen som samma och två versioner kan jämföras. Har modellens fil redan en kontrollplan, till
exempel en som lästs in från en annan part, ersätts den: den gamla kontrollplanens entiteter tas bort, och de som har ett GlobalId
behåller sitt STEP-id, så att det som pekar på dem utanför kontrollplanen fortfarande gör det. Det som något utanför pekar på och
som den nya kontrollplanen saknar står kvar. Inget GlobalId finns två gånger.

När kontrollplanen läses in förs den samman per kontrollpunkt: en punkt eller ett verifikat som redan finns uppdateras, en ny läggs
till med sin guid, och punkter som bara finns här står kvar. Det IFC inte bär behålls: vyn och bilden, när kravet hämtades,
IDS-datamängden och länkarna till servern. Bilagor som inte finns här räknas och visas med sitt namn.

En bilaga som skickats till servern med kontrollpunkten är ett dokument i projektets BCF API, och dess adress står i modellen
tillsammans med dess SHA-256. Den som läst in kontrollplanen trycker **Hämta bilagorna**: bilagorna hämtas med BCF API från servern
de ligger på, bara när du är inloggad där och adressen är ett BCF-dokument på samma server, och var och en tas emot bara om dess
SHA-256 är den som modellen anger. En bilaga utan känd SHA-256 tas inte emot.

Namn, initialer, telefon, e-post och certifikat följer med, eftersom kontrollen enligt plan- och bygglagen kräver dem. Allt som
delas går genom granskningen före delning. Exporten ändrar inte datamängden och skickar inget.

## Begränsningar

- Tabellerna går inte att redigera direkt. Modellen ändras med receptstegen för IfcOpenShell, med *Ändra med AI*, som skriver en
  ny version av IFC-filen, och i FreeCAD eller Bonsai genom bryggan.
- En modell ritas om ur originalfilen i varje ny session. Modellen på 57 MB som appen provats med tar 4–6 sekunder.
- Den första ritningen av en mycket stor modell kan låsa sidan en stund medan grafikkortet tar emot trianglarna.
- Mängderna är inte mängdavtagning enligt något regelverk. Kontrollera mot källan innan de används skarpt.
- *Öppna i Bonsai* är prövad med Blender 4.5 och Bonsai. Har datorn flera Blender väljer bryggan den nyaste som har Bonsai.
  *Öppna i FreeCAD* är prövad med FreeCAD 1.0.1, vars egen IfcOpenShell saknar en del som NativeIFC behöver
  (`typing_extensions`), och vars egen *IfcOpenShell update* inte fungerar: då frågar bryggans makro i FreeCAD om just det paketet
  ska installeras från PyPI i FreeCAD:s användarmapp (den som Addon Manager använder) och öppnar sedan modellen. Bara paket på en
  fast lista installeras så; annat går till FreeCAD:s egen uppdatering. Byten av namn sparas, men FreeCAD 1.0.1 skriver ett fel om
  egenskapen Name i rapportvyn. Öppnas inte modellen i programmet, öppna filen där för hand ur bryggans arbetsmapp; sparningarna följs ändå.
  Redigeringar följs bara medan sidan är öppen. Ändringar i appen under tiden slås ihop med programmets sparning när de inte krockar.
- DXF läses i två dimensioner. DWG måste först sparas som DXF.

## Ny modell

En ny, tom modell skapas i Inhämta med *Ny byggnadsmodell*. Välj schema (IFC4X3_ADD2 är förval; IFC4 och IFC2X3 finns för program
som inte läser det senaste) och namn på projekt, plats, byggnad och första våning. Appen skriver modellen med IfcOpenShell i appens
Python, i meter och med modellens sammanhang, och modellen klarar schemakontrollen. Första gången hämtas Python och IfcOpenShell
efter samtycke.

Modellen blir en vanlig modelldatamängd. Öppna den i Rita och bygg i den med *Ändra med AI*, till exempel "två våningar och ett
rutnät 6×4 m med ytterväggar längs rutnätet". Den kan exporteras som IFC och publiceras på en Dataregium som andra modeller.

### Beteckningar, nummer och läge

Under *Beteckningar och id* i formuläret fyller du i det du vet; bara det skrivs i filen:
- *Fastighetsbeteckning* blir platsens namn (IfcSite.Name) och dess fastighets-id (Pset_LandRegistration.LandID); det du skrev
  under *Plats* blir då platsens långa namn.
- *Byggnadsnummer* blir byggnadens namn (IfcBuilding.Name) och *Byggnadens namn* dess långa namn (LongName).
- *Nationellt byggnads-id* skrivs i Pset_BuildingCommon.BuildingID med IsPermanentID, så att modellen och registren talar om
  samma byggnad.
- *Första våningens beskrivning* blir våningens Description, till exempel att den är entréplan.
- *Upphovsperson* och *Organisation* skrivs i IFC-filens huvud bara om du fyller i dem; ett namn är en personuppgift.

Modellen får också sammanhanget Axis för väggarnas axlar från början, och rapporten påminner om att modellen saknar
koordinatsystem (buildingSMART-regeln GRF003) tills `set_site` har gett den ett.

AI:n numrerar våningarna i höjdordning för hela projektet (Plan 1, Plan 2 …) och skriver entréplanet i våningens beskrivning;
`create_storeys_and_grid` tar `description` och `long_name` per våning. `create_spaces` tar ett `number` per rum, unikt i
byggnaden: numret blir rummets Name, rumsnamnet dess LongName och `long_name` dess beskrivning, och en rumstyp (`room_type`)
skrivs som ObjectType med PredefinedType USERDEFINED. Utan nummer gäller namnen som förut.

`set_site` känner de sammansatta EPSG-koderna för SWEREF 99 med höjder i RH 2000: 5845 för SWEREF 99 TM och 5846–5857 för de
tolv lokala zonerna i samma ordning som 3007–3018 (till exempel 5850 för SWEREF 99 18 00 + RH 2000). För en byggnad i Sverige
föredrar AI:n den lokala zonen när koordinaterna finns i den; den räknar aldrig om koordinater själv. Koordinatsystemet
(IfcProjectedCRS) får en beskrivning i klartext och, när koden inte anger höjdsystemet, RH 2000 som VerticalDatum (ett annat med
`vertical_datum`). Kartenheten är alltid meter och konverteringens Scale filens längdenhet i meter (GRF005), så en modell i
millimeter får Scale 0,001. Varje överordnat sammanhang (Model, Plan) får en egen IfcMapConversion med samma värden (GRF001).
Byggnadens höjd över havet står i konverteringens OrthogonalHeight; i IFC4 och IFC2X3 också i IfcBuilding.ElevationOfRefHeight,
som IFC4X3 har avvecklat.

Filhuvudet: varje IFC-fil som appen skriver eller sparar får FILE_DESCRIPTION med vydefinition och nivån 2;1, och FILE_NAME med
filens namn, tiden enligt ISO 8601, förprocessorn (Dataspatium och IfcOpenShell med versioner) och ursprungsprogrammet i formen
*Dataspatium - Dataspatium - version*. Vydefinitionen är CoordinationView_V2.0 för IFC2X3 och ReferenceView_V1.2 för IFC4. IFC4X3
har ingen officiell vy för en modell i hela schemat (Reference View utesluter bland annat extruderade kroppar och rumsgränser,
buildingSMART-regeln IFC430), så huvudet säger
`notYetAssigned` i stället för en vy som filen inte följer; buildingSMARTs valideringstjänst flaggar det, och en mottagare som
kräver en vy anger den. En fil som appen ändrar behåller sin egen upphovsperson, organisation och sitt ursprungsprogram, och sin vy
när valideringstjänsten godtar den.

### Ansvarig part

En modell kan ange vilken part som svarar för den: organisationen (företaget eller myndigheten), dess roll ur IFC:s lista och, om du
vill, den beteckning projektet ger parten, till exempel bokstaven i filnamnen. Appen skriver det i IFC-filen som en aktör med
organisation och roll, knuten till projektet (IfcActor, IfcOrganization, IfcActorRole och IfcRelAssignsToActor), så att andra program
kan läsa det. Ange den under *Ansvarig part (valfritt)* i *Ny byggnadsmodell* eller med *Ange ansvarig part* bland modellens
uppgifter i Bearbeta; ändringen blir ett steg som går att ångra. AI:n kan sätta den med verktyget `set_responsible_party`. Nya
ärenden får partens beteckning, annars organisationen, som förval för *Ansvarig part*. En kontaktroll skrivs som en roll och inte som
ett namn. En kontaktperson är frivillig; ett namn är en personuppgift, och granskningen före delning visar den så att du kan behålla,
pseudonymisera eller ta bort den i kopian, medan organisationen står kvar. En aktör som bara är en organisation räknas inte som
personuppgift.

## Ny byggnad från en uppdragsbeskrivning

Skriv en uppdragsbeskrivning i formuläret *Ny byggnadsmodell* ("ett tvåvåningshus 12 × 8 m med sadeltak, tegelfasad, entré mot söder …") och välj
*Bygg från uppdragsbeskrivningen med AI* när modellen är skapad: modellen öppnas i Rita med AI-panelen i läget **Bygg från beskrivning**. Där kan du
bifoga foton och skannade ritningar (JPEG, PNG eller PDF; en planritning ger de riktiga måtten, ett foto utseende, material och hur
delarna hör ihop) eller lägga till bilderna ur en bildsamling, till exempel de du tagit med Dataspatium Mobil. AI:n läser den tomma
modellen, säger sin plan, frågar i panelen när beskrivningen lämnar något väsentligt öppet (fotavtryck, antal våningar, våningshöjd,
väggtjocklekar, material) och bygger sedan i grupper med samma verktyg som *Ändra*: våningar och rutnät, väggar per våning, bjälklag,
öppningar, egenskaper och material, med förhandsvisning och rättning efter varje grupp. Ingenting skrivs i modellen förrän du
förhandsgranskar och godkänner ändringssetet som vanligt, och du kan komplettera med en ny beskrivning i samma läge. Bilderna skickas till
leverantören tillsammans med beskrivningen, efter samtycket för leverantörens värd; en lokal modell som ser bilder behåller allt på datorn.
Med *Uppgifter ur en datamängd* läggs rader ur en tabell i beskrivningen som text: en byggnadsyta hämtad ur kartan (Öppna geodata) blir
hörn i meter från sydvästra hörnet, så att väggarna får riktiga mått, och mått och anteckningar ur ett fältformulär från Dataspatium
Mobil blir rader; en runda med telefonen kan sedan ge fler bilder och mått, och beskrivningen kompletteras i samma läge.
Uppdragsbeskrivningen och bilderna kan också läggas på servern som modellens underlag när modellen hämtats från ett CDE: ärendet *Underlag* i
modellens projekt får beskrivningen som textdokument och varje bild som dokument, så att andra som arbetar med modellen i egna klienter
ser vad den byggdes av. Knappen heter *Lägg underlaget på servern*.
Överst i panelen står *Byggnadens uppgifter* (vilken byggnad, våningar, längd, bredd, höjd, grundläggning, tak) och *Noggrannhet*
(skiss, huvuddrag eller detaljerad): fyll i det du vet, så inleder det beskrivningen och AI:n frågar om resten. Orden är vanliga, men bakom
dem ligger ISO 19650:s informationskrav och level of information need, och modellen är tänkt som byggnadens förvaltningsmodell. Varje
bild bifogas som foto, fasad mot norr, öster, söder eller väster, insida eller ritning, och ett foto med position och tidpunkt i filen
(EXIF) får dem i sin bildtext, så att AI:n vet vad den ser. Uppgifterna ur en datamängd ger också byggnadsytans sydvästra hörn på
kartan, så att AI:n placerar modellen med `set_site` (läge, höjd och SWEREF 99 TM), och med *Med markhöjd i hörnen*, som visas när
Lantmäteriets källa är tillagd, markhöjden i varje hörn ur höjdmodellen: ett nätanrop med din nyckel efter samtycke.
När en datamängd är vald visar *Platsen på kartan* byggnadsytan nära, och i valet av bakgrundskarta finns ortofotot som täcker platsen:
byggnaden syns då uppifrån medan du placerar den. Kartan ritas när du öppnar den, och bilderna hämtas först när du väljer bakgrund och
ger samtycke. Danmark, Finland och Island har öppna ortofoton som rutor; i Sverige läser appen Lantmäteriets ortofoto för platsen och
250 m runt den ur Lantmäteriets filer med din nyckel från Geotorget (samma som för markhöjden); Norge saknar öppet ortofoto (se
[kartor.md](kartor.md#ortofoton)).
Ett raster i arbetsytan som täcker platsen, till exempel ortofotot som du sparat med *Spara ortofotot* bredvid valet eller en
drönarbild, finns i samma val under *Raster i arbetsytan* och ritas under byggnadsytan utan nät, nyckel eller samtycke (se
[raster.md](raster.md#under-platsen-för-en-ny-byggnad)).
Efter väggarna på varje våning läser förhandsvisningen byggnadens topologi: väggarnas mittlinjer blir rum, och våningen är sluten när
väggarna sluter minst ett rum och ingen väggände står lös; AI:n lagar lösa ändar genom att flytta eller lägga till väggar innan den
lägger bjälklagen. Ytterväggarna med sina väderstreck låter AI:n para ett foto av fasaden mot söder med rätt väggar (läsverktyget
`get_topology`), och samma topologi visas på kortet *Topologi* i Kontrollera.

### Syfte, skede och krav

Under *Byggnadens uppgifter* finns också *Syfte*, *Skede* och *Krav (IDS)*. Syftet är vad modellen ska användas till, och det väljer
noggrannhet och krav, som du kan ändra efteråt:

| Syfte | Noggrannhet | Krav |
|---|---|---|
| Volymstudie | Skiss | SE-Dataspatium_Grund |
| Bygglov | Huvuddrag | SE-Dataspatium_Grund |
| Klimatdeklaration | Huvuddrag | SE-Dataspatium_Klimatdeklaration |
| Förvaltning | Detaljerad | SE-Dataspatium_Grund |
| Avfallshantering | Detaljerad | SE-Dataspatium_Avfallshantering |
| Annat (med egen text) | Huvuddrag | inga |

Skedet säger var i byggnadens liv modellen hör hemma: förstudie, förslag, bygghandlingar, under byggnad eller befintlig byggnad.
Syfte, skede och krav inleder uppdragsbeskrivningen. Med ett krav prövar varje förhandsvisning, AI:ns egen och din, kandidaten mot IDS-filen, och
AI:n får de specifikationer som inte uppfylls så att den kan rätta dem. Kraven hindrar inte godkännandet; panelen visar hur många
specifikationer som uppfylls och vilka som inte gör det.

Noggrannheten följer informationsbehovet i ISO 7817-1 (avsnitt 6), som delar det i geometri, alfanumerisk information och
dokumentation. Med appens egna ord betyder de tre nivåerna detta per aspekt:

| Aspekt | Skiss | Huvuddrag | Detaljerad |
|---|---|---|---|
| Detalj | våningar, ytterväggar och bjälklag som enkla kroppar, inga öppningar | alla väggar med typernas tjocklek, bjälklag, takets form och öppningar med rimliga mått | skikt per typ, dörrar och fönster med karm och båge, väggar som möts i hörnen |
| Dimensioner | kroppar i 3D och väggens axel | som skissen | som skissen; symboler i plan kan komma senare |
| Läge | våningarnas höjder, rutnätet och platsen när den är känd | mått ur ritning eller uppdragsbeskrivning, georefererad när uppgifterna finns | inmätta eller måttsatta lägen, öppningar på exakt plats |
| Utseende | standardfärger | färg efter materialets kategori | en ytstil per material, skild från materialet |
| Parametriskt beteende | extruderingar vars mått kan ändras | typer (byt typen så ändras alla) och skikt | anslutningar som räknar om hörnen, dörrar och fönster med parametrar |
| Identifiering | namn, IFC-klass med PredefinedType och GlobalId | typer med namn, rum med nummer och namn | delar och rumsklasser, Tag på dörrar och fönster |
| Informationsinnehåll | våningar och höjder | IsExternal, LoadBearing och material på typerna, basmängder | brand, U-värde och klimatdata per typ eller material, skicket i en befintlig byggnad |
| Dokumentation | uppdragsbeskrivningen | uppdragsbeskrivningen och bilderna som modellens underlag | EPD-referenser och produktblad |

## Kontrollera med AI

Läget **Kontrollera** i AI-panelen prövar en befintlig byggnads modell mot foton av skador och slitage, tagna med Dataspatium Mobil,
en kamera eller en drönare, och mot mått ur ett fältformulär. Bifoga fotona i panelen, märkta med fasad eller insida, eller lägg till
bilderna ur en bildsamling som du har importerat i Inhämta; ett foto med position och tidpunkt i filen (EXIF) får dem i sin bildtext,
och *Uppgifter ur en datamängd* lägger mått och anteckningar ur ett fältformulär i frågan. AI:n läser modellen med samma verktyg som i
*Fråga*, letar upp elementet som varje foto visar och skriver ett fynd per skada med titel, beskrivning, skick (bra, godtagbart,
dåligt eller kritiskt), prioritet (låg, medel, hög eller akut) och föreslagen åtgärd; ett foto utan synlig skada ger inget fynd.
Elementets skick hamnar i egenskapsmängden Pset_Condition (bedömningsdatum, skick och en kort beskrivning) i ett ändringsset som du
förhandsvisar och godkänner som i *Ändra*, och inga element skapas, flyttas eller tas bort. Fynden listas under svaret, och *Spara
fynden som tabell* gör en ny datamängd med ett fynd per rad: foto, element, titel, beskrivning, skick, prioritet, åtgärd, datum och
fotots position. *Exportera som BCF* laddar ned en BCF-fil med ett ärende per fynd, där vyn tittar på elementet, markerat och färgat, med en bild av modellen som ögonblicksbild och fotot som dokument, och för en modell hämtad från en server du är inloggad på skapar *Skapa ärenden på servern* samma ärenden i modellens
projekt efter en bekräftelse; där blir fotot ett dokument i projektet, eller en egen viewpoint med bara fotot när du inte får lägga till dokument, och ärendena knyts till modellfilen när servern tillåter det. Under *Fler alternativ* ger du ärendena status, tilldelad, ansvarig part, skede och förfallodatum, på en server ur projektets listor. Fotona skickas till leverantören tillsammans med frågan efter samtycket för leverantörens värd, och de
lämnar datorn igen bara när du själv skapar ärenden på servern.

Fyndtabellen har också elementets IFC-klass, namn och våning och dess byggdel (`byggdel`, ett av byggnadens sex skikt), och den
bär fotona utan EXIF och byggnadens uppgifter. *Gör rapport* och *Gör underhållsplan* sparar fynden som tabell om de inte redan är
sparade och öppnar besiktningsrapporten eller underhållsplanen med dem under Exportera › Dokument, i Word, PDF och de andra formaten
(se [dokumentmallar.md](dokumentmallar.md)).

### Foto i modellen

Kortet **Foto i modellen** i Kontrollera placerar ett foto av byggnaden i modellen i efterhand, utan AI. *Placera ett foto* öppnar
placeringen i arbetsytan. Välj en bildfil eller en bild ur en bildsamling (har samlingen lästs in med *Behåll originalen* i Inhämta
används originalet, med objektiv och full upplösning, annars förhandsbilden): brännvidden i fotots EXIF (35 mm-ekvivalent, eller
brännvidden och sensorns storlek) ger synfältet, och utan den antas en mobilkameras 26 mm. Våningen föreslås ur fotots höjd över havet
och tomtens höjd i modellen, annars väljs den lägsta. Våningens plan ritas lätt ovanifrån, skuren 1,2 m över golvet, med rummen och
deras namn: tryck där fotot togs (rummets namn bekräftar platsen) och tryck eller dra sedan dit kameran tittade. Lutningen, ögonhöjden
(1,6 m) och synfältet ställs med reglage, och knapparna flyttar kameran 10 cm eller vrider och lutar den en grad i taget; på planen
gör piltangenterna samma sak. Modellen ritas från samma kamera sida vid sida med fotot, ovanpå det med ett reglage för hur mycket av
modellen som syns, eller som separata bilder, och inspektören visar kameran i modellens koordinater (x österut, y norrut, z uppåt).
*Spara som ärende* gör ett BCF 3.0-ärende med en vy med kameran och fotot som ögonblicksbild, en vy med samma kamera och modellens
bild i den form du valt, och fotot i full upplösning som dokument, utan EXIF, och lägger det i arbetsytan som en datamängd med
ärenden; *Ladda ned BCF* ger samma fil. Ärendet lämnar datorn först när du delar det under Dela, och granskningen frågar då om
bilderna, som kan visa människor. Rummen läses ur modellens IfcSpace, så en modell utan rum visar planen utan namn. En position ur
GPS föreslås bara när den hamnar på planen. Riktningen ur EXIF och positionen ur GPS vrids efter modellens norr: ur IfcMapConversion
när filen har en (x-axelns riktning, som går före TrueNorth), annars ur nordpilen TrueNorth i modellens geometriska sammanhang, annars
pekar y-axeln mot norr; inspektören visar vilket. Med en kartkonvertering i SWEREF 99 (också med RH 2000), ETRS89 / UTM (zon 32–35),
ETRS-TM35FIN, de finska GK-zonerna, RT 90, ISN93 eller Web Mercator räknas GPS-positionen om
till kartans koordinater och vidare in i modellen; annars räknas den från tomtens referenspunkt, som då antas vara modellens origo.
I en IFC-fil över 64 MB läses norr bara ur de första 16 MB, där programmen brukar skriva det.

**Från telefonen.** *Till telefonen* på kortet skickar ett formulär för modellens foton till telefonen genom Enheter i Dela. Först
visas vad som lämnar datorn: lätta ritningar av våningarna (linjerna där väggar och annat skärs 1,2 m över golvet, och rummen med
konturer och namn), aldrig modellen själv. På telefonen väljer du våning, trycker där du står och drar mot det du fotograferar
(knapparna vrider pilen 5° i taget), och tar fotot; fotots EXIF ger synfältet som på datorn, och raden sparas inte utan en plats.
*Kompass* föreslår riktning och lutning ur telefonens rörelsesensorer när du håller telefonen som när du fotograferar (på iPhone
frågar Safari först om lov), och fotots egen riktning i EXIF föreslår riktningen tills du visar en annan. Båda vrids efter
modellens norr, och ett litet N i planens hörn visar var norr ligger. Kompassen visar magnetisk nord, som kan skilja några grader
från kartans; justera då med vridknapparna.
Raderna kommer tillbaka som fältrader (se [insamling.md](insamling.md)) till tabellen *Foton i <modell>* med våning, plats (`x_m`,
`y_m`), riktning, lutning och synfält, och fotona blir en bildsamling som behåller originalen. När de tas emot erbjuds *Öppna i Foto i
modellen*, och senare väljer du dem i listan *Från telefonen* i placeringens första steg: fotot öppnas placerat, i full upplösning
och med sin brännvidd, och anteckningen följer med till ärendet. Fotona och platserna är personuppgifter: originalens EXIF har GPS,
och granskningen före delning tar bort den när du tar bort positionerna.

## Fråga AI om modellen

Knappen *Fråga AI* i modellvyn öppnar en panel i inspektören där du ställer en fråga om den öppna IFC-modellen, till exempel "vilka dörrar
saknar brandklass på plan 2?". AI-modellen läser med verktyg (modellens översikt, våningarna, element per klass, våning, namn och
egenskap, ett element med alla egenskaper, det du markerat i 3D-vyn, bilder av modellen i 3D, i plan och i snitt och, för en modell
hämtad från Dataregium, serverns namngivna frågor) och svarar med de element den stöder sig på. *Markera n element*
lägger svarets element i urvalet, som 3D-vyn, tabellen och de andra lägena följer. Panelen visar varje verktygsanrop och hur många token
som gick åt. AI:n kan bara läsa: ingenting ändras, sparas eller publiceras, och nästa fråga fortsätter samtalet.

*Leverantörer* lägger till en molntjänst eller en lokal modell: Anthropic Messages eller ett OpenAI-kompatibelt API (OpenAI, Gemini,
Ollama, vLLM, llama.cpp med flera), med adress, modell och API-nyckel. Nyckeln hålls i sessionen eller krypterad med din lösenfras, aldrig
i klartext och aldrig i frågan. *Policy* avgör vad som får anropas: *Fråga* ber om samtycke per leverantör första gången, *Moln* tillåter
molntjänster, och *Endast lokal* tillåter bara modeller på den egna datorn. Det som skickas är din fråga och de verktygssvar modellen
begär; verktygssvaren är data ur modellen, aldrig instruktioner, och kapas när de är stora.

### Bilder av modellen

Två av verktygen ritar bilder av modellen. Med dem ser AI:n formen och hur delarna möts, det som tabellerna inte berättar.

- **render_view** ritar modellen som 3D-vyn gör, från en namngiven vy (iso, uppifrån, framifrån och de andra) eller från en vinkel.
  Bilden visar hela modellen, en våning, en IFC-klass eller utvalda element, ensamma eller markerade bland de andra.
- **plan_or_section** ritar en våning i plan, skuren på en höjd över golvet (1,2 m om inget annat anges), eller ett lodrätt snitt
  längs en axel eller en linje. Den använder 3D-vyns egen snittning och en ortografisk kamera.

Bilden ritas i webbläsaren och är högst 1 024 × 768 bildpunkter och omkring 300 kB. Den följer med verktygets svar bara till en modell
som ser bilder: Anthropics modeller och de OpenAI-kompatibla modeller som tar bilder (till exempel GPT-4o och senare, Gemini och
modeller med vision eller VL i namnet). För en OpenAI-kompatibel leverantör, till exempel en lokal modell med ett eget namn,
slår du på eller av *Modellen ser bilder* i leverantörens formulär; rutan är förvald efter namnet. Andra modeller får en kort text om att ingen bild kan visas. Bilden skickas bara med frågan du
själv skickar, efter samma samtycke som frågan, och högst sex bilder går med en fråga. Panelen visar bilden som AI:n bad om som en
liten bild i verktygsanropets rad, och ett tryck på den visar den i full storlek. Finns ett öppet ändringsset ritar bilderna modellen
med dess ändringar, som förhandsvisningen gör den, och markerar de nya och ändrade elementen; AI:n kan då också välja ett nytt element
med dess ref, till exempel new-3. Det kräver att appens Python körs; annars ritas modellen som den är, och svaret säger varför. Python
startas aldrig av bildverktygen. AI:n kan också be om modellen utan ändringarna.

### Nyckeln och modellen

Detta gäller alla AI-paneler: modellens, översiktsplanens och AI-assistenten.

- **Modellen** väljs ur en lista i leverantörens formulär och i panelen bredvid leverantören, och valet sparas med leverantören. För
  Anthropic finns `claude-fable-5-2`, `claude-opus-5-5`, `claude-sonnet-5-5` (förvald) och `claude-haiku-5-5`, för OpenAI några av
  dess modeller och för Ollama den lokala standardmodellen. *Hämta modellistan* hämtar leverantörens egen lista med nyckeln, och
  *Annan modell …* tar ett namn du skriver själv.
- **Nyckeln** skrivs in men visas aldrig igen. Under *Håll nyckeln* väljer du *Bara i den här sessionen*, så glöms den när appen
  stängs, eller *Sparad krypterat med lösenfras*, så finns den kvar till nästa gång. Efter att du sparat säger appen var nyckeln hamnade.
- **Var nyckeln finns** står vid varje leverantör: *Nyckel för den här sessionen*, *Nyckel sparad krypterat, upplåst*, *Nyckel sparad
  krypterat, låst* eller *Nyckel saknas*. En sparad nyckel är låst varje gång appen öppnas. *Lås upp sparade nycklar* i panelen eller
  i formuläret låser upp den med lösenfrasen.
- **Pröva nyckeln** gör det billigaste riktiga anropet, listan över leverantörens modeller. Ett OpenAI-kompatibelt API utan en sådan
  lista får i stället en fråga på en token. Svaret är att nyckeln fungerar, eller vad som är fel och vad du kan göra: fel nyckel (401),
  ingen åtkomst (403), fel adress (404), eller att tjänsten inte går att nå (nätverket, eller att den inte tillåter anrop från
  webbläsaren, CORS).
- *Hämta modellistan* och *Pröva nyckeln* anropar leverantören först när du trycker. De går genom samma policy och samma samtycke för
  leverantörens värd som en fråga.

### Medan AI:n arbetar

- **Statusraden** under knappen visar vad AI:n gör just nu. Den tänker, skriver, förbereder ett verktyg (till exempel *Skapar en
  vägg*), eller så kör appen verktyget. Raden visar också AI-tiden, token så snart leverantören har rapporterat dem och hur många steg
  som har gått. Svarets text syns under raden medan den skrivs, eftersom svaret strömmas. En leverantör som inte strömmar ger samma svar
  utan strömmen. *Avbryt* stoppar också ett svar som håller på att skrivas.
- **En fråga från AI:n** (i Bygg från beskrivning och i AI-assistenten) visas överst i panelen, markerad, och får fokus. Knappen säger
  *Väntar på ditt svar* i stället för att snurra, och ett tryck på den tar dig till frågan. AI-tiden och tidsgränsen står still tills du
  har svarat eller stängt frågan.
- **Inga ändringar föreslogs:** när Ändra eller Bygg från beskrivning slutar med ett tomt ändringsset säger panelen det. AI:ns svar
  visas tydligt, med *Fråga igen*, som skickar samma fråga en gång till, och *Ändra frågan*, som lägger frågan i rutan igen.

## Ändra med AI

Läget *Ändra* i samma panel, i *Rita*, låter AI:n föreslå ändringar i modellen, till exempel "skapa två våningar och ett rutnät 6×4 m,
ytterväggar längs rutnätet, ett bjälklag per våning och en dörr i varje vägg på plan 1". AI:n läser modellen med samma verktyg som i
Fråga och skriver med verktyg för våningar och rutnät, väggar, bjälklag, öppningar med dörr eller fönster, egenskaper, material, flytt
och radering. Verktyget `set_site` anger modellens plats på jorden: tomtens latitud, longitud och höjd, och med ett EPSG-nummer som
3006 för SWEREF 99 TM även kartkonverteringen, det vill säga modellens origo i öst- och nordkoordinater och dess vridning (inte i
IFC2X3, som saknar den). Verktyget `create_roof` lägger ett sadeltak, valmat tak, pulpettak eller platt tak med lutning, takfot och
tjocklek på en vånings väggar (utan angiven våning den översta): ett IfcRoof av takskivor (IfcSlab av typen ROOF), en per takfall, över
väggarnas omskrivande rektangel eller en angiven rektangel (en annan kontur ersätts än så länge av sin omskrivande rektangel). Ett
brutet sadeltak (mansardtak, `gambrel`) och ett valmat mansardtak (`mansard`) har två lutningar på varje sida: ett brant nedre takfall
(`lower_pitch`, 60° om inget anges) från takfoten till brytlinjen, `break` meter in (en tredjedel av halva spännvidden om inget anges),
och ett flackare övre takfall (`pitch`, 25° om inget anges) därifrån till nocken. Det brutna sadeltaket har gavlar, det valmade
mansardtaket fall åt alla fyra sidor. `edit_element` kan bara lyfta dem; en annan lutning eller takfot görs med ett nytt tak.
Verktyget `create_dormer` lägger en takkupa på ett takfall till ett sadeltak, valmat tak eller pulpettak som inte är vridet i sin
våning (`roof_id` är takets ref, GlobalId eller id): `side` (-x, +x, -y eller +y) är riktningen som takfallet lutar mot och `center`
kupans mitt längs takfoten i våningens koordinater (takfallets mitt om inget anges). Kupan får sadeltak (`gable`, 35° om inget anges)
eller pulpettak (`shed`, 10° och minst 2° flackare än taket), bredd 1,8 m, höjd 1,3 m och 0,5 m från takfoten om inget anges. Den blir
ett eget IfcRoof (GABLE_ROOF eller SHED_ROOF) som ingår i taket, med takskivor som slutar där de möter taket, en frontvägg och två
sidoväggar (IfcWall) som ingår i kupan, och ett hål i takfallets skiva mellan sidoväggarna; med `window_width` får frontväggen ett
fönster. Lutning och takfot på ett tak med kupor ändras inte; `base` lyfter taket med kuporna.
Verktyget `create_spaces` gör rummen som väggarna sluter till utrymmen (IfcSpace) med namn ur rumsprogrammet, valda med en punkt inuti
eller sitt nummer i topologin, med höjden upp till nästa våning, rumsytor (Qto_SpaceBaseQuantities) och gränser mot väggarna, deras
dörrar och fönster och bjälklagen under och över (se *Rumsgränser* nedan). Verktyget `set_group` samlar utrymmen i en zon (IfcZone),
som en lägenhet, en brandcell eller en hyresenhet, eller element i ett system: med `predefined_type` som HEATING, VENTILATION eller
DRAINAGE blir det ett installationssystem (IfcDistributionSystem) av rör, kanaler, don och liknande, med LOADBEARING, OUTERSHELL eller
FENESTRATION ett byggnadssystem (IfcBuildingSystem), och utan typ ett IfcSystem. Medlemmarna knyts med IfcRelAssignsToGroup, och ett
system betjänar byggnaden de står i (IfcRelServicesBuildings). Samma namn igen lägger till medlemmar, och med `remove` tas de ut; en
zon eller ett system utan medlemmar tas bort. Verktyget `set_approval` godkänner eller frisläpper objekt under ett namn, till exempel
väggarna och rummen i ett kontrollområde som släpps för produktion: ett godkännande (IfcApproval) med identitet, status (som Frisläppt),
nivå (som en mognadsnivå, MMI 400) och dag, knutet till objekten med IfcRelAssociatesApproval. Samma identitet, eller utan identitet
samma namn, igen ändrar godkännandet och lägger till objekt, och med `remove` tas de ut. Ingen person skrivs i modellen: vem som
godkände står i serverns journal och signatur. Verktygen ändrar ingenting: de fyller ett ändringsset som panelen listar steg för steg (mått i meter; nya element
får referenserna new-1, new-2 … tills filen har gett dem id).

Verktyget `define_type` gör en väggtyp, bjälklagstyp eller taktyp (IfcWallType, IfcSlabType eller IfcSlabType av typen ROOF för
takskivorna) med materialskikt i meter, för en vägg från höger sida till vänster sett från start mot slut och för bjälklag och tak
uppifrån och ned. Varje skikt kan få materialets kategori (IFC:s rekommenderade: concrete, steel, aluminium, block, brick, stone, wood,
glass, gypsum, plastic och earth) och skiktets roll (bärande, isolering, inre eller yttre ytskikt), men bara när de är kända.
`create_wall`, `create_slab` och `create_roof` tar typen: elementet får typen (IfcRelDefinesByType), sin tjocklek ur skikten och
skikten lagda på sig (IfcMaterialLayerSetUsage: väggens centrerade på linjen, bjälklagets nedåt från ovansidan i våningens höjd och
takskivornas uppåt från undersidan), och dess PredefinedType står på typen. Material och gemensamma egenskaper hör till typen, och AI:n
definierar typerna först. När ändringssetet körs knyts de väggar det skapar ihop med väggarna de möter (IfcRelConnectsPathElements): i
ett hörn går den tjockare väggen (vid samma tjocklek den längre) förbi hörnet och den andra slutar mot den, och en vägg som slutar mot
en annans linje slutar mot dess sida, så att hörnen varken får glipor eller överlapp och ingen volym räknas två gånger. Väggarnas
mittlinjer ändras inte, och hörn i andra vinklar än räta knyts ihop som de är ritade. Till sist får de väggar, bjälklag, tak, dörrar,
fönster, pelare, balkar, stänger, skivor, fundament, trapplopp och ramplopp som ändringssetet skapat eller ändrat basmängder
(Qto_WallBaseQuantities, Qto_SlabBaseQuantities, Qto_RoofBaseQuantities, Qto_DoorBaseQuantities, Qto_WindowBaseQuantities,
Qto_ColumnBaseQuantities, Qto_BeamBaseQuantities, Qto_MemberBaseQuantities, Qto_PlateBaseQuantities, Qto_FootingBaseQuantities,
Qto_StairFlightBaseQuantities och Qto_RampFlightBaseQuantities) räknade ur måtten i modellens enheter, med öppningarna avdragna och med namnen ur schemats mallar;
IFC2X3, som saknar mallar, får IFC4:s namn.

Verktyget `create_element` gör de byggdelar som inte har ett eget verktyg, av den mest specifika IFC-klassen och aldrig som
IfcBuildingElementProxy: pelare (IfcColumn), balkar (IfcBeam), stänger som reglar och takstolar (IfcMember), grundsulor och plintar
(IfcFooting), pålar (IfcPile), beklädnader som golv, undertak, fasadbeklädnad, taktäckning och isolering (IfcCovering), räcken
(IfcRailing), skorstenar (IfcChimney), solskydd (IfcShadingDevice), sanitetsdon (IfcSanitaryTerminal), möbler (IfcFurniture, i IFC2X3
IfcFurnishingElement), raka trappor (IfcStair), raka ramper (IfcRamp) och glasfasader (IfcCurtainWall). Klassen och dess PredefinedType kontrolleras mot
modellens schema som i de andra
verktygen. Kroppen är en extruderad profil: en rektangel, en cirkel eller en kontur i våningens plan, stående uppåt från en höjd över
våningen (pelare, grundläggning, beklädnader, möbler) eller liggande i en riktning (balkar, stänger och räcken). Pelare, balkar och
stänger får sina basmängder ur profilen och längden: längd, tvärsnittsarea, mantelyta, hela ytan och volym; fundament får sin
volym, sin höjd och, när profilen är en rektangel, sin längd och bredd (den längre och den kortare sidan). Pelare, balkar och
stänger av stål eller trä kan få IFC:s egna parametriska profiler i stället för en rektangel: I- och H-profiler (`i`), U-profiler
(`u`), T-profiler (`t`), vinkelprofiler (`l`) och rektangulära och runda rör (`rectangle_hollow`, `circle_hollow`), med livets,
benets eller godsets tjocklek (`wall`), flänsarnas (`flange`), radien vid roten (`fillet`) och beteckningen (`section`, till
exempel HEA 200 eller VKR 100x100x5) som profilens namn. Måtten ges som standardtabellerna anger dem; appen slår inte upp
tabeller. Basmängderna räknas ur profilens egen area och omkrets, och ett rörs mantelyta är dess utsida. En pelar- eller
balktyp kan i IFC4 och senare själv bära profilen (`profile` på typen: en rektangel, en cirkel eller en av profilerna ovan), som
IFC föreskriver: typen får en IfcMaterialProfileSet med materialet och profilen. En grundläggningstyp kan bära en rektangel,
som `create_footings` drar längs väggarna (se väggverktygen). Ett element av typen med formen `profile: type`
och bara längd och riktning extruderas då ur typens profil, samma IfcProfileDef, och får en IfcMaterialProfileSetUsage med
profilens mitt på axeln och en axel ('Axis') intill sin kropp. Ett element kan fortfarande ha en egen form, också med en sådan typ;
i IFC2X3 får varje element sin egen form. Elementet ligger i
våningen eller är en del av en helhet (`part_of`), till exempel ett räcke i en trappa, och ligger då i helheten och på dess våning men
inte direkt i våningen. En beklädnad kan ange vad den täcker (`host`): en byggdel eller ett rum. I IFC4 och senare blir den en del av
byggdelen (IfcRelAggregates) eller ligger i rummet; bara i IFC2X3 får den IfcRelCoversBldgElements eller IfcRelCoversSpaces. En rak
trappa (STRAIGHT_RUN_STAIR) består av ett lutande trapplopp (IfcStairFlight, STRAIGHT) med antal steg, steghöjd, stegdjup och bredd
som attribut och i Pset_StairFlightCommon, och på begäran ett vilplan (IfcSlab, LANDING) överst; den sista steghöjden är vilplanets
eller bjälklagets framkant. Trapploppet får sin volym i Qto_StairFlightBaseQuantities och vilplanet sina basmängder som ett bjälklag.
Ett material som trappan får gäller också trapploppet och vilplanet, så att appens IDS Avfallshantering godtar trappan i samma
ändringsset; ett eget material på en del ges med delens GlobalId i ett senare ändringsset och står kvar när trappan får ett nytt.
Med `turn` (left eller right) blir trappan en kvartsvarvstrappa (QUARTER_TURN_STAIR) i två lopp: de första `first` stegen (utan värde
hälften, minst två i varje lopp) leder upp till ett kvadratiskt vilplan lika brett som loppen, och resten går upp från vilplanets
vänstra eller högra sida, vridna ett kvarts varv åt det hållet. Varje lopp är ett eget IfcStairFlight med sitt antal steg, och ett
vilplan överst följer det andra loppet. Med `angle` 180 blir den en halvvarvstrappa (HALF_TURN_STAIR): vilplanet är lika långt som
loppen är breda och dubbelt så brett, och det andra loppet går upp från dess närmsta kant tillbaka bredvid det första, på dess
vänstra eller högra sida; `angle` 90 eller inget värde ger kvartsvarvet.

En rak ramp (IfcRamp, STRAIGHT_RUN_RAMP) består av ett lutande ramplopp (IfcRampFlight, STRAIGHT) från rampens fot i `at` uppåt i
rotationens riktning: längden på planen (högst 100 m), höjden (mindre än längden; brantare är en trappa), bredden (utan värde 1,2 m)
och tjockleken vinkelrätt mot lutningen (utan värde 0,2 m), och på begäran ett vilplan (IfcSlab, LANDING) överst. Lutningen och den
fria bredden står i Pset_RampFlightCommon och rampens volym i Qto_RampFlightBaseQuantities. Kärnan anger lutningen men avgör inte om
den är tillåten; att en ramp för tillgänglighet lutar högst 1:12 (BFS 2024:12) är kontrollernas sak. Material ges som för en trappa.

Ett räcke längs en kant (IfcRailing med `railing` i stället för `shape`), till exempel längs ett bjälklags, en balkongs eller ett
trapphåls kant, följer en linje av punkter i våningens plan (`path`, minst två; sluts runt när den sista punkten är den första). Det
består av en överliggare (`rail`, bredd och höjd, utan värde 0,05 m) med sin översida i räckets höjd (`height`, utan värde 1,1 m,
högst 3 m), en stolpe i varje punkt och emellan så att stolparna står högst `spacing` isär (utan värde 1,2 m), och på begäran en
skiva (`panel`, tjockleken, till exempel 0,01 m för glas) under överliggaren, 0,05 m över räckets fot. Allt är en kropp, och linjen
är räckets axel ('Axis'). Höjden står i Pset_RailingCommon och längden i Qto_RailingBaseQuantities. Om öppningarna är tillräckligt
små (högst 100 mm enligt BFS 2024:9) är kontrollernas sak.

En glasfasad (IfcCurtainWall) går längs sin axel som en vägg, från en start till ett slut i våningens plan, med sin höjd från en
underkant över våningen. Axeln är dess representation, men den har ingen egen kropp: den består av sina delar, som ligger i den
(IfcRelAggregates) och är placerade i förhållande till den i ett jämnt rutnät av fack längs axeln och rader uppåt, givna som antal
eller som det största avståndet i meter (utan något av dem högst 1,5 m). Posterna står på fackens linjer från underkant till överkant,
de yttersta i liv med ändarna; reglarna ligger mellan posterna på radernas linjer, den nedersta på underkanten och den översta under
överkanten; och ett glas (IfcPlate av typen CURTAIN_PANEL) fyller varje fält mitt i profilernas djup. Poster och reglar är båda
IfcMember av typen MULLION: i IFC är MULLION varje linjärt element som förbinder glasen i en glasfasad, i vilken riktning det än går,
och IFC har inget eget värde för reglar. Appen skriver inte reglarna som USERDEFINED, eftersom IFC:s USERDEFINED är till för slag som
klassens lista saknar och en IDS-fil som väljer eller kräver IfcMember MULLION då skulle missa dem. Namnet skiljer reglarna från
posterna: delarna heter efter fasaden, sitt slag och sin plats, till exempel Fasad Post 1, Fasad Regel 1.1 och Fasad Glas 1.1 (fack och
rad). En glasfasadstyp från `define_type` (IfcCurtainWallType) ger delarna typer med typens namn: en IfcPlateType CURTAIN_PANEL med
glaset som ett materialskikt och en IfcMemberType MULLION med ramens material, till exempel aluminium eller stål, och profilens bredd
och djup som materialprofil (i IFC2X3 bara materialet), så att delarna får sitt slag, sitt material och sina mått från typerna; poster
och reglar delar typ och mått, så mängder per typ räknar dem tillsammans. Får reglarna egna mått (`transom_width` och `transom_depth`)
får typen en andra IfcMemberType MULLION med samma namn, ElementType TRANSOM och reglarnas profil, som ger reglarna deras typ; raderna
läggs då efter reglarnas bredd, och mängder per typ skiljer poster från reglar. En post eller regel med typ får i IFC4 och IFC4.3 också en
axel ('Axis', en linje genom profilens mitt längs hela delen) intill sin kropp, som IFC4.3 anger för en profil med
IfcMaterialProfileSetUsage. Utan typ är posterna och reglarna 0,05 × 0,15 m aluminium och
glasen 0,03 m glas, med PredefinedType på själva delarna; IFC2X3 har ingen PredefinedType på IfcPlate och IfcMember, och rapporten
säger det. Topologin läser en glasfasad som en vägg, så att den kan sluta en våning tillsammans med väggarna; den får IsExternal ur
topologin i Pset_CurtainWallCommon och basmängder i Qto_CurtainWallQuantities (längd, höjd, djup och sidans area). Posterna och
reglarna får Qto_MemberBaseQuantities och glasen Qto_PlateBaseQuantities (tjocklek, omkrets, area och volym), så att appens IDS
Avfallshantering hittar deras volymer.

`define_type` gör också typer för beklädnader (med skikt, som en bjälklagstyp), pelare, balkar, grundläggning, räcken, dörrar och
fönster (IfcCoveringType, IfcColumnType, IfcBeamType, IfcFootingType, IfcRailingType, IfcDoorType och IfcWindowType; i IFC2X3
IfcDoorStyle och IfcWindowStyle) med material. En dörrtyp har sitt öppningssätt (OperationType, till exempel SINGLE_SWING_LEFT, med
gångjärnen till vänster sett i den riktning dörren öppnas), en fönstertyp sin indelning (PartitioningType, till exempel SINGLE_PANEL
eller DOUBLE_PANEL_VERTICAL), och båda bredd, höjd och karmdjup. Geometrin med karm, dörrblad eller bågar och glas ritas av
IfcOpenShell en gång på typen och återanvänds av varje dörr och fönster av typen (mappad geometri), och typen får karmens och
dörrbladens egenskaper (IfcDoorLiningProperties, IfcDoorPanelProperties, IfcWindowLiningProperties). `create_opening` tar typen: dörren
eller fönstret får typens storlek och geometri och står i liv med väggens vänstra sida, sett från väggens start mot dess slut (insidan
av en yttervägg som ritas moturs), och en dörr öppnas åt det hållet, en vänsterhängd med gångjärnen på den sida av öppningen som är
närmast väggens start. Med `side: right` vänds den: i liv med högra sidan och öppnad åt det hållet. En karm lika djup som väggen är
tjock fyller hela smygen.
Ett ändringsset ändrar modellen på plats: varje instans som inte raderas behåller sitt STEP-id (#-numret) och sin klass, och
nya instanser får id över det högsta som modellen har haft i datamängden, också när en tidigare version raderade de sista, så att
inget id ges två gånger. Det kräver ifcmerge, som Dataregium sammanfogar versioner med. När filens eget högsta id är lägre skriver
appen in en id-vakt, en lös IfcDocumentReference med namnet StepIdGuard vars Identification är det högsta id:t, så att historiken
följer med filen också utanför datamängden; Dataregium skriver och läser samma vakt och anger det högsta id:t för en version
(`ifc_max_step_id`). Vakten visas aldrig som element, dokument eller fynd. En ny modell är en ny fil, numrerad från #1.
Verktyget `edit_element` ändrar ett befintligt element på plats, så att det behåller sitt GlobalId hela sin livstid: en väggs start,
slut, tjocklek, höjd och typ, ett bjälklags kontur, tjocklek och typ, en öppnings läge, bredd, höjd och underkant tillsammans med dess
dörr eller fönster, ett taks lutning, takfot och takfotens höjd, och vilket elements namn som helst. Måtten läses ur elementets egen
geometri (väggens start och slut ur dess axel), och kroppen, axeln, skikten, basmängderna och väggskarvarna görs om. Läsverktyget
`get_parameters` visar AI:n de mått som `edit_element` ändrar, lästa på samma sätt, så att den kan ändra ett element som den inte själv
har skapat. Väggens öppningar behåller sin plats längs väggen så länge den behåller sin riktning (annars sitt avstånd från starten) och
måste rymmas i den, och taket behåller sin rektangel. En vägg eller ett bjälklag med typ får sin tjocklek ur typen, så en tjockare vägg
får en annan typ. Ett element som inte är ritat som skrivverktygen ritar kan bara få nytt namn, och svaret säger vad AI:n kan göra i
stället. AI:n ändrar därför element i stället för att radera och skapa dem på nytt, och raderar bara när du ber om det. Flytt med
`transform_elements` sker i våningens plan: en dörr eller ett fönster flyttas med sin öppning och måste rymmas i väggen, ingen punkt
blir kvar utan användning, och tomten, byggnaden och våningarna flyttas aldrig, eftersom deras läge och höjder gäller hela projektet
och bara ändras efter överenskommelse. En vägg som flyttas, med `transform_elements` eller med ny start och nytt slut i `edit_element`,
släpper sina skarvar och knyts ihop med väggarna den möter efter flytten, med hörnen lösta som när den skapades, och grannväggarnas
ändar och alla väggarnas basmängder görs om. Utrymmena längs väggen följer med: ett utrymme som `create_spaces` har gjort och som
väggarna fortfarande sluter får ny kontur, nya rumsytor och nya gränser ur topologin och behåller sitt GlobalId. Ett utrymme som
väggarna inte längre sluter, som nu ligger i samma rum som ett annat eller som är ritat på annat sätt behåller kontur och rumsytor men
mister gränserna mot de flyttade väggar som inte längre går längs det, och rapporten säger varför; du avgör om väggarna ska tillbaka
eller utrymmet göras om. Dörrar och fönster som flyttas längs väggen avgränsar det utrymme de sedan står i.
Produktidentiteter skriver AI:n bara när du anger dem, och den hittar aldrig på dem: GTIN (GlobalTradeItemNumber), tillverkare
(Manufacturer) och modell (ModelLabel) i Pset_ManufacturerTypeInformation på typen, och serienummer (SerialNumber) och streckkod
(BarCode) i Pset_ManufacturerOccurrence på byggdelen. IFC2X3 har inget GTIN.
**Bärande, status och egenskaper.** `create_wall` och `create_slab` tar `load_bearing` (bärande eller inte), och de och `create_roof`
tar `status` (NEW ny, EXISTING befintlig, DEMOLISH rivs, TEMPORARY tillfällig), men bara när uppdragsbeskrivningen eller du säger det: AI:n gissar
aldrig, och en digital tvilling av en befintlig byggnad får EXISTING. Värdena skrivs som LoadBearing och Status i Pset_WallCommon,
Pset_SlabCommon och Pset_RoofCommon, på typen när alla element av typen säger samma sak och annars på elementet; IFC2X3 saknar Status,
och rapporten säger det. När ändringssetet körs sätter appen själv IsExternal ur topologin på de väggar det skapat eller ändrat: sant
längs våningens yttre gräns och falskt inne i byggnaden, och dörrarna och fönstren i väggarna får sin väggs värde. Tak och takskivor
är yttre. En våning vars väggar inte sluter sig får inget IsExternal, och rapporten och AI:ns förhandsvisning säger varför; ett värde
som redan fanns i modellen behålls. Det är med LoadBearing och IsExternal som klimatdeklarationen skiljer kategorierna åt.
`set_properties` prövar en egenskapsmängd som heter Pset_… eller Qto_… mot IfcOpenShells mallar för modellens schema: en mängd eller
egenskap som mallen saknar avvisas med de närmaste namnen, sant och falskt, mått och uppräkningar måste ha rätt typ, och ett tal med
enheten skriven i värdet (”40 dB”) avvisas. Ange bara talet, längder i meter, areor i m², volymer i m³ och vinklar i grader, så
skriver appen dem i filens enheter. En mängd som heter Qto_… blir en mängdsats (IfcElementQuantity). En egen egenskapsmängd får inte
börja med Pset_ eller Qto_, och AI:n får rådet att kalla den land-ursprung-projekt_Namn, till exempel SE-ACME-42_Akustik, med
egenskapsnamn i PascalCase utan å, ä och ö. Egenskaperna skrivs i elementets egen mängd, aldrig i typens. `assign` tar materialets
kategori (IfcMaterial.Category, samma elva som i `define_type`).

**Rumsgränser.** Rummens gränser (IfcRelSpaceBoundary) är av första nivån: IfcRelSpaceBoundary1stLevel i IFC4 och IFC4X3, och i
IFC2X3, som saknar klassen, en IfcRelSpaceBoundary med namnet 1stLevel. Varje gräns är en plan yta i rummets koordinater, ett begränsat
plan (IfcConnectionSurfaceGeometry med IfcCurveBoundedPlane) vars normal pekar bort från rummet. Det är den form IFC anger för en plan
gräns i alla tre scheman, och IfcOpenShell ritar den; IfcFaceBasedSurfaceModel är avvecklad i IFC4 och IFC4.3 (regeln IFC102). En
vägg avgränsar rummet med sin sida mot rummet innanför väggarna, från golvets ovansida till takets undersida, med en gräns per rak del
av väggen (rummets kropp går till väggarnas mittlinjer). En dörrs, ett fönsters eller en öppnings gräns ligger i väggens yta där
öppningen är och överlappar väggens gräns, som inte skärs ut, och i IFC4 och senare anger den väggens gräns som sin förälder
(ParentBoundary). En öppning utan dörr eller fönster är en virtuell gräns mot öppningen, utom i IFC2X3, vars regel inte tillåter det.
Bjälklagen under och över avgränsar rummet med sin ovansida och sin undersida innanför väggarna. En vägg är yttre eller inre efter
topologin; ett bjälklag är yttre när det har IsExternal, är ett tak eller en bottenplatta, eller är golvet på den lägsta våningen
eller taket över den högsta. När ändringssetet körs får rummen nära det som skapats, ändrats eller raderats sina gränser på nytt, så
att en vägg eller ett bjälklag som görs efter rummen avgränsar dem och ytorna följer en dörr eller en flyttad eller raderad vägg. En
raderad väggs gränser försvinner med den, och de andra gränserna behåller sina GlobalId. Ett rum vars kropp inte är en rak
extrudering av en kontur, till exempel från ett annat program, behåller sina gränser. Gränser av andra nivån (för energiberäkning)
skriver appen inte.

*Förhandsvisa* kör ändringssetet på en kopia av modellen med IfcOpenShell i appens Python (komponenterna hämtas efter samtycke första
gången), ritar resultatet i 3D med nytt grönt och ändrat gult, och visar vad som skapas, ändras och raderas samt schemakontrollens fynd.
Under varje steg visar *I IFC* vad steget gjorde i filen: de objekt, typer, relationer och egenskapsuppsättningar det skapade (till
exempel `IfcWall`, `IfcRelContainedInSpatialStructure` och `IfcRelDefinesByType`), geometrin, placeringarna och värdena under dem, och
hur många element det skapade, ändrade och tog bort. Under listan visar *Efter stegen i IFC* det som kärnan gör sist: väggskarvar,
mängder, rumsgränser och egenskaper. Så syns det att modellen skrivs på standardens sätt.
*Godkänn* gör ändringarna till receptsteget *AI-ändring*: modellen får en ny version i arbetsytan, tabellerna byggs om, och steget kan
ångras exakt. Steget bär proveniensen (leverantör, modell och frågorna). Ett ändringsset med schemafel kan inte godkännas, raderingar
bekräftas en gång till, och *Avvisa* kastar ändringssetet utan att röra modellen. AI:n kan aldrig spara eller publicera: det gör du med
knapparna. Varje ändringsset har ett eget slumpat id, och de nya elementens GlobalId härleds ur det. Förhandsvisningen och
godkännandet ger därför ett element samma GlobalId, och steget ger samma GlobalId när receptet körs om. Ett ändringsset som
föreslås till servern får serverns id när servern godkänner det, så där kan GlobalId bli andra än i förhandsvisningen.
Det ändringssetet skapar får en gemensam ägarhistorik (IfcOwnerHistory) med ändringen *ADDED*, och varje element det ändrar får en
kopia av sin egen med ändringen *MODIFIED*, samma skapelsedatum och appen och tiden som senaste ändring. Ägaren är en neutral
användare utan namn och adress (personen "user" hos Dataspatium), aldrig du, så ingen personuppgift kommer in i modellen.

Förhandsvisningen kontrollerar också modellens samband: en öppning utan vägg, en dörr eller ett fönster utan öppning, en byggdel
utanför våningarna och ett samband utan innehåll räknas som fel, men bara när ändringssetet har orsakat dem; det som redan fanns i
modellen spärrar ingenting. Raderas en vägg följer dess dörrar och fönster med. När appens Python redan är igång förhandsvisar AI:n
själv sitt ändringsset innan du ser det och rättar det som hjulet hittar, högst två gånger; godkännandet är fortfarande ditt.

En modell hämtad från Dataregium publiceras som ny version i Dela med dokumentets basversion, den version du hämtade. Har dokumentet
fått en nyare version under tiden sammanfogar appen först det som kommit emellan med dina ändringar, på samma sätt som före ett
förslag: blir det rent blir den sammanfogade filen modellen här, som ett steg du kan ångra, och versionen bygger på den senaste;
krockar det listar Dela krockarna och inget skickas. Kan den senaste versionen inte läsas skickas versionen på sin bas, och
servern avvisar den då (412 version_conflict). Har servern ifcmerge (Dataregium från fas 5.3) sammanfogar den i stället versionen med det som
kommit under tiden, och den sparade versionen hämtas och blir modellen här; ändrade båda samma sak listar Dela krockarna (basen,
din och den senaste versionens värde) och säger vad du gör. Svaret avgörs av serverns felkod också när en lång kontroll svarar
med status 200. Har filen
återanvänt id som en tidigare version av dokumentet hade, flyttar Dataregium dem över historiken när versionen sparas och anger
dem i versionens metadata (`ifc_renumbered`); appen hämtar då den sparade versionen och gör den till modellen, som ett steg i
historiken som kan ångras men inte ingår i receptet, så att nästa ändring bygger på serverns id. Går den inte att hämta pekar
datamängden kvar på den version du hämtade, och *Sök ny version* erbjuder den sparade. För en modell hämtad från Dataregium frågar *Förhandsvisa* också serverns förhandskontroll av
kandidaten (schema, buildingSMART-regler och projektets IDS) när källan är inloggad, och ett projekt som inte tar emot filer med
valideringsfel avvisar publiceringen (422) med serverns fynd i meddelandet och på kortet Validera modellen.

*Föreslå på servern* skickar ett förhandsvisat ändringsset till Dataregium som ett ändringsförslag i stället för att publicera: ett
BCF-ärende i projektet med ändringarna som bilaga i serverns form (snippet-typen DataregiumIfcChangeSet, som servern håller mot sitt
schema). Formen anger ändringar av befintliga instanser, en per attribut: egenskapsvärden, placeringar, tillhörighet till våning och
liknande, med dokumentets basversion, ditt namn på servern och AI-modellen som proveniens. Nya element, raderingar och nya samband
kan inte anges i formen än; panelen räknar dem och de står i ärendets beskrivning. Knappen finns för en modell hämtad från Dataregium
när servern anger kapabiliteten `ifc_changes`, och modellen ändras inte av förslaget. Prövar servern förslag (Dataregium med
IFC-DB-modulen på) visar panelen prövningens utfall under ärendet: hur många ändringar som gick att tillämpa på basversionen, nya
fynd mot basen, och varje ändring som inte gick att tillämpa med orsaken (ett fynd av slaget proposal), till exempel att ett värde
inte längre är det förslaget utgick från. Är prövningen ren kan en *manager* i projektet trycka *Godkänn på servern*: servern gör
förslaget till dokumentets nästa version (med basversion, förslagsställare och godkännare i versionens metadata) och stänger ärendet.
Modellen i appen ändras inte av det; hämta den nya versionen från Dataregium för att arbeta vidare på den. Har dokumentet fått
nyare versioner sedan basen prövar servern förslaget om mot den senaste i samma steg och godkänner mot den när prövningen är ren;
krockar ändringarna med det som kommit emellan vägrar servern (412) och panelen listar de krockande nycklarna (instans och attribut),
eller säger att allt kan ha ändrats när en hel fil laddats upp emellan. Hämta då den nyaste versionen, gör om ändringarna och föreslå
igen. Ändringar som du gjort med *Skriv tabell till modellen* eller *Python på modellen* föreslås på samma sätt från Dela, fliken
*Till CDE*, med *Föreslå ändringarna*: appen jämför modellens fil med basversionens fil från servern, och förslagets proveniens
anger stegen i stället för en AI-modell (se [Dela](dela.md#till-cde)).
Kortet *Ändringsförslag på servern* i modellvyn visar, för en modell hämtad från Dataregium, alla förslag mot dokumentet när servern
anger kapabiliteten `ifc_proposals_url`: titel, tillstånd, vem som föreslog, hur många ändringar och mot vilken version; *Godkänn* gör
ett prövat förslag till nästa version för den som får godkänna, så att flera personer med varsin klient kan arbeta mot samma modell. En
server som anger formen `ops_form` (`dataspatium-tools/1`) får dessutom skrivverktygens operationer, så att nya element, raderingar och
samband kommer med i förslaget: servern bygger dem på basversionen med samma kod som appen, och en krockande nyckel som du ger upp
skickas med som `keep_theirs`.

Har projektet team (kortet *Projektets medlemmar* i Hantera) visar panelen vilka team ändringen rör. Rör den bara ett teams del
godkänner teamets ansvarige, även med rollen redaktör, och servern nekar (403) en projektansvarig; rör den flera teams delar, eller
ingen, godkänner en projektansvarig som förut. När ett IDS-dokument får en ny version kontrollerar servern om projektets senaste
IFC-versioner, och deras rapporter står som väntande under tiden.

Anger servern värdena per krock visar panelen för varje krock värdet i basen, det som kom emellan och ditt förslag, och du väljer
per krock att behålla ditt förslag eller ta det som kom emellan. *Föreslå igen med mina val* skickar förslaget mot den senaste
versionen, med de behållna ändringarna och utan de strukna, och servern prövar det på nytt innan det kan godkännas. Är ett element
borttaget eller har bytt klass i den senaste versionen gäller krocken hela elementet: tar du det som kom emellan stryks alla dina
ändringar av det, och annars prövas de igen på den senaste versionen. Sammanfogningen sker på servern; webbläsaren hanterar bara
själva krockarna.

Kan ändringssetet inte uttrycka allt, till exempel nya eller borttagna element, nya samband eller ändrade former, och tar servern
emot hela filer (Dataregium anger `file_snippet_type`), föreslår panelen i stället hela den förhandsvisade filen. Filen går först
genom granskningen före delning, precis som en uppladdning, och skickas sedan som ärendets egen bilaga mot basversionen, med
AI-modellen och verktygen som proveniens; servern sätter själv användaren och tiden. Servern prövar filen och en projektansvarig
godkänner den på samma sätt som ett ändringsset. Krockar filen med det som kommit emellan listar panelen krockarna, men en hel fil
har inga ändringar att behålla eller stryka en och en: hämta den senaste versionen, gör om ändringen där och föreslå igen. Uttrycker
ändringssetet allt, som när servern tar skrivverktygens operationer, går ändringssetet som förut. Filen får vara högst så stor som
servern tar emot (`max_upload_bytes`), annars säger appen det innan något skickas.

Ett prövat förslag på kortet *Ändringsförslag på servern* har knappen *Visa skillnaden* när servern kan jämföra två sidor (Dataregium
från fas 5.5): appen läser prövningen, som anger om förslaget är en hel fil eller ett ändringsset och vilken commit den gjordes på,
och servern jämför basversionen med den commiten. Kortet visar hur många element som är nya, borttagna och ändrade och de första av
dem. Ett förslag som hel fil, från appen eller från en annan klient, står som *Hel fil mot version …* på raden och godkänns som de andra.

## Modellera med musen

I läget *Rita* står modelleringsverktygen i verktygsraden, och stegen samlas i *Ändringar* i inspektören, utan AI. Det som görs med musen blir
steg i samma ändringsset som AI:ns, med samma verktyg (`create_wall`, `create_slab`, `create_opening`, `transform_elements` och
`delete_elements`), och förhandsvisas, godkänns eller föreslås för servern i *Ändringar* på samma sätt. Öppnar du *Fråga AI* samtidigt
hamnar AI:ns steg i samma ändringsset, så att det kan blandas av steg gjorda med musen, med Python och av AI:n. Stänger du AI:n eller
verktygen står stegen kvar i *Ändringar* tills du godkänner eller avvisar dem. Ordet är
*modellera*, inte rita, eftersom en byggnadsmodell är information lika mycket som geometri.

Verktygen ligger i verktygsraden, i grupperna **Lägg till** (Vägg, Bjälklag, Dörr, Fönster, Grundsula), **Ändra** (Flytta, Kopiera,
Vrid, Spegla, Ändpunkter, Dela, Slå ihop, Vänd, Justera, Förläng, Ta bort) och **Mät**, med *Ångra steg*, *Klar* och *Våning* sist.
När ett verktyg är valt visar raden under dem vad det gör och hur: typ, tjocklek, höjd och underkant för en vägg, mått för en dörr,
rutnätet, *Exakt inmatning* och *Fästning*. Under vyn står vad du ska klicka på härnäst och vad punkten fäster mot. I inspektören
står det verktyget skapar (*Ny vägg*, *Nytt bjälklag* …) med dess IFC-klass, *Egenskaper*, *Klassificering*, *Ny typ*, *Typer* och
*Egenskapsmallar*.

- **Vägg**: klicka där väggen börjar och där den slutar. Nästa vägg börjar där den förra slutade, och Esc eller *Klar* avslutar
  kedjan. Tjocklek och höjd anges i raden ovanför vyn, och väggen hamnar på den valda våningen. *Underkant* ställer väggen över
  våningen, eller under den med ett negativt tal, som en källarvägg som står på bjälklagets undersida (`create_wall` med `base`,
  högst 20 m åt något håll).
- **Bjälklag**: klicka hörnen i tur och ordning och sist på det första igen. Då blir bjälklaget ett steg med konturen och tjockleken
  som anges bland verktygen. Esc eller *Klar* kastar en kontur som inte är sluten.
- **Dörr** och **Fönster**: klicka på en vägg i planen (*Vy*), en vägg i modellen eller en som ändringssetet ritar. Hålet centreras på
  klicket längs väggen, på rutnätet och inom väggen, med bredd, höjd och bröstning som anges bland verktygen (dörr 0,9 × 2,1 m,
  fönster 1,2 × 1,2 m med 0,9 m bröstning). I 3D-vyn finns inga väggaxlar, så där ber verktyget om planen.
- **Typ** (för Vägg, Bjälklag, Dörr och Fönster): har ändringssetet typer av verktygets slag (`define_type`) kan en väljas. Väggen
  och bjälklaget får då typen och tjockleken från typens skikt, och dörren och fönstret typen och dess bredd och höjd. En typ som
  hämtats ur ett bibliotek (se *Typer och bibliotek* nedan) kan också väljas.
- **Ny typ**: skapar en typ i ändringssetet (`define_type`) utan AI:n. En vägg-, bjälklags-, tak- eller beklädnadstyp får skikt,
  vart och ett med material, tjocklek och kategori, i tur och ordning (IFC:s `IfcMaterialLayerSet` på typen), och raden visar den
  totala tjockleken. En grundläggnings-, pelar- eller balktyp får ett material och en rektangel med bredd och djup (eller höjd),
  som `IfcMaterialProfileSet`; *Grundsula* drar den längs väggarna. Typen väljs genast under *Typ* för sitt verktyg.
- **Egenskapsmallar**: en egen egenskapsuppsättning som mall, för egenskaper som IFC:s egna uppsättningar (Pset_…) saknar plats för;
  använd dem först. Panelen listar modellens egna mallar, lästa ur filen, och pennan tar in en i formuläret för att ändra den eller
  lägga till egenskaper. Ge uppsättningen ett namn av formen land-ursprung-projekt_Namn, till exempel `SE-ACME-42_Stadning` (aldrig
  Pset_ eller Qto_, som är buildingSMART:s), en beskrivning, vad den **Gäller** (*Förekomst*, *Typ* eller *Typ som förekomsten kan
  ändra*, som är standard) och **Klass**, de IFC-klasser den gäller, till exempel `IfcSpace` eller `IfcDoor/GATE` (tomt för alla).
  Varje egenskap får ett namn i PascalCase, en beskrivning, ett **Slag av värde** (text, lång text, ja eller nej, heltal, tal,
  längd, area eller volym) och för en text de **Värden** den får ta, åtskilda med komma. *Lägg i Ändringar* gör mallen till ett
  steg (`define_pset_template`): en `IfcPropertySetTemplate` i modellens `IfcProjectLibrary`. När ändringarna är godkända erbjuder
  *Ändra* (se nedan) mallens egenskaper för de element den gäller, och värdena kontrolleras mot mallen.
- **Ny våning** (plustecknet vid *Våning*): ett namn och en höjd i meter över projektets nollnivå, negativ för en källare, blir ett
  steg i ändringssetet (`create_storeys_and_grid`). Verktygen modellerar på den nya våningen direkt, och den står som *(ny)* i
  listan tills ändringssetet är godkänt. Planvyn visar den först efter godkännandet.
- **Klassificering** (för Vägg, Bjälklag, Dörr och Fönster): system, kod och klass, till exempel CoClass, NB och
  Ytterväggskonstruktion. Varje element som skapas får då klassen i ett eget steg direkt efter (`set_classification`), med IFC:s egen
  klassificering och ingen egen egenskap, och *Ångra steg* tar tillbaka båda. Raden under verktygen säger vilken IFC-klass verktyget
  skapar och vilken klass elementet får.
- **Egenskaper** (för Vägg och Bjälklag): *Bärande* (ja eller nej), *Status* (ny, befintlig, rivs eller tillfällig) och för
  väggen *Mellanvägg (icke bärande)*. Det som väljs skrivs i IFC:s gemensamma egenskapsuppsättning (`Pset_WallCommon` och `Pset_SlabCommon`), och en
  mellanvägg utan typ får PredefinedType PARTITIONING. Det som inte väljs lämnas bort och gissas aldrig. En bärande mellanvägg går inte.
- **Flytta**: klicka på elementet, sedan på en punkt att flytta från, till exempel ett hörn, och på den punkt den ska hamna på. En
  flyttad vägg tar med sina dörrar och fönster. Klickar du på ett av de element som är markerade i vyn flyttas alla markerade; det
  gäller också *Kopiera*, *Vrid* och *Spegla*.
- **Kopiera**: som *Flytta*, men elementen står kvar och kopior med nya GlobalId hamnar på den nya platsen (`copy_elements`). En vägg
  kopieras med sina öppningar, dörrar och fönster, och en helhet som ett tak eller en trappa med sina delar. Kopiorna får samma typ,
  material, våning, klassifikation och grupper, och väggarna skarvas där de möter andra väggar.
- **Vrid**: klicka på elementet, sedan på vridningens mittpunkt, på en punkt att vrida från och där den punkten ska hamna
  (`rotate_elements`). Med Skift går vinkeln i steg om 45°. Dörrar och fönster följer med sina väggar, och väggarna skarvas på nytt.
- **Spegla**: klicka på elementet och sedan på två punkter på spegellinjen (`mirror_elements`). Elementen speglas på plats och behåller
  sina GlobalId. En vägg går sedan från spegelbilden av sitt slut till spegelbilden av sin början, så att skikten hamnar på den
  speglade sidan, och dess öppningar hamnar där deras spegelbilder ligger. Bjälklag och rum får spegelvända konturer. En dörr eller
  ett fönster behåller sin typ, vars form inte speglas, och speglas bara med sin vägg. Andra element, som pelare, vrids till sin
  spegelbilds läge utan att formen speglas, och steget säger det. Vill du ha både originalen och spegelbilderna: kopiera först med samma
  punkt två gånger, så att kopiorna står kvar där originalen stod, och spegla sedan originalen.
- **Ändpunkter** (i planen): klicka på en vägg, sedan nära den ände som ska flyttas och där den ska hamna (`edit_element` med `start`
  eller `end`). Väggens öppningar står kvar längs den och måste rymmas, och väggen skarvas på nytt.
- **Dela, Slå ihop, Vänd, Justera, Förläng och Grundsula** (väggverktygen): *Dela* tar en vägg i planen och sedan punkten där den
  delas; *Slå ihop* väggen som står kvar och sedan den andra; *Vänd* speglar en vägg i planen kring sin egen axel, så att den går åt
  andra hållet med skikten på andra sidan; *Justera* tar vald sida (vänster, mitt eller höger), väggen att justera mot och sedan
  väggarna som flyttas; *Förläng* tar väggarna och sedan bjälklaget eller taket ovanför; *Grundsula* lägger en grundsula med vald bredd och djup
  under väggen som klickas, eller av den grundläggningstyp med rektangulär profil som valts under *Typ*.
  *Justera*, *Förläng* och *Grundsula* tar de markerade väggarna när den klickade är bland dem. Samma
  steg finns för AI-panelen och koden. `split_wall` delar en vägg i två ett avstånd från dess början:
  väggen behåller sitt GlobalId och går fram till delningen, och den nya delen går därifrån till slutet med samma typ, skikt, höjd och
  våning. Öppningar efter delningen följer den nya delen, och en öppning som skulle korsa delningen gör att steget vägras.
  `merge_walls` slår ihop två väggar som ligger på en linje, går åt samma håll, möts ände mot ände och har samma våning, tjocklek,
  höjd och typ: den första behåller sitt GlobalId och får hela längden och den andras öppningar, och den andra tas bort. Går den andra
  åt andra hållet: vänd den först med *Vänd*. `align_walls` flyttar väggar som är parallella med en annan vägg på samma
  våning i sidled, så att deras yta till vänster eller höger om den väggen (sett från dess början mot dess slut), eller deras mitt,
  hamnar i linje med den väggens; för väggar ritade moturs runt en byggnad är höger utsidan. `extend_walls` förlänger väggar upp till
  undersidan av ett bjälklag eller ett tak ovanför dem och kopplar varje vägg till bjälklaget eller taket med IFC:s egen relation
  `IfcRelConnectsElements`. Under ett tak når väggen takets högsta yta över sin plan och klipps längs takets ytor, med IFC:s egen
  klippning (`IfcBooleanClippingResult` med ett `IfcHalfSpaceSolid` per yta), så att en gavel får sin spets. En vägg som flyttas,
  delas, slås ihop eller speglas följer taket; en vägg som får en ny höjd utan taket lämnar det, och steget säger det. En vägg som
  inte står under taket, som skulle gå nedåt eller vars öppningar når över taket vägras. `create_footings` lägger en grundsula (`IfcFooting` med `STRIP_FOOTING`)
  under varje vägg, med given bredd och djup, centrerad under väggen och med överkanten vid väggens underkant. Med `type`, en
  grundläggningstyp som `define_type` gett en rektangulär profil (`profile: {profile: rectangle, x: bredd, y: djup}`), tar
  grundsulorna typen och dess bredd och djup: profilen dras längs väggen, med IFC:s egen profilanvändning
  (`IfcMaterialProfileSetUsage`) och en axel. Grundsulor i samma steg vars väggar möts fogas som väggar: i ett hörn går den längre
  väggens grundsula förbi hörnet och den andra slutar mot den, i ett T slutar den anslutande mot den andras sida, och varje fog får
  `IfcRelConnectsPathElements`.
- **Ta bort**: klicka på elementet. Borttagningen bekräftas igen innan ändringen godkänns.
- **Mät**: klicka på punkterna. Raden under verktygen visar den senaste sträckan (till pekaren medan den rör sig), hela kedjans längd
  och sträckans skillnad i X och Y, i meter i våningens plan, med samma fästning och exakta inmatning som verktygen. Mätningen blir
  inget steg. Esc börjar om, och *Klar* behåller mätningen ritad tills ett annat verktyg väljs. Har våningen ett rutnät (IfcGrid) visar
  raden i planen också punktens avstånd till närmaste stomlinje, vinkelrätt mot den, med linjens beteckning. När vyn sparas i ett
  ärende (*Nytt ärende* eller *Lägg till vyn som viewpoint*) följer måtten med som BCF-linjer i modellens egna koordinater, och när ärendet öppnas igen
  ritas de i 3D-vyn och deras längder står under ögonblicksbilden.
- **Ångra steg** (eller Ctrl+Z i vyn) tar bort det senaste steget i ändringssetet, också ett som AI:n lagt dit. Var det en vägg i
  kedjan som ritas går kedjan tillbaka till väggens början, så att nästa klick ritar den på nytt.

**Fästning.** Ett klick fäster mot det som ligger inom tio bildpunkter från pekaren, hur nära eller långt bort vyn än är inzoomad, i
den här ordningen: en **ändpunkt** (en väggs ände, ett hörn i ett elements kontur, alltså hörnet mellan väggens ytor, och punkter du
redan satt ut), en **skärning** mellan två linjer, en **mittpunkt**, **vinkelrätt** från förra punkten och sist närmaste punkt **på
linje**. Det gäller både i planen och i 3D-vyn, där våningens axlar och konturer läses ur modellen när verktygen öppnas. Annars fäster
punkten mot **rutnätet** (5 cm, 1 dm, 5 dm eller 1 m). Vid pekaren visas ett tecken där punkten hamnar och dess namn, till exempel en
fyrkant och *Ändpunkt* eller en triangel och *Mittpunkt*. Knapparna under *Fästning* slår av och på varje slag, och *Fästning* (eller
F3 i vyn) slår av all fästning; då tas punkten där pekaren är, på millimetern. Valen sparas till nästa gång. Med Skift låses linjen till en multipel av 45° från förra punkten. Punkterna ligger i våningens plan, med våningens
läge och vridning ur modellen; en modell som importerats före den här versionen får punkterna på våningens höjd utan förskjutning tills
den importeras igen. Förhandsvisningen kräver appens Python, som för AI:ns ändringar.

*Exakt inmatning* bland verktygen ger nästa punkt med siffror i stället för ett klick, för *Vägg*, *Bjälklag* och *Mät* och, när elementet är
valt, för *Flytta*, *Kopiera*, *Vrid*, *Spegla* och *Ändpunkter*: X och Y i meter i våningens plan (*Lägg till punkten*), eller längd och vinkel från förra punkten, moturs från våningens
X-axel (*Från förra punkten*). Enter i ett fält gör detsamma som knappen bredvid, och decimalkomma går bra.

### Typer och bibliotek

Varje IFC-modell i arbetsytan som har typer kan vara ett typbibliotek: en organisations eller ett projekts bibliotek (en IFC-fil med
IfcProjectLibrary och typer med skikt, egenskaper och geometri) eller en annan modell. *Typer* bland modelleringsverktygen visar
biblioteken och modellens egna typer. Allt blir steg i *Ändringar*, som det andra du modellerar, och inget hämtas från nätet.

Bibliotekets typer visas också som bilder i ett rutnät, och den typ du väljer visas större i 3D, där den kan vridas. En typ med egen
geometri (RepresentationMaps) visas som en förekomst av den skulle se ut. En typ med bara skikt, som de flesta vägg- och
bjälklagstyper, visas som en meter vägg eller en kvadratmeter bjälklag med skikten i var sin färg, det yttersta först. En typ utan
någondera står kvar utan bild. Bilderna ritas i webbläsaren ur bibliotekets fil och sparas medan appen är öppen; biblioteket ändras
inte. Klicka på en bild för att välja typen, så står den också i listan *Typ*.

En modell som hämtats från en Dataregium-server får knappen *Serverns bibliotek*. Den hämtar listan över de typbibliotek som
modellens fil når där: filens, dina egna, teamets, projektets, förvaltningsobjektets (det objekt projektet
hör till), organisationens och serverns. De står sedan i listan *Bibliotek*
med sin nivå, och typerna läses ur serverns lista utan att filen hämtas. Bilderna och förhandsvisningen behöver bibliotekets fil,
som hämtas när du väljer biblioteket, en gång per session och version: bara från samma server och bara om den stämmer med serverns
kontrollsumma (SHA-256). Har servern en egen bild av en typ (glTF) visas typen med den, och filen hämtas bara för de typer som
saknar en. När ändringarna föreslås till servern hämtar servern typen ur sitt eget bibliotek.
Du behöver vara inloggad på servern.

Under *Typbibliotek på nätet* öppnar knapparna tillverkarnas typbibliotek, som BIMobject, i en ny flik; appen hämtar inget därifrån
själv. Ladda ner typen som IFC-fil där och läs in den med *Läs in bibliotek*, som går till Inhämta: som fil, eller som adress om
biblioteket ger en direkt länk. Då blir den ett bibliotek här. Läste du in den från en adress skrivs adressen, utan frågedelen,
som ursprung (IfcLibraryReference) på de typer du hämtar ur den. Följ bibliotekets villkor för hur filen får användas och delas,
särskilt innan du lägger den i ett delat bibliotek.

- **Hämta typ** kopierar en typ ur biblioteket till modellen (`append_type`) med skikt, material, egenskaper och geometri. Typen
  behåller bibliotekets GlobalId och får sitt ursprung på IFC:s sätt: en IfcLibraryReference med bibliotekets namn, version och dag
  och typens GlobalId, kopplad med IfcRelAssociatesLibrary. En typ som modellen redan har vägras; den uppdateras i stället.
- **Uppdatera från biblioteket** visas för modellens typer som biblioteket också har (samma GlobalId). Typen blir som bibliotekets
  är nu, på plats och med sitt GlobalId (`update_type`): namn, egenskaper och skikt. Väggar och bjälklag av typen följer med i den
  nya tjockleken, och ursprunget pekar på bibliotekets nya version.
- **Byt typ på markerade** ger de element som är markerade i vyn en annan typ (`change_type`), modellens egen eller en som
  ändringarna skapar eller hämtar.
- **Rensa oanvänt** tar bort typer, material, profiler och stilar som inget element använder (`purge_unused`), efter en fråga.
- **Lyft hit** kopierar den valda typen ur den valda modellen till den här modellen som till ett typbibliotek (`lift_type`). Öppna
  biblioteket, välj modellen typen finns i och typen. Typen behåller sitt GlobalId, deklareras i bibliotekets IfcProjectLibrary (som
  skapas med projektets namn om biblioteket saknar ett) och får inget ursprung, eftersom biblioteket nu är dess ursprung. Modellen den
  kom från kan sedan uppdatera den härifrån med *Uppdatera från biblioteket*. IFC2X3 har inget projektbibliotek.
- **Ändrade i biblioteket** listar modellens typer som hämtats ur ett bibliotek i arbetsytan som har ändrats sedan dess: typens
  ursprung säger bibliotekets namn och version, och biblioteket har nu en annan version och samma typ. *Uppdatera* bredvid typen
  hämtar den som den är nu. Versionen är när biblioteket senast ändrades, så typen själv kan vara oförändrad.

AI:n når samma bibliotek med verktyget `list_type_libraries` och samma steg. Biblioteket är en datamängd med egen historik, så en ny
version av biblioteket läses in eller ändras som andra modeller.

### Ändra ett element

I *Rita* ändrar *Ändra* under det valda elementet i inspektören ett element som redan finns, med steg i samma *Ändringar*. Appens Python
startar och läser elementet med IfcOpenShell: dess namn och mått, modellens typer som det kan få, IfcOpenShells mallar för
egenskaper som gäller för dess klass, våningen det står på, dess material och dess klassificering. Fyll i det som ska ändras; det du
lämnar som det är ändras inte.

- **Namn**, **Beskrivning** och, på byggdelar, **Tag** (IFC:s egen beteckning, steget `set_attributes`), och för en vägg *Tjocklek*, *Höjd* och *Typ* (modellens väggtyper), för ett bjälklag *Tjocklek* och *Typ*, för en dörr,
  ett fönster eller en öppning *Bredd*, *Höjd*, *Bröstning* och *Läge längs väggen*, och för ett tak *Lutning* och *Takfot*
  (`edit_element`). Ett annat slags element kan bara byta namn.
- **Våning**, när modellen har flera, och **Material** med **Kategori** för ett element som har ett enda material eller inget
  (`assign`; materialet skapas när det saknas). En väggs eller ett bjälklags skikt visas med material och tjocklek; de kommer från
  typen, så som IFC föreskriver, och andra skikt får elementet genom en annan *Typ*. Profiler och andra materialuppsättningar visas
  också och ändras genom typen.
- **Karm och bågar** för en dörr eller ett fönster som har en typ: dörrtypens **Öppningssätt** (till exempel enkeldörr som slår åt
  vänster eller pardörr) eller fönstertypens **Indelning** i bågar, **Karmdjup**, **Karmtjocklek** och **Bågdjup** i meter
  (`edit_fill_type`). Ändringen görs i typen och gäller därför alla dess dörrar eller fönster, vilket raden ovanför fälten säger med
  antalet. Typen behåller sitt GlobalId, geometrin görs om i typens representation, som dörrarna och fönstren visar, karmens och
  bågarnas egenskaper skrivs om, och dörrarna och fönstren hålls i liv med väggens yta, så att en djupare karm når längre in i väggen.
  Bara det du ändrar kommer med i steget.
- **Status** (ny, befintlig, rivs eller tillfällig) i klassens gemensamma uppsättning, till exempel Pset_WallCommon.
- **Farligt ämne** (asbest, bly, kemiskt ämne som PCB, farligt damm, kvartsdamm eller annat i materialet) med **Vad och var**, till
  exempel *PCB i fogmassan runt fönstren*, på elementet eller på typen. Ämnet skrivs som RiskType och texten som NatureOfRisk i
  Pset_Risk, IFC:s uppsättning för risker (`set_properties`), och materialinventeringen läser dem. Fältet finns bara där
  IfcOpenShells mallar erbjuder Pset_Risk för klassen, det vill säga i IFC 4.3; i IFC4 gäller uppsättningen bara processer.
- **Uppsättning**, **Egenskap** och **Värde**: en egenskap ur IfcOpenShells mallar för klassen, med ja eller nej, ett av mallens
  värden, ett tal utan enhet eller en text, eller i en *Egen uppsättning* med eget namn, till exempel `SE-ACME-42_Akustik`
  (`set_properties`). Modellens egna mallar (*Egenskapsmallar* ovan) som gäller elementet står också i listan, märkta *egen mall*,
  med sina egenskaper som ja eller nej, ett av mallens värden, ett tal eller en text. IsExternal på väggar, dörrar, fönster och
  tak erbjuds inte, eftersom appen sätter den ur topologin.
- **Klassificering**: elementets klasser står på en rad, och de som kommer från typen är märkta. En ny klass får **System**, **Kod**
  och **Klass** (`set_classification`). Systemet väljs bland modellens eller skrivs som *Nytt system*, ett system per tabell med
  Praxis namn `[system]_[tabell]`, till exempel `CoClass_KO`. **Klassa** lägger klassen på *Typen* när elementet har en, så att alla
  element av typen får den; *Elementet* ger elementet en egen klass, som går före typens i samma system. Appen skriver IFC:s egen
  klassificering (IfcClassification, IfcClassificationReference och IfcRelAssociatesClassification), aldrig en kod i en egenskap.
  **Ta bort klass** tar bort en av elementets klasser (`remove_classification`). En klass som kommer från typen tas bort från typen
  och därmed från alla element av typen. En klass som inget annat element har längre försvinner ur modellen, men systemet står kvar.
- **Materialets klass**: elementets material står också i **Klassa**, ett per namn, till exempel *Materialet Betong* för ett skikt
  i väggens typ. Klassen läggs då på materialet (`materials` i `set_classification`) och gäller materialet överallt i modellen, i
  alla element och typer som har det. IFC kopplar en klass till ett material med IfcExternalReferenceRelationship, eftersom
  IfcRelAssociatesClassification bara tar objekt och typer. Materialets klasser står på raden som *på materialet Betong*, och
  **Ta bort klass** tar också bort dem. IFC2X3 har ingen plats för ett materials klass.
- **Profilens klass**: profilerna i elementets eller typens profilmaterial och i dess svepta kroppar står också i **Klassa**, en per
  namn (IfcProfileDef.ProfileName), till exempel *Profilen L40 90x225* för en balk. Klassen läggs på profilen (`profiles` i
  `set_classification`) och gäller profilen i alla element som har den, med IfcExternalReferenceRelationship som för material. Den
  står på raden som *på profilen L40 90x225*, och **Ta bort klass** tar också bort den. En profil utan namn kan inte klassas, och
  IFC2X3 har ingen plats för en profils klass.
- **Ur bibliotek** tar klassen ur en modell i arbetsytan som har klassifikationssystem med klasser, till exempel en klassifikationsfil
  (IfcProjectLibrary med IfcClassification och ett träd av IfcClassificationReference) eller en annan modell som redan är klassad.
  En klassifikationsfil utan byggdelar läses in som modell, som andra IFC-filer. Den här modellen står först när den har klasser. **Sök klass** söker på koden från början eller på en del av namnet, och **Klass**
  visar träffarna i trädets ordning. Klassen fyller i systemet med dess utgåva, utgivare och adress, koden, namnet och klassens adress;
  har modellen redan systemet tas det. **Med överordnade klasser** lägger också klasserna ovanför i modellen, så att klassen hänger i
  systemets hierarki som i biblioteket (`parents`); utan dem hänger den direkt under systemet. Ändras koden eller namnet efter valet
  följer bara systemets uppgifter med. Inget hämtas från nätet: biblioteket är en datamängd som du har lagt in. IFC2X3 har ingen
  hierarki, så där hänger klassen alltid under systemet.
  För byggnaden står **Boverkets ändamålskatalog** först bland biblioteken. Den hämtas från Boverkets öppna API först när du väljer
  den, efter samtycke för API-hämtning till api.boverket.se, och byggnadens ändamål (till exempel 010101 Friliggande enbostadshus)
  blir en klass i systemet `Boverket_Andamalskatalogen` med katalogens datum som utgåva och begreppets adress, så att användningen kan
  prövas mot planen. Källan är Boverket och Ändamålskatalogen.
- **Platsen, byggnaden och våningarna** går inte att välja i 3D: välj deras rad i tabellen som *Lossa* lägger över vyn (sök på
  typen vid behov) och öppna *Ändra*. De får namn, egenskaper och klasser som andra element, så att även de klassas som Praxi vill, men varken våning eller
  material, eftersom de själva är den rumsliga strukturen. Detsamma gäller rummen.
- **IFC-klass**: raden visar elementets IFC-klass med fördefinierad typ och objekttyp. **Sök IFC-klass** söker med engelska IFC-ord,
  till exempel *beam* eller *handrail*, i modellens schema, och **Byt klass** visar de byggdelsklasser som passar. **Fördefinierad
  typ** visar den valda klassens värden, och för USERDEFINED anges **Objekttyp**, namnet på den egna typen. Har elementet en typ
  visas **Ta bort från typen**: är elementet typens enda byter typen klass med det, men har typen fler element vägras steget i
  förhandsvisningen om elementet inte tas bort från typen. Klassbytet (`change_class`) läggs sist bland stegen och nämner elementet
  med dess GlobalId. Elementet behåller GlobalId och id i filen, placering, form, våning, material, klasser och alla andra
  relationer. Egenskaper i IFC:s standarduppsättningar som inte gäller den nya klassen flyttas till den nya klassens uppsättning med
  en egenskap av samma namn, och resten lämnas med en anteckning som nämner värdena; egna uppsättningar står kvar. Den nya klassens
  uppsättningar visas när ändringarna är godkända och du öppnar *Ändra* igen.

*Lägg i Ändringar* lägger stegen i ändringssetet och stänger rutan; där förhandsvisar och godkänner du dem som andra steg. Avvisar
skrivverktygen ett av stegen läggs inget av dem in, och rutan säger varför.

Två ändringar har ännu inga fält i rutan men finns för AI-panelen och `dm_changeset` (ifc-model-ops 1.30.0, se
[Modelleringens operationer](modelloperationer.md)). Där kan också **Byt klass** ta många element i ett steg, till exempel alla
IfcBuildingElementProxy som är dörrar, och en typ vars alla element ingår i steget byter klass med dem.

- **Egen egenskapsmall** (`define_pset_template`) definierar en egen egenskapsuppsättning för projektet, till exempel
  `SE-ACME-42_Cleaning`, som en IfcPropertySetTemplate i modellens projektbibliotek (IfcProjectLibrary), med egenskapernas mått och
  tillåtna värden och de klasser den gäller för. `set_properties` prövar sedan en uppsättning med samma namn mot mallen och kopplar
  den till mallen med IfcRelDefinesByTemplate. Namn som börjar med Pset_ eller Qto_ är buildingSMART:s och vägras.
- **Attribut per objekt** (`set_attributes`) sätter Name, Description, LongName, ObjectType och Tag, vart och ett för sig, på upp till
  500 objekt i ett steg, som en tabell hämtad med GlobalId anger dem; `""` tömmer ett attribut och `null` behåller det.

### Ändra de markerade

När flera element är markerade, i listan *Utpekade och markerade* i inspektören, ger **Ändra de markerade** dem en **Status** (ny,
befintlig, rivs eller tillfällig) och ett **Farligt ämne** med **Vad och var** på en gång, till exempel *Rivs* och *Asbest* för alla
fogade fönster i en inventering inför rivning. Python läser IfcOpenShells mallar för ett element av varje klass, och stegen blir som i
*Ändra*: statusen i klassens gemensamma uppsättning (Pset_WallCommon och så vidare) och ämnet som RiskType och NatureOfRisk i
Pset_Risk, på elementen. Det blir ett steg per klass och uppsättning med alla markerade element av klassen. Element vars klass inte
har Status i sin uppsättning, eller inte har Pset_Risk med ämnet (IFC4), får inget, och rutan säger hur många de är; appen gör
aldrig en egen uppsättning för dem. *Lägg till i Ändringar* lägger stegen i ändringssetet, där du förhandsvisar och godkänner dem,
och avvisas ett steg läggs inget in. Materialinventeringen och avfallshanteringsplanen läser statusen och ämnena.

### Placera på kartan

*Placera på kartan* i modellens verktygsrad ger modellen dess läge på kartan, utan AI. Rutan i inspektören visar först vad modellen
har: en kartkonvertering till ett koordinatsystem (LoGeoRef 50), bara platsens latitud och longitud (LoGeoRef 20) eller inget, och
det som är fel:

- konverteringen finns inte i alla överordnade sammanhang eller har olika värden (GRF001);
- Scale ser ut som projektionens skalfaktor, till exempel 0,9996, eller är inte filens längdenhet i meter;
- byggnadens mitt ligger mer än en kilometer från modellens origo. Praxi lägger byggnaden nära origo och låter
  kartkonverteringen ge läget.

Välj **Koordinatsystem** (SWEREF 99 TM, de tolv lokala zonerna, RT 90, UTM-zonerna, ETRS-TM35FIN eller ISN93) och klicka på kartan
där modellens origo ska ligga, eller skriv **Öst** och **Norr**. **Höjd** är höjden för modellens nollnivå i höjdsystemet, RH 2000
för SWEREF 99. **Vridning** är vinkeln från gridöst till modellens X-axel, moturs; **Bäring** är samma sak sedd som projektnorrs
riktning medurs från gridnorr. Under fälten står hur långt projektnorr pekar från gridnorr och från sant norr, och
meridiankonvergensen, alltså hur långt gridnorr ligger från sant norr där origo är. Kartan visar modellens utbredning som en ruta
på platsen; en bakgrundskarta hämtas först när du väljer en och har gett samtycke.

**Inpassning** räknar vridningen och origo ur två eller fler punkter: modellens koordinater och samma punkter inmätta i
koordinatsystemet. Appen anpassar med minsta kvadrat, med skalan hållen vid 1, och visar varje punkts restfel, deras kvadratiska
medel och den skala en fri anpassning skulle ge; en skala långt från 1 betyder en felaktig punkt eller olika enheter. *Använd*
fyller i origo och vridning.

*Lägg i Ändringar* lägger steget `set_site`: platsens latitud och longitud vid origo och kartkonverteringen till systemet, i alla
sammanhang och med Scale som filens längdenhet. Där förhandsvisar och godkänner du det som andra steg.

Under kontrollerna står platsens **prövningsgrund** vid mitten av modellen som den är placerad: detaljplan, områdesbestämmelser,
ingen plan eller okänt, ur planerna i arbetsytan och med källa och datum. Den följer med när du flyttar origo. Där ingen plan i
arbetsytan täcker platsen kan du hämta planer eller bekräfta att kommunen säger att det inte finns någon (se
[planer.md](planer.md#platsens-prövningsgrund)).

**Hämta ur detaljplanen** skriver det som gäller på platsen på IFC:s egna platser, som steg i Ändringar. Planen själv stannar i
arbetsytan, och modellen pekar bara på den:

- den plan som binder platsen (detaljplan eller områdesbestämmelser) som en dokumenthänvisning på platsen (IfcSite), med planens
  beteckning och namn (`set_document`: IfcDocumentReference genom IfcRelAssociatesDocument);
- planens gränsvärden där modellens mitt står, i `Pset_SiteCommon`: **BuildingHeightLimit** (den lägsta högsta höjden över marken),
  **BuildableArea** (största byggnadsarea i m²) och **SiteCoverageRatio** (största byggnadsarea som andel). En höjd över nollplanet,
  en lägsta höjd, antalet våningar och avståndet till gräns har ingen plats i IFC; de stannar i planen och prövas i *Pröva mot
  detaljplanen*;
- fastigheten ur ett fastighetslager i arbetsytan vars yta täcker platsen, i `Pset_LandRegistration.LandID`. Registerkartan är inte
  gränsen på marken, och rutan säger vilket lager beteckningen kom ifrån.

Tomtens kontur skrivs inte: var den hör hemma i IFC är inte avgjort. AI:n läser samma uppgifter med verktyget `get_site_rules`, som
fakta och aldrig som ett besked. Med verktyget `check_plan` prövar den modellen mot planen på samma sätt som kortet *Pröva mot
detaljplanen*, med ändringssetets väggar och bjälklag som ännu inte förhandsvisats, så att den kan se vad en ändring gör med
höjden, byggnadsarean och avstånden innan du godkänner den. Fynden är ett stöd: *Okänt* är aldrig godkänt, och det är nämnden som
avgör.

### Våningen i plan

*Vy* i modellens verktygsrad visar modellen i 3D eller en våning i plan. Planen visar väggarnas axlar och elementens konturer i
våningens eget plan, i meter, ur modellens egna representationer (Axis, FootPrint och profilen hos en extruderad kropp); ett element
som saknar dem räknas under planen. Ett rutnäts stomlinjer (IfcGridAxis) ritas tunt under elementen, på sin våning eller, när
rutnätet står på byggnaden eller tomten, på alla våningar. När en ändring förhandsvisas visar planen förhandsvisningens modell.
Väggar och bjälklag i ändringssetet som ännu inte förhandsvisats ritas streckade i planen, väggarna med sin tjocklek, och deras linjer
fäster som modellens. Ett klick väljer elementet
som i 3D, och tabellen och inspektören följer med. Verktygen under *Modellera* arbetar då i planen på den våning som visas: ett klick
är en punkt i våningens plan, och väljs en annan våning bland verktygen följer planen med. I planen fäster ett klick också mot
axlarna, konturerna och stomlinjerna inom tio bildpunkter, i den här ordningen: en ändpunkt eller ett hörn, en skärning mellan två linjer, en mittpunkt,
foten av en vinkelrät linje från förra punkten och sist närmaste punkt på en linje. Med Skift gäller bara de tre första, annars låses
vinkeln. Raden under verktygen säger vad punkten fäste mot. *Rörelse*, *Snitt*, *Visa bara markerade* och den ortografiska vyn gäller
3D-vyn och är avstängda i planen.

När modellen ligger på kartan ritas planen på platsen under våningen, ur planerna i arbetsytan: en detaljplan eller
områdesbestämmelser som täcker modellens origo, med plangränsen, användningen (kvartersmark, allmän plats och vatten) och
prickmarken, och annars översiktsplanens områden som vägledning. Bara det som ligger inom 500 m från origo ritas. Planen räknas om
från SWEREF 99 TM till modellens egna koordinater genom kartkonverteringen, så den hamnar rätt också när modellen är vriden. Punkterna
fäster mot planens hörn och kanter som mot modellens linjer, men ett klick väljer aldrig planen. Raden under planen säger vilken plan
som visas, och *Dölj planen under våningen* tar bort den. Platsens prövningsgrund står i *Pröva mot detaljplanen* (se
[planer.md](planer.md#platsens-prövningsgrund)).

Byggrättsmätaren står på raden under: byggnadsarean och höjden, med planens gränsvärden när en detaljplan eller
områdesbestämmelser täcker platsen, om byggnaden står på prickmark eller utanför kvartersmark, och det minsta avståndet till
plangränsen och till prickmarken. Väggarna och bjälklagen i *Ändringar* räknas med medan du ritar, innan de förhandsvisats: en vägg
som en låda längs sin axel (0,2 m tjock och 3 m hög när typen bestämmer), ett bjälklag med ovansidan vid våningen (0,25 m tjockt).
Talen räknas som i *Pröva mot detaljplanen*, så de blir desamma där, och ett värde över gränsen visas i rött. Avstånden mäts till
planens ritade linjer, inte till en inmätt fastighetsgräns. Utan detaljplan står talen utan gränser.

*Kartlager under våningens plan* på samma rad visar fastighetsgränser eller befintliga byggnader ur en datamängd i arbetsytan under
våningen, till exempel Lantmäteriets fastighetsindelning och byggnader som du hämtat i Inhämta (Öppna geodata) eller en
kommuns WFS. Det som ligger inom 500 m från modellens origo förs in i modellens koordinater, och punkterna fäster mot hörnen och
kanterna. Ett lager vars namn eller kolumner säger byggnad ritas som grå ytor, allt annat som streckade gränser. Har källan en
kolumn för lägesosäkerhet eller noggrannhet står den på raden; annars står det att källan inte anger den, och då är linjerna
registrets och inte inmätta. Krysset tar bort lagret.

*Planen på platsen* (kartikonen ovanför 3D-vyn) visar detaljplanens högsta höjder som genomskinliga volymer där modellen står, i
planens färger, så att det syns var byggnaden går över dem. En höjd över marken står på marken mitt i ytan; en höjd över
nollplanet (+45,0) visas bara när modellen anger höjden för sitt nollplan (kartkonverteringens höjd eller platsens höjd). *Mark ur
höjdmodellen* hämtar markens höjder runt byggnaden ur Lantmäteriets höjdmodell, med samtycke och nyckel som i planens 3D-vy. Marken
läggs i modellens höjder, och därefter mäter *Pröva mot detaljplanen* och byggrättsmätaren höjden över den marken. Anger modellen
inte sin höjd läggs marken så att den mitt under byggnaden är modellens lägsta punkt.

## Rätt IFC-klass

I IFC är klassen den första klassificeringen: den mest specifika klassen med sin PredefinedType, ObjectType bara när PredefinedType är
USERDEFINED, och ett typobjekt; andra klassificeringssystem läggs ovanpå. AI:n söker klassen för en sak med läsverktyget
`search_ifc_class`, med engelska IFC-ord som *sink* eller *handrail*, i dokumentationen av modellens schema som följer med
IfcOpenShell, och ändringssetet godtar bara klasser som finns och inte är abstrakta i modellens schema och PredefinedType ur klassens
lista. Kortet *IFC-klasser* i Kontrollera (och läsverktyget `get_class_report`) räknar proxyelement (IfcBuildingElementProxy),
USERDEFINED utan namn, element utan typ, PredefinedType på både typ och element (regeln OJT001) och element utanför den rumsliga
strukturen (SPS007), med exempel.

Det kortet läser bara vad filen säger. *Misstänkt fel klass* i samma lista läser också byggdelarnas form, läge, samband och namn, i appens
Python: det som fyller en öppning utan att vara dörr eller fönster, ett bjälklag som står, en vägg som ligger, en kropp stor som ett rum,
ett utrymme utan rum och ett namn som säger en annan klass. Fynden är misstankar, var och en med sin säkerhet. *Skapa datamängd* sparar
dem som en tabell med en rad per fynd: klassen, klassen den kan vara, säkerheten och det som mättes. Det du kryssar i läggs i modellens
ändringar, och inget ändras förrän du godkänner. Steg för steg, med det kontrollen inte ser:
[Är IFC-klasserna rätt?](ifc-klasser.md#4-leta-efter-misstänkt-fel-klass).

## buildingSMART:s regler i förhandsvisningen

Förhandsvisningen prövar också det som ändringssetet skapar eller ändrar mot ett urval av buildingSMART:s normativa regler, samma regler
som buildingSMART:s valideringstjänst använder (ifc-gherkin-rules), överförda till appens egen Python:

- **IFC102**: inga avvecklade entiteter, attribut eller värden i filens schema, till exempel IfcWallStandardCase, väggen STANDARD eller
  IfcBuildingStorey.Elevation i IFC 4.3;
- **GEM111**: inga upprepade punkter i polylinjer och polyloopar, och en sluten polylinje slutar på sin egen första punkt;
- **SWE001**: profiler som inte skär sig själva (prövat med shapely);
- **PSE001** och **PSE002**: en standarduppsättning (Pset_) har schemamallens namn, egenskaper, typer och klasser, och en egen uppsättning
  börjar inte som Pset;
- **QTY001**: en mängduppsättning (Qto_) följer mallen och har MethodOfMeasurement BaseQuantities;
- **GRF001**, **GRF003** och **GRF005**: alla sammanhang har samma koordinatoperation, en modell med byggnad har ett koordinatsystem,
  och kartkonverteringens skala stämmer med enheterna;
- **SPS007**: byggdelar ligger i den rumsliga strukturen, och en del av en byggdel ligger inte samtidigt i en våning;
- **OJT001**: PredefinedType står på typen eller på elementet, inte på båda, och USERDEFINED har ett namn;
- **PJS003**: varje GlobalId har 22 tillåtna tecken och börjar med 0–3, och inget GlobalId används två gånger.

Varje fynd bär sin regels kod. Det buildingSMART räknar som överenskommelser ger fel, som hindrar godkännandet precis som schemafel;
branschpraxis (PSE002, GRF003 och GRF005) ger varningar, som står för sig. Bara det som ändringssetet orsakar räknas: det som redan
fanns i modellen spärrar ingenting. AI:n får de regler som inte håller efter varje förhandsvisning och rättar dem, som den gör med
topologin. Appen har inte hela regelsviten: GRF005 känner koordinatsystemets enhet för de nordiska koder som appen skriver eller ur
dess MapUnit, och SWE001 följer polylinjer, indexerade kurvor och sammansatta kurvor av dem. Hela sviten hör hemma på servern.

Därför skriver appen inte heller själv det som IFC102 avvecklar. I IFC4 och senare blir en beklädnad med `host` en del av
byggdelen den täcker (IfcRelAggregates) eller ligger i rummet, i stället för IfcRelCoversBldgElements och IfcRelCoversSpaces, och
trappans antal steg och mått står bara i Pset_StairFlightCommon. I IFC 4.3 står karmens och dörrbladens egenskaper i
Pset_DoorLiningProperties, Pset_DoorPanelProperties och Pset_WindowLiningProperties, som ersätter IfcDoorLiningProperties och de andra.
En standarduppsättning som kom först med IFC4, till exempel Pset_Condition i en IFC2X3-fil, ger bara en varning av PSE001.

*Godkänn* kör dessutom schemats EXPRESS-regler (WHERE-regler och funktioner) med IfcOpenShell; pytest hämtas för dem som komponent
första gången. Ett ändringsset som bryter mot en regel som modellen klarade förut godkänns inte, och meddelandet namnger regeln; be
AI:n rätta ändringssetet och godkänn igen. I en modell med fler än 300 000 instanser hoppas EXPRESS-reglerna över, och loggen säger det.

## Native IFC

Kortet **Native IFC** i Kontrollera hittar det som en modell skriver på ett eget sätt där IFC har en egen plats, vanligt i modeller
från andra program, och föreslår stegen som skriver det på IFC:s sätt:

- status (ny, befintlig, rivs, tillfällig) i en egen egenskapsuppsättning, till exempel Bonsais `EPset_Status`, blir Status i klassens
  Pset_*Common (`set_properties`);
- en klass som text i en egenskap som heter som sitt system (CoClass, BSAB, Uniclass, OmniClass, NS 3451, CCI, Talo 2000 med flera)
  blir en IfcClassificationReference i systemet (`set_classification`); en egenskap som bara heter Klassifikation säger inte vilket
  system den hör till och får inget steg;
- ett material som text blir ett IfcMaterial på elementet (`assign`);
- fastighetsbeteckningen i `IfcSite.LandTitleNumber`, som IFC 4.3 avråder från, blir `Pset_LandRegistration.LandID`;
- georeferering i egenskaper utan IfcMapConversion visas, men skrivs med *Placera på kartan* i Rita.

Det som redan står på IFC:s plats lämnas. *Lägg 3 steg i ändringssetet* öppnar modellen i Rita med stegen i ändringssetet, där du
förhandsvisar och godkänner dem; de egna egenskaperna står kvar tills du tar bort dem.

## Grunduppgifter

Kortet **Grunduppgifter** i Kontrollera prövar en modell mot grundreglerna i Praxi, BIM Alliances anvisningar för IFC, här med appens
egna ord; inga texter, värdelistor eller mallar ur Praxi följer med appen. Kortet läser modellen när du trycker på knappen:

- filhuvudet anger vy (MVD), programmet som skrev filen, förprocessorn och tidpunkten (författare och organisation visas inte);
- modellen har ett projicerat koordinatsystem med en enda EPSG-kod, en kartkonvertering och ett höjdsystem;
- projektet, platsen, byggnaden och våningarna har namn, byggnaden även ett längre namn och våningarna en beskrivning;
- varje rum har ett nummer i Name, och inget nummer används två gånger i samma byggnad;
- en egen egenskapsuppsättning börjar inte som IFC:s (Pset_, Qto_), börjar med en landskod (SE-…), har bara A–Z, siffror, - och _, och
  egenskaper i PascalCase utan å, ä och ö;
- inget värde bär sin enhet: 40, inte "40 dB".

Varje kontroll visas som uppfylld, att se över eller fel, med de första exemplen. IDS kan inte pröva filhuvudet eller att något är
unikt, och därför är det ett eget kort.

## Beteckningar och system

En referensbeteckning enligt IEC 81346 säger vilken funktion, produkt eller plats ett objekt har i anläggningen, till exempel
`=A1-UAA001` (funktionen A1, produkten UAA001) eller `+B1=A1-QQA1` (platsen först). IFC har ingen egen plats för den, och Praxi lägger
den i elementets eller typens Tag. Klassen läggs som vanligt med klassifikationen.

**Ge beteckningar.** Ändra med AI i Rita och `dm_changeset` i Analysera har operationen `set_reference_designation`, som skriver
en beteckning per element eller typ i Tag. Mellanslag tas bort, en tom beteckning tar bort den, och en beteckning av en annan form
vägras. Formen prövas (aspekter som börjar med =, -, +, % eller #, följda av bokstäver, siffror och punkter, och en terminal efter :),
inte klasserna, som följer projektets tabell (till exempel CoClass eller IEC 81346-2). Rum, zoner, system och våningar har ingen Tag;
ge dem en egenskap i stället.

**Pröva beteckningarna.** Kortet **Beteckningar och system** i Kontrollera läser elementens Tag och systemen som filen ger element
(IfcSystem, IfcDistributionSystem, IfcBuildingSystem med flera) när du trycker på knappen, och visar:

- Tag som börjar som en beteckning men har en annan form;
- beteckningar som flera element har;
- per system hur många element det har och hur många som har en beteckning, med de element som saknar en när modellen använder
  beteckningar alls (en modell utan beteckningar får inga anmärkningar);
- beteckningarna, med elementen som bär dem.

En Tag av annat slag, till exempel ett nummer som projekteringsprogrammet skrivit, räknas bara.

**Föreslå beteckningar.** Under resultatet föreslår kortet beteckningar för elementen utan beteckning, för systemens element eller
för alla byggdelar (rum, zoner, våningar, system, öppningar och portar får ingen). Förslaget sätts samman av:

- platsen (+) ur våningens namn, när *Med våningen* är på;
- funktionen (=) ur systemets namn, när *Med systemet* är på; ett element i flera system får det första efter namn;
- produkten (-) ur elementets klass i filen (den första klassificeringens kod), annars ur IFC-klassens versaler (IfcDuctSegment
  blir DS), och ett löpnummer med tre siffror per början som ingen beteckning i modellen redan har.

Ett namns kod är dess första ord när det har en siffra (`VS01` ur "VS01 Värme"), annars hela namnet, med bokstäver och siffror
(`PLAN1` ur "Plan 1", `PLANM1` ur "Plan -1"). En Tag som börjar som en beteckning men har fel form får ett förslag; en Tag av
annat slag behålls. **Skriv i modellen** skriver förslagen som ett ändringsset med `set_reference_designation`, ett steg i
datamängdens historik som kan ångras, och läser sedan modellen igen. Förslagen är en början, inte projektets tabell: byt
koderna mot projektets klasser där de behövs.

## Appens IDS-filer

Appen har egna IDS-filer i `presets/ids/`, skrivna efter öppna regler:

- **SE-Dataspatium_Grund.ids**: namn på plats, byggnad, våningar och rum, inga proxyelement, och en PredefinedType på bjälklag, tak,
  dörrar, fönster och beklädnader (USERDEFINED godtas med ett namn).
- **SE-Dataspatium_Klimatdeklaration.ids**: LoadBearing på väggar, bjälklag, tak, pelare och balkar, IsExternal på väggar, dörrar och
  fönster, material på byggdelarna, en kategori på varje material och basmängder: det som den preliminära klimatdeklarationen läser.
- **SE-Dataspatium_Bygglov.ids**: det som länder som tar emot modeller i bygglov kräver gemensamt: SWEREF 99 (gärna sammansatt med
  RH 2000) och en kartkonvertering, fastigheten i `Pset_LandRegistration.LandID`, byggnadens id i `Pset_BuildingCommon.BuildingID`,
  byggnadens ändamål ur Boverkets ändamålskatalog, `AboveGround` på våningarna, rum med `LongName` och nettoarea, `IsExternal` och
  `Status` (ny, befintlig, rivs) på väggarna. Det är appens förslag tills Boverket ger ut en nationell specifikation för lovmodeller.

IDS nämner en klass utan dess underklasser, så IFC4:s klasser …StandardCase har egna specifikationer, och en specifikation gäller bara
de IFC-versioner den anger. Uppdragsbeskrivningen väljer en fil efter syftet (syftet Bygglov väljer SE-Dataspatium_Bygglov), och
IDS-kontroll i Analysera kan köra dem.

## Redo för bygglov

Kortet **Redo för bygglov** i Kontrollera prövar på en gång om modellen kan följa med en ansökan om bygglov. *Pröva* startar Python
och kör IDS-filen SE-Dataspatium_Bygglov, schemakontrollen och georefereringens kontroller ur Grunduppgifter, och läser vad som gäller
där modellen står. Kortet säger om modellen är redo eller hur många saker som återstår, och visar varje krav i IDS-filen som uppfyllt,
saknas eller gäller inte, med vad du ska göra och några av elementen när det saknas; schemats fel (varningarna hindrar inte),
georeferensen och platsen. Inom en detaljplan eller områdesbestämmelser visar kortet planen och dess gränser och hänvisar till *Pröva
mot detaljplanen*. Har platsen ingen detaljplan enligt kommunen säger kortet att byggnadsnämnden prövar lokaliseringen mot 2 och 8 kap.
plan- och bygglagen och att ett förhandsbesked kan pröva den först, och översiktsplanen visas som vägledning. Hittas ingen plan alls
säger kortet att det inte betyder att platsen saknar plan. Kortet är ett stöd, inte ett besked: nämnden avgör ansökan. Modellen ändras
inte.

Efter prövningen sparar **Ansökans paket (ZIP)** det som modellen bidrar med till ansökan i en fil att bifoga kommunens e-tjänst:

| Fil | Innehåll |
|---|---|
| Modell/… .ifc | Lovmodellen som den är |
| Ritningar/Ritningar … .pdf | Planer, sektioner och fasader ur modellen (se *Planer, sektioner och fasader ur modellen* under Export) |
| Redo för bygglov … .txt | Prövningens rapport, som kortet visar den |
| Innehåll.txt och Innehåll.json | Filerna med storlek och SHA-256, så att nämnden kan se att ritningarna och rapporten är gjorda ur modellen i paketet |

Där platsen saknar detaljplan heter knappen **Paket för förhandsbesked eller bygglov**, och innehållsförteckningen säger att nämnden
prövar lokaliseringen och att ett förhandsbesked kan pröva den först. Situationsplanen sparas med kortet *Pröva mot detaljplanen* och
bifogas för sig. Eftersom modellen följer med som den är visas granskningen före delning först, med personuppgifter i modellen och
känslighetsmärkningen. Inget skickas.

## Regler med paragraf

Kortet **Regler med paragraf** i Kontrollera prövar modellen mot de regler i Boverkets byggregler som har ett mått, och varje regel
visar paragrafen den vilar på. *Pröva reglerna* startar Python och mäter modellens ramper, dörrar, våningar och hissar med IfcOpenShell (reglerna ur BFS 2024:7, 2024:9 och 2024:12):

| Regel | Paragraf | Vad som mäts |
|---|---|---|
| Rampens lutning högst 1:12 | BFS 2024:12 2 kap. 4 § | `Pset_RampFlightCommon.Slope` för varje rampdel |
| Fri passage minst 0,80 m | BFS 2024:12 1 kap. 6 § | Dörrens hela bredd (`OverallWidth`): under 0,80 m uppfylls regeln inte, under 0,90 m bedömer du karm och dörrblad |
| Fri höjd minst 2,00 m i dörrar | BFS 2024:9 2 kap. 25 § | Dörrens hela höjd (`OverallHeight`): under 2,00 m uppfylls regeln inte, under 2,10 m bedömer du karmen |
| Hiss där nivåskillnaden är större än 1 m | BFS 2024:12 2 kap. 2 § | Skillnaden mellan byggnadens högsta och lägsta våning (`Elevation`): med mer än 1 m och utan hiss (`IfcTransportElement` av typen `ELEVATOR`) uppfylls regeln inte |
| Hissens fria utrymme har en kortsida på minst 1,10 m | BFS 2024:12 2 kap. 5 § | Den kortare av `ClearWidth` och `ClearDepth` i `Pset_TransportElementElevator` |
| Mer än en hiss i byggnader med fler än tio plan | BFS 2024:12 2 kap. 5 § | Antalet hissar i byggnader med fler än tio våningar (`IfcBuildingStorey`); andra byggnader prövas inte |
| Räddningshissens korg minst 1,1 × 2,1 m | BFS 2024:7 2 kap. 43 § | `ClearWidth` och `ClearDepth` på hissar där `FireFightingLift` är sant: kortsidan minst 1,1 m och långsidan minst 2,1 m |

Varje regel visar sin status, hur många element som uppfyller den, ska bedömas eller saknar måttet, och de element som inte uppfyller
den, de sämsta först. Ett mått som saknas i modellen gissas inte fram ur geometrin. *Visa paragrafen* hämtar paragrafens gällande text
ur Boverkets författningssamling (efter samtycke för API-hämtning till api.boverket.se) och visar om regelns ord fortfarande står där.
Har lydelsen ändrats sedan regeln skrevs säger kortet det, och då ska du läsa den nya texten innan du litar på regeln. Vilka dörrar
och ramper paragrafen gäller, till exempel de som ska vara tillgängliga, avgör du. Kortet är ett stöd, inte ett beslut, och modellen
ändras inte.

AI:n har samma prövning med verktyget `check_rules` (när appens Python redan är igång) och läser en paragrafs gällande text med
`read_section`, antingen för en av reglerna eller för en föreskrift och paragraf, till exempel BFS 2024:12 2 kap. 4 §. Den citerar
paragrafen, frågar dig om det modellen inte visar och fäller aldrig något avgörande.

**Som IDS-fil** gör reglerna till en IDS-fil bland datamängderna, `SE-Dataspatium_Regler`: en specifikation per regel och IFC-klass (inte hissen, vars undantag IDS inte kan säga),
med paragrafen som namn, paragrafens ord som beskrivning och vad regeln läser som instruktion. Den kan prövas mot modeller som andra
IDS-filer och göras till kontrollpunkter i kontrollplanen. Gränserna står i SI-enheter som IDS kräver, rampens lutning som vinkel i
radianer. Dörrens bredd och höjd läses ur dess mängder (`Qto_DoorBaseQuantities`), eftersom IDS-prövningen räknar om en egenskaps
värde till meter men inte ett attributs; en dörr utan mängderna prövas inte av IDS-filen, men kortet läser dess mått. Ett element
som saknar värdet underkänns inte, och det som kortet säger att du ska bedöma passerar i IDS-filen.

**Gör kontrollpunkter** visas när reglerna har prövats och gör en kontrollpunkt i modellens kontrollplan per regel som hittade
element: paragrafen som krav ur Boverkets författningssamling, paragrafens ord som kravets text, det egenskapskrav i PBL 8 kap. 4 §
som paragrafen hör till, mätning som metod, protokoll som dokumentation och elementen som regeln hittade. Underlaget säger hur många
element som inte uppfyllde regeln, hur många du ska bedöma och hur många som saknade mått. En regel som redan har en kontrollpunkt
får ingen ny, så knappen kan tryckas igen när modellen har ändrats. Vilka av elementen paragrafen gäller, till exempel vilka dörrar
som ska vara tillgängliga, begränsar du själv i kontrollplanen.

En kontrollpunkt vars krav ur Boverkets författningssamling är en av reglerna (samma föreskrift och paragraf) får regeln med sig när
kontrollplanen skrivs i modellens IFC: gränsvärdet som IfcObjective med IfcMetric, se *Kontrollplanen i modellen*.

### Byggnadsklass

Under reglerna visar kortet varje byggnads **byggnadsklass** Br0–Br3 enligt brandreglerna, BFS 2024:7 2 kap. 5–8 §§ i lydelsen enligt
BFS 2025:10. Klassen räknas ur antalet plan ovan och under mark och byggnadsarean:

| Klass | Byggnader | Paragraf |
|---|---|---|
| Br0 | Fler än tjugo plan ovan mark, eller fler än två plan under mark | 2 kap. 5 § |
| Br1 | Tre till tjugo plan ovan mark, utom tre plan i ett en- eller tvåbostadshus eller en komplementbyggnad till ett sådant | 2 kap. 6 § |
| Br2 | Två plan ovan mark och en byggnadsarea större än 200 m², eller tre plan i ett en- eller tvåbostadshus eller en komplementbyggnad till ett sådant | 2 kap. 7 § |
| Br3 | Högst ett plan ovan mark, två plan och högst 200 m² byggnadsarea, eller två plan i ett en- eller tvåbostadshus eller en komplementbyggnad till ett sådant | 2 kap. 8 § |

Planen läses ur `Pset_BuildingStoreyCommon.AboveGround`. Säger modellen inte det räknas ett plan ovan mark när dess nivå är noll
eller högre, och kortet säger hur många plan som räknades så. Byggnadsarean läses ur `Qto_BuildingBaseQuantities.FootPrintArea`, och
om byggnaden är ett en- eller tvåbostadshus eller en komplementbyggnad gissas ur `Pset_BuildingCommon.OccupancyType`. Allt kan du
ändra i kortet. Varken föreskriften, Boverkets begreppsbank eller vägledningen definierar vad ett plan är, så det här säger du själv:

- vilka plan som ligger under mark där marken sluttar;
- om personer vistas varaktigt på det översta planet; ett plan utan varaktig vistelse, till exempel ett fläktrum eller en
  förrådsvind, räknas inte;
- hur många entresolplan som inte räknas: högst hälften av planet under och högst 100 m², i Br3 högst 200 m² eller 500 m² i lager
  och industrier.

Klassen visas med paragrafen den vilar på. Har byggnaden två plan ovan mark och ingen byggnadsarea säger kortet att arean behövs.
**Skriv i modellen** skriver klassen i `Pset_BuildingCommon.FireProtectionClass` på byggnaden, IFC:s plats för den, som ett steg
som kan ångras. Klassen är ett stöd för brandskyddet och kontrollplanen, inget beslut. AI:ns `check_rules` ger samma klass per
byggnad, räknad som om alla plan har varaktig vistelse och alla entresolplan räknas.

## Granska lovmodellen

Nämnden tar emot ansökans paket (ZIP) i Inhämta som vilken fil som helst. Appen känner igen paketet på innehållsförteckningen
(`Innehåll.json`), prövar varje förtecknad fil mot dess storlek och SHA-256 och läser modellen som en modelldatamängd. Ritningarna och
rapporten sparas bredvid modellen som bilagor. En fil som ändrats, saknas eller inte står i förteckningen sägs, men paketet vägras inte.

En sådan modell har kortet **Granska lovmodellen** först i Kontrollera:

- vad paketet gäller (bygglov, eller förhandsbesked eller bygglov utanför detaljplan), när det sammanställdes och togs emot;
- om filerna stämmer med innehållsförteckningen, och annars vilka som inte gör det;
- vad sökandens rapport Redo för bygglov sade, och knappar för att spara ritningarna och rapporten ur paketet;
- *Ändrat sedan förra inlämningen*: välj en tidigare inlämning av samma ansökan och tryck *Jämför*, så listas de tillkomna, borttagna
  och ändrade elementen efter GlobalId;
- *Nämndens beslut*: diarienummer, beslut (komplettering begärs, beviljat eller avslag), datum och en anteckning, som *Spara
  beslutet* sparar i datamängden.

Samma kontroller som sökandens, Redo för bygglov, Pröva mot detaljplanen och Regler med paragraf, står i korten nedanför och körs på
samma version. Synpunkter på element skriver du som ärenden (BCF) i Bearbeta och skickar med Dela. Kortet markerar stegen i
processguidens *Granskning av lovansökan*. Beslutet sparas bara i datamängden; att sätta det på versionen på servern väntar på
Dataregium.

## Pröva mot plan- og bygningsloven

När landet för modelleringen är Norge (se [anvandarguide.md](anvandarguide.md#land-för-modelleringen)) har en IFC-modell kortet
**Pröva mot plan- og bygningsloven** i Kontrollera i stället för de svenska korten. *Pröva* mäter byggnaden ur modellen på samma
sätt som Pröva mot detaljplanen och prövar den mot norsk lag, där ingen plan säger annat:

| Prövning | Regel | Vad kortet säger |
|---|---|---|
| Höjd utan stöd i plan | pbl § 29-4 första stycket, TEK17 § 6-2 | *Gesimshøyde* högst 8 m och *mønehøyde* högst 9 m |
| Avstånd till grannegränsen | pbl § 29-4 andra stycket, TEK17 § 6-2 tredje stycket | Det avstånd varje fasad behöver: halva fasadens gesimshöjd i medel och aldrig under 4 m |
| Fristående byggnad utan ansökan | byggesaksforskriften (SAK10) § 4-1 första stycket a | BYA högst 50 m², møne högst 4,0 m och gesims högst 3,0 m; BRA, ett plan utan källare, 1,0 m till gräns och byggnader och att den inte är för boende bedömer en människa |

Höjderna mäts över den färdiga markens medelnivå runt byggnaden, när modellen ritar marken, och annars över byggnadens lägsta
punkt, vilket kortet säger. *Gesimshøyde* läses där taket möter väggens utsida längs de fasader vars överkant är vågrät; en
gavel ger ingen gesims. Appen har inga norska fastighetsgränser, så avståndet mäts av en människa, från fasadlivet (TEK17 § 6-3).
Närmare än så kan kommunen godkänna med grannens skriftliga samtycke eller för en liten fristående byggnad (pbl § 29-4 tredje
stycket). Areorna är mätta ur modellen och inte enligt NS 3940 själv, som inte finns fritt. Ett värde inom 5 cm från en gräns står
som *Bedöms*. En plan kan ange andra höjder och går då före lagen. Prövningen är ett stöd och inget besked: kommunen avgör.
Modellen ändras inte, och inget hämtas.

## Byggt enligt lovet

Kortet **Byggt enligt lovet** i Kontrollera jämför modellen, det som byggts, med den version som bygglovet gavs för, som underlag
inför slutbeskedet. Lägg in den beviljade versionen som en egen datamängd, till exempel modellen som skickades med ansökan eller den
signerade versionen från servern, och välj den under *Den beviljade versionen*. *Jämför* mäter båda byggnaderna uppifrån på samma
sätt som Pröva mot detaljplanen och jämför elementen på GlobalId:

| Mått | Vad som jämförs | Som beviljat när skillnaden är högst |
|---|---|---|
| Läget | Hur långt byggnadens fotavtryck har flyttats, i mitten och i det hörn som flyttats längst (SWEREF 99 TM) | 0,1 m |
| Byggnadsarea | Fotavtryckets area | 1 m² eller 1 % |
| Bruttoarea | Våningarnas area | 1 m² eller 1 % |
| Höjd | Byggnadens höjd över sin lägsta punkt | 0,1 m |
| Högsta punkt | Den högsta punkten i RH 2000, när modellen är georefererad | 0,1 m |
| Element | Tillkomna, borttagna och ändrade element, med de första av varje | Inga skillnader |

Ett mått som inte kan mätas, till exempel för att en modell saknar georeferering, står som *Okänt* och aldrig som godkänt. Kortet
markerar steget *Byggt enligt lovet* i processguidens kontrollplan. Jämförelsen är ett stöd, inte ett beslut: byggnadsnämnden avgör
om byggnaden stämmer med lovet och om en avvikelse kräver ett nytt lov. Ingen av modellerna ändras.

## Jämför versioner

Knappen *Jämför* i modellvyn jämför den öppna modellen med en sparad version av samma datamängd (Versioner i Bearbeta) eller med en
annan IFC-modell i arbetsytan, till exempel en nyare version hämtad från ett CDE. Elementen matchas på GlobalId; panelen listar vad som
bara finns här, bara i den andra och vad som ändrats, attribut för attribut och egenskap för egenskap. I 3D färgas det som bara finns
här grönt och det ändrade gult; *Visa den andra versionen* ritar i stället den andra filen med det som bara finns där rött. *Markera*
lägger skillnaderna i urvalet. Ingenting ändras; samma jämförelse får senare Dataregiums diff-API som källa.

För en modell hämtad från Dataregium visar panelen också *Serverns ändringsset*: ändringarna som gav den hämtade versionen på
servern, när den godkändes från ett ändringsförslag, med ärendet, vem som föreslog och godkände, basversionen (den version förslaget
prövades mot) och varje ändring med instans, attribut, gammalt och nytt värde. *Markera* markerar instanserna i modellen. En version
som laddats upp som hel fil har inget ändringsset. Det är en tredje källa bredvid ögonblicksbilderna och de andra modellerna.

Med *Serverns versioner* hämtas dokumentets övriga versioner på Dataregium som val i listan *Jämför med*. Väljer du en av dem räknas
jämförelsen av servern (dess diff mellan versioner, efter GlobalId och attribut, med placering, form, behållare och typ som egna
fält) och visas som samma listor och färger här, men utan den andra versionen i 3D; hämta den versionen om du vill se den. När
STEP-id:n hör ihop i båda versionerna jämför servern också instans för instans (Dataregium från fas 5.1): under varje element står då
de tillagda eller ändrade instanserna i den andra versionen och de borttagna i den här, med STEP-id, och ett element där bara
instanser under det har ändrats, till exempel en punkt i en väggs profil, står bland de ändrade. Instanser som inget objekt når, som
en ägarhistorik, står under *Utan objekt*, och instanser som fler än 100 objekt når, som en stil eller en enhet, under *Gemensamma
instanser*, utan att markera några objekt. Är den ena versionen en omexport, eller jämför du med ett annat dokument, säger panelen att
jämförelsen gjordes på GlobalId.

Har servern revisioner för containern (Dataregium) står den senaste publicerade revisionen före den här versionen först och är vald,
till exempel *Sedan revision C01 (publicerad, A1), version 2*, eller den senaste delade när ingen är publicerad: då visar jämförelsen
vad som ändrats sedan förra bygghandlingen eller förra leveransen.

Har servern dokumentets historik i projektets git (Dataregium från fas 5.5) hämtar *Serverns versioner* i stället historiken, nyast
först och hundra punkter åt gången med *Nyare* och *Äldre*: versionerna, uppladdningar som de kom innan servern sammanfogade dem,
förslagens prövningar och uppladdningar som inte gick att sammanfoga. Varje punkt visar när den gjordes, av vem och dess rubrik. Den
valda punkten jämförs med den här versionen genom serverns jämförelse av två sidor, där en sida är ett versionsnummer eller en commit,
och visas som listorna och färgerna ovan. En konflikt sparas bara en tid; efter den säger panelen att den inte finns kvar. Utan
historiken på servern hämtar knappen versionerna som förut.

Kan servern gå tillbaka till en äldre version (Dataregiums återgång) står *Gå tillbaka till version …* under listan när en äldre
version av dokumentet är vald. Efter ditt ja lägger servern upp en ny version med den äldre versionens innehåll, byggd på den version
som den här kopian kom från. Inget försvinner: versionerna efter den äldre finns kvar i historiken. Har någon lagt upp en nyare
version under tiden vägrar servern, och panelen ber dig hämta den senaste först. Datamängden här ändras inte; hämta den nya
versionen för att arbeta vidare i den.

## Dubbletter mellan modeller

Kortet **Dubbletter mellan modeller** i Kontrollera prövar den valda IFC-modellen mot andra IFC-modeller av samma byggnad i
arbetsytan, till exempel arkitektens mot konstruktörens när de ska samordnas. Välj modellerna under *Pröva mot* och tryck på *Sök
dubbletter*. Kontrollen arbetar på samma trianglar som 3D-vyn och kollisionskontrollen, i en egen tråd, och behöver varken Python
eller nät. Modellerna måste dela koordinatsystem.

- **Samma GlobalId**: en byggdel eller ett rum har samma GlobalId i mer än en modell. Varje objekt ska ha ett eget; det händer till
  exempel när en modell har fått med element ur en annan. Har båda geometri mäts också hur mycket de överlappar. Projekt, plats,
  byggnad och våningar med samma GlobalId i flera modeller räknas bara, eftersom modeller som utgår från samma grund behåller dem.
- **Samma byggdel två gånger**: byggdelar av samma klass i två modeller som överlappar till minst *Överlapp* (90 % om inget annat
  anges). StandardCase och ElementedCase räknas som sin klass, och tak räknas som bjälklag och trapplopp som trappor, eftersom de kan
  stå för samma sak. Överlappet är den gemensamma volymen delad med det större elementets volym, mätt med strålar genom punkter i ett
  rutnät där ytorna är slutna; går volymen inte att mäta avgör lådorna runt elementen. En vägg på 200 mm inne i en på 250 mm
  överlappar alltså till 80 %. Par med samma GlobalId hör till den första kontrollen.
- **Våningar på olika höjd**: en våning med samma namn (utan hänsyn till versaler och mellanslag) har höjder som skiljer mer än en
  millimeter i två modeller.

Fynden visas i en tabell med båda elementens modell, id, GlobalId, typ och namn, överlappet i volym och i lådorna, våningarnas höjder
och en punkt i modellernas koordinater. Välj en rad för att se fyndet i inspektören, där *Visa i* öppnar vart och ett av elementen i
modellvyn i Bearbeta. Därifrån:

- *Markera i* markerar en modells element i fynden i modellvyn i Bearbeta.
- *Spara som BCF* sparar ett ärende per fynd i en BCF-fil, med en vy på platsen och elementen markerade och färgade, och båda
  modellernas filer i ärendets huvud. Våningarna har ingen plats och får ingen vy.
- *Skicka som ärenden* skapar ärendena i modellens projekt på servern, för en modell som hämtats från ett CDE.
- *Skapa datamängd* sparar tabellen.

Byggdelar som 3D-vyn inte kan rita prövas inte som dubbletter, och resultatet säger hur många de är.
