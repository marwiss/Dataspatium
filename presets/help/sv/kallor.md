# Hämta data

I *Inhämta* öppnar du filer och hämtar data från myndigheter, databaser och servrar. Allt du hämtar blir en datamängd i din arbetsyta.

## Så börjar du

1. Gå till *Inhämta* och släpp en fil på ytan. Vill du prova först, välj *Exempeldata* eller *Exempelmodeller* till vänster.
2. Titta på förhandsvisningen. För en tabell kontrollerar du också kolumnernas typer.
3. Tryck på *Importera*.

Öppna data från en myndighet hämtar du så här:

1. Välj *Öppna API:er* till vänster, sök fram källan och tryck på *Lägg till*.
2. Välj tabell och variabler och tryck på *Spara som datamängd*.
3. Hämta senare samma tabell på nytt med ett klick under *Sparade hämtningar* i *Hantera*.

## Vad du kan hämta från

| Källa | Används till |
|---|---|
| *Filer*, *Klistra in*, *Webbadress* | En fil eller en tabell du redan har |
| *Öppna API:er* | Statistik och register från myndigheter i Norden, Tyskland och EU |
| *Geodatakälla*, *Geodataportalen* | Kartlager från öppna tjänster |
| *Gränser för kartor* | Kommuner och regioner, som följer med appen |
| *Extern databas* | En databas som svarar på en webbadress |
| *Databas via bryggan* | Access, Excel, SQL Server, PostgreSQL och andra databaser på din dator |
| *OpenCDE* | Modeller, dokument och ärenden på en projektserver, se [Servern](server.md) |
| *Mobilen* | Det du har samlat in i telefonen, se [Samla in i fält](insamling.md) |

Bryggan är ett litet skript som du startar själv på datorn. Den behövs eftersom webbläsaren inte får öppna databaser. Formuläret
visar vad du ska skriva. Den svarar bara den egna datorn, kräver en kod och ändrar ingenting om du inte tillåter det.

## Bra att veta

- Vissa tjänster tillåter inte att en webbläsare läser dem. Då kan du hämta filen själv eller gå genom bryggan.
- En nyckel sparas bara tills du stänger appen, eller krypterad med en lösenfras som du väljer.
- Ett eget API läggs till med *API från fil*. Den säkraste vägen är att exportera en befintlig källa och ändra i den.

## Mer hjälp

[Format](format.md), [Kartor](kartor.md) och [Vanliga frågor](faq.md).
