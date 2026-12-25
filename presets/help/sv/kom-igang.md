# Kom igång med Dataspatium

Från nedladdning till ditt första resultat, på ungefär tio minuter. Du behöver bara Edge, Chrome eller Firefox.

## 1. Öppna appen

**På webben:** gå till <https://marwiss.github.io/Dataspatium/>. Där kan du prova direkt.

**På datorn:**

1. Hämta ZIP-filen `dataspatium-<version>.zip` under *Assets* i
   [senaste utgåvan](https://github.com/marwiss/Dataspatium/releases/latest).
2. Packa upp hela filen i en mapp du väljer själv. Mappen kan flyttas, men låt filerna i den ligga som de ligger.
3. Dubbelklicka på `index.html`. Händer inget, dra filen till ett öppet webbläsarfönster.

Första gången väljer du språk. Det kan ändras när som helst uppe till höger.

## 2. Välj hur du vill börja

En tom arbetsyta visar *Börja här* med fyra vägar:

| Knapp | Vad som händer |
|---|---|
| *Öppna en fil* | Du väljer en tabell, karta, byggnadsmodell, bild eller ett dokument på din dator. |
| *Rita ett hus* | Du skriver längd och bredd, och huset ritas. |
| *Prova med ett exempel* | Du väljer bland öppna datamängder som följer med appen. |
| *Visa mig hur* | **Grundkursen** visar steg för steg var du ska klicka. Den tar ungefär tio minuter. |

Kursen kan stängas och fortsätter där du slutade. Den öppnas igen från hjälpen (**?** uppe till höger).

## 3. Hitta i appen

Lägena överst följer arbetets gång. Du behöver inte använda alla.

| Läge | Vad du gör där |
|---|---|
| Inhämta | Öppnar filer och hämtar öppna data |
| Hantera | Ordnar datamängder och tar säkerhetskopior |
| Söka | Söker och gör listor utan kod |
| Rita | Ritar och ändrar byggnadsmodeller, planer och kartlager |
| Bearbeta | Rensar, rättar och kopplar ihop tabeller |
| Kontrollera | Prövar data, modeller och planer mot regler och krav |
| Analysera | Räknar med R, Python och SQL |
| Visualisera | Gör diagram, kartor, ritningar och rapporter |
| Exportera | Sparar filer på din dator |
| Dela | Skickar till andra personer och enheter |

Till vänster väljer du vad du arbetar med, i mitten arbetar du, och till höger står egenskaperna. Verktygen finns längst ned.
Håll pekaren över en knapp för att se vad den gör.

## 4. Öppna en fil

1. Gå till *Inhämta* och släpp en fil på ytan, eller klicka och välj.
2. Titta på förhandsvisningen. För en tabell trycker du *Nästa* och kontrollerar kolumnerna.
3. Tryck *Importera*.

Appen känner igen fler än femtio format, bland annat Excel, CSV, GeoPackage, IFC, DXF, PDF och Word. Alla står i
[format.md](format.md).

## 5. Spara och dela resultatet

- **Till datorn:** gå till *Exportera*, välj format och tryck *Exportera och ladda ned*.
- **Till någon annan:** gå till *Dela*. Appen visar först vad som följer med, så att du kan ta bort personuppgifter.

## 6. Ta en säkerhetskopia

Arbetet sparas i webbläsaren på din dator. Det försvinner om du rensar webbläsarens data. Gå därför till *Hantera*, välj
*Arbetsyta* och tryck *Säkerhetskopiera arbetsytan*. Du får en ZIP-fil, som läses in igen med *Återställ från ZIP*.

I Edge och Chrome kan arbetsytan också sparas som vanliga filer i en *Portabel mapp*, till exempel på en USB-sticka.

## Om något inte fungerar

**Sidan är tom.** Kontrollera att hela ZIP-filen är uppackad och att webbläsaren är uppdaterad.

**Å, ä och ö ser konstiga ut.** Byt teckenkodning i förhandsvisningen när du öppnar filen.

**Tal blev text.** Ändra kolumnens typ i steget *Kolumner*. Värden som inte går att tolka blir tomma.

Tryck **F1** för hjälp var du än är i appen. Fler svar finns i [faq.md](faq.md), och [användarguiden](anvandarguide.md) följer ett
arbete från fil till rapport.
