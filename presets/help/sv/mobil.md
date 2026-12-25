# Dataspatium Mobil och överföring mellan enheter

Dataspatium Mobil är en liten sida för telefoner och surfplattor som tar emot, visar och skickar vidare data från
Dataspatium. Den körs från webben (<https://marwiss.github.io/Dataspatium/m/> eller samma mapp som appen på en egen
webbserver) och kan installeras som app. Hela Dataspatium körs inte på telefonen: mobilsidan är en kurir, en
mottagare, en visare och en vidaredelare.

Överföringen går direkt mellan enheterna över det lokala nätverket med WebRTC, utan server och utan att data
passerar internet. Datorn visar en QR-kod, telefonen skannar den, och båda visar samma kontrollkod. Samma teknik
kopplar ihop två datorer med koder som klistras in.

## Första gången: para telefonen

1. På datorn: öppna *Inhämta → Mobilen* (eller *Dela → Enheter* när du ska skicka till telefonen), låt *Anslut till* stå på
   *Ny enhet* och klicka på *Visa QR-kod*.
2. På telefonen: öppna kameran och rikta den mot QR-koden. Mobilsidan öppnas i webbläsaren (första gången hämtas
   den från webben; sedan ligger den i telefonens cache). Telefonen visar en kod på 52 tecken.
3. På datorn: skriv in telefonens kod i fältet under QR-koden och klicka på *Anslut*. Har datorn kamera kan den i
   stället skanna telefonens QR-kod i en kommande version.
4. Båda enheterna visar nu samma sexsiffriga kontrollkod. Stämmer den: klicka på *Para enheten* på datorn.
   Telefonen får veta det och sparar parningen också.

Nästa gång räcker det att välja telefonen under *Anslut till* på datorn, visa QR-koden och skanna: anslutningen
sker utan någon kod tillbaka. Parningen består av telefonens certifikat och en hemlighet som enheterna delar; den
sparas i webbläsaren på båda sidor och kan tas bort under *Parade enheter* (datorn) eller genom att rensa
webbplatsdata (telefonen).

## Skicka från datorn

Under *Skicka* väljer du valda datamängder eller alla datamängder som paket, eller filer från datorn. Datamängder
går först genom granskningen före delning (se [dela.md](dela.md)): kolumner som ser ut att innehålla
identitetsnummer, e-post eller telefonnummer kan pseudonymiseras eller tas bort i kopian. Telefonen frågar innan
den tar emot och visar kontrollkoden en gång till. Överföringen går i block med kontrollsumma; bryts den återupptas
den från de block som redan kommit fram när ni ansluter igen.

## På telefonen

- **Mottaget** är ett träd med paket och filer, med antal datamängder, storlek och avsändare på andra raden. Ett
  tryck på ett paket fäller ut det: datamängderna ligger i samma mappar som på datorn, var och en med sitt slags
  symbol och antal rader och kolumner. Ett tryck på en mapp fäller ut eller ihop den, och telefonen kommer ihåg vad
  som är utfällt. Ett tryck på en datamängd öppnar den som tabell med filter och bläddring, med första kolumnen
  fast när tabellen rullas i sidled. Ett långt tryck på en rad, eller knappen *⋯* på ett paket eller en fil, ger
  *Öppna*, *Dela vidare*, *Skicka till datorn* och *Ta bort*; *Öppna* visar paketets sida med avsändarens
  meddelande. Det som väntar på att skickas till datorn är märkt *Att skicka*. När telefonen har
  många rader finns fältet *Sök i det mottagna* över trädet: det visar de paket, mappar, filer och datamängder vars
  namn innehåller det du skriver, med paketen och mapparna de ligger i, och säger till när inget namn matchar. Med skärmläsare läses varje rad som
  en knapp med utfällt eller infällt läge, och *⋯* som en egen knapp.
- **Dela vidare** skickar paketet eller filen genom telefonens delningsmeny (e-post, meddelanden, molnlagring).
- **Skicka till en dator** lägger paketet i kö: skanna den andra datorns QR-kod, så skickas det dit när
  anslutningen är uppe. Så fungerar kurirflödet dator → telefon → dator, även mellan två nätverk.
- Telefonen kan också skicka egna filer (*Skicka filer från telefonen*) till en ansluten dator; de importeras där
  som datamängder, eller öppnas under *Ta emot* om det är ett paket.
- Appar på telefonen kan dela filer till Dataspatium Mobil genom delningsmenyn när mobilsidan är installerad
  som app; filerna hamnar under *Mottaget*.
- *Inställningar* har telefonens namn (det datorn visar), dess kod och språk.

En datamängd visas i sin egen form: bilder att bläddra i, dokument att läsa, platser som punkter, en grafs noder med antal kanter, vad en modell består av, en plans bestämmelser och ett rasters bilder med kreditering och licens. Raderna finns under *Raderna*.

## Dator till dator

Välj *Annan dator (klistra in kod)* på den ena datorn och klistra in koden från den andra datorns *Visa
QR-kod*-vy (knappen *Kopiera* under QR-koden). Den första datorn visar då en svarskod som klistras in på den andra
under *Kod från enheten*. Därefter fungerar allt som mellan dator och telefon, inklusive parning.

## Samla in i fält

Ett formulär från datorn hamnar överst på startsidan. Telefonen fyller i rader utan nät, med foto och position, och kontrollerar dem direkt mot
formuläret och datamängdens regler. *Skicka till datorn* för dem tillbaka över samma anslutning. Se [insamling.md](insamling.md).
Ett formulär för foton i en modell har våningarnas planer med sig: du visar på planen var du står och vart du tittar, och fotot öppnas
placerat på datorn (se [cad-bim.md](cad-bim.md#foto-i-modellen)).

## Kontrollplanen på byggplatsen

*Till telefonen* på kortet *Kontrollplan* i Kontrollera skickar kontrollpunkterna, anmälningarna och arbetsplatsbesöken som ett
formulär, efter granskningen före delning. På telefonen listas de per skede. Tryck på en punkt, eller skanna dess QR-kod på platsen,
så öppnas en rad för den med vad som kontrolleras, kravet och metoden överst. Välj resultat (godkänd, ej godkänd eller genomförd),
skriv mätvärdet och enheten, det du ser och vid en avvikelse vad som ska göras, och ta foton. Allt sparas i telefonen utan nät tills du
skickar det. Listan visar hur många rader som finns för varje punkt. *QR-koder* på kortet ger en sida att skriva ut med en kod per
punkt; koden innehåller bara punktens id.

På datorn tas raderna emot som andra fältrader. *Från telefonen* på kortet gör sedan varje ny rad till ett verifikat med fotona som
bilagor, en gång, och en underkänd kontroll med en åtgärd till en avvikelse.

### Kontrollplanen ur modellens version, i samma telefon

Utan dator: logga in på servern i hela appen i telefonen (se *Modellerna på servern* nedan), hämta modellens version, öppna kortet
*Kontrollplan* och tryck *Läs ur modellen*. *Till telefonen* öppnar *Dela → Enheter*, där kortet **Mobil på den här enheten** har
**Till Mobil här**: formuläret läggs i webbläsarens eget lager, och Mobil tar det när sidan öppnas eller visas igen (**Öppna Mobil**
öppnar den). När raderna är ifyllda lämnar **Till appen här** i Mobil dem tillbaka på samma sätt, och **Ta emot från Mobil här** i
*Enheter* tar emot dem som från en telefon; *Från telefonen* gör dem sedan till verifikat. Inget går över nätet och ingen parkoppling
behövs. Det fungerar när appen och Mobil kommer från samma adress, som från GitHub Pages; från en mapp (file://) beror det på
webbläsaren.

## Modellerna på servern

Kortet *Modeller på servern* på telefonens startsida öppnar hela appen, som fungerar i telefonen: panelerna blir flak, och
knapparna är stora nog att träffa med fingret. Logga in på servern i *Inhämta → OpenCDE* och hämta modellen, som IFC-fil om den är
liten eller som **Stor modell** om den är stor (se [cad-bim.md](cad-bim.md)). I *Bearbeta* kan du sedan mäta, snitta, filtrera per
våning, klass, system, ansvarig och status, och spara vyn med måtten som en BCF-vy på ett ärende. Modellen ligger kvar i telefonen,
så den går att öppna också där täckningen är dålig. Ett tryck på ett element visar det i inspektören; i en stor modell hämtar
**Läs på servern** elementets attribut, och dess egenskaper där servern ger dem. Ett ärende med foto från platsen skapas med
*Ärenden* → *Nytt ärende* → *Foto*; utan nät väntar det som utkast tills du skickar det (se [cad-bim.md](cad-bim.md)). En kontrollpunkt verifieras på kortet
*Kontrollplan* i Kontrollera med *Verifikat*, där *Lägg till bilagor* tar ett foto; verifikatet ligger kvar i datamängden tills
*Skicka till CDE* skickar det, och servern signerar det där den har kontrollplanens tillägg.

## Krav och begränsningar

- Enheterna måste nå varandra på nätverket. På hemmanätverk och de flesta kontorsnätverk fungerar det; nätverk
  som isolerar klienter från varandra (gästnätverk, vissa företagsnätverk) stoppar anslutningen. Dela då ut
  datorns eller telefonens eget nätverk (surfdelning) tillfälligt.
- Datorn behöver Edge, Chrome eller Firefox. Telefonen behöver en webbläsare med WebRTC och, för skanning,
  kamera; i Android Chrome avläses QR-koder direkt i sidan, i andra webbläsare öppnas koden via kameraappen eller
  klistras in.
- Telefonen behöver nå webben första gången för att hämta mobilsidan; sedan fungerar den utan nätverk utom
  själva överföringen, som går lokalt.
- Inga data skickas till någon server. QR-koden innehåller datorns nätverksadress och en engångsnyckel;
  kontrollkoden skyddar mot att någon annan på nätverket kopplar in sig. Para bara enheter vars kontrollkod du har
  jämfört.
- En överföring håller sig i minnet; mycket stora paket (flera hundra megabyte) kan vara för stora för en
  telefon.

## Felsökning

- *Väntar på att enheten ansluter* försvinner inte: enheterna är på olika nätverk, eller nätverket blockerar
  trafik mellan dem. Prova surfdelning från telefonen och anslut datorn till den.
- *Motparten är inte den enhet som koden pekar på*: koden som skrevs in hör till en annan telefon. Skriv in den
  igen.
- Kontrollkoderna skiljer sig: koppla från. Någon annan kan ha skannat koden.
- Loggen längst ned på datorn visar varje steg i anslutningen.
