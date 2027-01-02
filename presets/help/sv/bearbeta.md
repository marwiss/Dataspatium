# Bearbeta tabeller

I *Bearbeta* rättar, rensar och kopplar du ihop tabeller med knappar. Varje ändring blir ett steg som kan ångras, sparas och göras om
på nya data.

## Så börjar du

1. Välj en tabell och gå till *Bearbeta*. Klicka på en kolumnrubrik för att sortera och se dess statistik till höger.
2. Tryck på *Datakvalitet*. Appen letar efter vanliga fel, som tal lagrade som text och dubbletter, och föreslår en åtgärd.
3. Tryck på *Åtgärder* för att välja själv: rensa, byta typ, räkna en ny kolumn, gruppera eller koppla ihop två tabeller.
4. Titta på förhandsvisningen och tryck på *Kör*.
5. Blev det fel, tryck på *Ångra*.

En enskild cell ändrar du genom att dubbelklicka på den.

## Recept och versioner

*Recept* visar alla steg du har gjort. Du kan köra dem på en annan tabell eller spara dem som R-kod eller SQL. *Versioner* visar tidigare
lägen av tabellen. En ny sparas när du importerar och före stora ändringar, och du kan jämföra dem och gå tillbaka.

## Regler

Under *Regler* skriver du vad som ska gälla för en kolumn: att den är ifylld, unik, inom gränser eller följer ett mönster. Rader som
bryter mot en regel kan sparas som en egen tabell. Reglerna följer med tabellen.

## Bra att veta

- Att koppla ihop två tabeller ger en ny tabell. De gamla finns kvar.
- *Pseudonymisera* byter ut personnummer och liknande mot koder. Andra kolumner kan ändå avslöja vem raden gäller, så läs igenom
  tabellen innan du delar den.
- Kommun och län kan hämtas ur koordinater, under gruppen *Geodata* i åtgärderna.
- Ett filter ändrar bara vad som visas. Raderna finns kvar. Varje ord ska finnas någonstans på raden, som i *Söka*; citattecken håller
  ihop en fras.

## Mer hjälp

[Kontrollera](kontrollera.md), [Analysera](analysera.md) och [Flöden](floden.md).
