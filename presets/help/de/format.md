# Formate

Die App erkennt mehr als fünfzig Dateiformate an ihrem Inhalt. Dies sind die gängigsten. Sie öffnen eine Datei, indem Sie sie in *Importieren*
ablegen.

| Art | Liest | Schreibt |
|---|---|---|
| Tabellen | CSV, Excel, ODS, JSON, XML, SQLite, Access, Parquet, PX | CSV, Excel, ODS, JSON, XML, SQLite, Parquet |
| Statistikprogramme | SPSS, Stata, SAS, RDS | SPSS, Stata, RDS |
| Gebäude | IFC, BCF, IDS, DXF | IFC, BCF, IDS, DXF |
| 3D-Netze und Punktwolken | glTF, OBJ, STL, PLY, LAS, LAZ | glTF, OBJ, STL aus einem IFC-Modell |
| Karten | GeoPackage, GeoJSON, Shapefile, KML, GPX, GeoTIFF, QGIS-Projekte | GeoPackage, GeoJSON, KML, GPX, DXF |
| Pläne | Bebauungs- und Flächennutzungspläne in GeoPackage und GeoJSON, XPlanung | GeoPackage, GeoJSON |
| Dokumente | PDF, Word, OpenDocument, Markdown, Text | PDF, Word, HTML, Markdown, LaTeX |
| Bilder | JPEG, PNG, WebP und andere | Die Originaldatei |
| Graphen | GraphML, GEXF, JSON, Cypher-Skripte | GraphML, GEXF, JSON, Cypher-Skripte |

## So fangen Sie an

1. Legen Sie die Datei in *Importieren* ab. Mehrere Dokumente oder Bilder auf einmal werden eine Sammlung. Eine ZIP-Datei wird entpackt.
2. Stimmt das Format nicht, wählen Sie in der Vorschau ein anderes.
3. Prüfen Sie die Typen der Spalten und klicken Sie auf *Importieren*.
4. Gehen Sie zu *Exportieren*, wenn Sie in einem anderen Format speichern möchten. Die Liste zeigt nur Formate, die zu Ihrer Auswahl passen.

## Gut zu wissen

- Sehen Buchstaben wie ä, ö und ü seltsam aus, ändern Sie in der Vorschau die Zeichenkodierung.
- Codes mit führenden Nullen, etwa Gemeindecodes, werden Text. So soll es sein.
- Eine Zahl, die sich nicht lesen lässt, wird leer. Die App sagt, wie viele es sind.
- DWG und RVT lassen sich nicht lesen. Exportieren Sie zuerst im Zeichenprogramm nach DXF oder IFC.
- Eine IFC-Datei bleibt, wie sie kam. Beim erneuten Export erhalten Sie dieselbe Datei mit Ihren eigenen Änderungen.

## Weitere Hilfe

[Daten abrufen](kallor.md) und [Ein Modell ansehen](cad-bim.md).
