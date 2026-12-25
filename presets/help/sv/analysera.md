# Analysera

I *Analysera* räknar du på dina data. R och Python körs i webbläsaren, så inget behöver installeras och inget skickas iväg. Det finns
också verktyg utan kod.

## Så börjar du

1. Välj en datamängd, gå till *Analysera* och öppna fliken *R*, *Python* eller *SQL*.
2. Skriv koden. En datamängd nås med sitt kortnamn, som står under namnet till vänster.
3. Tryck på *Kör*. Diagram och tabeller visas under koden.
4. Spara ett resultat som ny datamängd med `dm_write`, eller med knappen under en SQL-fråga.

| Språk | Läsa | Spara |
|---|---|---|
| R | `df <- dm_read("befolkning")` | `dm_write(df, "Resultat")` |
| Python | `df = dm_read("befolkning")` | `dm_write(df, "Resultat")` |
| SQL | `select * from befolkning` | Knappen *Spara som datamängd* |

`dm_list()` visar vilka datamängder som finns. I Python läser `dm_ifc("huset")` en byggnadsmodell med IfcOpenShell.

## Verktygen utan kod

- *Statistik*: jämförelser, samband och modeller, med koden bredvid så att du kan kontrollera den.
- *Regex*: prova ett sökmönster mot en kolumn.
- *Geo*: ytor, avstånd och punkter i områden.
- *Text* och *Bilder*: ord, nyckelord och bilduppgifter.
- *Modell*: mängder och kontroller av en byggnadsmodell, se [Mängder, kostnad och klimat](mangder.md).
- *Anteckningsbok*: text, kod och resultat i samma dokument, som kan sparas som en webbsida.

## Bra att veta

- R tar några sekunder att starta. Python hämtas första gången, efter att du har sagt ja, och finns sedan kvar.
- De vanligaste R-paketen följer med. Andra hämtas när koden använder dem, om de finns för webbläsaren.
- Hänger sig R, tryck på *Starta om R*. Datamängderna påverkas inte.
- Kör bara kod som du litar på. Den når alla data i arbetsytan.

## Mer hjälp

Kommandona som koden kan använda står i [Kommandon](kommandon.md), och modellernas i [Modelloperationer](modelloperationer.md).
