# Python i Dataspatium

Läget *Analysera* har en Python-konsol bredvid R-konsolen. Python körs i webbläsaren med Pyodide (Python 3.13),
helt utan installation. Till skillnad från R följer Python inte med i appmappen: körtiden och paketen hämtas från
jsDelivr första gången du använder dem, efter att du gett lov, och sparas sedan i webbläsaren som komponenter.

## Kom igång

1. Öppna *Analysera* och fliken *Python*. Tryck *Starta Python* eller *Kör*. Första gången frågar appen om lov att
   hämta komponenter och laddar ned Python med numpy och pandas (cirka 22 MB); det tar en halv minut på en vanlig
   anslutning. Nästa gång startar Python på ett par sekunder utan internet.
2. Skriv kod i redigeraren och tryck Ctrl+Enter (Cmd+Enter på Mac). Hela skriptet körs; är text markerad körs bara
   markeringen. Utskrifter, fel och diagram visas under redigeraren, och värdet av den sista raden skrivs ut som i
   en Python-konsol.
3. Spara skript med *Spara skript*. Sparade skript ligger i panelen till vänster och följer med i säkerhetskopior.

## Dataspatiums funktioner

Funktionerna heter detsamma som i R och finns direkt i sessionen (`from dataspatium import *` körs vid starten).

| Funktion | Gör |
|---|---|
| `dm_list()` | Visar datamängderna i sessionen som en `DataFrame` med kolumnerna namn, kortnamn, mapp, rader, kolumner, ändrad, id. |
| `dm_read("kortnamn")` | Läser in en datamängd som pandas `DataFrame` med rätt typer: datum och datum med tid blir `datetime64`, ja/nej `boolean`, heltal `int64` (eller `Int64` när värden saknas), tal `float64`, text `str`. Argumentet är helst kortnamnet (det som knappen *Infoga dm_read()* skriver) men kan också vara id, exakt namn, namn oavsett skiftläge eller ett entydigt prefix. |
| `dm_read("Namn", columns=["a", "b"], where="a > 10", n=1000)` | Läser bara vissa kolumner, rader som uppfyller ett SQL-villkor, eller ett begränsat antal rader. |
| `df.attrs["dataspatium"]` | Kolumnernas etiketter, beskrivningar, enheter, typer och värdeetiketter från appen (`labels`, `descriptions`, `units`, `types`, `value_labels`). `dm_write()` tar dem tillbaka, eller via argumenten `labels`, `descriptions` och `units`. |
| `dm_value_labels(df, "kon", {1: "Man", 2: "Kvinna"}, to="labels")` | Värdeetiketter för en kolumn, som en dict från kod till etikett. `to="labels"` byter koder mot etiketter, `to="codes"` tillbaka, `to=None` sätter bara etiketterna, och `labels=None` tar bort dem. Tabellen ändras på plats och `dm_write()` sparar etiketterna. |
| `dm_write(df, "Nytt namn", description="…")` | Skickar en `DataFrame` till appen som en ny datamängd. Den dyker upp i listan när kommandot är klart. Utan namn används variabelns namn. |
| `theme_dataspatium()` | matplotlib-stil med appens utseende och palett. Sätts automatiskt första gången matplotlib används i sessionen. |
| `dm_palette()` | Appens färgpalett (Okabe-Ito, färgblindsäker) som en lista; `dm_palette(n)` ger n färger. |

Exempel:

```python
df = dm_read("befolkning_2024")
per_lan = (df.groupby("lan", as_index=False)
    .agg(folkmangd=("folkmangd", "sum"), kommuner=("kommun", "count"))
    .sort_values("folkmangd", ascending=False))
per_lan
dm_write(per_lan, "Folkmängd per län 2024")

import matplotlib.pyplot as plt
fig, ax = plt.subplots()
ax.barh(per_lan["lan"][::-1], per_lan["folkmangd"][::-1] / 1000, color=dm_palette()[0])
ax.set_title("Folkmängd per län 2024")
ax.set_xlabel("Tusental")
```

### Byggnadsmodeller (IFC) med IfcOpenShell

| Funktion | Gör |
|---|---|
| `dm_ifc("modell")` | Öppnar en IFC-modell (datamängd av slaget modell) med IfcOpenShell och returnerar en `ifcopenshell.file`. Hjulen hämtas första gången (cirka 13 MB, efter samtycke). |
| `dm_ifc_elements(model, "IfcWall")` | Elementen som `DataFrame`: guid, typ, namn, beskrivning, objekttyp, tagg, vaning, typnamn, material, id. |
| `dm_ifc_psets(model, "IfcWall", qtos=True)` | Egenskapsmängderna som en bred tabell, en kolumn per `Uppsättning.Egenskap`; `qtos=True` tar med mängdsatserna. |
| `dm_ifc_tree(model)` | Den rumsliga strukturen: nivå, guid, typ, namn, förälder, antal element. |
| `dm_ifc_validate(model, express=True)` | Fynd från schemakontrollen: nivå, typ, id, guid, attribut, meddelande. `express=True` kör även schemats regler. |
| `dm_ifc_select(model, "IfcWall, Pset_WallCommon.FireRating=EI60")` | Element enligt IfcOpenShells urvalsspråk, som `dm_ifc_elements()` listar dem. |
| `dm_ifc_geometry(model, "IfcWall")` | Volym, yta och omslutande låda per element, mätt på geometrin (meter). |
| `dm_ifc_ids(model, "krav.ids")` | Kontrollerar modellen mot en IDS-fil (sökväg i Pythons filsystem, XML-text eller bytes) med ifctester: specifikation, krav, status, guid, typ, namn, orsak; sammanräkningen i `df.attrs["ids"]`. |
| `dm_ifc_set(model, df, key="guid")` | Skriver tabellens värden in i modellen (attribut och `Uppsättning.Egenskap`-kolumner) och returnerar antalet ändrade element. |
| `dm_ifc_write(model, "Nytt namn")` | Skickar modellen till appen som en ny modell-datamängd. Den ursprungliga datamängden ändras inte. |

Hela IfcOpenShells API finns att använda: `model.by_type("IfcWall")`, `ifcopenshell.util.element.get_psets(e)`, `ifcopenshell.api` med flera. Steget *Python på modellen* i Bearbeta kör samma slags kod som en funktion `step(model)` och gör resultatet till en ny version av datamängden; se [CAD och BIM](cad-bim.md).

### Ändringsset med modelleringens operationer

`dm_changeset("modell")` ger ett ändringsset för en modell-datamängd med samma operationer som AI-panelen och modelleringsverktygen
i Bearbeta. De kommer ur katalogen i [ifc-model-ops](https://github.com/marwiss/ifc-model-ops). Varje operation är en metod som tar
AI-verktygets argument med namn, till exempel `cs.create_wall(storey="Plan 1", start=[0, 0], end=[5, 0], thickness=0.2, height=2.7)`.
`dir(cs)` listar dem, och [Modelleringens operationer](modelloperationer.md) beskriver dem med argument och gränser.

- En operation som skapar något (vägg, bjälklag, tak, öppning, element, typ) returnerar sin referens, `new-1`, `new-2` och så
  vidare, som senare steg pekar ut den med. `create_spaces` returnerar en referens per rum.
- `cs.preview()` lämnar stegen till appen. I konsolen visas *Förhandsvisa i Bearbeta*, som öppnar modellen och lägger stegen i
  ändringssetet i panelen *Ändringar*, utan AI. Där prövas de som AI:ns steg, förhandsvisas i 3D och godkänns som ett receptsteg med ångra.
- Stegen tas emot helt eller inte alls. Om ett steg inte godtas läggs inget av dem in, och meddelandet säger vilket steg och varför.
  Rätta koden och kör den igen.
- Ett ändringsset rymmer högst 200 steg.
- Python ändrar aldrig datamängden själv, och IfcOpenShell behövs inte förrän stegen förhandsvisas.
- Kodsnutten *Exempel: Provhuset med dm_changeset* i konsolens inspektör bygger Provhuset, referenshuset i ifc-model-ops: två
  våningar med väggtyper, bjälklag, sadeltak, dörrar, fönster, rum, klassifikation och platsen i SWEREF 99 TM. Skapa först en tom
  byggnadsmodell som heter Provhuset. Appens prov håller samma steg mot referenshusets fakta.

```python
cs = dm_changeset("Huset")
hörn = [[0, 0], [10, 0], [10, 8], [0, 8]]
for a, b in zip(hörn, hörn[1:] + hörn[:1]):
    vägg = cs.create_wall(storey="Plan 1", start=a, end=b, thickness=0.3, height=2.7)
cs.create_opening(wall_id=vägg, offset=2, width=0.9, height=2.1, sill=0, fill="door")
cs.preview()
```

## Diagram

matplotlib ritar utan skärm (Agg) och varje öppen figur visas i konsolen som SVG när kommandot är klart; figurerna
stängs sedan, så ett nytt kommando börjar med rent bord. Under varje diagram finns knappar för export till SVG
(vektor, bra för Word och webb), PNG och PDF, i storleken 7 × 5 tum och 150 dpi för PNG. I anteckningsboken sparas
diagrammen som PNG.

## Paket

Vid starten hämtas numpy, pandas och micropip. Pyodide har färdigbyggda paket för webbläsaren, över 350 stycken:
matplotlib, scipy, statsmodels, scikit-learn, networkx, shapely, geopandas, sympy, pillow, lxml, openpyxl, xlrd,
sqlalchemy, pyarrow, duckdb, bokeh, altair med flera. När koden importerar ett paket som inte finns i sessionen
hämtar appen hjulet med dess beroenden innan koden körs, kontrollerar det mot kontrollsumman i Pyodides paketlista
och sparar det i webbläsaren; det syns under *Hantera → Arbetsyta → Komponenter*, där komponenter också kan tas bort.
Rena Python-paket från PyPI som inte ingår i Pyodide installeras med `import micropip; await micropip.install("paket")`;
appen frågar om lov innan Python når internet.

Kontrollsummor: körtidens filer är låsta till Pyodide 0.29.5 med SHA-256 i appen; paketen kontrolleras mot
`pyodide-lock.json`, som i sin tur är låst med sin summa. En fil med fel summa används inte.

## Kodsteg i recept

I Bearbeta finns åtgärden **Python-steg** (gruppen Kod i paletten): en funktion `def step(df): ... return df` körs på
hela tabellen med pandas, och det funktionen returnerar blir den nya tabellen, med typer från resultatet. Steget
loggas i receptet med sin kod, kan ångras, spelas upp på en annan datamängd och följer med när receptet exporteras
(som kommentarer i SQL- och R-koden). Knappen *Förhandsgranska* kör funktionen på de första 200 raderna och visar
resultatets kolumner och några rader innan du tillämpar. Importera det du behöver i koden; `pd` och `np` finns
redan. Motsvarande **R-steg** tar en funktion `function(df) { ... }` (se [r-guide.md](r-guide.md)).

## seaborn och plotly

seaborn och plotly ingår inte i Pyodides utbud; appen har deras hjul från PyPI pinnade med kontrollsummor och hämtar
dem som komponenter när koden importerar dem (`import seaborn as sns`, `import plotly.express as px`). seaborn
ritar via matplotlib och visas som andra figurer. plotly-figurer visas interaktivt: `fig.show()`, eller `fig` som
sista rad, lämnar figuren till appen, som ritar den med plotly.js (hämtas som komponent första gången, 4,8 MB) och
appens tema, och exporterar den till SVG, PNG och PDF. I anteckningsboken sparas plotly-figurer som PNG, med den
interaktiva vyn kvar så länge plotly.js finns.

En plotly-karta (till exempel `px.scatter_geo`, `px.choropleth` och `px.scatter_map`) frågar om samtycke till
bakgrundskartor innan kartan laddas, och en bild, GeoJSON eller annat som figuren hämtar från en webbadress frågar om
samtycke till webbadresser. Figuren väljer själv sina värdar, så appen frågar för varje ny värd och minns svaret per
värd (ett ja till ändamålet, som gäller adresser du själv skriver, räcker inte); varje ändamål frågas en gång per
figur, med de värdar som ännu inte har fått svar. En kartstil eller en rutsamling (TileJSON) med en adress läser appen
själv från en tillåten värd och ritar den inbäddad, med attributionerna som vanlig text, och värdarna den nämner
frågas på samma sätt; en stil som inte går att läsa, och en knapp som byter till en stil med en adress, lämnas
utanför. Utan samtycke ritas diagrammet utan dem, med en rad under som säger det. I publicerad HTML följer de med bara
när svaret för värden är sparat. Formatering i
diagrammets text (`<b>`, `<span>` och de andra) behåller bara en ren färg: stilar och andra attribut tas bort.
En länk (`<a href>`) i diagrammets text fungerar bara när adressen är en fullständig https-adress, och den behåller
bara adressen; andra adresser (javascript:, data:, http:, relativa och andra scheman) visas som text. Klickar du på
en länk lämnar appen aldrig sidan direkt: en dialog säger att länken leder ut ur appen, till vilken värd, och visar
hela adressen. Först när du väljer *Öppna länken* öppnas den i en ny flik, utan koppling tillbaka till appen. I
exporterade filer och publicerad HTML är länkarna text, eftersom ingen app finns där som kan fråga.
plotlys knapp för att dela diagrammet via Plotlys moln finns inte.

## Python-diagram i Visualisera

I Visualisera kan ett diagram vara ett **Python-skript**: datamängden finns som `df`, och det senaste diagrammet
(matplotlib eller plotly) visas och sparas med skriptet. Python-diagram exporteras till SVG, PNG, PDF och PowerPoint,
körs i batch per grupp (skriptet körs en gång per värde med `df` filtrerat) och kan läggas in i dokumentmallar med
`{{diagram "Namn"}}`; detsamma gäller nu R-diagram. I dashboards och i publicerad HTML visas ett sparat
plotly-diagram interaktivt, övriga Python- och R-diagram som sparad bild.

## Hur data flyttas mellan appen och Python

Datamängderna är SQLite-filer. När du kör kod kopierar appen de datamängder som koden refererar med `dm_read()`
till Pythons virtuella filsystem under `/data`, tillsammans med ett index. `dm_read()` läser filen med modulen
`sqlite3` och `pandas.read_sql_query` och återställer kolumntyperna från tabellen `_columns`. `dm_write()` skriver en
ny SQLite-fil i `/data/out` som appen hämtar och lägger till i arbetsytan när kommandot är klart. Vill du använda
`sqlite3` direkt går det bra: `sqlite3.connect("/data/<id>.sqlite")` där id visas av `dm_list()`.

Datamängder större än 50 MB speglas bara när de refereras i koden. Data mellan R och Python går via datamängder:
`dm_write()` i det ena språket, `dm_read()` i det andra.

## Språk

Meddelanden från `dm_list()`, `dm_read()` och `dm_write()` följer appens språk (svenska, danska, norska, finska,
isländska eller engelska); kolumnnamnen i `dm_list()` är däremot alltid desamma så att skript fungerar oavsett
språk.

## Begränsningar

- När appen öppnas från en mapp (file://) kan Python-kod inte avbrytas medan den körs. Om något hänger sig: *Starta
  om Python*. Sparade skript påverkas inte, men objekt i sessionen försvinner. Körs appen från en webbserver
  (localhost eller https) finns knappen *Avbryt*, som stoppar koden och behåller sessionen (se [faq.md](faq.md)).
- Minnet begränsas av webbläsaren och WebAssembly; håll datamängder under några hundra megabyte i Python.
- Inmatning under körning (`input()`) fungerar inte, inte heller trådar, processer eller filer utanför det
  virtuella filsystemet.
- Python-kod i sin worker når internet bara genom workerns `fetch`, och appen frågar om lov först under ändamålet
  *Python-kod når internet*, för varje ny värd, och minns svaret per värd (koden väljer själv vart den vill, också i
  en mottagen anteckningsbok eller ett mottaget recept). Bara Pyodides egna filer på jsDelivr och PyPI för `micropip`
  räknas till *Komponenter*. Det gäller `pyodide.http.pyfetch`, `micropip` och `js.fetch`, och `requests`
  och `urllib3` i kod som körs i konsolen, en anteckningsbok, ett Python-diagram, ett statistikverktyg eller ett
  flöde, i webbläsare med JSPI (Edge, Chrome). En omdirigering följs inte, eftersom webbläsaren inte visar vart den
  leder förrän den har varit där: anropet ger ett fel som nämner adressen, och koden kan hämta den slutliga adressen
  direkt, så frågar appen om dess värd. Värdarna med sparat svar och anropen syns under
  *Hantera → Arbetsyta → Internetåtkomst*, där ett svar kan tas bort: appen antecknar adressen när anropet tillåts, men slutet och statusen
  rapporterar workern själv, så listan är en överblick och ingen revisionslogg. Säger du nej till en fråga nekas också
  frågorna som väntar, och kodens följande frågor nekas utan att du tillfrågas tills du kör nästa kommando eller
  startar om Python.
- Sockets och XMLHttpRequest är spärrade och ger ett fel som pekar på `pyfetch`: det gäller `socket`,
  `urllib.request` och `http.client` med http://, `pyodide.http.open_url`, `pyodide.http.pyxhr`, `js.XMLHttpRequest`,
  `js.importScripts` med en adress, och `requests` i webbläsare utan JSPI och i *Python-steg* och *Python på
  modellen*, som körs synkront (där kan `pyfetch` inte heller väntas in, så hämta data i konsolen eller under
  *Inhämta* först). Med https:// stannar `urllib.request` på `unknown url type: https` och `http.client` saknar
  `HTTPSConnection`, eftersom Pyodide laddar `ssl` först när kod importerar den; laddas `ssl` före `http.client` får
  https samma socketfel som http://.
- `js.WebSocket`, `js.EventSource`, `js.caches`, `js.indexedDB` och `js.BroadcastChannel` är `None` (`hasattr` ger
  `True`), `js.Worker` startar ingen worker, och `js.navigator` är en fryst kopia av några uppgifter om webbläsaren
  (namn, plattform, språk).
- Figurer som Python lämnar till appen (plotly och SVG) ritas av sidan och följer sidans egna regler, inte workerns.
- Interaktiva fönster finns inte; matplotlib ritar till SVG och PNG. plotly ritas med plotly.js i appen och seaborn följer med som paket.
