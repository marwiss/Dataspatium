# Formats

The app recognises more than fifty file formats by their content. These are the most common. Open a file by dropping it in *Import*.

| Kind | Reads | Writes |
|---|---|---|
| Tables | CSV, Excel, ODS, JSON, XML, SQLite, Access, Parquet, PX | CSV, Excel, ODS, JSON, XML, SQLite, Parquet |
| Statistics programs | SPSS, Stata, SAS, RDS | SPSS, Stata, RDS |
| Buildings | IFC, BCF, IDS, DXF | IFC, BCF, IDS, DXF |
| 3D meshes and point clouds | glTF, OBJ, STL, PLY, LAS, LAZ | glTF, OBJ, STL from an IFC model |
| Maps | GeoPackage, GeoJSON, Shapefile, KML, GPX, GeoTIFF, QGIS projects | GeoPackage, GeoJSON, KML, GPX, DXF |
| Plans | Detailed plans and comprehensive plans in GeoPackage and GeoJSON, XPlanung | GeoPackage, GeoJSON |
| Documents | PDF, Word, OpenDocument, Markdown, text | PDF, Word, HTML, Markdown, LaTeX |
| Pictures | JPEG, PNG, WebP and others | The original file |
| Graphs | GraphML, GEXF, JSON, Cypher scripts | GraphML, GEXF, JSON, Cypher scripts |

## How to start

1. Drop the file in *Import*. Several documents or pictures at once become a collection. A ZIP file is unpacked.
2. If the format is not right, choose another in the preview.
3. Check the types of the columns and press *Import*.
4. Go to *Export* when you want to save in another format. The list shows only formats that suit what you have chosen.

## Good to know

- If letters such as å, ä and ö look strange, change the character encoding in the preview.
- Codes with leading zeros, such as municipality codes, become text. That is how it should be.
- A number that cannot be read becomes empty. The app says how many there are.
- DWG and RVT cannot be read. Export to DXF or IFC in the drawing program first.
- An IFC file is kept as it came. If you export it again you get the same file, with your own changes.

## More help

[Fetching data](kallor.md) and [Viewing a model](cad-bim.md).
