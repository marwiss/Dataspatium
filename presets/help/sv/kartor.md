# Kartor

En datamängd med geometri eller koordinater visas som karta. Appen läser vanliga geodatafiler, öppna karttjänster, QGIS-projekt och
bilder med läge, som ortofoton.

## Så börjar du

1. Släpp till exempel en GeoPackage eller GeoJSON i *Inhämta*, eller välj *Geodatakälla* och hämta ett lager.
2. Gå till *Bearbeta*. Dra för att flytta kartan och rulla för att zooma. Klicka på ett objekt för att se dess uppgifter.
3. Välj *Bakgrundskarta* om du vill se var du är. Den hämtas från nätet, efter att du har sagt ja.
4. Tryck på *Lägg till lager* för att se flera datamängder tillsammans.
5. Tryck på *Spara som kartvy* för att använda kartan i en dashboard eller rapport.

## Rita ett eget lager

Välj *Nytt kartlager* under *Ny datamängd* i *Hantera*. Bestäm om det ska innehålla punkter, linjer eller områden. I *Rita* klickar du ut
objekten och fyller i deras uppgifter. Varje objekt kan ångras.

## Ortofoton och andra bilder

En GeoTIFF visas på sin plats, med uppgift om upplösning och år. Ortofoton från öppna tjänster kan väljas som bakgrund, och en del av
dem kan sparas. För Lantmäteriets behövs ett eget konto. Bilden ligger kvar under lagren i kartan, i planen och i modellens 3D-vy.

## Räkna på kartan

Under *Geo* i *Analysera* räknar du ytor och avstånd, hittar punkter i områden och jämför lager utan kod.

## Bra att veta

- Hamnar kartan fel har filen ofta fel eller inget koordinatsystem. Välj rätt system i kartans uppgifter. Vanligast i Sverige är
  SWEREF 99 TM.
- Kartan visar WGS 84, men data räknas i sitt eget system. Dina filer ändras inte.
- Ett stort lager förenklas när det visas. Mätningar görs på den riktiga formen.
- Visa källans namn när du publicerar en karta. Appen skriver ut det av sig själv.

## Mer hjälp

[Planer](planer.md), [Visualisera](visualisera.md) och [Hämta data](kallor.md).
