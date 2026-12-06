# Dela

Läget Dela samlar det som handlar om att ge data till andra människor och enheter. Exportera handlar om filer till
den egna datorn; Dela om paket, GitHub, enheter, delningsmenyn, publicering och mottagning. Innan datamängder lämnar
appen går de genom en granskning av personuppgifter (se nedan).

## Paket

Ett paket är en ZIP-fil med valda datamängder och det som hör till dem: diagram, dashboards, mallar,
anteckningsböcker och skript, tillsammans med ett meddelande, avsändarens namn och en ändringslogg över det som
gjorts med varje datamängd sedan den senast delades. *Skapa paket* öppnar dialogen med alla datamängder förvalda;
med en datamängd vald finns också *Paketera bara den*. Mottagaren öppnar paketet under *Ta emot* och ser meddelande
och ändringar innan något tas in. Inspektören visar hur mycket som finns att dela. Se också
[format.md](format.md) om paketets uppbyggnad.

**Filerna.** En datamängd med filer visar hur stora de är, och du kan låta dem stanna hemma för att göra paketet mindre. Raderna följer med. Utan sina filer visar en bildsamling bara uppgifterna om bilderna, och ett dokument sin text. Ett raster lämnar bara originalfilerna hemma och behåller sina förhandsvisningar och miniatyrer, så storleken gäller originalen; ett sparat ortofoto har inga original att lämna.

**Datapaket.** Under *Fler alternativ* gör *Även som datapaket (CSV) för andra program* att tabellerna också följer med som ett
Frictionless-datapaket i mappen `datapackage` i paketet: en CSV-fil per tabell och `datapackage.json` med kolumnernas typer och
etiketter. Det skrivs ur kopiorna som lämnar appen, så granskningens val (bortplockade och pseudonymiserade kolumner) gäller även där.
Mappen ensam kan läsas av program som R, Python och QGIS, och av Dataspatium själv som ett datapaket.

## GitHub

Arbetsytan som en mapp i ett GitHub-repo, helst privat. Ange repo (`ägare/namn`), gren och mapp, och en finkornig
åtkomstnyckel som bara får läsa och skriva innehållet i det repot. Nyckeln används under sessionen eller sparas
krypterad; ingenting skickas förrän du trycker *Skicka till GitHub*, *Hämta från GitHub* eller *Föreslå på GitHub*. Bara ändrade filer
skickas, i en commit med ditt meddelande. Vid hämtning väljer du, som för paket, om datamängder som redan finns ska
ersättas (den egna versionen sparas under *Versioner*). Första gången frågar appen om tillåtelse att kontakta
GitHub (se *Internetåtkomst* i [anvandarguide.md](anvandarguide.md)).

## Samarbeta via GitHub

När du hämtar från GitHub jämförs det som redan finns här med det hämtade, efter deras historik. Dialogen säger för varje
datamängd vem som har ändrat vad, och kommentarer och anteckningar från båda sidor behålls alltid.

- Har bara den andra sidan ändrat data tas den versionen in, och din sparas som en version att gå tillbaka till.
- Har bara du ändrat data behålls din version.
- Har båda ändrat väljer du: behåll båda, med den hämtade som en egen datamängd, behåll din eller ta den hämtade. Att behålla
  båda är förvalt, så inget försvinner.

Kommentarer från andra som du inte har läst syns i statusraden. Ett klick öppnar dem, och namnet på den som skrivit står vid
varje kommentar. Namnet är det som personen själv har angett.

En IFC-modell kan också föreslås som ett ändringsförslag (en pull request på GitHub). Välj modellen i listan och tryck på
*Föreslå på GitHub* under GitHub-kortet. Repot, grenen och mappen är kortets, och åtkomstnyckeln behöver då också
*Pull requests: Read and write*.

- Du skriver rubrik och beskrivning för ändringsförslaget och ett meddelande för commiten. Sedan går modellen genom
  granskningen före delning, och det är den granskade kopian av modellens fil som skickas.
- Filen läggs i en ny gren, `dataspatium/<modellens namn>-<datum och tid>`, som utgår från grenen i kortet, och ett
  ändringsförslag öppnas från den nya grenen mot kortets gren. Länken till förslaget visas på kortet.
- Filen hamnar där modellen föreslogs förra gången, annars som `datasets/<id>.ifc` i kortets mapp, på samma sätt som arbetsytan
  namnger datamängden. En modell som hämtats från en GitHub-adress i samma repo (*Webbadress* i Inhämta) går tillbaka till
  samma fil, och filen den hämtades som är dess bas.
- Har filen på grenen ändrats sedan modellens bas, det vill säga filen den kom från eller den som fanns på grenen när den föreslogs
  första gången, sammanfogas ändringarna med dina först, som i *Till CDE*. Går sammanfogningen rent blir modellen här den
  sammanfogade och det är den som föreslås; sammanfogningen går att ångra. Finns det krockar listas de, och ingenting skickas.
  Vet appen inte vilken version modellen bygger på görs ingen sammanfogning, och kortet säger det. Byte som skulle gå förlorade och
  kodningen per fil hanteras som i *Till CDE*.
- Ändras grenen medan förslaget görs, görs det om en gång mot den nya versionen.
- Allt går bara till api.github.com, efter samtycket för GitHub, och nyckeln hämtas ur appens hemligheter. Saknas nyckeln eller
  behörigheten, finns grenen redan eller är filen större än 100 MB, säger kortet vad du kan göra.

## Enheter

Direkt överföring till telefoner, surfplattor och andra datorer över det lokala nätverket, utan server. Datorn
visar en QR-kod; telefonen skannar den med kameran och öppnar Dataspatium Mobil, som tar emot paket och filer,
visar tabellerna och kan skicka dem vidare eller lämna dem till en annan dator. Första gången visar telefonen en
kod som skrivs in på datorn och enheterna paras; sedan räcker en skanning. Båda enheterna visar samma kontrollkod,
och mottagaren godkänner innan något tas emot. Två datorer ansluter med koder som klistras in. Hela flödet, krav
och felsökning finns i [mobil.md](mobil.md). Knappen *QR-kod till mobilsidan* visar adressen att skanna för att
öppna mobilsidan första gången.

Har datorn en kamera kan koden läsas med den i stället för att klistras in: *Skanna med kameran* bredvid fältet för den andra
enhetens kod, och bredvid fältet för telefonens svarskod. Webbläsaren frågar om kameran, och bilden lämnar aldrig datorn; där
webbläsaren saknar egen QR-läsare (Edge och Firefox i Windows) används jsQR.

Utanför det lokala nätverket behövs en STUN-server, som säger enhetens publika adress. Ange den under *Fler alternativ* på kortet
Den här enheten (till exempel `stun:stun.example.org:3478`); som standard finns ingen, och bara det lokala nätverket används. När
en anslutning startar frågar appen om ändamålet STUN innan servern kontaktas, och QR-koden säger vilken server som används så att
telefonen kan fråga om samma. Säger du nej ansluter appen bara inom det lokala nätverket.

## Granskning före delning

Allt som lämnar appen via paket, enheter eller delningsmenyn granskas först, och granskningen gäller hela filen. Appen letar efter identitetsnummer, e-postadresser och
telefonnummer, både i hela kolumner och inne i löptext, och listar det som annars följer med utan att synas i tabellen. För varje del väljer du vad som ska hända i kopian.

| Del | Val |
|---|---|
| Kolumn med identitetsnummer, e-post eller telefon | Behåll, pseudonymisera eller ta bort. Pseudonymisera betyder att samma värde ger samma kod, men att värdet inte kan läsas ut |
| Löptext, till exempel dokumentens stycken | Behåll, maskera träffarna eller ta bort kolumnen |
| Grafens kanter och modellens egenskaper | Behåll, maskera träffarna eller ta bort i kopian |
| Originalfiler | Behåll eller ta bort. De kan inte pseudonymiseras, så de föreslås bort när något annat ändras |
| Bilder | Behåll eller ta bort. Positionen tas bort för sig, både ur tabellen och ur bildfilen |
| Kommentarer och författare i dokumentens metadata | Behåll eller ta bort |
| Insamlade rader | Vem som samlade in kan pseudonymiseras, och positionen kan tas bort |

Ett rasters originalfiler (GeoTIFF) kan bära taggar som namnger en person, till exempel Artist, HostComputer, IPTC och GDAL_METADATA.
Appen läser aldrig ut värdena, men granskningen nämner taggarna vid filen och föreslår då att originalen tas bort. Kopian behåller
rastrets förhandsvisningar och miniatyrer (se [raster.md](raster.md#exportera-och-dela)), men inte filerna vars rader du har tagit
bort. Rastrets kreditering, texten ur filernas Copyright-tagg, följer valet för kolumnen *kalla*.

En datamängd som är märkt *Känslig* i Hantera (ISO 19650-5) nämns först i granskningen på alla vägar ut, också när inget annat
finns att välja, och knappen heter då *Dela ändå*; dela den bara med den som behöver informationen. När något publiceras för vem som
helst nämns också de som är märkta *Intern*.

Bara kopian som delas ändras, och datamängden i appen är kvar som den är. Ändrar du något följer varken ändringsloggen eller receptet med, eftersom de kan innehålla de ursprungliga
värdena. Paket rensas också från rester av borttagna värden i själva filen.

Granskningen ser inte allt. Namn, adresser och innehållet i originalfiler och bilder måste du bedöma själv. Ett paket tar med diagram, dashboards och anteckningsböcker bara för de
valda datamängderna. Personuppgifter i dem, i mallar och skript, i anteckningsböckernas sparade utdata och i datamängdernas namn och filnamn
listas under *Det som följer med paketet* och maskeras i kopian, om du inte väljer att behålla dem, ta bort utdata eller lämna filen utanför.

En synkning till **GitHub** måste kunna hämtas tillbaka som den var, så där kan inget pseudonymiseras. Appen visar i stället vad som kan vara personuppgifter innan du skickar. **Publicera** skapar
en HTML-sida med de värden som diagrammen visar, så kontrollera dem innan du lägger ut sidan.

### Personuppgifter i en IFC-modell

En modell som lämnas till en myndighet blir allmän handling, och IFC-filen bär mer än det som syns i 3D-vyn. För en IFC-modell tittar granskningen därför in i
själva filen. Tabellerna med element och egenskaper byggs ur filen och listas inte för sig.

| Del i modellen | Det som hittas |
|---|---|
| Personer (IfcPerson) | Namn, identitet och personens adresser med e-post och telefon |
| Organisationernas adresser | Postadresser, e-post och telefon (IfcPostalAddress, IfcTelecomAddress) |
| Ägarhistoriken (IfcOwnerHistory) | Användaren som äger eller senast ändrade objekten, och programmet |
| Filhuvudet (FILE_NAME) | Författare, organisation och den som godkänt filen |
| Aktörer och brukare (IfcActor, IfcOccupant) | Rollerna och de personer de pekar på |
| Fritext | E-postadresser, identitetsnummer och telefonnummer i namn, beskrivningar och egenskaper, med samma kontroller som i tabeller |

Varje del kan behållas, pseudonymiseras eller tas bort i kopian. Förvalet är att pseudonymisera personer, ägarhistorik och aktörer och att ta bort adresser,
filhuvudet och träffarna i fritexten.

- *Pseudonymisera* ersätter namn, identiteter och adresser med koder. Samma värde ger samma kod i filen och i tabellerna. Programmet i ägarhistoriken står kvar.
- *Ta bort i kopian* tömmer filhuvudet och tar bort adresserna, aktörerna och ägarhistoriken. I IFC2X3, där varje objekt måste ha en ägarhistorik, får objekten
  appens neutrala i stället. Personer som finns kvar blir appens neutrala användare, och träffarna i fritexten blir [***].
- En person som bara stod i ägarhistoriken eller hos en aktör försvinner med den.
- GlobalId, våningar, element, typer och geometri behålls, och kopians tabeller byggs om ur den rensade filen.

Det görs av IfcOpenShell i appens Python. Körs inte Python kan du bara behålla delarna eller avbryta, och dialogen säger varför. Med *Starta Python* startar du den
(första gången hämtas den efter ditt samtycke), och då får delarna alla val. Namn som står som vanlig text i egenskaper känns inte igen, så dem bedömer du själv.

Granskningen av modellen gäller alla vägar ut: paket, enheter, delningsmenyn, publicering och OpenCDE, även när modellens egen IFC-fil skickas. En synkning till
GitHub kan inget ändra, så där visar granskningen bara vad som följer med.

## Delningsmeny

Datorns eller telefonens egen delningsmeny: skicka en fil till e-post, Teams, meddelandeappar eller andra appar.
Välj om den valda datamängden ska delas som fil (CSV, Excel, ODS eller JSON) eller om alla datamängder ska delas
som ett paket, och tryck på *Dela*. Delningsmenyn för filer finns i Edge och Chrome på Windows och på mobil; i
andra webbläsare (Firefox) sparas filen i stället, och knappen heter då *Spara fil*. På en telefon med Dataspatium
Mobil installerad kan filer också delas *till* Dataspatium från andra appar; de hamnar under *Mottaget* på
mobilsidan.

## Publicera

En fristående HTML-fil som fungerar utan Dataspatium och kan läggas på ett intranät eller skickas: dashboards
(med diagrammen inbäddade) och dokument ur mallar, fyllda med den valda datamängden. Publicerade filer innehåller
data och diagram i klartext; dela dem bara med dem som får se uppgifterna.

**En datamängd som egen sida.** Under Datamängder blir en datamängd en sida i sin egen form: en text att läsa, bilder att bläddra i, en karta, ett nätverk eller en tabell att filtrera. Sidan hämtar inget från nätet och kan skickas som en enda fil. Den går igenom granskningen först och visar högst 2 000 rader eller 100 bilder.

**Ärenderapport.** Under Ärenderapporter blir en datamängd med BCF-ärenden en sida: hur många ärenden som är öppna, pågår, är klara och är försenade, och sedan varje ärende efter sitt läge med typ, prioritet, vem det är tilldelat, senaste datum, beskrivning och de byggdelar det pekar på. Försenade ärenden står först i sin grupp. Sidan går igenom granskningen först, hämtar inget från nätet och visar högst 2 000 ärenden.

## Publicera en arbetsyta

*Publicera arbetsytan* gör en webbplats av hela arbetsytan eller ett urval, att lägga på ett intranät eller skicka. Den blir en
ZIP med en startsida och en sida för varje datamängd, dashboard och dokument, med sök i tabeller och en kodbok under varje
datamängd. Sidorna går bara att läsa, hänger ihop med relativa länkar och hämtar inget från nätet.

Datamängderna går genom granskningen och visas ur kopior. Dashboards och dokument ritas ur datamängderna som de är, så där får
du veta vad de innehåller och väljer själv om de ska med.

## Till CDE

Fliken *Till CDE* skickar en datamängd till ett projekt på en OpenCDE-server som Dataregium. Välj server, logga in och välj
projekt; välj sedan om datamängden ska skrivas i ett filformat eller om originalfilen ska skickas, och om den ska gå genom
Documents API, där serverns egen sida frågar efter titel, version och projekt och filen sedan laddas upp i delar, eller som
BCF-dokument, som bara tar filen. Datamängden skrivs ur en kopia som gått genom granskningen, och originalfiler får samma
varning som i paketen. En datamängd som hämtats från servern kan skickas som en ny version av sitt dokument, med ett
meddelande om vad versionen ändrar (valfritt, högst så många tecken som servern tar, 2000 hos Dataregium), och kortet *Från CDE* i Hantera vet sedan om den. Varje skickning noteras i datamängdens historik. En server med bara Documents API har
ingen projektlista här och tar inga BCF-dokument; serverns sida frågar efter projektet.

För en IFC-modell visar fliken kontrollen före delning, som ISO 19650 ber om: den senaste IDS-kontrollen från kortet *Validera
modellen* i Hantera, med hur många krav som uppfylls, vilken IDS-fil och när, och om modellen har ändrats sedan dess. Är modellen inte
kontrollerad sägs det. Raden hindrar aldrig skickningen; det avgör du.

*Arbetsytepaket* skickar ett paket i stället för en datamängd: paketdialogen väljer datamängder och innehåll som vanligt, granskningen
görs, och filen går upp som dokument. Den som tar emot ser paketet i källans fillista i Inhämta och tar emot det med ett klick.

*Föreslå ändringarna*: en modell som hämtats från Dataregium och som du sedan ändrat i Bearbeta, med *Skriv tabell till
modellen* eller *Python på modellen*, kan gå till servern som ett ändringsförslag i stället för som en ny version av hela filen.
Knappen står bredvid *Skicka som version* när servern anger kapabiliteten `ifc_changes` och modellen har steg sedan den hämtades. Appen
hämtar då filen för den version som modellen hämtades som från servern, eftersom varje steg byter modellens egen fil och appen
inte sparar någon kopia av basen. Python med IfcOpenShell jämför sedan basen med modellens fil: de rotade entiteter som finns i båda
filerna med samma GlobalId gås igenom, och varje ändrat attribut anges i serverns form, till exempel namn, beskrivningar,
egenskapsvärden, placeringar och vilken våning ett element hör till.

Dialogen visar hur många ändringar förslaget bär och vad formen inte kan uttrycka: nya och borttagna element, nya samband,
egenskapsuppsättningar och egenskaper samt ändrade former. Det står i stället i ärendets beskrivning. Du skriver rubrik och
beskrivning, och granskningen visar sedan om något av de nya värdena ser ut att vara en personuppgift. Sådana ändringar kan tas bort
ur förslaget men inte pseudonymiseras, eftersom värdet blir modellens på servern när förslaget godkänns. Förslaget bär basversionen,
ditt namn på servern och vilka steg som gjorde ändringen. Servern prövar förslaget, och en projektansvarig kan godkänna det som
dokumentets nästa version. Har dokumentet fått nyare versioner avgör du krockarna per krock, på samma sätt som för förslag från
AI-panelen (se [CAD och BIM](cad-bim.md#ändra-med-ai)). Modellen i appen ändras inte, utom när basen redan var inaktuell (se nästa
stycke).

Har servern fått en nyare version sedan modellen hämtades, sammanfogar appen först det som kommit emellan med dina ändringar, innan
något skickas. Den hämtar basversionens och den senaste versionens filer och slår ihop dem i webbläsaren med IFC Three-Way Merge (tidigare IfcMerge), efter samma
regler som serverns sammanfogning: instanserna matchas på sitt STEP-id, ändringar av olika attribut i samma instans går ihop, båda
sidornas nya medlemmar i samma samband behålls, och ägarhistoriken avgörs automatiskt. Dina nya instanser får id över det högsta id
modellen någonsin haft, så att inget gammalt id kommer tillbaka, och kommentarerna på dem följer med. Är din modell skriven på nytt
med nya id, till exempel exporterad på nytt ur ett modelleringsprogram, paras dess poster först med basversionen, som servern gör.
Går det ihop blir den
sammanfogade filen modellen här, som ett steg du kan ångra, och förslaget görs mot den senaste versionen och går genom granskningen
som vanligt. Krockar det visar Dela krockarna innan något skickas, i samma form som serverns: nyckeln (GlobalId och attributets namn
i schemat, till exempel `ObjectType`, annars STEP-id; i filhuvudet posten och attributet, till exempel `FILE_DESCRIPTION.description`),
basens, ditt och den senaste versionens värde och vad varje sida gjorde, med vem som tog bort en instans som något
fortfarande hänvisar till. Hela filen krockar när den ena sidan har ett annat schema eller har numrerats om, som efter en ny export,
och två instanser med samma GlobalId är också en krock (men inte två som redan delade GlobalId i basen). Har den ena sidan tagit bort en instans och lagt till en ny med samma GlobalId medan den andra ändrade den, säger raden vilken ny instans den ändrade skulle dela GlobalId med om den behölls. Modellen är då oförändrad: hämta den senaste versionen med *Sök ny version*,
gör om ändringarna där och föreslå igen. Kan den senaste versionen inte hämtas eller sammanfogas görs förslaget mot basversionen som
förut, och servern avgör som alltid när förslaget godkänns.

Dela säger också hur filerna lästes när det är värt ett ord: en annan kodning än ASCII eller UTF-8, en gissad eller blandad kodning,
och byte som inte gick att läsa. Skulle byte gå förlorade, så att de blir ersättningstecken i den sammanfogade filen, frågar appen
innan modellen ändras eller något skickas, och säger hur många byte och i vilken fil. *Skicka ändå* går vidare; *Välj kodning* stannar
med modellen oförändrad. När modellen inte blev den sammanfogade (krockar, eller du stannade) och en fils kodning var en gissning eller
byte gick förlorade, kan du under *Fler alternativ* ange filens kodning (UTF-8, Windows-1252, -1250, -1257, -1254, -1251, KOI8-R,
Windows-1253 eller ISO 8859-2, -5 eller -7) och välja *Sammanfoga igen*. En gissad kodning i en sammanfogning som gick ihop utan
förlorade byte står bara som en rad; kontrollera då tecken som å, ä och ö, och ångra sammanfogningen om de blev fel.

Kan ändringssetet inte bära allt som ändrats, alltså nya eller borttagna element, nya samband, ändrade former eller fler ändringar
än ett förslag rymmer, och tar servern emot hela filer (Dataregium anger `file_snippet_type`), föreslår appen i stället hela
modellfilen. Filen går genom granskningen före delning precis som vid en uppladdning, och det är den granskade kopian som skickas,
som ärendets egen bilaga mot basversionen, med stegen som gjorde ändringen som proveniens. Filen får vara högst så stor som servern
tar emot. Servern prövar den och en projektansvarig godkänner den som ett ändringsset. Krockar filen med en nyare version visar
panelen krockarna, men de går inte att välja en och en för en hel fil: hämta den senaste versionen, gör om ändringarna och föreslå
igen.

Är modellen oförändrad mot basversionen säger appen det vid knappen. Tar servern inte emot hela filer säger appen det också när
ändringarna bara är nya element, när inget av det som ändrats kan uttryckas eller när ändringarna är fler än ett förslag kan bära.
Använd då *Skicka som version*: appen sammanfogar först hela filen med det som kommit emellan, eller servern gör det när den har
ifcmerge.

Från Dataregium 0.4.0 sammanfogar servern alltid med IFC Three-Way Merge. Är filen skriven på nytt med nya id, till exempel exporterad
på nytt ur ett modelleringsprogram, parar servern först dess poster med versionen den byggde på och slår sedan samman. Appen säger då
efter uppladdningen hur många poster som parades och hur många som inte gick att para (de räknas som borttagna eller tillagda), och
hur många krockar i ägarhistoriken som sammanfogningen avgjorde till förmån för den senaste versionen.

Krockar en ny version med det som kommit emellan sedan basversionen, och sammanfogar servern med ifcmerge, listar panelen krockarna.
Från Dataregiums fas 5.5 sparar servern din uppladdning en tid på en konfliktgren, och panelen säger till när. *Jämför i 3D* låter
servern jämföra konfliktgrenen med den senaste versionen och öppnar *Jämför versioner* i Bearbeta, där skillnaderna färgas i modellen.
När tiden har gått ut, eller servern redan har tagit bort grenen, säger panelen det; hämta då den senaste versionen och gör om dina
ändringar där.

## Ta emot

Öppna ett paket från en fil (släpp den på ytan) eller från en webbadress. Avsändare, meddelande och ändringar visas
först; datamängder som redan finns kan ersättas med paketets version, annars hoppas de över. En säkerhetskopia
(ZIP från *Säkerhetskopiera arbetsytan*) kan också öppnas här, men hör hemma under Hantera, Arbetsyta.

## Vad som inte går

En webbläsare kan inte vara server, så andra kan inte hämta data från din dator när den är avstängd eller när de
inte är på samma nätverk; då passerar en fil eller ett paket via delningsmenyn, en molnmapp (den portabla mappen
under Hantera kan ligga i OneDrive eller Dropbox) eller GitHub. På samma nätverk går överföringen direkt mellan
enheterna (fliken Enheter). `mailto:`-länkar kan inte bära bilagor; använd delningsmenyn eller spara filen och
bifoga den.
