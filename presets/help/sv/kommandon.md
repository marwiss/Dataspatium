# Kommandon

Kommandona är appens funktioner utan gränssnitt: i flöden, från kommandoraden och för en AI (genom MCP). Samma sak heter samma överallt. Sidan skrivs ur appens register. På kommandoraden ger `python tools/dataspatium.py run <kommando> --help` samma sak, också när appen är stängd.

- Ett kommando som ändrar något godkänns i appen innan det körs, utom i ett flöde som du själv startar.
- Text som skickas till en server går först genom granskningen före delning. Utan någon vid skärmen skickas inget.
- Argument som får vara null kan utelämnas. Argument som är JSON kan skrivas som text eller som objekt och listor.
- En åtgärd eller operation är också ett kommando med sin adress: `table.rename_column` eller `model.create_wall`, med `dataset` och operationens argument. Modellens operationer står i [Modelloperationer](modelloperationer.md).
- Ett gammalt namn fungerar, men visas inte i listorna. Svaret säger det nya i `renamed_to`.

## Datamängder

### list_datasets

Listar arbetsytans datamängder.

Läser.

Inga argument.

Svar: `datasets`.

Exempel:

```sh
python tools/dataspatium.py run list_datasets
```

### describe_dataset

Beskriver en datamängd: slag, kolumner med typer, antal rader och receptets steg.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `id`, `name`, `kind`, `rows`, `columns`, `facts`, `recipe`.

Exempel:

```sh
python tools/dataspatium.py run describe_dataset --args '{"dataset": "Befolkning"}'
```

### read_rows

Läser rader, med filter och ordning.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `columns` (lista, får utelämnas): kolumnernas namn, eller null för alla.
- `filters` (lista, får utelämnas): villkor som alla ska gälla, eller null.
- `order_by` (text, får utelämnas): kolumn att ordna efter.
- `descending` (ja eller nej, får utelämnas): ordna från det största.
- `limit` (heltal, får utelämnas): antal rader, 1–200.
- `offset` (heltal, får utelämnas): rader att hoppa över.

Svar: `columns`, `rows`, `truncated`, `total`.

Exempel:

```sh
python tools/dataspatium.py run read_rows --args '{"dataset": "Befolkning", "columns": ["kommun", "antal"], "filters": [{"column": "antal", "op": ">", "value": 1000}], "limit": 10}'
```

### summarize_column

Sammanfattar en kolumn: saknade värden, minsta, största, medel, summa och de vanligaste värdena.

Läser; hette `column_stats`.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `column` (text): kolumnens namn.

Svar: `column`, `type`, `rows`, `values`, `missing`, `distinct`, `min`, `max`, `mean`, `sum`, `top`.

Exempel:

```sh
python tools/dataspatium.py run summarize_column --args '{"dataset": "Befolkning", "column": "antal"}'
```

### run_sql

Kör en SQL-fråga som bara läser.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `sql` (text): satsen.

Svar: `columns`, `rows`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run run_sql --args '{"dataset": "Befolkning", "sql": "select kommun, sum(antal) as summa from data group by kommun"}'
```

### list_items

Listar det sparade: flöden, diagram, dashboards, mallar, skript eller listor.

Läser.

Argument:

- `type` (text): vad som ska listas: `flows`, `charts`, `dashboards`, `documents`, `scripts`, `lists`.

Svar: `items`.

Exempel:

```sh
python tools/dataspatium.py run list_items --args '{"type": "flows"}'
```

### run_list

Kör en sparad lista eller fråga och sparar träffarna som en datamängd.

Ändrar; hette `list_to_dataset`.

Argument:

- `list` (text): listans id eller namn.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för listans.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run run_list --args '{"list": "Stora kommuner", "name": null}'
```

### refresh_dataset

Hämtar en datamängd på nytt från sin källa och gör om receptet.

Ändrar.

Argument:

- `dataset` (text, får utelämnas): datamängdens id eller namn, eller null för alla.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run refresh_dataset --args '{"dataset": "Befolkning"}'
```

## Åtgärder och operationer

### list_operations

Listar åtgärderna på tabeller, geometri och grafer, eller modelleringens operationer.

Läser; hette `model_operations`.

Argument:

- `group` (text, får utelämnas): table (också null): allt som apply_operation kör; model: modelleringens operationer i ifc-model-ops och modellens läsverktyg; eller en del av table (column, values, rows, structure, calc, timeseries, regex, geo, graph, model_file, plan, code).

Svar: `operations`, `groups`, `form`, `version`.

Exempel:

```sh
python tools/dataspatium.py run list_operations --args '{"group": "model"}'
```

### describe_operation

Beskriver en åtgärd eller operation med dess argument.

Läser.

Argument:

- `operation` (text): en adress ur list_operations, som table.rename_column eller model.create_wall; utan grupp söks table först.

Svar: `address`, `id`, `group`, `for`, `title`, `help`, `parameters`, `writes`.

Exempel:

```sh
python tools/dataspatium.py run describe_operation --args '{"operation": "model.create_wall"}'
```

### apply_operation

Gör en åtgärd på en datamängd, som ett steg i receptet som går att ångra.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `operation` (text): åtgärdens id ur list_operations.
- `params` (text): parametrarna som ett JSON-objekt, till exempel {"column": "a", "name": "b"}.

Svar: `done`, `rows`, `columns`, `changed`.

Exempel:

```sh
python tools/dataspatium.py run apply_operation --args '{"dataset": "Befolkning", "operation": "rename_column", "params": {"column": "antal", "name": "invånare"}}'
```

### undo

Ångrar det senaste steget i en datamängds recept.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `undone`.

Exempel:

```sh
python tools/dataspatium.py run undo --args '{"dataset": "Befolkning"}'
```

### replay_recipe

Gör om en datamängds recept på en annan.

Ändrar.

Argument:

- `from` (text): datamängden vars recept används.
- `to` (text): datamängden det görs på.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run replay_recipe --args '{"from": "Befolkning 2024", "to": "Befolkning 2025"}'
```

## Byggnadsmodeller

### query_model

Läser en byggnadsmodell med ett av läsverktygen.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `tool` (text): ett läsverktyg, som get_model_overview eller query_elements.
- `arguments` (text, får utelämnas): dess argument som ett JSON-objekt, eller null.

Exempel:

```sh
python tools/dataspatium.py run query_model --args '{"dataset": "Huset", "tool": "list_storeys", "arguments": {}}'
```

### find_elements

Hittar byggdelar efter klass, namn, våning och typ.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `ifc_class` (text, får utelämnas): en IFC-klass, som IfcDoor.
- `name` (text, får utelämnas): en del av namnet.
- `storey` (text, får utelämnas): en vånings hela namn, oavsett stora och små bokstäver.
- `type_name` (text, får utelämnas): en del av typens namn.
- `limit` (heltal, får utelämnas): hur många som listas som mest (50).
- `offset` (heltal, får utelämnas): hur många som hoppas över först (0).

Svar: `count`, `classes`, `elements`, `more`.

Exempel:

```sh
python tools/dataspatium.py run find_elements --args '{"dataset": "Huset", "ifc_class": "IfcDoor", "name": null, "storey": "Plan 1", "type_name": null, "limit": null, "offset": null}'
```

### read_element

Läser vad filen säger om ett objekt.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `id` (heltal, text): objektets STEP-id eller GlobalId.

Svar: `id`, `global_id`, `ifc_class`, `name`, `predefined_type`, `storey`, `type`, `attributes`, `properties`, `quantities`, `type_properties`, `cut`, `materials`, `classifications`, `relations`.

Exempel:

```sh
python tools/dataspatium.py run read_element --args '{"dataset": "Huset", "id": "2URDdD0Ek1X8xPSrd8IFjh"}'
```

### list_rooms

Listar rummen med area och höjd, och vad som finns i dem.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `storey` (text, får utelämnas): en vånings hela namn, oavsett stora och små bokstäver.
- `contents` (ja eller nej, får utelämnas): om svaret ska säga vad som finns i varje rum (nej).
- `limit` (heltal, får utelämnas): hur många som listas som mest (50).
- `offset` (heltal, får utelämnas): hur många som hoppas över först (0).

Svar: `count`, `rooms`, `more`, `unread`.

Exempel:

```sh
python tools/dataspatium.py run list_rooms --args '{"dataset": "Huset", "storey": null, "contents": true, "limit": null, "offset": null}'
```

### suspect_classes

Listar det som verkar ha fel klass, och stegen som ändrar det.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `rules` (lista, får utelämnas): bara dessa regler (alla).
- `limit` (heltal, får utelämnas): hur många fynd som ges som mest (200).

Svar: `schema`, `rules`, `findings`, `more`, `steps`, `room_steps`, `bodies`, `unread`.

Exempel:

```sh
python tools/dataspatium.py run suspect_classes --args '{"dataset": "Huset", "rules": null, "limit": null}'
```

### compare_versions

Jämför två versioner av en modell, del för del.

Läser; från nivån BIM och GIS.

Argument:

- `a` (text): den tidigare versionen: datamängdens id eller exakta namn, ur list_datasets.
- `b` (text): den senare versionen, på samma sätt.
- `by_guid` (ja eller nej, får utelämnas): jämför bara efter GlobalId, utan STEP-id (nej).
- `whole` (ja eller nej, får utelämnas): ja läser alltid hela filerna och nej bara det som de ändrade raderna rör; null väljer själv, och svaret är detsamma.
- `entries` (heltal, får utelämnas): hur många objekt varje lista nämner som mest (200); truncated säger när det finns fler.

Svar: `by`, `unit_scale`, `added`, `removed`, `changed`, `replaced`, `replaced_count`, `truncated`, `unplaced`, `unplaced_count`, `shared`, `shared_count`, `same`, `dangling`, `dangling_count`, `nameless`, `nameless_count`, `read`, `why`.

Exempel:

```sh
python tools/dataspatium.py run compare_versions --args '{"a": "Huset", "b": "Huset ny", "by_guid": null, "whole": null, "entries": null}'
```

### check_model_changes

Prövar steg i en modell utan att ändra den.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.
- `preview` (ja eller nej, får utelämnas): pröva också stegen på en kopia av modellen (kräver att appens Python är igång).

Svar: `steps`, `wrong`, `preview`.

Exempel:

```sh
python tools/dataspatium.py run check_model_changes --args '{"dataset": "Huset", "steps": [{"tool": "delete_elements", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "contents": null}], "preview": false}'
```

### change_model

Ändrar en byggnadsmodell med ett eller flera steg som ett ändringsset.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.
- `note` (text, får utelämnas): varför, i en mening som sparas med steget.

Svar: `done`, `steps`, `errors`, `findings`, `created`, `changed`, `deleted`, `notes`, `losses`, `changeset_id`, `wrong`, `preview`.

Exempel:

```sh
python tools/dataspatium.py run change_model --args '{"dataset": "Huset", "steps": [{"tool": "set_status", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "status": "EXISTING"}], "note": "Befintlig vägg"}'
```

## Diagram, kartor och dashboards

### create_chart

Skapar och sparar ett diagram.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `name` (text): diagrammets namn.
- `type` (text): diagramtypen: `bar`, `barh`, `line`, `timeseries`, `area`, `point`, `histogram`, `heatmap`, `boxplot`, `pie`.
- `x` (text): kolumnen på x-axeln.
- `y` (text, får utelämnas): kolumnen på y-axeln, eller null för att räkna rader.
- `color` (text, får utelämnas): kolumnen som färgar serierna, eller null.
- `aggregate` (text, får utelämnas): sammanräkningen för y, eller null.

Svar: `id`, `name`, `type`.

Exempel:

```sh
python tools/dataspatium.py run create_chart --args '{"dataset": "Befolkning", "name": "Per kommun", "type": "bar", "x": "kommun", "y": "antal"}'
```

### create_map

Skapar och sparar en karta.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `name` (text): kartans namn.
- `basemap` (text, får utelämnas): none (också null) eller osm.

Svar: `id`, `name`, `layers`.

Exempel:

```sh
python tools/dataspatium.py run create_map --args '{"dataset": "Skolor", "name": "Skolorna", "basemap": "none"}'
```

### add_map_layer

Lägger ett lager i en sparad karta.

Ändrar; från nivån BIM och GIS.

Argument:

- `chart` (text): kartans id eller exakta namn.
- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `id`, `layers`.

Exempel:

```sh
python tools/dataspatium.py run add_map_layer --args '{"chart": "Skolorna", "dataset": "Vägar"}'
```

### render_chart

Ritar ett sparat diagram som en fil.

Ändrar.

Argument:

- `chart` (text): diagrammets id eller namn.
- `format` (text): filformat: `png`, `svg`, `pdf`.
- `group_column` (text, får utelämnas): kolumn som ger ett diagram per värde.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run render_chart --args '{"chart": "Per kommun", "format": "png"}'
```

### render_dashboard

Skriver en sparad dashboard som en HTML-fil.

Ändrar; hette `dashboard_html`.

Argument:

- `dashboard` (text): dashboardens id eller namn.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run render_dashboard --args '{"dashboard": "Månaden"}'
```

## Dokument

### create_document

Sparar en dokumentmall.

Ändrar.

Argument:

- `name` (text): mallens namn.
- `body` (text): mallen: Markdown med taggar.

Svar: `id`, `name`.

Exempel:

```sh
python tools/dataspatium.py run create_document --args '{"name": "Rapport", "body": "# {{datamangd}}\n\n{{tabell}}"}'
```

### generate_document

Fyller en dokumentmall med en datamängds data.

Ändrar; hette `make_document`.

Argument:

- `document` (text): mallens id eller namn.
- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `format` (text): filformat: `docx`, `pdf`, `html`, `md`, `tex`.
- `group_column` (text, får utelämnas): kolumn som ger ett dokument per värde.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run generate_document --args '{"document": "Rapport", "dataset": "Befolkning", "format": "docx"}'
```

## Filer

### export_dataset

Skriver en datamängd som en fil.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `format` (text): filformat: `csv`, `xlsx`, `ods`, `json`, `geojson`, `xml`, `sqlite`.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run export_dataset --args '{"dataset": "Befolkning", "format": "xlsx"}'
```

### list_files

Listar filerna som kommandona har gjort.

Läser.

Inga argument.

Svar: `files`.

Exempel:

```sh
python tools/dataspatium.py run list_files
```

## Flöden

### run_flow

Kör ett sparat flöde.

Ändrar.

Argument:

- `flow` (text): flödets id eller namn.

Svar: `ok`, `steps`, `files`.

Exempel:

```sh
python tools/dataspatium.py run run_flow --args '{"flow": "Månadsrapport"}'
```

### run_plan

Kör steg en gång utan att spara dem som ett flöde.

Ändrar.

Argument:

- `name` (text): vad planen heter.
- `steps` (text): stegen som en JSON-lista.

Svar: `ok`, `steps`, `files`, `stopped`.

Exempel:

```sh
python tools/dataspatium.py run run_plan --args '{"name": "Två läsningar", "steps": [{"type": "command", "params": {"command": "list_datasets", "args": {}}}]}'
```

## Kod

### run_script

Kör ett sparat R- eller Pythonskript.

Ändrar.

Argument:

- `script` (text): skriptets id eller namn, ur list_items scripts.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run run_script --args '{"script": "Rensa"}'
```

### run_r

Kör R-kod i appens R.

Ändrar.

Argument:

- `code` (text): R-kod.

Svar: `output`, `cut`, `datasets`, `plots`.

Exempel:

```sh
python tools/dataspatium.py run run_r --args '{"code": "nrow(dm_read(\"Befolkning\"))"}'
```

### run_python

Kör Pythonkod i appens Python.

Ändrar.

Argument:

- `code` (text): Pythonkod.

Svar: `output`, `cut`, `datasets`, `plots`.

Exempel:

```sh
python tools/dataspatium.py run run_python --args '{"code": "print(len(dm_read(\"Befolkning\")))"}'
```

## OpenCDE-servern

### cde_list_sources

Listar OpenCDE-källorna och om de är inloggade.

Läser; hette `list_cde_sources`.

Inga argument.

Svar: `sources`.

Exempel:

```sh
python tools/dataspatium.py run cde_list_sources
```

### cde_list_projects

Listar en servers projekt.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; hette `cde_projects`.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.

Svar: `projects`.

Exempel:

```sh
python tools/dataspatium.py run cde_list_projects --args '{"source": "Dataregium"}'
```

### cde_list_topics

Listar ett projekts ärenden.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS; hette `cde_topics`.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).

Svar: `columns`, `rows`, `truncated`, `total`.

Exempel:

```sh
python tools/dataspatium.py run cde_list_topics --args '{"source": "Dataregium", "project": "Bygglov"}'
```

### cde_list_files

Listar ett projekts filer.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; hette `cde_files`.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).

Svar: `files`.

Exempel:

```sh
python tools/dataspatium.py run cde_list_files --args '{"source": "Dataregium", "project": "Bygglov"}'
```

### cde_fetch_file

Hämtar en fil från servern till en datamängd.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `file` (text): filens exakta namn eller dokument-id.

Svar: `id`, `name`, `kind`.

Exempel:

```sh
python tools/dataspatium.py run cde_fetch_file --args '{"source": "Dataregium", "project": "Bygglov", "file": "hus.ifc"}'
```

### cde_create_topic

Skapar ett ärende på servern, efter granskningen före delning.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start; skickar text från appen; från nivån BIM och GIS.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `title` (text): rubriken.
- `description` (text, får utelämnas): beskrivningen.
- `status` (text, får utelämnas): status (topic_status).
- `priority` (text, får utelämnas): prioritet.
- `type` (text, får utelämnas): typ (topic_type).

Svar: `guid`, `number`, `title`, `changed_in_review`.

Exempel:

```sh
python tools/dataspatium.py run cde_create_topic --args '{"source": "Dataregium", "project": "Bygglov", "title": "Fukt i källaren", "description": "Mätt 80 %", "status": "Open"}'
```

### cde_add_comment

Kommenterar ett ärende på servern, efter granskningen före delning.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start; skickar text från appen; från nivån BIM och GIS; hette `cde_comment`.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `topic` (text): ärendets guid eller exakta rubrik.
- `comment` (text): kommentaren.

Svar: `guid`, `topic`, `changed_in_review`.

Exempel:

```sh
python tools/dataspatium.py run cde_add_comment --args '{"source": "Dataregium", "project": "Bygglov", "topic": "Fukt i källaren", "comment": "Åtgärdat"}'
```
