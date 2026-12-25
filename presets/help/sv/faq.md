# Vanliga frågor

## Var finns mina data?

I webbläsaren på din dator, i den webbläsare och profil du använder. Inget skickas iväg. Rensar du webbläsarens data försvinner allt, så
ta en säkerhetskopia, se [Spara och säkerhetskopiera](anvandarguide.md#spara-och-säkerhetskopiera).

## Behöver jag internet?

Nej, inte för det mesta. Nätet behövs när du hämtar öppna data, bakgrundskartor och vissa tillägg som Python. Appen frågar första gången, och
svaret ändras i *Hantera*, under *Arbetsyta* och *Internetåtkomst*. Tillägg sparas och fungerar sedan utan nät.

## Får jag använda appen på jobbet?

Ja, om användningen inte är kommersiell, till exempel på en myndighet, i en kommun, en skola eller en ideell förening. För
kommersiell användning behövs ett tillstånd. Se [Licenser](licenser.md).

## Hur uppdaterar jag?

Hämta den nya ZIP-filen och packa upp den i en ny mapp. Dina data finns kvar, eftersom de ligger i webbläsaren. *Sök efter uppdatering* i
hjälpen säger om det finns en ny version. På webben får du den nya versionen av sig själv. Ber appen dig ladda om sidan, gör det.

## Varför är arbetsytan tom?

Webbläsaren sparar data per adress. Appen i en mapp, appen på webben och appen i en annan webbläsare har var sin arbetsyta. Flytta mellan
dem med en säkerhetskopia.

## Vad skiljer Firefox från Edge och Chrome?

Portabel mapp och länkade filer finns bara i Edge och Chrome. Resten fungerar i alla tre.

## Hur stora filer klarar appen?

Datorns minne sätter gränsen. Ett par miljoner rader går bra i Edge och Chrome. Stäng andra flikar när du öppnar en stor modell.

## Varför fungerar inte ett API?

Oftast för att tjänsten inte låter en webbläsare läsa svaret (CORS). Hämta filen för hand eller genom bryggan, se
[Hämta data](kallor.md). Vissa tjänster kräver också en nyckel.

## Varför tar R eller Python tid första gången?

De packas upp eller hämtas första gången. Sedan går det fortare. Kod som hänger sig stoppas med *Starta om R*.

## Kan jag ha appen öppen i flera flikar?

Ja, men ändra inte samma datamängd i två flikar samtidigt. Den som sparar sist vinner.

## Kan en annan fil på datorn läsa mina data?

I Edge och Chrome delar alla HTML-filer som du öppnar från datorn samma lagring. Öppna därför inte okända HTML-filer när du har känsliga data
i appen. Nycklar är alltid krypterade. Se [Säkerhet](sakerhet.md).

## Varför stämmer inte modellens mått eller läge?

Filen kan ha fel enhet eller sakna läge. Mät något du vet måttet på. Läget rättas med *Placera på kartan* i *Rita*. En ritning i DXF
saknar ofta enhet.

## Kan appen köras från en egen webbserver?

Ja. Lägg mappen oförändrad på en statisk webbserver. Med https kan appen också installeras och R-kod avbrytas.

## Hur ställer man in appen för en organisation?

Ändra i filen `dataspatium.config.js`, bredvid `index.html`:

```js
globalThis.DATASPATIUM_CONFIG = {
  tier: 'bim-gis',
  language: 'sv',
  server: { baseUrl: 'https://cde.example.org', name: 'Vår Dataregium' },
};
```

- `tier` är den högsta nivå som användarna kan välja: `documents`, `bim-gis` eller `experimental`.
- `language` är språket innan användaren har valt själv.
- `server` läggs till som källa första gången. Den kontaktas inte förrän användaren öppnar den.

Spara en kopia av filen. En ny version av appen har en ny fil utan dina inställningar.

## Hittar jag inte svaret här?

Fråga med [Lämna förslag](testa.md#lämna-förslag).
