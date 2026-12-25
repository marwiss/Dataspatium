# Är IFC-klasserna rätt?

I en IFC-modell säger klassen vad en byggdel är: IfcWall är en vägg och IfcDoor en dörr. En fel klass gör att mängder, kontroller och
sökningar blir fel. Här kontrollerar du klasserna i ett exempelhus och rättar en av dem. Bakgrunden står i
[Rätt IFC-klass](cad-bim.md#rätt-ifc-klass).

## 1. Öppna exemplet

Gå till *Inhämta*, välj *Exempeldata* och tryck på *Importera* vid Hus i Björreds vångar. Ett eget hus går lika bra: lägg IFC-filen i
*Filer*.

## 2. Kör kontrollen

Gå till *Kontrollera*, välj *IFC-klasser* i listan över kontroller och tryck på *Kontrollera IFC-klasserna*. Första gången frågar appen om den får hämta Python, som läser modellen.
Kortet räknar fem saker och visar exempel på var och en:

| Fynd | Vad det betyder |
|---|---|
| *Proxyelement (IfcBuildingElementProxy)* | Byggdelen har fått en klass som betyder "något annat" |
| *USERDEFINED utan namn* | En egen sorts byggdel som ingen har gett ett namn |
| *Element utan typ* | Byggdelen hör inte till någon typ, till exempel en dörrtyp |
| *PredefinedType på både typ och element* | Sorten står på två ställen och kan säga olika saker |
| *Utanför den rumsliga strukturen* | Byggdelen hör inte till någon våning |

## 3. Bedöm fynden

Ett fynd är en fråga, inte alltid ett fel. Exemplet har tre proxyelement:

- `sand bedding` är sanden under golvet, en verklig del av golvet. Den kan få en klass som säger det. Filen är i IFC4, och där passar
  IfcBuildingElementPart, en del av en byggdel. I IFC 4.3 finns fler klasser för mark och fyllning.
- `origin` och `geo-reference` är markeringar som visar modellens nollpunkt. De är inga byggdelar och kan stå kvar.

## 4. Leta efter misstänkt fel klass

*IFC-klasser* läser vad filen säger. En annan kontroll i samma lista läser också byggdelarnas form och läge och jämför dem med klassen.

1. Välj *Misstänkt fel klass* och tryck på *Leta efter misstänkta klasser*.
2. Öppna ett fynd. Det säger varför klassen kan vara fel och hur säker misstanken är: *troligt*, *rimligt* eller *osäkert*.
3. Tryck på *Markera i modellen* och se efter själv. Fyndet kan vara fel, och en del fynd gäller en plats och inte en byggdel.
4. Håller du med: kryssa i förslaget och tryck på *Lägg i modellens ändringar*. Inget ändras förrän du godkänner.
5. Vill du spara fynden: tryck på *Skapa datamängd*, så får du en tabell med en rad per fynd.

Den här kontrollen ser fyra sorters fel:

- **Öppningar:** något som sitter i ett hål i en vägg men varken är dörr eller fönster, och en dörr där ett fönster sitter eller tvärtom.
- **Läge:** ett bjälklag som står, en vägg som ligger, en balk som står och en pelare som ligger.
- **Rum:** en massiv kropp stor som ett rum, ett utrymme mellan väggar utan rum och ett rum som ligger fel.
- **Namn:** ett namn som säger en annan klass, till exempel en vägg som heter "Innerdörr".

## 5. Byt klass

1. Gå till *Rita*, där modellen kan ändras. Öppna *Struktur* till vänster, skriv `sand bedding` i *Sök i strukturen* och välj byggdelen.
2. Tryck på *Ändra* till höger och leta upp *Sök IFC-klass*. Skriv ett ord, här `byggdelsdel`.
3. Välj IfcBuildingElementPart i *Byt klass* och USERDEFINED i *Fördefinierad typ*, eftersom IFC4 inte har någon sort för sand. Skriv
   `Sandbädd` i *Objekttyp*.
4. Tryck på *Lägg i Ändringar*. Inget är ändrat än.
5. Tryck på *Förhandsvisa*. Appen gör ändringen på en kopia och säger vad som hände. Tryck sedan på *Godkänn*.

Kör *IFC-klasser* igen: nu är proxyelementen två. Vad som följer med vid ett byte står i
[Ändra ett element](cad-bim.md#ändra-ett-element).

## Vad appen inte kan

- *Misstänkt fel klass* ser bara det som avviker på något av de fyra sätten. En grundplatta som har klassen IfcSlab i stället för
  IfcFooting ligger som ett bjälklag och ger inget fynd. En lista utan fynd betyder alltså inte att alla klasser är rätt.
- Rör, kanaler och apparater prövas inte. Räcken och möbler prövas bara på namnet, och delar av en sammansatt byggdel bedöms inte efter
  sin form.
- Namn förstås på svenska, danska, norska, engelska och tyska. Namnet på ett proxyelement prövas inte, så `sand bedding` får du bedöma själv.
- Utan väggar i modellen kan rummens läge inte prövas. Kortet säger det, och hur många former som inte gick att läsa.
- Appen byter aldrig klass av sig själv. Du kan också [fråga en AI](fraga-modellen.md), men den kan ha fel.
- Korten visar högst fem exempel per fynd.
- Kontrollerna säger inget om egenskaper och krav. Pröva dem mot en [IDS-fil](cad-bim.md#appens-ids-filer).

Stämmer fyndet inte med din egen bedömning? Berätta det med [Lämna förslag](testa.md#lämna-förslag).
