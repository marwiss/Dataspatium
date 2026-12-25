# Fråga modellen med AI

Här ställer du frågor om en byggnadsmodell med vanliga ord och kontrollerar svaret i modellen. AI:n läser modellen men ändrar inget. Vad
panelen kan i övrigt står i [Fråga AI om modellen](cad-bim.md#fråga-ai-om-modellen).

## Det här behöver du

Appen har ingen egen AI. Du behöver en nyckel till en molntjänst eller en modell som körs på din egen dator, till exempel med Ollama. En
molntjänst tar oftast betalt per fråga, och din fråga och de delar av modellen som AI:n läser skickas dit. Välj *Endast lokal* under
*Policy* om inget får lämna datorn.

## 1. Öppna exemplet

Gå till *Inhämta*, välj *Exempelmodeller* och tryck på *Importera* vid AC20-FZK-Haus (KIT). Gå sedan till *Bearbeta*.

## 2. Lägg till en leverantör

1. Öppna *Fråga AI* överst i panelen till höger och tryck på *Leverantörer*. I ett smalt fönster är panelen stängd: öppna den med
   *Visa eller dölj egenskapspanelen* uppe till höger.
2. Tryck på *Lägg till leverantör*. Välj tjänsten i *Börja från*, fyll i *API-nyckel* och tryck på *Pröva nyckeln*.
3. Tryck på *Spara*. Var nyckeln hamnar står i [Nyckeln och modellen](cad-bim.md#nyckeln-och-modellen).

## 3. Fråga och kontrollera

1. Låt *Läge* stå på *Fråga*, skriv frågan och tryck på *Fråga*. Appen ber om samtycke första gången.
2. Läs svaret och raderna under det. De visar vad AI:n slog upp i modellen. Ett svar utan uppslag är en gissning.
3. Tryck på *Markera 5 element* (antalet följer svaret), så visar 3D-vyn vad svaret handlar om. Finns det inte där, lita inte på svaret.

Frågor att börja med, och de rätta svaren för exemplet:

| Fråga | Rätt svar |
|---|---|
| Hur många dörrar har modellen? | 5 |
| Hur många fönster har modellen? | 11 |
| Hur många rum har modellen? | 7 |
| Vilken brandklass har dörrarna? | Modellen säger det inte: fältet FireRating finns men är tomt |

## Mät hur ofta svaren stämmer

I *Leverantörer* har varje leverantör knappen *Frågesvit*. Den ställer frågor med kända svar om samma exempelhus, flera gånger, och
räknar rätt, fel och nej. Den säger först hur många anrop det blir.

## Vad appen inte kan

- Den kan inte garantera att svaret är rätt. Ställ viktiga frågor igen med andra ord och räkna efter i *Tabell*.
- AI:n vet bara det som står i modellen. Saknas en uppgift ska den säga det, men den kan ändå gissa.
- Stora svar kortas. Fråga hellre om en våning eller en klass i taget.
- Alla modeller ser inte bilder. En sådan svarar bara ur modellens uppgifter.
- En fråga prövar inte modellen mot lag eller krav. Det gör [kontrollerna](cad-bim.md#validera-modellen).
