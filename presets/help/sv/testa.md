# Prova och utvärdera appen

För dig som vill pröva vad Dataspatium klarar, till exempel i forskning eller undervisning, och berätta vad som fungerar och vad
som inte gör det. Appen är i beta. Den körs i webbläsaren och behöver ingen installation, se [Kom igång](kom-igang.md).

## Vad som går att prova

- **Klasserna i en modell**: [Är IFC-klasserna rätt?](ifc-klasser.md)
- **En AI som läser en modell**: [Fråga modellen med AI](fraga-modellen.md)
- **En modell ur foton, gamla ritningar och en beskrivning**: [Modell ur ofullständigt underlag](ofullstandigt-underlag.md)
- **En modell mot krav**: [IDS och schema](cad-bim.md#validera-modellen), [grunduppgifter](cad-bim.md#grunduppgifter) och
  [krockar](cad-bim.md#kollisionskontroll)
- **Tabeller, kartor och statistik**: [lägena](lagen.md), [kartor](kartor.md) och [R](r-guide.md)

En del funktioner syns först i en högre nivå, se [Nivåer](anvandarguide.md#nivåer).

## Exempelfiler

Alla finns i *Inhämta*, under *Övriga källor*. Knappen *Importera* gör en datamängd av exemplet.

| Exempel | Finns under | Passar för |
|---|---|---|
| Hus i Björreds vångar | *Exempeldata* | ett litet hus med tre byggdelar utan egen klass |
| AC20-FZK-Haus (KIT) | *Exempelmodeller* | ett hus med typer, rum och mängder, och frågor med kända svar |
| IfcOpenHouse | *Exempelmodeller* | ett hus utan typer och rum |
| Chesapeake Bay Bridge-Tunnel | *Exempelmodeller* | en stor modell med avsiktliga fel i sina data |

De två första följer med appen. De två andra hämtas från GitHub, efter ditt samtycke. Egna filer stannar på din dator.

### Dela en exempelfil med en länk

Lägg `#/inhamta?hamta=<https-adress>` efter appens adress. Länken öppnar ett kort i *Inhämta* med filens värd och namn, och storlek och
licens när de är kända. Inget hämtas förrän du trycker på "Hämta filen" och tillåter värden. Skriv filens direkta https-adress, kodad med
`encodeURIComponent`: omdirigeringar följs inte, och värden måste tillåta hämtning från webbläsaren (CORS).

## Så blir ett prov lätt att upprepa

Skriv upp versionen (den står längst ned i hjälpen), webbläsaren, exemplet eller filen och stegen i ordning. Pröva gärna samma steg
i en annan webbläsare. Med en AI hör också leverantören och modellens namn till, och samma fråga kan få olika svar.

## Lämna förslag

Fel, förslag och önskemål lämnas i samma formulär:

1. Öppna hjälpen med **?** eller F1 och tryck på *Lämna förslag* längst ned.
2. Välj *Fel*, *Förslag* eller *Önskemål* och skriv en *Beskrivning*. För ett fel: vad du gjorde, vad som hände och vad du väntade dig.
3. Läs rutan *Det här följer med, inget annat*. Versionen och webbläsaren är ifyllda och går att ändra.
4. Tryck på *Öppna formuläret på GitHub*. Det öppnas ifyllt i en ny flik, där du lägger till filer och skickar det. Det kräver ett
   konto på GitHub. Saknar du ett, tryck på *Kopiera texten* och skicka den på ett annat sätt.

Appen skickar inget själv, och inget ur dina datamängder följer med. Ärendet blir offentligt: skriv inga personuppgifter, och dela
bara filer som du har rätt att dela. Lägg IFC-filer i en ZIP-fil först, högst 25 MB. En säkerhetsbrist rapporteras i stället privat, se
[Säkerhet](sakerhet.md#rapportera-en-sårbarhet).

Ett påhittat exempel på en bra beskrivning: "Jag öppnade AC20-FZK-Haus i Kontrollera och tryckte på Kontrollera IFC-klasserna. Listan över
element utan typ var tom. Jag väntade mig trappan, som saknar typ."

## Vad licensen tillåter

Människor får använda appen fritt för icke-kommersiell forskning, studier och undervisning, också på universitet och myndigheter.
Det du gör med appen är ditt. Du får inte sprida appen vidare eller ändra den.

För AI gäller mer:

- Utan medgivande får en AI inte kartlägga appen eller dess kod, och ingen AI-modell får tränas eller utvärderas på den.
- Ska en AI bygga eller ändra modeller i din studie, låt den använda [ifc-model-ops](https://github.com/marwiss/ifc-model-ops), inte
  appens gränssnitt. Det är samma modelleringskärna som i appen, och den körs från kommandoraden, i Python eller genom MCP. Den har en
  egen, öppen licens (AGPL-3.0-or-later).
- Appens egna AI-funktioner får du använda, och du får fråga en AI om hjälp med appen.

Hela villkoren står i [Licenser](licenser.md#ai-villkoren).
