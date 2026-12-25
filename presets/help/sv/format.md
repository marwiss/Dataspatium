# Format

Appen känner igen fler än femtio filformat på innehållet. Det här är de vanligaste. Öppna en fil genom att släppa den i *Inhämta*.

| Slag | Läser | Skriver |
|---|---|---|
| Tabeller | CSV, Excel, ODS, JSON, XML, SQLite, Access, Parquet, PX | CSV, Excel, ODS, JSON, XML, SQLite, Parquet |
| Statistikprogram | SPSS, Stata, SAS, RDS | SPSS, Stata, RDS |
| Byggnader | IFC, BCF, IDS, DXF | IFC, BCF, IDS, DXF |
| 3D-nät och punktmoln | glTF, OBJ, STL, PLY, LAS, LAZ | glTF, OBJ, STL ur en IFC-modell |
| Kartor | GeoPackage, GeoJSON, Shapefile, KML, GPX, GeoTIFF, QGIS-projekt | GeoPackage, GeoJSON, KML, GPX, DXF |
| Planer | Detaljplaner och översiktsplaner i GeoPackage och GeoJSON, XPlanung | GeoPackage, GeoJSON |
| Dokument | PDF, Word, OpenDocument, Markdown, text | PDF, Word, HTML, Markdown, LaTeX |
| Bilder | JPEG, PNG, WebP med flera | Originalfilen |
| Grafer | GraphML, GEXF, JSON, Cypher-skript | GraphML, GEXF, JSON, Cypher-skript |

## Så börjar du

1. Släpp filen i *Inhämta*. Flera dokument eller bilder på en gång blir en samling. En ZIP-fil packas upp.
2. Stämmer inte formatet, välj ett annat i förhandsvisningen.
3. Kontrollera kolumnernas typer och tryck på *Importera*.
4. Gå till *Exportera* när du vill spara i ett annat format. Listan visar bara format som passar det du har valt.

## Bra att veta

- Ser å, ä och ö konstiga ut, byt teckenkodning i förhandsvisningen.
- Koder med inledande nollor, som kommunkoder, blir text. Så ska det vara.
- Ett tal som inte går att tolka blir tomt. Appen säger hur många det gäller.
- DWG och RVT går inte att läsa. Exportera till DXF eller IFC i ritprogrammet först.
- En IFC-fil sparas som den kom. Exporterar du den igen får du samma fil, med dina egna ändringar.

## Mer hjälp

[Hämta data](kallor.md) och [Se en modell](cad-bim.md).
