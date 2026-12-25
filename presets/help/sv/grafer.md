# Grafer

En graf är punkter (noder) med förbindelser (kanter), till exempel vem som arbetar med vem eller hur delarna i en byggnad hör ihop.

## Så börjar du

1. Släpp en graf i *Inhämta*: GraphML, GEXF, JSON eller Cypher. Har du två tabeller, välj den ena i *Hantera* och tryck på
   *Gör graf av tabeller*.
2. Gå till *Bearbeta*. En stor graf visas först som en översikt med en grupp per slag.
3. Dubbelklicka på en grupp för att öppna den. *Visa grannar* visar det som hänger ihop med den valda noden.
4. Klicka på en nod för att se dess uppgifter till höger.

I *Analysera* finns två flikar för grafer. *Graf* räknar utan kod, till exempel vilka noder som är viktigast och den kortaste vägen
mellan två. *Cypher* ställer frågor i språket Cypher.

## IFC-modellen som graf

En byggnadsmodell kan också visas som graf: byggdelar, rum, system och egenskaper och hur de hör ihop. Den finns i nivån
*Experimentell*, under *Graf* i modellens vy. Finns modellen på en Dataregium-server kan du fråga serverns graf på samma sätt.

## Bra att veta

- Du kan ändra grafen i *Bearbeta*: lägga till, koppla och ta bort noder. Varje ändring kan ångras.
- Bara en del av en stor graf ritas åt gången. Räkningarna gäller hela grafen.
- Var noderna ligger betyder oftast inget i sig. Det är förbindelserna som räknas.
- Neo4j nås som källa i *Inhämta*. Frågor därifrån läser bara.

## Mer hjälp

[Söka](soka.md) och [Kommandon](kommandon.md).
