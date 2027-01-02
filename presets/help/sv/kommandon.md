# Kommandon

Kommandona är appens funktioner utan gränssnitt: i flöden, från kommandoraden och för en AI (genom MCP), och i appens Python och R. Samma sak heter samma överallt. Sidan skrivs ur appens register. På kommandoraden ger `python tools/dataspatium.py run <kommando> --help` samma sak, också när appen är stängd.

- Ett kommando som ändrar något godkänns i appen innan det körs, utom i ett flöde som du själv startar.
- Text som skickas till en server går först genom granskningen före delning. Utan någon vid skärmen skickas inget.
- Argument som får vara null kan utelämnas. Argument som är JSON kan skrivas som text eller som objekt och listor.
- En åtgärd eller operation är också ett kommando med sin adress: `table.rename_column` eller `model.create_wall`, med `dataset` och operationens argument. Modellens operationer står i [Modelloperationer](modelloperationer.md); planernas, kartlagrens och ritningarnas listar `list_operations`.
- En AI får ett körningsnummer när ett kommando tar längre än ungefär 50 sekunder. `read_run` hämtar svaret och `stop_run` avbryter. De finns bara för den AI-anslutning som startade kommandot. En ändring görs hel eller inte alls. Hade en plan eller ett flöde hunnit med några steg ligger de kvar, och svaret säger vilka.
- En bild i ett svar står i `image` med `mime_type`, `base64`, `width` och `height`. En AI får den som en bild. Högst 1 000 000 tecken base64 ryms.
- Ett kommando utifrån svarar när det som ändrats är sparat i webbläsaren. Tar det mer än fem sekunder, som i en stor modell, står `saving` i svaret, och i varje senare svar tills det är sparat: låt fliken vara öppen så länge. Gick det inte att spara säger `save_error` varför. Misslyckas det efter ett svar med `saving`, står `save_error` i nästa svar, också i det från en läsning som `list_datasets`, i en ny session och till ett annat program, tills det är sparat: fråga alltså en gång till efter `saving`.
- Ett gammalt namn fungerar, men visas inte i listorna. Svaret säger det nya i `renamed_to`.
- I appens Python och R kör `dm_run` ett kommando, `dm_commands` listar dem och `dm_help` visar argumenten. I Python skrivs `await` framför. Det gäller kod som du själv kör: konsolen, en anteckningsbok eller ett sparat skript, aldrig ett steg i ett recept eller ett diagrams kod. Efter ett nej frågar körningen inte igen.
- I R körs ett uttryck om från början när det bett om ett kommando, med svaret på plats. Variabler, filer och slumptal återställs först. Skriv därför helst `svar <- dm_run(…)` på en egen rad, i synnerhet i en lång slinga. En lista med ett enda värde skrivs `list(…)`.

## Datamängder

### list_datasets

Listar arbetsytans datamängder.

Läser.

Inga argument.

Svar: `datasets`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_datasets
```

```python
await dm_run("list_datasets")
```

```r
dm_run("list_datasets")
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

```python
await dm_run("describe_dataset", dataset="Befolkning")
```

```r
dm_run("describe_dataset", dataset = "Befolkning")
```

### read_rows

Läser rader, med filter och ordning.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `columns` (lista, får utelämnas): kolumnernas namn, eller null för alla.
- `filters` (lista, får utelämnas): villkor som alla ska gälla, eller null.
- `filters[].column` (text): kolumnens namn.
- `filters[].op` (text): jämförelse; != hittar också raderna där kolumnen är tom: `=`, `!=`, `<`, `<=`, `>`, `>=`, `contains`, `starts_with`, `is_null`, `not_null`.
- `filters[].value` (text, tal, ja eller nej, får utelämnas): värdet att jämföra med; null för is_null och not_null.
- `order_by` (text, får utelämnas): kolumn att ordna efter.
- `descending` (ja eller nej, får utelämnas): ordna från det största.
- `limit` (heltal, får utelämnas): antal rader, 1–200.
- `offset` (heltal, får utelämnas): rader att hoppa över.

Svar: `columns`, `rows`, `truncated`, `total`, `empty`.

Exempel:

```sh
python tools/dataspatium.py run read_rows --args '{"dataset": "Befolkning", "columns": ["kommun", "antal"], "filters": [{"column": "antal", "op": ">", "value": 1000}], "limit": 10}'
```

```python
await dm_run("read_rows", dataset="Befolkning", columns=["kommun", "antal"], filters=[{"column": "antal", "op": ">", "value": 1000}], limit=10)
```

```r
dm_run("read_rows", dataset = "Befolkning", columns = c("kommun", "antal"), filters = list(list(column = "antal", op = ">", value = 1000)), limit = 10)
```

### search_rows

Söker efter ord i datamängdernas innehåll.

Läser.

Argument:

- `text` (text): orden att söka efter.
- `datasets` (lista, får utelämnas): datamängders id eller exakta namn, från list_datasets, eller null för alla.
- `limit` (heltal, får utelämnas): rader ur varje datamängd (5).

Svar: `results`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run search_rows --args '{"text": "Stockholm", "datasets": ["Befolkning"], "limit": 5}'
```

```python
await dm_run("search_rows", text="Stockholm", datasets=["Befolkning"], limit=5)
```

```r
dm_run("search_rows", text = "Stockholm", datasets = list("Befolkning"), limit = 5)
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

```python
await dm_run("summarize_column", dataset="Befolkning", column="antal")
```

```r
dm_run("summarize_column", dataset = "Befolkning", column = "antal")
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

```python
await dm_run("run_sql", dataset="Befolkning", sql="select kommun, sum(antal) as summa from data group by kommun")
```

```r
dm_run("run_sql", dataset = "Befolkning", sql = "select kommun, sum(antal) as summa from data group by kommun")
```

### create_grouped_table

Räknar ihop en tabell per grupp till en ny datamängd.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `group_by` (lista, får utelämnas): kolumnerna att gruppera efter, eller null för hela tabellen.
- `measures` (lista): vad som räknas ut för varje grupp.
- `measures[].function` (text): `sum`, `avg`, `min`, `max`, `count`, `count_distinct`, `median`.
- `measures[].column` (text, får utelämnas): kolumnen att räkna på; null bara för count, som då räknar raderna.
- `measures[].name` (text, får utelämnas): den nya kolumnens namn, eller null för funktionen och kolumnen.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.

Svar: `id`, `name`, `rows`, `columns`.

Exempel:

```sh
python tools/dataspatium.py run create_grouped_table --args '{"dataset": "Befolkning", "group_by": ["län"], "measures": [{"function": "sum", "column": "antal", "name": "invånare"}], "name": null}'
```

```python
await dm_run("create_grouped_table", dataset="Befolkning", group_by=["län"], measures=[{"function": "sum", "column": "antal", "name": "invånare"}], name=None)
```

```r
dm_run("create_grouped_table", dataset = "Befolkning", group_by = list("län"), measures = list(list(`function` = "sum", column = "antal", name = "invånare")), name = NULL)
```

### create_joined_table

Kopplar ihop två datamängder på gemensamma nycklar till en ny.

Ändrar.

Argument:

- `left` (text): datamängdens id eller exakta namn, ur list_datasets.
- `right` (text): datamängdens id eller exakta namn, ur list_datasets.
- `keys` (lista): kolumnparen som ska vara lika, alla.
- `keys[].left` (text)
- `keys[].right` (text)
- `type` (text, får utelämnas): left behåller alla rader i left, inner bara de som har en träff (left): `left`, `inner`.
- `columns` (lista, får utelämnas): kolumnerna att ta från right, eller null för alla utom nycklarna.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.

Svar: `id`, `name`, `rows`, `columns`, `unmatched`.

Exempel:

```sh
python tools/dataspatium.py run create_joined_table --args '{"left": "Befolkning", "right": "Kommuner", "keys": [{"left": "kommun", "right": "namn"}], "type": "left", "columns": null, "name": null}'
```

```python
await dm_run("create_joined_table", left="Befolkning", right="Kommuner", keys=[{"left": "kommun", "right": "namn"}], type="left", columns=None, name=None)
```

```r
dm_run("create_joined_table", left = "Befolkning", right = "Kommuner", keys = list(list(left = "kommun", right = "namn")), type = "left", columns = NULL, name = NULL)
```

### create_combined_table

Lägger ihop raderna i flera datamängder till en ny.

Ändrar.

Argument:

- `datasets` (lista): datamängdernas id eller exakta namn, i radernas ordning.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.
- `source_column` (text, får utelämnas): namnet på en ny första kolumn med namnet på datamängden som raden kom från, eller null för ingen.

Svar: `id`, `name`, `rows`, `columns`.

Exempel:

```sh
python tools/dataspatium.py run create_combined_table --args '{"datasets": ["Mätning 2025", "Mätning 2026"], "name": "Mätningar", "source_column": "mätning"}'
```

```python
await dm_run("create_combined_table", datasets=["Mätning 2025", "Mätning 2026"], name="Mätningar", source_column="mätning")
```

```r
dm_run("create_combined_table", datasets = c("Mätning 2025", "Mätning 2026"), name = "Mätningar", source_column = "mätning")
```

### find_similar_values

Hittar olika stavningar av samma värde i en kolumn.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `column` (text): kolumnens namn.
- `limit` (heltal, får utelämnas): högst så många grupper (50).

Svar: `column`, `groups`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run find_similar_values --args '{"dataset": "Befolkning", "column": "kommun", "limit": null}'
```

```python
await dm_run("find_similar_values", dataset="Befolkning", column="kommun", limit=None)
```

```r
dm_run("find_similar_values", dataset = "Befolkning", column = "kommun", limit = NULL)
```

### list_table_rules

Listar en tabells egna regler, och de som appen föreslår.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `suggested` (ja eller nej, får utelämnas): även reglerna som appen föreslår, null för nej.

Svar: `dataset`, `rules`, `suggested`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_table_rules --args '{"dataset": "Befolkning", "suggested": true}'
```

```python
await dm_run("list_table_rules", dataset="Befolkning", suggested=True)
```

```r
dm_run("list_table_rules", dataset = "Befolkning", suggested = TRUE)
```

### add_table_rule

Lägger till en regel på en tabell.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `rule` (objekt): regeln: dess typ och fälten som typen tar, de andra null eller utelämnade.
- `rule.type` (text): vad regeln kräver av raderna: `notnull`, `unique`, `range`, `inset`, `not_in`, `regex`, `format`, `length`, `whitespace`, `parsable`, `identifier`, `compare`, `reference`, `completeness`, `outliers`, `sql`.
- `rule.column` (text, får utelämnas): kolumnen; inte för unique och sql.
- `rule.columns` (lista, får utelämnas): unique: kolumnerna som tillsammans aldrig är lika två gånger.
- `rule.min` (tal, text, får utelämnas): range och length: det lägsta tillåtna.
- `rule.max` (tal, text, får utelämnas): range och length: det högsta tillåtna.
- `rule.values` (lista, får utelämnas): inset: de tillåtna värdena; not_in: de förbjudna.
- `rule.pattern` (text, får utelämnas): regex: ett reguljärt uttryck i JavaScript som värdet innehåller.
- `rule.format` (text, får utelämnas): format: ett färdigt mönster: `email`, `url`, `iso_date`, `se_postnr`, `se_kommunkod`, `se_lanskod`, `postnr4`, `fi_postnr`, `is_postnr`.
- `rule.target` (text, får utelämnas): parsable: vad texten går att läsa som: `number`, `integer`, `date`, `datetime`, `boolean`.
- `rule.kind` (text, får utelämnas): identifier: slaget av identitetsnummer, vars kontrollsiffra prövas: `se_pnr`, `se_orgnr`, `no_fnr`, `dk_cpr`, `fi_hetu`, `is_kt`, `de_idnr`, `de_stnr`, `de_svnr`.
- `rule.operator` (text, får utelämnas): compare: hur column förhåller sig till column2: `lt`, `le`, `eq`, `ne`, `ge`, `gt`.
- `rule.column2` (text, får utelämnas): compare: den andra kolumnen.
- `rule.dataset` (text, får utelämnas): reference: datamängden som har värdena, med id eller exakt namn.
- `rule.ref_column` (text, får utelämnas): reference: dess kolumn med värdena.
- `rule.min_share` (tal, får utelämnas): completeness: hur många procent av raderna som minst har ett värde.
- `rule.method` (text, får utelämnas): outliers: standardavvikelser från medelvärdet (sd, det vanliga) eller kvartilavstånd (iqr): `sd`, `iqr`.
- `rule.factor` (tal, får utelämnas): outliers: hur många av dem, null för 3 (sd) eller 1,5 (iqr).
- `rule.expression` (text, får utelämnas): sql: ett villkor i SQLite som ska vara sant för raden; det läser bara.

Svar: `dataset`, `id`, `text`.

Exempel:

```sh
python tools/dataspatium.py run add_table_rule --args '{"dataset": "Befolkning", "rule": {"type": "range", "column": "antal", "min": 0}}'
```

```python
await dm_run("add_table_rule", dataset="Befolkning", rule={"type": "range", "column": "antal", "min": 0})
```

```r
dm_run("add_table_rule", dataset = "Befolkning", rule = list(type = "range", column = "antal", min = 0))
```

### delete_table_rule

Tar bort en regel från en tabell.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `rule` (text): regelns id, från list_table_rules.

Svar: `dataset`, `deleted`, `left`.

Exempel:

```sh
python tools/dataspatium.py run delete_table_rule --args '{"dataset": "Befolkning", "rule": "rule_1"}'
```

```python
await dm_run("delete_table_rule", dataset="Befolkning", rule="rule_1")
```

```r
dm_run("delete_table_rule", dataset = "Befolkning", rule = "rule_1")
```

### create_failing_rows_table

Gör en ny datamängd av raderna som bryter mot en regel.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `rule` (text): regelns id, från list_table_rules.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.

Svar: `id`, `name`, `rows`, `columns`.

Exempel:

```sh
python tools/dataspatium.py run create_failing_rows_table --args '{"dataset": "Befolkning", "rule": "rule_1", "name": null}'
```

```python
await dm_run("create_failing_rows_table", dataset="Befolkning", rule="rule_1", name=None)
```

```r
dm_run("create_failing_rows_table", dataset = "Befolkning", rule = "rule_1", name = NULL)
```

### list_deliveries

Listar leveranserna i en leveransplan och vad som är mottaget, godkänt eller saknas.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `dataset`, `deliveries`.

Exempel:

```sh
python tools/dataspatium.py run list_deliveries --args '{"dataset": "Leveransplan"}'
```

```python
await dm_run("list_deliveries", dataset="Leveransplan")
```

```r
dm_run("list_deliveries", dataset = "Leveransplan")
```

### change_delivery

Prickar av en leverans som mottagen eller saknad.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `number` (heltal): leveransens nummer, från list_deliveries.
- `state` (text): vad leveransen är: received är mottagen, missing saknas, open tar bort markeringen: `received`, `missing`, `open`.
- `day` (text, får utelämnas): dagen som ÅÅÅÅ-MM-DD; null för i dag.

Svar: `dataset`, `number`, `delivery`, `due`, `state`, `received`, `approved`, `missing`.

Exempel:

```sh
python tools/dataspatium.py run change_delivery --args '{"dataset": "Leveransplan", "number": 1, "state": "received", "day": "2027-03-01"}'
```

```python
await dm_run("change_delivery", dataset="Leveransplan", number=1, state="received", day="2027-03-01")
```

```r
dm_run("change_delivery", dataset = "Leveransplan", number = 1, state = "received", day = "2027-03-01")
```

### list_items

Listar det sparade: flöden, diagram, dashboards, mallar, skript eller listor.

Läser.

Argument:

- `type` (text): vad som ska listas: `flows`, `charts`, `dashboards`, `documents`, `scripts`, `lists`.

Svar: `items`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_items --args '{"type": "flows"}'
```

```python
await dm_run("list_items", type="flows")
```

```r
dm_run("list_items", type = "flows")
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

```python
await dm_run("run_list", list="Stora kommuner", name=None)
```

```r
dm_run("run_list", list = "Stora kommuner", name = NULL)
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

```python
await dm_run("refresh_dataset", dataset="Befolkning")
```

```r
dm_run("refresh_dataset", dataset = "Befolkning")
```

### list_versions

Listar en datamängds sparade versioner.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `dataset`, `versions`.

Exempel:

```sh
python tools/dataspatium.py run list_versions --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_versions", dataset="Huset")
```

```r
dm_run("list_versions", dataset = "Huset")
```

### create_version

Sparar datamängden som den är nu som en version.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `label` (text, får utelämnas): vad versionen ska heta; null för Version och dess nummer.

Svar: `dataset`, `version`.

Exempel:

```sh
python tools/dataspatium.py run create_version --args '{"dataset": "Huset", "label": "Före ombyggnaden"}'
```

```python
await dm_run("create_version", dataset="Huset", label="Före ombyggnaden")
```

```r
dm_run("create_version", dataset = "Huset", label = "Före ombyggnaden")
```

### restore_version

Återställer en datamängd till en sparad version.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `version` (heltal): versionens nummer, från list_versions.

Svar: `dataset`, `version`, `kept`, `waiting_steps`.

Exempel:

```sh
python tools/dataspatium.py run restore_version --args '{"dataset": "Huset", "version": 2}'
```

```python
await dm_run("restore_version", dataset="Huset", version=2)
```

```r
dm_run("restore_version", dataset = "Huset", version = 2)
```

### list_issues

Listar ärendena i appen, med kommentarer och utpekade element.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text, får utelämnas): datamängden med ärenden: id eller exakt namn; null för alla.
- `issue` (text, får utelämnas): bara det här: dess guid eller exakta titel; null för alla.
- `status` (text, får utelämnas): bara de med den här statusen; null för alla.
- `elements` (lista, får utelämnas): bara de som pekar på något av de här GlobalId:na; null för alla.

Svar: `datasets`, `issues`, `total`, `truncated`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_issues --args '{"status": "Open"}'
```

```python
await dm_run("list_issues", status="Open")
```

```r
dm_run("list_issues", status = "Open")
```

### create_issue

Skapar ett ärende i appen, med element i en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text, får utelämnas): datamängden med ärenden som det läggs i: id eller exakt namn, från list_issues; null för en ny.
- `name` (text, får utelämnas): vad en ny datamängd ska heta; null för Ärenden och modellens namn.
- `title` (text): rubriken.
- `description` (text, får utelämnas): vad det gäller; null för inget.
- `type` (text, får utelämnas): ärendets slag, till exempel Issue, Request eller Clash; null för Issue.
- `status` (text, får utelämnas): statusen, null för Open; en som säger godkänt är personens egen att sätta och nekas.
- `priority` (text, får utelämnas): prioriteten; null för ingen.
- `assigned_to` (text, får utelämnas): vem som ska ta hand om det, som projektet skriver det; null för ingen.
- `due_date` (text, får utelämnas): dagen det ska vara klart, som 2026-12-31; null för ingen.
- `labels` (text, får utelämnas): etiketter med komman emellan; null för inga.
- `comment` (text, får utelämnas): en första kommentar; null för ingen.
- `model` (text, får utelämnas): modellen som elementen finns i: datamängdens id eller exakta namn; null utan element.
- `elements` (lista, får utelämnas): GlobalId för modellens element som det pekar ut; de får en kamera mot sig. null för inga.
- `author` (text, får utelämnas): vem som skriver det, som personen anger; null för Dataspatium.

Svar: `dataset`, `issue`.

Exempel:

```sh
python tools/dataspatium.py run create_issue --args '{"title": "Dörren saknar brandklass", "model": "Huset", "elements": ["1hqIFTRjfV6AWq_bMtnZwI"], "priority": "High"}'
```

```python
await dm_run("create_issue", title="Dörren saknar brandklass", model="Huset", elements=["1hqIFTRjfV6AWq_bMtnZwI"], priority="High")
```

```r
dm_run("create_issue", title = "Dörren saknar brandklass", model = "Huset", elements = list("1hqIFTRjfV6AWq_bMtnZwI"), priority = "High")
```

### change_issue

Ändrar eller kommenterar ett ärende i appen.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängden med ärenden: id eller exakt namn, från list_issues.
- `issue` (text): ärendet: dess guid eller exakta titel.
- `title` (text, får utelämnas): titeln; null låter den vara.
- `description` (text, får utelämnas): vad det gäller; null låter det vara, tomt tar bort det.
- `type` (text, får utelämnas): ärendets slag, till exempel Issue, Request eller Clash; null låter det vara, tomt tar bort det.
- `status` (text, får utelämnas): statusen; en som säger godkänt är personens egen att sätta och nekas; null låter den vara.
- `priority` (text, får utelämnas): prioriteten; null låter den vara, tomt tar bort den.
- `assigned_to` (text, får utelämnas): vem som ska ta hand om det, som projektet skriver det; null låter det vara, tomt tar bort det.
- `due_date` (text, får utelämnas): dagen det ska vara klart, som 2026-12-31; null låter den vara, tomt tar bort den.
- `labels` (text, får utelämnas): etiketter med komman emellan; null låter dem vara, tomt tar bort dem.
- `comment` (text, får utelämnas): en kommentar att lägga till; null för ingen.
- `model` (text, får utelämnas): modellen som elementen finns i: datamängdens id eller exakta namn; null utan element.
- `elements` (lista, får utelämnas): GlobalId för fler element som det pekar ut; null för inga.
- `author` (text, får utelämnas): vem som skriver det, som personen anger; null för Dataspatium.

Svar: `dataset`, `changed`, `issue`.

Exempel:

```sh
python tools/dataspatium.py run change_issue --args '{"dataset": "Ärenden Huset", "issue": "Dörren saknar brandklass", "status": "Closed", "comment": "Åtgärdat"}'
```

```python
await dm_run("change_issue", dataset="Ärenden Huset", issue="Dörren saknar brandklass", status="Closed", comment="Åtgärdat")
```

```r
dm_run("change_issue", dataset = "Ärenden Huset", issue = "Dörren saknar brandklass", status = "Closed", comment = "Åtgärdat")
```

### compare_saved_version

Jämför en datamängd med en sparad version av den.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `version` (heltal, får utelämnas): den sparade versionens nummer, eller null för den senaste; svaret listar alla.
- `limit` (heltal, får utelämnas): hur många rader varje lista har som mest (200).

Svar: `dataset`, `kind`, `version`, `versions`, `rows`, `columns`, `parts`, `elements`, `new_guids`, `groups`, `templates`, `schedules`, `costs`, `shapes_unsure`, `not_compared`.

Exempel:

```sh
python tools/dataspatium.py run compare_saved_version --args '{"dataset": "Huset", "version": null, "limit": null}'
```

```python
await dm_run("compare_saved_version", dataset="Huset", version=None, limit=None)
```

```r
dm_run("compare_saved_version", dataset = "Huset", version = NULL, limit = NULL)
```

### list_sources

Listar källorna som går att hämta från.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `kind` (text, får utelämnas): bara detta slag, eller null för alla: `api`, `database`, `example`, `boundaries`, `sample_model`.
- `text` (text, får utelämnas): ord som ska finnas i namnet eller beskrivningen.
- `source` (text, får utelämnas): en källas id eller exakta namn, för att få dess hämtningar.

Svar: `sources`, `more`, `endpoints`, `endpoints_more`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_sources --args '{"kind": null, "text": "befolkning", "source": null}'
```

```python
await dm_run("list_sources", kind=None, text="befolkning", source=None)
```

```r
dm_run("list_sources", kind = NULL, text = "befolkning", source = NULL)
```

### fetch_source

Hämtar ur en källa till en ny datamängd.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `source` (text): källans id eller exakta namn, ur list_sources.
- `endpoint` (text, får utelämnas): hämtningens id eller exakta namn, eller databasens tabell; null när det bara finns en.
- `values` (text, får utelämnas): hämtningens fält som ett JSON-objekt, till exempel {"q": "detaljplan"}.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för källans eget.
- `max_pages` (heltal, får utelämnas): hur många sidor som hämtas som mest, eller null för källans egen gräns.

Svar: `id`, `name`, `kind`, `rows`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run fetch_source --args '{"source": "geodataportalen", "endpoint": "search", "values": {"q": "detaljplan"}, "name": null, "max_pages": null}'
```

```python
await dm_run("fetch_source", source="geodataportalen", endpoint="search", values={"q": "detaljplan"}, name=None, max_pages=None)
```

```r
dm_run("fetch_source", source = "geodataportalen", endpoint = "search", values = list(q = "detaljplan"), name = NULL, max_pages = NULL)
```

### list_linked_files

Listar filerna som ett sökresultat pekar på.

Läser.

Argument:

- `dataset` (text): datamängden med sökresultatet: id eller exakt namn.

Svar: `dataset`, `source`, `at_a_time`, `more`, `files`.

Exempel:

```sh
python tools/dataspatium.py run list_linked_files --args '{"dataset": "Ortofoton över Umeå"}'
```

```python
await dm_run("list_linked_files", dataset="Ortofoton över Umeå")
```

```r
dm_run("list_linked_files", dataset = "Ortofoton över Umeå")
```

### fetch_linked_files

Hämtar filer som ett sökresultat pekar på till nya datamängder.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): datamängden med sökresultatet: id eller exakt namn.
- `files` (lista): filernas adresser, eller deras namn när inga två heter lika.

Svar: `datasets`, `errors`.

Exempel:

```sh
python tools/dataspatium.py run fetch_linked_files --args '{"dataset": "Ortofoton över Umeå", "files": ["658_67.tif"]}'
```

```python
await dm_run("fetch_linked_files", dataset="Ortofoton över Umeå", files=["658_67.tif"])
```

```r
dm_run("fetch_linked_files", dataset = "Ortofoton över Umeå", files = list("658_67.tif"))
```

### create_dataset

Skapar en ny datamängd: en tom modell, plan, karta eller tabell, eller resultatet av en SQL-fråga eller en analys.

Ändrar.

Argument:

- `kind` (text): vad som ska skapas: `model`, `plan`, `detailed_plan`, `german_plan`, `layer`, `table`, `sql`, `analysis`.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för slagets eget.
- `values` (text, får utelämnas): slagets fält som ett JSON-objekt, eller null för standardvärdena.

Svar: `id`, `name`, `kind`, `rows`.

Exempel:

```sh
python tools/dataspatium.py run create_dataset --args '{"kind": "table", "name": "Inventering", "values": {"columns": [{"name": "rum", "type": "text"}, {"name": "antal", "type": "integer"}]}}'
```

```python
await dm_run("create_dataset", kind="table", name="Inventering", values={"columns": [{"name": "rum", "type": "text"}, {"name": "antal", "type": "integer"}]})
```

```r
dm_run("create_dataset", kind = "table", name = "Inventering", values = list(columns = list(list(name = "rum", type = "text"), list(name = "antal", type = "integer"))))
```

### update_dataset

Ändrar en datamängds namn, mapp, taggar eller beskrivning.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `name` (text, får utelämnas): det nya namnet, eller null för att behålla det.
- `folder` (text, får utelämnas): mappen, med / mellan mappar, eller null för att behålla den.
- `tags` (lista, får utelämnas): alla taggar, eller null för att behålla dem.
- `description` (text, får utelämnas): den nya beskrivningen, eller null för att behålla den.

Svar: `id`, `name`, `folder`, `tags`, `description`.

Exempel:

```sh
python tools/dataspatium.py run update_dataset --args '{"dataset": "Huset", "name": null, "folder": "Bygglov/2026", "tags": ["ritningar"], "description": null}'
```

```python
await dm_run("update_dataset", dataset="Huset", name=None, folder="Bygglov/2026", tags=["ritningar"], description=None)
```

```r
dm_run("update_dataset", dataset = "Huset", name = NULL, folder = "Bygglov/2026", tags = list("ritningar"), description = NULL)
```

### copy_dataset

Kopierar en datamängd.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `name` (text, får utelämnas): kopians namn, eller null för ett namn efter originalets.

Svar: `id`, `name`, `kind`, `rows`.

Exempel:

```sh
python tools/dataspatium.py run copy_dataset --args '{"dataset": "Huset", "name": "Huset, förslag 2"}'
```

```python
await dm_run("copy_dataset", dataset="Huset", name="Huset, förslag 2")
```

```r
dm_run("copy_dataset", dataset = "Huset", name = "Huset, förslag 2")
```

### delete_dataset

Lägger en datamängd i papperskorgen.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `id`, `name`, `in_trash`.

Exempel:

```sh
python tools/dataspatium.py run delete_dataset --args '{"dataset": "Gammal kopia"}'
```

```python
await dm_run("delete_dataset", dataset="Gammal kopia")
```

```r
dm_run("delete_dataset", dataset = "Gammal kopia")
```

## Åtgärder och operationer

### list_operations

Listar åtgärderna på tabeller, geometri och grafer, eller operationerna på modeller, planer, kartlager och ritningar.

Läser; hette `model_operations`.

Argument:

- `group` (text, får utelämnas): table (också null): allt som apply_operation kör; check: kontrollerna som run_check kör; analysis: analyserna som run_analysis kör; model: modelleringens operationer i ifc-model-ops och modellens läsverktyg; plan, layer, drawing: planernas, kartlagrens och DXF-ritningarnas; eller en del av table (column, values, rows, structure, calc, timeseries, regex, geo, graph, model_file, plan, code).
- `text` (text, får utelämnas): sökord som alla ska finnas, på svenska, engelska eller tyska; de operationer som har dem i namnet kommer först; med group null söks alla grupper.

Svar: `operations`, `groups`, `form`, `version`, `partly`, `example`.

Exempel:

```sh
python tools/dataspatium.py run list_operations --args '{"group": "model", "text": "wall"}'
```

```python
await dm_run("list_operations", group="model", text="wall")
```

```r
dm_run("list_operations", group = "model", text = "wall")
```

### describe_operation

Beskriver en åtgärd eller operation med dess argument.

Läser.

Argument:

- `operation` (text): en adress, som table.rename_column, model.create_wall, layer.add_feature, check.health eller analysis.trend; utan grupp söks table först.

Svar: `address`, `id`, `group`, `for`, `title`, `help`, `parameters`, `writes`, `parts`.

Exempel:

```sh
python tools/dataspatium.py run describe_operation --args '{"operation": "check.rooms"}'
```

```python
await dm_run("describe_operation", operation="check.rooms")
```

```r
dm_run("describe_operation", operation = "check.rooms")
```

### apply_operation

Gör en åtgärd på en datamängd, som ett steg i receptet som går att ångra.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `operation` (text): åtgärdens id ur list_operations.
- `params` (text): parametrarna som ett JSON-objekt, till exempel {"column": "a", "name": "b"}.

Svar: `done`, `rows`, `columns`, `changed`, `note`.

Exempel:

```sh
python tools/dataspatium.py run apply_operation --args '{"dataset": "Befolkning", "operation": "rename_column", "params": {"column": "antal", "name": "invånare"}}'
```

```python
await dm_run("apply_operation", dataset="Befolkning", operation="rename_column", params={"column": "antal", "name": "invånare"})
```

```r
dm_run("apply_operation", dataset = "Befolkning", operation = "rename_column", params = list(column = "antal", name = "invånare"))
```

### undo

Ångrar det senaste steget i en datamängd, även ritblad, underlag, en tabells och en tidplans regler och gestaltningsalternativ som ett kommando har ändrat.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `undone`.

Exempel:

```sh
python tools/dataspatium.py run undo --args '{"dataset": "Befolkning"}'
```

```python
await dm_run("undo", dataset="Befolkning")
```

```r
dm_run("undo", dataset = "Befolkning")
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

```python
await dm_run("replay_recipe", from_="Befolkning 2024", to="Befolkning 2025")
```

```r
dm_run("replay_recipe", from = "Befolkning 2024", to = "Befolkning 2025")
```

## Kontroller och analyser

### check_table_rules

Prövar en tabell mot dess egna regler.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `rules` (lista, får utelämnas): bara de här reglerna, med id, null för alla.
- `limit` (heltal, får utelämnas): högst så många exempel på varje regel, null för 5.

Svar: `dataset`, `rows`, `passed`, `failed`, `results`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run check_table_rules --args '{"dataset": "Befolkning", "rules": null, "limit": 3}'
```

```python
await dm_run("check_table_rules", dataset="Befolkning", rules=None, limit=3)
```

```r
dm_run("check_table_rules", dataset = "Befolkning", rules = NULL, limit = 3)
```

### list_checks

Listar kontrollerna i Kontrollera, för en datamängd eller alla.

Läser.

Argument:

- `dataset` (text, får utelämnas): datamängdens id eller exakta namn: bara det som gäller dess slag; null för alla.

Svar: `checks`.

Exempel:

```sh
python tools/dataspatium.py run list_checks --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_checks", dataset="Huset")
```

```r
dm_run("list_checks", dataset = "Huset")
```

### run_check

Kör en kontroll på en datamängd och ger fynden, och det som inte är prövat.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `check` (text): en kontroll ur list_checks, som check.health.
- `arguments` (text, får utelämnas): kontrollens argument som JSON (describe_operation), eller null för dess egna förval.
- `limit` (heltal, får utelämnas): hur många rader svaret har, högst 200 (förval 50).
- `offset` (heltal, får utelämnas): hur många rader som hoppas över; ger nästa rader när truncated är true.

Svar: `status`, `address`, `dataset`, `summary`, `columns`, `rows`, `total`, `truncated`, `untried`, `notes`, `checks`, `details`.

Exempel:

```sh
python tools/dataspatium.py run run_check --args '{"dataset": "Huset", "check": "check.rooms", "arguments": {"least": 7}}'
```

```python
await dm_run("run_check", dataset="Huset", check="check.rooms", arguments={"least": 7})
```

```r
dm_run("run_check", dataset = "Huset", check = "check.rooms", arguments = list(least = 7))
```

### compare_inspections

Jämför två besiktningar byggdel för byggdel.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): en tabell med fynd från en besiktning: datamängdens id eller exakta namn.
- `other` (text): den andra besiktningen av samma byggnad, i valfri ordning.
- `change` (text, får utelämnas): bara de byggdelar som detta har hänt med, eller null för alla: `worse`, `new`, `same`, `better`, `unsure`, `gone`, `removed`, `apart`.
- `limit` (heltal, får utelämnas): det största antalet byggdelar i listan, eller null för 200.

Svar: `earlier`, `later`, `counts`, `more`, `elements`.

Exempel:

```sh
python tools/dataspatium.py run compare_inspections --args '{"dataset": "Inspektion 2026", "other": "Inspektion 2024", "change": "worse", "limit": null}'
```

```python
await dm_run("compare_inspections", dataset="Inspektion 2026", other="Inspektion 2024", change="worse", limit=None)
```

```r
dm_run("compare_inspections", dataset = "Inspektion 2026", other = "Inspektion 2024", change = "worse", limit = NULL)
```

### create_inspection_comparison

Sparar en jämförelse av två besiktningar som tabell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): en tabell med fynd från en besiktning: datamängdens id eller exakta namn.
- `other` (text): den andra besiktningen av samma byggnad, i valfri ordning.

Svar: `id`, `name`, `kind`, `rows`, `counts`.

Exempel:

```sh
python tools/dataspatium.py run create_inspection_comparison --args '{"dataset": "Inspektion 2026", "other": "Inspektion 2024"}'
```

```python
await dm_run("create_inspection_comparison", dataset="Inspektion 2026", other="Inspektion 2024")
```

```r
dm_run("create_inspection_comparison", dataset = "Inspektion 2026", other = "Inspektion 2024")
```

### list_analyses

Listar analyserna i Analysera, för en datamängd eller alla.

Läser.

Argument:

- `dataset` (text, får utelämnas): datamängdens id eller exakta namn: bara det som gäller dess slag; null för alla.

Svar: `analyses`.

Exempel:

```sh
python tools/dataspatium.py run list_analyses --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_analyses", dataset="Huset")
```

```r
dm_run("list_analyses", dataset = "Huset")
```

### run_analysis

Kör en analys på en datamängd och ger tabellen, och det som inte gick att räkna.

Läser.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `analysis` (text): en analys ur list_analyses, som analysis.trend.
- `arguments` (text, får utelämnas): analysens argument som JSON (describe_operation), eller null för dess egna förval.
- `limit` (heltal, får utelämnas): hur många rader svaret har, högst 200 (förval 50).
- `offset` (heltal, får utelämnas): hur många rader som hoppas över; ger nästa rader när truncated är true.

Svar: `status`, `address`, `dataset`, `summary`, `columns`, `rows`, `total`, `truncated`, `untried`, `notes`, `facts`.

Exempel:

```sh
python tools/dataspatium.py run run_analysis --args '{"dataset": "Befolkning", "analysis": "analysis.trend", "arguments": {"period": "år", "value": "antal"}}'
```

```python
await dm_run("run_analysis", dataset="Befolkning", analysis="analysis.trend", arguments={"period": "år", "value": "antal"})
```

```r
dm_run("run_analysis", dataset = "Befolkning", analysis = "analysis.trend", arguments = list(period = "år", value = "antal"))
```

## Byggnadsmodeller

### query_model

Läser en byggnadsmodell med ett av läsverktygen.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `tool` (text): ett läsverktyg, som get_model_overview eller query_elements.
- `arguments` (text, får utelämnas): dess argument som ett JSON-objekt, eller null. query_elements: ifc_class, storey, name_contains, type_name, property_set, property_name, property_value, missing_property, limit; get_element: id eller guid; get_topology: storey; get_parameters: ids; search_ifc_class: query, limit; get_class_suspects: check, limit; de andra tar inga.

Exempel:

```sh
python tools/dataspatium.py run query_model --args '{"dataset": "Huset", "tool": "list_storeys", "arguments": {}}'
```

```python
await dm_run("query_model", dataset="Huset", tool="list_storeys", arguments={})
```

```r
dm_run("query_model", dataset = "Huset", tool = "list_storeys", arguments = list())
```

### check_ids

Prövar en modell mot en IDS.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `ids` (text): IDS:en: i appen datamängdens id eller namn, på servern ett dokuments id.
- `limit` (heltal, får utelämnas): högst så många rader i svaret, specifikationerna inräknade; null för 200.

Svar: `title`, `status`, `specifications`, `failed`, `not_applicable`, `results`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run check_ids --args '{"dataset": "Huset", "ids": "Leveranskrav", "limit": 100}'
```

```python
await dm_run("check_ids", dataset="Huset", ids="Leveranskrav", limit=100)
```

```r
dm_run("check_ids", dataset = "Huset", ids = "Leveranskrav", limit = 100)
```

### check_schema

Prövar en modell mot IFC-schemat.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `express_rules` (ja eller nej, får utelämnas): också schemats EXPRESS-regler; null för nej.
- `limit` (heltal, får utelämnas): högst så många fynd i svaret; null för 200.

Svar: `errors`, `warnings`, `findings`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run check_schema --args '{"dataset": "Huset", "express_rules": false}'
```

```python
await dm_run("check_schema", dataset="Huset", express_rules=False)
```

```r
dm_run("check_schema", dataset = "Huset", express_rules = FALSE)
```

### find_clashes

Söker krockar mellan element i en eller två modeller.

Läser; från nivån BIM och GIS.

Argument:

- `a` (objekt): den första mängden.
- `a.dataset` (text): modellen: datamängdens id eller exakta namn.
- `a.types` (lista, får utelämnas): IFC-klasser, var och en med sina underklasser; null för alla objekt.
- `a.where` (objekt, får utelämnas): villkor som alla ska gälla; null för inga.
- `a.where.storey` (text, får utelämnas): bara det som står på den här våningen; exakt namn.
- `a.where.system` (text, får utelämnas): bara det som hör till det här systemet (IfcSystem och dess slag); exakt namn.
- `a.where.property` (objekt, får utelämnas): bara det som har den här egenskapen; objektets eget värde går före typens.
- `a.where.property.set` (text): egenskapsuppsättningen, till exempel Pset_DoorCommon.
- `a.where.property.name` (text): egenskapen, till exempel FireRating.
- `a.where.property.value` (text, tal, ja eller nej, får utelämnas): värdet, null för vilket som helst: en text exakt, ett tal i filens enhet, eller true eller false för ett ja- eller nej-värde; texten "true" är inget sådant värde.
- `a.where.property.missing` (ja eller nej, får utelämnas): true för de objekt som saknar egenskapen, och då är value null; null för nej.
- `b` (objekt): den andra mängden. Samma fält som `a`.
- `mode` (text): vad som räknas som en krock: `intersection`, `clearance`.
- `tolerance` (tal, får utelämnas): hur djupt objekt får gå in i varandra, i meter; null för 0,002, som appen och servern har gemensamt.
- `clearance` (tal, får utelämnas): avståndet som krävs i läget clearance; null för 0,05.
- `limit` (heltal, får utelämnas): högst så många fynd i svaret; null för 200.
- `group_by` (text, får utelämnas): element delar in krockarna i grupper, var och en under det av de två objekten som har flest krockar, a när de har lika många; null för inga grupper: `element`.
- `group_limit` (heltal, får utelämnas): högst så här många grupper i svaret, null för 200; läses bara med group_by.

Svar: `count`, `set_a`, `set_b`, `untried`, `clashes`, `truncated`, `groups`, `group_count`, `groups_truncated`, `empty`, `note`.

Exempel:

```sh
python tools/dataspatium.py run find_clashes --args '{"a": {"dataset": "Installationer", "types": ["IfcDuctSegment"], "where": {"storey": "Plan 2", "system": "Tilluft 1", "property": null}}, "b": {"dataset": "Stomme", "types": ["IfcBeam"], "where": null}, "mode": "intersection", "group_by": "element", "limit": 50}'
```

```python
await dm_run("find_clashes", a={"dataset": "Installationer", "types": ["IfcDuctSegment"], "where": {"storey": "Plan 2", "system": "Tilluft 1", "property": None}}, b={"dataset": "Stomme", "types": ["IfcBeam"], "where": None}, mode="intersection", group_by="element", limit=50)
```

```r
dm_run("find_clashes", a = list(dataset = "Installationer", types = list("IfcDuctSegment"), where = list(storey = "Plan 2", system = "Tilluft 1", property = NULL)), b = list(dataset = "Stomme", types = list("IfcBeam"), where = NULL), mode = "intersection", group_by = "element", limit = 50)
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

```python
await dm_run("find_elements", dataset="Huset", ifc_class="IfcDoor", name=None, storey="Plan 1", type_name=None, limit=None, offset=None)
```

```r
dm_run("find_elements", dataset = "Huset", ifc_class = "IfcDoor", name = NULL, storey = "Plan 1", type_name = NULL, limit = NULL, offset = NULL)
```

### read_element

Läser vad filen säger om ett objekt.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `id` (heltal, text): objektets STEP-id eller GlobalId.

Svar: `id`, `global_id`, `ifc_class`, `name`, `predefined_type`, `storey`, `type`, `place`, `attributes`, `properties`, `quantities`, `type_properties`, `cut`, `materials`, `classifications`, `relations`, `documents`, `tasks`, `task`.

Exempel:

```sh
python tools/dataspatium.py run read_element --args '{"dataset": "Huset", "id": "2URDdD0Ek1X8xPSrd8IFjh"}'
```

```python
await dm_run("read_element", dataset="Huset", id="2URDdD0Ek1X8xPSrd8IFjh")
```

```r
dm_run("read_element", dataset = "Huset", id = "2URDdD0Ek1X8xPSrd8IFjh")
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

```python
await dm_run("list_rooms", dataset="Huset", storey=None, contents=True, limit=None, offset=None)
```

```r
dm_run("list_rooms", dataset = "Huset", storey = NULL, contents = TRUE, limit = NULL, offset = NULL)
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

```python
await dm_run("suspect_classes", dataset="Huset", rules=None, limit=None)
```

```r
dm_run("suspect_classes", dataset = "Huset", rules = NULL, limit = NULL)
```

### read_library_information

Säger vad en biblioteksfil uppger om sig själv: namn, version, dag, utgivare, adress och licens.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `schema`, `count`, `libraries`.

Exempel:

```sh
python tools/dataspatium.py run read_library_information --args '{"dataset": "Typer"}'
```

```python
await dm_run("read_library_information", dataset="Typer")
```

```r
dm_run("read_library_information", dataset = "Typer")
```

### read_flat_sources

Säger om filerna som lägenheter hämtades ur har ändrats sedan dess.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.

Svar: `count`, `changed`, `flats`.

Exempel:

```sh
python tools/dataspatium.py run read_flat_sources --args '{"dataset": "Huset"}'
```

```python
await dm_run("read_flat_sources", dataset="Huset")
```

```r
dm_run("read_flat_sources", dataset = "Huset")
```

### check_library_version

Frågar adressen i ett typbiblioteks fil om det finns en nyare version.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `library` (text): biblioteket, en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.

Svar: `id`, `name`, `address`, `state`, `here`, `there`, `same_version`, `older`, `license_changed`, `own_changes`.

Exempel:

```sh
python tools/dataspatium.py run check_library_version --args '{"library": "Typer"}'
```

```python
await dm_run("check_library_version", library="Typer")
```

```r
dm_run("check_library_version", library = "Typer")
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

Svar: `by`, `unit_scale`, `added`, `removed`, `changed`, `replaced`, `replaced_count`, `replaced_unsure`, `replaced_unsure_count`, `undrawn`, `truncated`, `unplaced`, `unplaced_count`, `shared`, `shared_count`, `same`, `dangling`, `dangling_count`, `nameless`, `nameless_count`, `unread`, `unread_count`, `read`, `why`.

Exempel:

```sh
python tools/dataspatium.py run compare_versions --args '{"a": "Huset", "b": "Huset ny", "by_guid": null, "whole": null, "entries": null}'
```

```python
await dm_run("compare_versions", a="Huset", b="Huset ny", by_guid=None, whole=None, entries=None)
```

```r
dm_run("compare_versions", a = "Huset", b = "Huset ny", by_guid = NULL, whole = NULL, entries = NULL)
```

### compare_model_groups

Jämför grupper, egenskapsmallar, tidplaner och kostnader i två modeller.

Läser; från nivån BIM och GIS.

Argument:

- `a` (text): den tidigare modellen: datamängdens id eller exakta namn, från list_datasets.
- `b` (text): den senare modellen, på samma sätt.
- `limit` (heltal, får utelämnas): hur många rader varje lista har som mest (200).

Svar: `a`, `b`, `new_guids`, `groups`, `templates`, `schedules`, `costs`, `not_compared`.

Exempel:

```sh
python tools/dataspatium.py run compare_model_groups --args '{"a": "Huset", "b": "Huset ny", "limit": null}'
```

```python
await dm_run("compare_model_groups", a="Huset", b="Huset ny", limit=None)
```

```r
dm_run("compare_model_groups", a = "Huset", b = "Huset ny", limit = NULL)
```

### list_schedule_rules

Listar reglerna som ger tidplanens uppgifter deras element, och vad de tar.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `schedule` (text, får utelämnas): tidplanens namn, nummer eller GlobalId, eller null när modellen har en.
- `with_steps` (ja eller nej, får utelämnas): true för stegen som gör kopplingarna.

Svar: `dataset`, `schedule`, `rules`, `adds`, `without_task`, `without_elements`, `steps`, `more_steps`.

Exempel:

```sh
python tools/dataspatium.py run list_schedule_rules --args '{"dataset": "Huset", "schedule": null, "with_steps": true}'
```

```python
await dm_run("list_schedule_rules", dataset="Huset", schedule=None, with_steps=True)
```

```r
dm_run("list_schedule_rules", dataset = "Huset", schedule = NULL, with_steps = TRUE)
```

### update_schedule_rules

Sätter reglerna som ger tidplanens uppgifter deras element.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `schedule` (text, får utelämnas): tidplanens namn, nummer eller GlobalId, eller null när modellen har en.
- `rules` (lista): alla regler i ordning; en tom lista tar bort dem.
- `rules[].task` (text, får utelämnas): uppgiften med sitt GlobalId, sin kod eller sitt namn; null med by.
- `rules[].by` (text, får utelämnas): i stället för en uppgift, varje uppgift vars kod står i det här fältet hos elementet: `tag`, `type_name`, `object_type`, `classification`, `name`, `storey`, `property`.
- `rules[].storey` (text, får utelämnas)
- `rules[].ifc_class` (text, får utelämnas)
- `rules[].type` (text, får utelämnas): typens namn eller elementets ObjectType.
- `rules[].property` (text, får utelämnas): en egenskap som Uppsättning.Namn, till exempel Pset_WallCommon.LoadBearing.
- `rules[].value` (text, får utelämnas): egenskapens värde; null för vilket som helst som är ifyllt.

Svar: `dataset`, `schedule`, `rules`, `adds`, `without_task`, `without_elements`, `steps`, `more_steps`.

Exempel:

```sh
python tools/dataspatium.py run update_schedule_rules --args '{"dataset": "Huset", "schedule": null, "rules": [{"task": "Resa stomme", "storey": "Plan 1", "ifc_class": "IfcWall"}, {"by": "tag"}]}'
```

```python
await dm_run("update_schedule_rules", dataset="Huset", schedule=None, rules=[{"task": "Resa stomme", "storey": "Plan 1", "ifc_class": "IfcWall"}, {"by": "tag"}])
```

```r
dm_run("update_schedule_rules", dataset = "Huset", schedule = NULL, rules = list(list(task = "Resa stomme", storey = "Plan 1", ifc_class = "IfcWall"), list(by = "tag")))
```

### create_setting_out_points

Gör en lista med utsättningspunkter ur en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `ifc_class` (text, får utelämnas): elementen vars hörn som ska med, efter IFC-klass med dess underklasser, till exempel IfcFooting, IfcColumn eller IfcWall.
- `elements` (lista, får utelämnas): de här elementen i stället, med sina GlobalId.
- `grid` (ja eller nej, får utelämnas): även modulnätets korsningar; null för ja när modellen har ett modulnät.
- `storey` (text, får utelämnas): bara den här våningen, med sitt namn.
- `prefix` (text, får utelämnas): en text före varje nummer, till exempel P.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.

Svar: `id`, `name`, `points`, `without`, `crs`.

Exempel:

```sh
python tools/dataspatium.py run create_setting_out_points --args '{"dataset": "Huset", "ifc_class": "IfcFooting", "elements": null, "grid": true, "storey": null, "prefix": "P", "name": null}'
```

```python
await dm_run("create_setting_out_points", dataset="Huset", ifc_class="IfcFooting", elements=None, grid=True, storey=None, prefix="P", name=None)
```

```r
dm_run("create_setting_out_points", dataset = "Huset", ifc_class = "IfcFooting", elements = NULL, grid = TRUE, storey = NULL, prefix = "P", name = NULL)
```

### compare_setting_out

Jämför inmätta punkter med modellens utsättningspunkter.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `ifc_class` (text, får utelämnas): elementen vars hörn som ska med, efter IFC-klass med dess underklasser, till exempel IfcFooting, IfcColumn eller IfcWall.
- `elements` (lista, får utelämnas): de här elementen i stället, med sina GlobalId.
- `grid` (ja eller nej, får utelämnas): även modulnätets korsningar; null för ja när modellen har ett modulnät.
- `storey` (text, får utelämnas): bara den här våningen, med sitt namn.
- `prefix` (text, får utelämnas): en text före varje nummer, till exempel P.
- `measured` (text): tabellen med inmätta punkter: datamängdens id eller exakta namn.
- `tolerance_mm` (tal): toleransen i plan och i höjd, i millimeter: projektets egen, som personen anger.

Svar: `dataset`, `measured`, `tolerance_mm`, `compared`, `not_measured`, `unknown`, `x_is_north`, `outside`, `points`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run compare_setting_out --args '{"dataset": "Huset", "ifc_class": "IfcFooting", "elements": null, "grid": true, "storey": null, "prefix": "P", "measured": "Inmätning", "tolerance_mm": 10}'
```

```python
await dm_run("compare_setting_out", dataset="Huset", ifc_class="IfcFooting", elements=None, grid=True, storey=None, prefix="P", measured="Inmätning", tolerance_mm=10)
```

```r
dm_run("compare_setting_out", dataset = "Huset", ifc_class = "IfcFooting", elements = NULL, grid = TRUE, storey = NULL, prefix = "P", measured = "Inmätning", tolerance_mm = 10)
```

### list_logbook_files

Listar filerna som är sparade till byggnadens dagbok.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `dataset`, `files`.

Exempel:

```sh
python tools/dataspatium.py run list_logbook_files --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_logbook_files", dataset="Huset")
```

```r
dm_run("list_logbook_files", dataset = "Huset")
```

### add_logbook_file

Sparar en fil till byggnadens dagbok bredvid modellen.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `name` (text, får utelämnas): filens namn med ändelse; null för namnet den har i datamängden den kommer från.
- `content_base64` (text, får utelämnas): innehållet som base64.
- `from` (text, får utelämnas): eller en datamängd med dokument eller bilder som har filen: id eller exakt namn.
- `file` (text, får utelämnas): filen i den datamängden, null för den första.

Svar: `dataset`, `identification`, `name`, `type`, `bytes`, `was_there`.

Exempel:

```sh
python tools/dataspatium.py run add_logbook_file --args '{"dataset": "Huset", "name": null, "content_base64": null, "from": "Intyg", "file": "ventilation.pdf"}'
```

```python
await dm_run("add_logbook_file", dataset="Huset", name=None, content_base64=None, from_="Intyg", file="ventilation.pdf")
```

```r
dm_run("add_logbook_file", dataset = "Huset", name = NULL, content_base64 = NULL, from = "Intyg", file = "ventilation.pdf")
```

### delete_logbook_file

Tar bort en fil ur dagboken som inget i modellen pekar på.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `identification` (text): filens identifikation, sha256: och dess summa, från list_logbook_files.

Svar: `dataset`, `name`, `deleted`.

Exempel:

```sh
python tools/dataspatium.py run delete_logbook_file --args '{"dataset": "Huset", "identification": "sha256:0000000000000000000000000000000000000000000000000000000000000000"}'
```

```python
await dm_run("delete_logbook_file", dataset="Huset", identification="sha256:0000000000000000000000000000000000000000000000000000000000000000")
```

```r
dm_run("delete_logbook_file", dataset = "Huset", identification = "sha256:0000000000000000000000000000000000000000000000000000000000000000")
```

### list_control_points

Listar kontrollplanens punkter i en modell.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `dataset`, `points`.

Exempel:

```sh
python tools/dataspatium.py run list_control_points --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_control_points", dataset="Huset")
```

```r
dm_run("list_control_points", dataset = "Huset")
```

### add_control_point

Lägger till en kontrollpunkt i en modells kontrollplan.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `title` (text): vad som kontrolleras.
- `requirement` (text, får utelämnas): kravet som den kontrolleras mot, så som det ska anges; null när det inte är sagt.
- `basis` (text, får utelämnas): underlaget, till exempel en ritning eller en anvisning; null när det inte är sagt.
- `method` (text, får utelämnas): hur den kontrolleras; null när det inte är sagt: `visual`, `measure`, `test`, `pressure`, `photo`, `inspection`, `standard`, `self`, `ids`.
- `who` (text, får utelämnas): vem som kontrollerar; null när det inte är sagt.
- `role` (text, får utelämnas): den personens roll; ka är kontrollansvarig; null när det inte är sagt: `client`, `ka`, `designer`, `contractor`, `expert`, `ventilation`, `body`, `assessor`.
- `stage` (text, får utelämnas): när i arbetet, till exempel före gjutning; null när det inte är sagt.
- `due` (text, får utelämnas): dagen, som 2027-03-01; null när det inte är sagt.
- `documentation` (text, får utelämnas): vad som ska visa att den är kontrollerad; null när det inte är sagt: `photo`, `self`, `inspection`, `certificate`, `test`, `measure`, `protocol`.
- `properties` (lista, får utelämnas): de tekniska egenskapskraven i PBL 8 kap. 4 § som den gäller, med nummer; bara i Sverige; null för inga.
- `elements` (lista, får utelämnas): GlobalId för elementen den gäller; null för inga.

Svar: `dataset`, `point`.

Exempel:

```sh
python tools/dataspatium.py run add_control_point --args '{"dataset": "Huset", "title": "Brandtätning runt rör genom vägg", "requirement": "Brandskyddsbeskrivningen, avsnitt 5", "method": "visual", "who": "Entreprenören", "role": "contractor", "stage": "Före inklädnad", "documentation": "photo", "properties": [2]}'
```

```python
await dm_run("add_control_point", dataset="Huset", title="Brandtätning runt rör genom vägg", requirement="Brandskyddsbeskrivningen, avsnitt 5", method="visual", who="Entreprenören", role="contractor", stage="Före inklädnad", documentation="photo", properties=[2])
```

```r
dm_run("add_control_point", dataset = "Huset", title = "Brandtätning runt rör genom vägg", requirement = "Brandskyddsbeskrivningen, avsnitt 5", method = "visual", who = "Entreprenören", role = "contractor", stage = "Före inklädnad", documentation = "photo", properties = list(2))
```

### change_control_point

Ändrar en kontrollpunkt som inte är kontrollerad än.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `point` (text): kontrollpunkten: dess id eller exakta titel, från list_control_points.
- `title` (text, får utelämnas): vad som kontrolleras; null låter den vara.
- `requirement` (text, får utelämnas): kravet som den kontrolleras mot, så som det ska anges; null låter den vara, tomt tar bort den.
- `basis` (text, får utelämnas): underlaget, till exempel en ritning eller en anvisning; null låter den vara, tomt tar bort den.
- `method` (text, får utelämnas): hur den kontrolleras; null låter den vara, tomt tar bort den: `visual`, `measure`, `test`, `pressure`, `photo`, `inspection`, `standard`, `self`, `ids`, ``.
- `who` (text, får utelämnas): vem som kontrollerar; null låter den vara, tomt tar bort den.
- `role` (text, får utelämnas): den personens roll; ka är kontrollansvarig; null låter den vara, tomt tar bort den: `client`, `ka`, `designer`, `contractor`, `expert`, `ventilation`, `body`, `assessor`, ``.
- `stage` (text, får utelämnas): när i arbetet, till exempel före gjutning; null låter den vara, tomt tar bort den.
- `due` (text, får utelämnas): dagen, som 2027-03-01; null låter den vara, tomt tar bort den.
- `documentation` (text, får utelämnas): vad som ska visa att den är kontrollerad; null låter den vara, tomt tar bort den: `photo`, `self`, `inspection`, `certificate`, `test`, `measure`, `protocol`, ``.
- `properties` (lista, får utelämnas): de tekniska egenskapskraven i PBL 8 kap. 4 § som den gäller, med nummer; bara i Sverige; null låter dem vara, en tom lista tar bort dem.

Svar: `dataset`, `changed`, `point`.

Exempel:

```sh
python tools/dataspatium.py run change_control_point --args '{"dataset": "Huset", "point": "Brandtätning runt rör genom vägg", "due": "2027-03-01"}'
```

```python
await dm_run("change_control_point", dataset="Huset", point="Brandtätning runt rör genom vägg", due="2027-03-01")
```

```r
dm_run("change_control_point", dataset = "Huset", point = "Brandtätning runt rör genom vägg", due = "2027-03-01")
```

### delete_control_point

Tar bort en kontrollpunkt som inte är kontrollerad än.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `point` (text): kontrollpunkten: dess id eller exakta titel, från list_control_points.

Svar: `dataset`, `deleted`.

Exempel:

```sh
python tools/dataspatium.py run delete_control_point --args '{"dataset": "Huset", "point": "Brandtätning runt rör genom vägg"}'
```

```python
await dm_run("delete_control_point", dataset="Huset", point="Brandtätning runt rör genom vägg")
```

```r
dm_run("delete_control_point", dataset = "Huset", point = "Brandtätning runt rör genom vägg")
```

### list_coordination_models

Listar samordningsmodellerna och hur deras filer står sig mot nu.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text, får utelämnas): bara de för den här modellen, eller null för alla.

Svar: `models`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_coordination_models --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_coordination_models", dataset="Huset")
```

```r
dm_run("list_coordination_models", dataset = "Huset")
```

### create_coordination_model

Sparar en samordningsmodell: vilka filer, vilken version och vem som ansvarar.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.
- `files` (lista, får utelämnas): modellerna att länka till den, eller null för de som är länkade nu.
- `responsible` (lista, får utelämnas): vem som ansvarar för vilken fil.
- `responsible[].dataset` (text)
- `responsible[].responsible` (text): ett företag, ett fackområde eller en roll.
- `keep_versions` (ja eller nej, får utelämnas): true för att också spara en version av varje fil, så att den kan visas senare; det tar lika mycket plats som filerna.

Svar: `id`, `name`, `model`, `saved_at`, `files`, `views`, `issues`.

Exempel:

```sh
python tools/dataspatium.py run create_coordination_model --args '{"dataset": "Huset", "name": null, "files": ["Stommen", "Rören"], "responsible": [{"dataset": "Stommen", "responsible": "Konstruktören"}], "keep_versions": false}'
```

```python
await dm_run("create_coordination_model", dataset="Huset", name=None, files=["Stommen", "Rören"], responsible=[{"dataset": "Stommen", "responsible": "Konstruktören"}], keep_versions=False)
```

```r
dm_run("create_coordination_model", dataset = "Huset", name = NULL, files = c("Stommen", "Rören"), responsible = list(list(dataset = "Stommen", responsible = "Konstruktören")), keep_versions = FALSE)
```

### update_coordination_model

Sparar nuläget i en samordningsmodell.

Ändrar; från nivån BIM och GIS.

Argument:

- `coordination` (text): samordningsmodellen: datamängdens id eller exakta namn, från list_coordination_models.
- `name` (text, får utelämnas): ett nytt namn, eller null för att behålla det.
- `responsible` (lista, får utelämnas): vem som ansvarar för vilken fil.
- `responsible[].dataset` (text)
- `responsible[].responsible` (text): ett företag, ett fackområde eller en roll.
- `keep_versions` (ja eller nej, får utelämnas): true för att också spara en version av varje fil, så att den kan visas senare; det tar lika mycket plats som filerna.

Svar: `id`, `name`, `model`, `saved_at`, `files`, `views`, `issues`.

Exempel:

```sh
python tools/dataspatium.py run update_coordination_model --args '{"coordination": "Samordning Huset", "name": null, "responsible": null, "keep_versions": null}'
```

```python
await dm_run("update_coordination_model", coordination="Samordning Huset", name=None, responsible=None, keep_versions=None)
```

```r
dm_run("update_coordination_model", coordination = "Samordning Huset", name = NULL, responsible = NULL, keep_versions = NULL)
```

### apply_coordination_model

Länkar just de filer som en samordningsmodell sparade.

Ändrar; från nivån BIM och GIS.

Argument:

- `coordination` (text): samordningsmodellen: datamängdens id eller exakta namn, från list_coordination_models.

Svar: `id`, `name`, `model`, `saved_at`, `files`, `views`, `issues`, `missing`.

Exempel:

```sh
python tools/dataspatium.py run apply_coordination_model --args '{"coordination": "Samordning Huset"}'
```

```python
await dm_run("apply_coordination_model", coordination="Samordning Huset")
```

```r
dm_run("apply_coordination_model", coordination = "Samordning Huset")
```

### list_design_questions

Listar modellens designalternativ och jämför deras mängder.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `question` (text, får utelämnas): bara den här frågan, med jämförelsen; null för alla utan.

Svar: `dataset`, `questions`, `comparison`.

Exempel:

```sh
python tools/dataspatium.py run list_design_questions --args '{"dataset": "Huset", "question": "Trappans läge"}'
```

```python
await dm_run("list_design_questions", dataset="Huset", question="Trappans läge")
```

```r
dm_run("list_design_questions", dataset = "Huset", question = "Trappans läge")
```

### create_design_question

Lägger till en öppen fråga med designalternativ i en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `question` (text): det som inte är bestämt än, till exempel Trappans läge.
- `alternatives` (lista): alternativen i ordning.
- `alternatives[].name` (text)
- `alternatives[].elements` (lista): dess elements GlobalId.
- `shown` (text, får utelämnas): alternativet som ska visas, eller null för alla.

Svar: `dataset`, `question`, `shown`, `alternatives`.

Exempel:

```sh
python tools/dataspatium.py run create_design_question --args '{"dataset": "Huset", "question": "Trappans läge", "alternatives": [{"name": "A: rak trappa", "elements": ["2O2Fr$t4X7Zf8NOew3FLOH"]}], "shown": null}'
```

```python
await dm_run("create_design_question", dataset="Huset", question="Trappans läge", alternatives=[{"name": "A: rak trappa", "elements": ["2O2Fr$t4X7Zf8NOew3FLOH"]}], shown=None)
```

```r
dm_run("create_design_question", dataset = "Huset", question = "Trappans läge", alternatives = list(list(name = "A: rak trappa", elements = list("2O2Fr$t4X7Zf8NOew3FLOH"))), shown = NULL)
```

### update_design_question

Ändrar en fråga: dess alternativ, dess namn eller vilket som visas.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `question` (text): frågans namn, från list_design_questions.
- `name` (text, får utelämnas): ett nytt namn, eller null för att behålla det.
- `alternatives` (lista, får utelämnas): alla alternativ, eller null för att behålla dem.
- `alternatives[].name` (text)
- `alternatives[].elements` (lista): dess elements GlobalId.
- `shown` (text, får utelämnas): alternativet som ska visas, en tom text för alla, eller null för att behålla det.

Svar: `dataset`, `question`, `shown`, `alternatives`.

Exempel:

```sh
python tools/dataspatium.py run update_design_question --args '{"dataset": "Huset", "question": "Trappans läge", "name": null, "alternatives": null, "shown": "A: rak trappa"}'
```

```python
await dm_run("update_design_question", dataset="Huset", question="Trappans läge", name=None, alternatives=None, shown="A: rak trappa")
```

```r
dm_run("update_design_question", dataset = "Huset", question = "Trappans läge", name = NULL, alternatives = NULL, shown = "A: rak trappa")
```

### delete_design_question

Tar bort en fråga och dess alternativ; elementen är kvar.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `question` (text): frågans namn, från list_design_questions.

Svar: `dataset`, `question`, `deleted`.

Exempel:

```sh
python tools/dataspatium.py run delete_design_question --args '{"dataset": "Huset", "question": "Trappans läge"}'
```

```python
await dm_run("delete_design_question", dataset="Huset", question="Trappans läge")
```

```r
dm_run("delete_design_question", dataset = "Huset", question = "Trappans läge")
```

### list_quantities

Listar mängderna i en modell, per typ, våning eller material.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `groups` (lista, får utelämnas): vad raderna gäller, högst två (type, IFC-klassen).
- `category` (text, får utelämnas): bara den här kategorin i modellens tabell, som byggdel, eller null för alla; det är ingen IFC-klass.
- `source` (text, får utelämnas): filens mängder, filens och geometrins för det som saknas, eller geometrins (file): `file`, `mixed`, `geometry`.
- `against` (text, får utelämnas): en annan modell (datamängdens id eller exakta namn), eller numret på en sparad version av den här, för att lista det som skiljer.
- `limit` (heltal, får utelämnas): hur många rader varje lista har som mest (200).

Svar: `dataset`, `source`, `columns`, `rows`, `more`, `elements`, `measured`, `without`, `coverage`, `differences`.

Exempel:

```sh
python tools/dataspatium.py run list_quantities --args '{"dataset": "Huset", "groups": ["type", "storey"], "category": "byggdel", "source": null, "against": null, "limit": null}'
```

```python
await dm_run("list_quantities", dataset="Huset", groups=["type", "storey"], category="byggdel", source=None, against=None, limit=None)
```

```r
dm_run("list_quantities", dataset = "Huset", groups = c("type", "storey"), category = "byggdel", source = NULL, against = NULL, limit = NULL)
```

### create_quantity_list

Sparar en modells mängder som en mängdlista.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `groups` (lista, får utelämnas): vad raderna gäller, högst två (type, IFC-klassen).
- `category` (text, får utelämnas): bara den här kategorin i modellens tabell, som byggdel, eller null för alla.
- `source` (text, får utelämnas): filens mängder, filens och geometrins för det som saknas, eller geometrins (file): `file`, `mixed`, `geometry`.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för ett namn efter modellens.

Svar: `id`, `name`, `rows`, `without`, `coverage`.

Exempel:

```sh
python tools/dataspatium.py run create_quantity_list --args '{"dataset": "Huset", "groups": ["material"], "category": "byggdel", "source": null, "name": null}'
```

```python
await dm_run("create_quantity_list", dataset="Huset", groups=["material"], category="byggdel", source=None, name=None)
```

```r
dm_run("create_quantity_list", dataset = "Huset", groups = list("material"), category = "byggdel", source = NULL, name = NULL)
```

### list_costs

Listar en modells kalkyler, vad posterna kostar och vilka byggdelar som saknar kostnad.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `schedule` (text, får utelämnas): bara den här kalkylen, med dess namn eller GlobalId.
- `limit` (heltal, får utelämnas): hur många rader varje lista har som mest (200).

Svar: `dataset`, `currency`, `schedules`, `items`, `more`, `elements`.

Exempel:

```sh
python tools/dataspatium.py run list_costs --args '{"dataset": "Huset", "schedule": null, "limit": null}'
```

```python
await dm_run("list_costs", dataset="Huset", schedule=None, limit=None)
```

```r
dm_run("list_costs", dataset = "Huset", schedule = NULL, limit = NULL)
```

### compute_climate

Räknar ut en modells klimatpåverkan i byggskedet.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `by` (text, får utelämnas): den svenska deklarationens kategorier eller byggnadens skikt; null för det som landets regler använder: `category`, `layer`.
- `value` (text, får utelämnas): vilket av Boverkets två värden för A1-A3 (conservative); andra databaser har ett: `conservative`, `typical`.
- `limit` (heltal, får utelämnas): hur många material som nämns i lacking som mest (200).

Svar: `dataset`, `by`, `source`, `value`, `total_kg`, `complete`, `area_m2`, `per_m2_kg`, `groups`, `site_energy`, `rows`, `counted`, `lacking`, `lacking_more`, `without_a4`, `without_a5`, `proposed`, `is_external`, `undecided`, `uncertain`, `left_out`.

Exempel:

```sh
python tools/dataspatium.py run compute_climate --args '{"dataset": "Huset", "by": null, "value": null, "limit": null}'
```

```python
await dm_run("compute_climate", dataset="Huset", by=None, value=None, limit=None)
```

```r
dm_run("compute_climate", dataset = "Huset", by = NULL, value = NULL, limit = NULL)
```

### compute_climate_life_cycle

Räknar ut en modells klimatpåverkan under hela livscykeln, modul för modul.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `value` (text, får utelämnas): vilket av Boverkets två värden för A1-A3 (conservative); andra databaser har ett: `conservative`, `typical`.

Svar: `dataset`, `source`, `value`, `years`, `replacements`, `area_m2`, `total_kg`, `per_m2_kg`, `complete`, `modules`, `groups`, `limits`, `open`, `energy_withheld`, `is_external`, `left_out`.

Exempel:

```sh
python tools/dataspatium.py run compute_climate_life_cycle --args '{"dataset": "Huset", "value": null}'
```

```python
await dm_run("compute_climate_life_cycle", dataset="Huset", value=None)
```

```r
dm_run("compute_climate_life_cycle", dataset = "Huset", value = NULL)
```

### list_climate_materials

Listar en modells material med klimatresurs och det som saknar siffra.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `lacking` (ja eller nej, får utelämnas): true: bara de material som saknar siffra.
- `text` (text, får utelämnas): ord att söka efter bland databasens resurser.
- `limit` (heltal, får utelämnas): högst så många rader i varje lista (200).

Svar: `dataset`, `source`, `materials`, `more`, `resources`, `resources_more`.

Exempel:

```sh
python tools/dataspatium.py run list_climate_materials --args '{"dataset": "Huset", "lacking": true, "text": "betong", "limit": null}'
```

```python
await dm_run("list_climate_materials", dataset="Huset", lacking=True, text="betong", limit=None)
```

```r
dm_run("list_climate_materials", dataset = "Huset", lacking = TRUE, text = "betong", limit = NULL)
```

### change_climate_data

Väljer klimatresurser för en modells material.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `resources` (text): en resurs per material, som JSON: {"materialets nyckel eller namn": resursens id, null eller ""}.

Svar: `dataset`, `changed`, `lacking`.

Exempel:

```sh
python tools/dataspatium.py run change_climate_data --args '{"dataset": "Huset", "resources": "{\"Betong\": \"6000000001\"}"}'
```

```python
await dm_run("change_climate_data", dataset="Huset", resources="{\"Betong\": \"6000000001\"}")
```

```r
dm_run("change_climate_data", dataset = "Huset", resources = "{\"Betong\": \"6000000001\"}")
```

### change_climate_life_cycle

Anger uppgifter för klimatberäkningen av en modells hela livscykel.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `declarations` (text, får utelämnas): JSON: {"materialets nyckel eller namn" (list_climate_materials): {"number", "value": kg CO2e per enhet för A1-A3, "unit": kg, m3, m2 eller st, "indicator": GWP-GHG, GWP-fossil eller GWP-total, "for_waste": true när det även gäller spillet} eller null}.
- `materials` (text, får utelämnas): JSON: {"materialets nyckel eller namn": {"source", "kind": epd eller default, "unit", "indicator", "no_biogenic": true när produkten inte innehåller biogent kol, "service_life": hela år, "values": {modul: kg CO2e per enhet}} eller null}; modulerna a1a3, a4, a5, b1, b2, b3, c1, c2, c3, c4, d1.
- `lives` (text, får utelämnas): JSON: {"typens namn, eller IFC-klassen för byggdelar utan typ": {"years": hela år, "source"} eller null}.
- `building` (text, får utelämnas): JSON: {modul: {"kg": kg CO2e, "per_m2": true när det gäller per kvadratmeter bruttoarea, "kind": own eller default, "source"} eller null}; modulerna b1, b2, b3, b4, c1, c2, c3, c4, d1.

Svar: `dataset`, `changed`, `open`.

Exempel:

```sh
python tools/dataspatium.py run change_climate_life_cycle --args '{"dataset": "Huset", "declarations": null, "materials": "{\"Betong\": {\"source\": \"EPD 123\", \"kind\": \"epd\", \"unit\": \"kg\", \"indicator\": \"GWP-GHG\", \"service_life\": 60, \"values\": {\"c3\": 0.01}}}", "lives": null, "building": null}'
```

```python
await dm_run("change_climate_life_cycle", dataset="Huset", declarations=None, materials="{\"Betong\": {\"source\": \"EPD 123\", \"kind\": \"epd\", \"unit\": \"kg\", \"indicator\": \"GWP-GHG\", \"service_life\": 60, \"values\": {\"c3\": 0.01}}}", lives=None, building=None)
```

```r
dm_run("change_climate_life_cycle", dataset = "Huset", declarations = NULL, materials = "{\"Betong\": {\"source\": \"EPD 123\", \"kind\": \"epd\", \"unit\": \"kg\", \"indicator\": \"GWP-GHG\", \"service_life\": 60, \"values\": {\"c3\": 0.01}}}", lives = NULL, building = NULL)
```

### check_model_changes

Prövar steg i en modell utan att ändra den.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.
- `preview` (ja eller nej, får utelämnas): pröva också stegen på en kopia av modellen (kräver appens Python, som startar efter personens ja).

Svar: `steps`, `wrong`, `preview`.

Exempel:

```sh
python tools/dataspatium.py run check_model_changes --args '{"dataset": "Huset", "steps": [{"tool": "delete_elements", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "contents": null}], "preview": false}'
```

```python
await dm_run("check_model_changes", dataset="Huset", steps=[{"tool": "delete_elements", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "contents": None}], preview=False)
```

```r
dm_run("check_model_changes", dataset = "Huset", steps = list(list(tool = "delete_elements", ids = list("2O2Fr$t4X7Zf8NOew3FLOH"), contents = NULL)), preview = FALSE)
```

### change_model

Ändrar en byggnadsmodell med ett eller flera steg som ett ändringsset.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.
- `note` (text, får utelämnas): varför, i en mening som sparas med steget.

Svar: `done`, `steps`, `errors`, `findings`, `created`, `changed`, `deleted`, `warnings`, `notes`, `losses`, `changeset_id`, `wrong`, `preview`, `clashes`.

Exempel:

```sh
python tools/dataspatium.py run change_model --args '{"dataset": "Huset", "steps": [{"tool": "set_status", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "status": "EXISTING"}], "note": "Befintlig vägg"}'
```

```python
await dm_run("change_model", dataset="Huset", steps=[{"tool": "set_status", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "status": "EXISTING"}], note="Befintlig vägg")
```

```r
dm_run("change_model", dataset = "Huset", steps = list(list(tool = "set_status", ids = list("2O2Fr$t4X7Zf8NOew3FLOH"), status = "EXISTING")), note = "Befintlig vägg")
```

### generate_site_steps

Föreslår stegen till en platsmodell ur ett område på kartan.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `area` (text): området i WGS 84 som JSON: [väster, söder, öster, norr] eller dess punkter [[longitud, latitud], …].
- `dataset` (text, får utelämnas): den modell med läge på kartan som stegen gäller; null för en ny.
- `cell` (tal, får utelämnas): terrängens cell i meter; null för den finaste som området tillåter.
- `terrain` (ja eller nej, får utelämnas): false utelämnar terrängen; null: med terräng.
- `layers` (text, får utelämnas): det som står och ligger där, som JSON: [{"kind": buildings (byggnader), boundaries (fastighetsgränser), plan (detaljplan), roads (vägar), water (vatten), landcover (marktäcke) eller trees (träd), "dataset": id eller namn, "heights": ett punktmoln för byggnadernas höjder, "most": högst så många träd}].
- `building_height` (tal, får utelämnas): en byggnads höjd i meter när källan saknar den (6).
- `road_width` (tal, får utelämnas): en vägs bredd i meter när källan saknar den (6).

Svar: `dataset`, `area_m2`, `cell_m`, `municipality`, `crs`, `elevation`, `new_model`, `layers`, `step_count`, `steps`.

Exempel:

```sh
python tools/dataspatium.py run generate_site_steps --args '{"area": "[15.21, 59.27, 15.214, 59.272]", "dataset": null, "cell": null, "terrain": null, "layers": "[{\"kind\": \"buildings\", \"dataset\": \"Byggnader\"}]", "building_height": null, "road_width": null}'
```

```python
await dm_run("generate_site_steps", area="[15.21, 59.27, 15.214, 59.272]", dataset=None, cell=None, terrain=None, layers="[{\"kind\": \"buildings\", \"dataset\": \"Byggnader\"}]", building_height=None, road_width=None)
```

```r
dm_run("generate_site_steps", area = "[15.21, 59.27, 15.214, 59.272]", dataset = NULL, cell = NULL, terrain = NULL, layers = "[{\"kind\": \"buildings\", \"dataset\": \"Byggnader\"}]", building_height = NULL, road_width = NULL)
```

### compute_georeference

Räknar ut modellens läge på kartan ur punkter som är kända i båda.

Läser; från nivån BIM och GIS.

Argument:

- `points` (text): punkterna som JSON: [{"x", "y" i modellen i meter, "east", "north" på kartan}, …].
- `crs` (text): kartans koordinatsystem, till exempel EPSG:3006.
- `height` (tal, får utelämnas): höjden över havet för modellens nolla; null när den inte är känd.

Svar: `crs`, `eastings`, `northings`, `rotation`, `latitude`, `longitude`, `scale`, `residuals_m`, `rms_m`, `checked`, `steps`.

Exempel:

```sh
python tools/dataspatium.py run compute_georeference --args '{"points": "[{\"x\": 0, \"y\": 0, \"east\": 500000, \"north\": 6580000}, {\"x\": 10, \"y\": 0, \"east\": 500010, \"north\": 6580000}]", "crs": "EPSG:3006", "height": 12}'
```

```python
await dm_run("compute_georeference", points="[{\"x\": 0, \"y\": 0, \"east\": 500000, \"north\": 6580000}, {\"x\": 10, \"y\": 0, \"east\": 500010, \"north\": 6580000}]", crs="EPSG:3006", height=12)
```

```r
dm_run("compute_georeference", points = "[{\"x\": 0, \"y\": 0, \"east\": 500000, \"north\": 6580000}, {\"x\": 10, \"y\": 0, \"east\": 500010, \"north\": 6580000}]", crs = "EPSG:3006", height = 12)
```

### list_sheets

Listar en modells ritblad med inställningar och namnruta.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `sheets`, `title_block`, `defined`, `storeys`, `documents`.

Exempel:

```sh
python tools/dataspatium.py run list_sheets --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_sheets", dataset="Huset")
```

```r
dm_run("list_sheets", dataset = "Huset")
```

### list_sheet_settings

Listar inställningarna ett ritblad kan ha.

Läser; från nivån BIM och GIS.

Argument:

- `kind` (text, får utelämnas): bara de som gäller detta slag; null för alla: `plan`, `ceiling`, `section`, `elevation`, `schedule`.

Svar: `settings`.

Exempel:

```sh
python tools/dataspatium.py run list_sheet_settings --args '{"kind": "plan"}'
```

```python
await dm_run("list_sheet_settings", kind="plan")
```

```r
dm_run("list_sheet_settings", kind = "plan")
```

### add_sheet

Lägger till ett ritblad i en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `settings` (text): inställningarna som ett JSON-objekt {namn: värde}, så som list_sheet_settings har dem; i update_sheet tar null bort en.
- `before` (heltal, får utelämnas): numret på bladet det läggs före; null för sist.

Svar: `sheet`, `title`, `settings`, `sheets`, `note`.

Exempel:

```sh
python tools/dataspatium.py run add_sheet --args '{"dataset": "Huset", "settings": {"kind": "plan", "storey": "Plan 1", "paper": "A3", "scale": 100}}'
```

```python
await dm_run("add_sheet", dataset="Huset", settings={"kind": "plan", "storey": "Plan 1", "paper": "A3", "scale": 100})
```

```r
dm_run("add_sheet", dataset = "Huset", settings = list(kind = "plan", storey = "Plan 1", paper = "A3", scale = 100))
```

### check_sheets

Räknar vilka ritblad create_sheets skulle göra.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `of` (text): storeys: en plan per våning (eller en undertaksplan, med kind i settings); rooms: en plan per rum, beskuren till det; walls: varje vägg i varje rum sedd inifrån, de invändiga uppställningarna: `storeys`, `rooms`, `walls`.
- `settings` (text, får utelämnas): inställningarna som alla delar, som ett JSON-objekt så som list_sheet_settings har dem: papper, skala, märken, mått och så vidare; null för de vanliga.
- `storeys` (lista, får utelämnas): bara de här våningarna, med namn; null för alla.
- `rooms` (lista, får utelämnas): bara de här rummen, med nummer och namn så som list_rooms har dem; null för alla.
- `sides` (lista, får utelämnas): för walls: bara de som ligger mot norr, öster, söder eller väster (n, e, s, w); null för alla.
- `per_sheet` (heltal, får utelämnas): högst så många ritningar på ett blad, lagda i ett rutnät; null för 1, och för walls alla i ett rum.
- `name` (text, får utelämnas): ritningarnas namn som ett mönster med {storey}, {room}, {side}, {detail} (platsen på bladet: 1, 2 …) och {n} (bladets nummer; {nnn} för 001); namnet skrivs på bladet; null för appens egna.
- `start` (heltal, får utelämnas): numret {n} har på det första bladet; null för dess plats bland bladen.
- `before` (heltal, får utelämnas): numret på bladet de läggs före; null för sist.

Svar: `sheets`, `views`, `rooms`, `list`, `left_out`, `note`.

Exempel:

```sh
python tools/dataspatium.py run check_sheets --args '{"dataset": "Huset", "of": "walls", "settings": {"paper": "A3", "scale": 50}, "name": "{room} {side}"}'
```

```python
await dm_run("check_sheets", dataset="Huset", of="walls", settings={"paper": "A3", "scale": 50}, name="{room} {side}")
```

```r
dm_run("check_sheets", dataset = "Huset", of = "walls", settings = list(paper = "A3", scale = 50), name = "{room} {side}")
```

### create_sheets

Gör många ritblad på en gång: per våning, per rum eller med alla rums väggar.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `of` (text): storeys: en plan per våning (eller en undertaksplan, med kind i settings); rooms: en plan per rum, beskuren till det; walls: varje vägg i varje rum sedd inifrån, de invändiga uppställningarna: `storeys`, `rooms`, `walls`.
- `settings` (text, får utelämnas): inställningarna som alla delar, som ett JSON-objekt så som list_sheet_settings har dem: papper, skala, märken, mått och så vidare; null för de vanliga.
- `storeys` (lista, får utelämnas): bara de här våningarna, med namn; null för alla.
- `rooms` (lista, får utelämnas): bara de här rummen, med nummer och namn så som list_rooms har dem; null för alla.
- `sides` (lista, får utelämnas): för walls: bara de som ligger mot norr, öster, söder eller väster (n, e, s, w); null för alla.
- `per_sheet` (heltal, får utelämnas): högst så många ritningar på ett blad, lagda i ett rutnät; null för 1, och för walls alla i ett rum.
- `name` (text, får utelämnas): ritningarnas namn som ett mönster med {storey}, {room}, {side}, {detail} (platsen på bladet: 1, 2 …) och {n} (bladets nummer; {nnn} för 001); namnet skrivs på bladet; null för appens egna.
- `start` (heltal, får utelämnas): numret {n} har på det första bladet; null för dess plats bland bladen.
- `before` (heltal, får utelämnas): numret på bladet de läggs före; null för sist.

Svar: `sheets`, `views`, `rooms`, `list`, `left_out`, `total`, `note`.

Exempel:

```sh
python tools/dataspatium.py run create_sheets --args '{"dataset": "Huset", "of": "walls", "settings": {"paper": "A3", "scale": 50}, "name": "{room} {side}"}'
```

```python
await dm_run("create_sheets", dataset="Huset", of="walls", settings={"paper": "A3", "scale": 50}, name="{room} {side}")
```

```r
dm_run("create_sheets", dataset = "Huset", of = "walls", settings = list(paper = "A3", scale = 50), name = "{room} {side}")
```

### update_sheet

Ändrar ett ritblads inställningar.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `sheet` (heltal): bladets nummer, ur list_sheets.
- `settings` (text): inställningarna som ett JSON-objekt {namn: värde}, så som list_sheet_settings har dem; i update_sheet tar null bort en.

Svar: `sheet`, `title`, `settings`, `before`, `note`.

Exempel:

```sh
python tools/dataspatium.py run update_sheet --args '{"dataset": "Huset", "sheet": 1, "settings": {"scale": 50, "paper": "A2", "notes": [{"text": "Ny dörr", "at": [1.0, 2.0], "to": [2.5, 0.3]}]}}'
```

```python
await dm_run("update_sheet", dataset="Huset", sheet=1, settings={"scale": 50, "paper": "A2", "notes": [{"text": "Ny dörr", "at": [1.0, 2.0], "to": [2.5, 0.3]}]})
```

```r
dm_run("update_sheet", dataset = "Huset", sheet = 1, settings = list(scale = 50, paper = "A2", notes = list(list(text = "Ny dörr", at = c(1.0, 2.0), to = c(2.5, 0.3)))))
```

### delete_sheet

Tar bort ett ritblad ur en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `sheet` (heltal): bladets nummer, ur list_sheets.

Svar: `deleted`, `sheets`.

Exempel:

```sh
python tools/dataspatium.py run delete_sheet --args '{"dataset": "Huset", "sheet": 2}'
```

```python
await dm_run("delete_sheet", dataset="Huset", sheet=2)
```

```r
dm_run("delete_sheet", dataset = "Huset", sheet = 2)
```

### update_title_block

Ändrar namnrutan på modellens ritblad.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `property` (text, får utelämnas): fastighetens beteckning; tom för modellens egen.
- `drawn` (text, får utelämnas): vem som har ritat bladen.
- `responsible` (text, får utelämnas): vem som ansvarar för dem.
- `logo` (text, får utelämnas): logotypen: id eller exakt namn på en datamängd med bilden (PNG, JPEG eller SVG); tom för att ta bort den.
- `logo_file` (text, får utelämnas): bilden i den datamängden; null för den första.

Svar: `title_block`.

Exempel:

```sh
python tools/dataspatium.py run update_title_block --args '{"dataset": "Huset", "property": "Exempelby 1:2"}'
```

```python
await dm_run("update_title_block", dataset="Huset", property="Exempelby 1:2")
```

```r
dm_run("update_title_block", dataset = "Huset", property = "Exempelby 1:2")
```

### render_sheet

Ritar ett ritblad som bild eller PDF.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `sheet` (heltal): bladets nummer, ur list_sheets.
- `format` (text, får utelämnas): null för png: `png`, `svg`, `pdf`.

Svar: `file`, `title`, `note`, `image`.

Exempel:

```sh
python tools/dataspatium.py run render_sheet --args '{"dataset": "Huset", "sheet": 1, "format": "png"}'
```

```python
await dm_run("render_sheet", dataset="Huset", sheet=1, format="png")
```

```r
dm_run("render_sheet", dataset = "Huset", sheet = 1, format = "png")
```

### add_underlay

Lägger en PDF-sida, en DXF-ritning eller en bild som underlag i en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `drawing` (text): ritningen: id eller exakt namn på en datamängd med ett PDF-dokument, en DXF-ritning eller bilder.
- `file` (text, får utelämnas): dokumentet eller bilden i datamängden; null för den första.
- `page` (heltal, får utelämnas): PDF:ens sida; null för 1.
- `part` (heltal, får utelämnas): vilken av flera ritningar på sidan; null för våningens.
- `storey` (text, får utelämnas): våningens namn, byggnad/namn eller GlobalId; null för den lägsta som används.
- `scale` (tal, får utelämnas): hur många gånger större byggnaden är än ritningen: 100 för 1:100; null för det ritningen anger.
- `origin` (lista, får utelämnas): var ritningens nedre vänstra hörn (en DXF:s nollpunkt) ligger, [x, y] i meter i våningens plan.
- `rotation` (tal, får utelämnas): grader moturs.
- `drawing_points` (lista, får utelämnas): två punkter på ritningen, [[x, y], [x, y]]: millimeter på papperet från sidans nedre vänstra hörn, en DXF:s egna enheter eller en bilds pixlar från dess nedre vänstra hörn; tillsammans med model_points ger de skalan, läget och vridningen, tillsammans med length eller paper_length bara skalan.
- `model_points` (lista, får utelämnas): var de två punkterna ligger, [[x, y], [x, y]] i meter i våningens plan.
- `length` (tal, får utelämnas): avståndet mellan de två drawing_points i byggnaden, i meter, i stället för model_points.
- `paper_length` (tal, får utelämnas): avståndet mellan dem på det utskrivna papperet, i centimeter, avläst på en linjal; scale är då skalan som ritningen anger, null för 100.
- `corners` (lista, får utelämnas): för ett foto taget snett: de fyra hörnen på något som är en rektangel (ritningens ram, papperet), i bildens pixlar från dess nedre vänstra hörn; bilden visas rak, och drawing_points är fortfarande pixlar i bilden som den kom.
- `units` (text, får utelämnas): en DXF:s enheter; null för det filen anger: `m`, `cm`, `mm`, `in`, `ft`.
- `opacity` (tal, får utelämnas): 0 till 1; null för 0,6.

Svar: `underlay`, `drawing`, `name`, `kind`, `file`, `page`, `storey`, `origin`, `scale`, `rotation`, `units`, `visible`, `opacity`, `replaced`, `paper`, `scale_stated`, `scales_mentioned`, `scale_from`, `scale_sure`, `placed_by`, `place_sure`, `extent`, `parts`, `uncertain`.

Exempel:

```sh
python tools/dataspatium.py run add_underlay --args '{"dataset": "Huset", "drawing": "Planritningar", "page": 1, "storey": "Plan 1", "scale": 100, "origin": [0, 0]}'
```

```python
await dm_run("add_underlay", dataset="Huset", drawing="Planritningar", page=1, storey="Plan 1", scale=100, origin=[0, 0])
```

```r
dm_run("add_underlay", dataset = "Huset", drawing = "Planritningar", page = 1, storey = "Plan 1", scale = 100, origin = c(0, 0))
```

### list_underlays

Listar en modells underlag.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `underlays`.

Exempel:

```sh
python tools/dataspatium.py run list_underlays --args '{"dataset": "Huset"}'
```

```python
await dm_run("list_underlays", dataset="Huset")
```

```r
dm_run("list_underlays", dataset = "Huset")
```

### delete_underlay

Tar bort ett underlag ur en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `underlay` (heltal, får utelämnas): underlagets nummer, ur list_underlays; null när modellen har ett enda.

Svar: `deleted`, `left`.

Exempel:

```sh
python tools/dataspatium.py run delete_underlay --args '{"dataset": "Huset", "underlay": 1}'
```

```python
await dm_run("delete_underlay", dataset="Huset", underlay=1)
```

```r
dm_run("delete_underlay", dataset = "Huset", underlay = 1)
```

### read_drawing_heights

Läser våningarnas nivåer, bjälklag, öppningarnas höjder och taket ur sektioner och fasader.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `drawing` (text): datamängden med PDF:en eller DXF-ritningen: id eller exakt namn.
- `file` (text, får utelämnas): ett av datamängdens dokument; null för alla.
- `pages` (lista, får utelämnas): sidorna att läsa, eller en DXF-fils ritningar räknade från vänster; null för dem som säger att de är en sektion eller fasad.
- `scale` (tal, får utelämnas): 100 för 1:100; null för den skala varje sida anger.

Svar: `pages`, `storeys`, `floors`, `roof`, `notes`, `steps`.

Exempel:

```sh
python tools/dataspatium.py run read_drawing_heights --args '{"dataset": "Huset", "drawing": "Husritningar", "file": null, "pages": null, "scale": null}'
```

```python
await dm_run("read_drawing_heights", dataset="Huset", drawing="Husritningar", file=None, pages=None, scale=None)
```

```r
dm_run("read_drawing_heights", dataset = "Huset", drawing = "Husritningar", file = NULL, pages = NULL, scale = NULL)
```

### read_drawing_parts

Läser byggdelar ur ett underlag: väggar, dörrar, fönster, pelare, hål i bjälklag, trappor, ramper, räcken, rum och nät.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `underlay` (heltal, får utelämnas): underlagets nummer, ur list_underlays; null när modellen har ett enda.
- `roles` (text, får utelämnas): vad lager och block är, som ett JSON-objekt {namn: roll} i stället för det namnen föreslår: wall, slab, space, column, grid, door, window, stair, label eller null för inget; ett block är door, window, column eller stair.
- `stairs` (text, får utelämnas): vad en person säger om funna trappor, som ett JSON-objekt {fyndets id: {"risers": antal steg från golv till golv, "reverse": true för att byta fot och topp, false när riktningen är rätt}}.
- `part` (heltal, får utelämnas): vilken av flera ritningar i filen; null för våningens.
- `join` (ja eller nej, får utelämnas): false läser bara det här bladet när våningen är delad på två; null sätter ihop dem.
- `wall_height` (tal, får utelämnas): meter; null för höjden till våningen ovanför, annars 3.
- `door_height` (tal, får utelämnas): meter; null för 2,1.
- `window_height` (tal, får utelämnas): meter; null för 1,2.
- `sill` (tal, får utelämnas): höjden under ett fönster i meter; null för 0,9.
- `slab_thickness` (tal, får utelämnas): meter; null för 0,25.
- `stair_rise` (tal, får utelämnas): trappans höjd i meter; null för höjden till våningen ovanför, annars 3.
- `leave_out` (lista, får utelämnas): fynd, med sina id, som inte ska vara med i stegen.
- `uncertain` (ja eller nej, får utelämnas): om också de osäkra fynden är med i stegen; null för ja.
- `heights_from` (text, får utelämnas): datamängden med PDF:en eller DXF-ritningen vars sektioner och fasader säger hur högt dörrarna och fönstren sitter, hur tjockt bjälklaget är och hur höga den översta våningens väggar är (ofta ritningen själv); null för att använda måtten som anges.

Svar: `underlay`, `storey`, `read_from`, `scale`, `scale_stated`, `scale_suggested`, `door_width`, `exact_mm`, `layers`, `parts`, `joined`, `not_joined`, `measures`, `counts`, `uncertain`, `finds`, `finds_cut`, `not_read`, `notes`, `steps`.

Exempel:

```sh
python tools/dataspatium.py run read_drawing_parts --args '{"dataset": "Huset", "underlay": 1, "roles": {"A-WALL": "wall"}, "wall_height": 2.7, "uncertain": false}'
```

```python
await dm_run("read_drawing_parts", dataset="Huset", underlay=1, roles={"A-WALL": "wall"}, wall_height=2.7, uncertain=False)
```

```r
dm_run("read_drawing_parts", dataset = "Huset", underlay = 1, roles = list(`A-WALL` = "wall"), wall_height = 2.7, uncertain = FALSE)
```

### read_drawing_look

Läser av linjer, fyllning och typsnitt på ett underlag.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `underlay` (heltal, får utelämnas): underlagets nummer, ur list_underlays; null när modellen har ett enda.
- `scale` (tal, får utelämnas): skalan modellens ritning ska ha, 100 för 1:100: behövs för texter och linjemönster i en DXF.

Svar: `underlay`, `drawing`, `look`, `text_height`, `font`, `walls_by_name`, `notes`.

Exempel:

```sh
python tools/dataspatium.py run read_drawing_look --args '{"dataset": "Huset", "underlay": 1}'
```

```python
await dm_run("read_drawing_look", dataset="Huset", underlay=1)
```

```r
dm_run("read_drawing_look", dataset = "Huset", underlay = 1)
```

### change_drawing_look

Ändrar linjer, fyllning och text på modellens ritningar.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `drawing` (text, får utelämnas): en ritning, med dess namn; null för alla.
- `look` (objekt, får utelämnas): så som read_drawing_look svarar.
- `look.cut` (tal, får utelämnas): bredden på linjerna för det som snittas, mm på pappret.
- `look.open` (tal, får utelämnas): bredden på snittade dörrar, fönster och räcken, mm.
- `look.seen` (tal, får utelämnas): bredden på det som syns, mm.
- `look.ink` (text, får utelämnas): linjernas färg, #rrggbb.
- `look.fill` (text, får utelämnas): det som fyller väggar och liknande där de snittas, oavsett material: `none`, `solid`, `lines`.
- `look.fill_color` (text, får utelämnas): fyllningens färg, #rrggbb.
- `look.angles` (lista, får utelämnas): en eller två vinklar för fyllningens linjer, grader.
- `look.spacing` (tal, får utelämnas): mellan fyllningens linjer, mm på pappret.
- `look.hatch` (tal, får utelämnas): bredden på fyllningens linjer, mm.
- `look.wide` (tal, får utelämnas): texternas bredd, 1 för appens eget typsnitt.
- `look.italic` (ja eller nej, får utelämnas): lutande texter.
- `text_height` (tal, får utelämnas): versalernas höjd, mm på papperet.
- `reset` (ja eller nej, får utelämnas): true tar bort utseendet.

Svar: `drawings`.

Exempel:

```sh
python tools/dataspatium.py run change_drawing_look --args '{"dataset": "Huset", "look": {"cut": 0.35, "fill": "solid", "fill_color": "#808080"}}'
```

```python
await dm_run("change_drawing_look", dataset="Huset", look={"cut": 0.35, "fill": "solid", "fill_color": "#808080"})
```

```r
dm_run("change_drawing_look", dataset = "Huset", look = list(cut = 0.35, fill = "solid", fill_color = "#808080"))
```

### list_ventilation_controls

Listar senaste och nästa ventilationskontroll (OVK) för alla modeller.

Läser; från nivån BIM och GIS.

Inga argument.

Svar: `controls`, `unread`.

Exempel:

```sh
python tools/dataspatium.py run list_ventilation_controls
```

```python
await dm_run("list_ventilation_controls")
```

```r
dm_run("list_ventilation_controls")
```

### list_type_libraries

Listar typbibliotek och typerna i dem.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `library` (text, får utelämnas): ett bibliotek ur det här kommandot, för att få dess typer.

Svar: `libraries`, `library`, `types`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run list_type_libraries --args '{"dataset": "Huset", "library": null}'
```

```python
await dm_run("list_type_libraries", dataset="Huset", library=None)
```

```r
dm_run("list_type_libraries", dataset = "Huset", library = NULL)
```

### read_section

Läser en paragraf i byggreglerna.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `rule` (text, får utelämnas): en regels id, som ramp-slope.
- `regulation` (text, får utelämnas): författningen, som BFS 2024:12.
- `paragraph` (text, får utelämnas): kapitel och paragraf, som 2-4.

Exempel:

```sh
python tools/dataspatium.py run read_section --args '{"rule": null, "regulation": "BFS 2024:12", "paragraph": "2-4"}'
```

```python
await dm_run("read_section", rule=None, regulation="BFS 2024:12", paragraph="2-4")
```

```r
dm_run("read_section", rule = NULL, regulation = "BFS 2024:12", paragraph = "2-4")
```

### search_bsdd

Söker klasser i de fria ordböckerna i bSDD.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `text` (text): orden att söka efter.
- `limit` (heltal, får utelämnas): hur många klasser som mest (10).

Svar: `classes`, `truncated`, `dictionaries`.

Exempel:

```sh
python tools/dataspatium.py run search_bsdd --args '{"text": "fire door", "limit": null}'
```

```python
await dm_run("search_bsdd", text="fire door", limit=None)
```

```r
dm_run("search_bsdd", text = "fire door", limit = NULL)
```

### render_view

Ritar en bild av modellen från en vy.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `view` (text, får utelämnas): vyn med namn (iso): `iso`, `top`, `front`, `back`, `left`, `right`, `bottom`.
- `azimuth` (tal, får utelämnas): grader medurs från modellens norr, sidan kameran tittar från.
- `elevation` (tal, får utelämnas): grader över horisonten (30).
- `storey` (text, får utelämnas): bara den här våningen.
- `ifc_class` (text, får utelämnas): bara den här IFC-klassen med dess underklasser, som IfcWall.
- `ids` (lista, får utelämnas): STEP-id eller GlobalId att markera, högst 500.
- `isolate` (ja eller nej, får utelämnas): rita bara objekten i ids.
- `projection` (text, får utelämnas): hur djupet ritas (perspective): `perspective`, `orthographic`.

Svar: `files`, `shows`, `count`, `image`.

Exempel:

```sh
python tools/dataspatium.py run render_view --args '{"dataset": "Huset", "view": "front", "azimuth": null, "elevation": null, "storey": null, "ifc_class": null, "ids": null, "isolate": null, "projection": null}'
```

```python
await dm_run("render_view", dataset="Huset", view="front", azimuth=None, elevation=None, storey=None, ifc_class=None, ids=None, isolate=None, projection=None)
```

```r
dm_run("render_view", dataset = "Huset", view = "front", azimuth = NULL, elevation = NULL, storey = NULL, ifc_class = NULL, ids = NULL, isolate = NULL, projection = NULL)
```

### render_section

Ritar en bild av en våningsplan eller en sektion.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `kind` (text): en vånings plan eller en lodrät sektion: `plan`, `section`.
- `storey` (text, får utelämnas): våningen; en plan behöver den.
- `cut_height` (tal, får utelämnas): meter över golvet där planen skärs (1,2).
- `axis` (text, får utelämnas): axeln som sektionen går längs (x): `x`, `y`.
- `at` (tal, får utelämnas): var sektionen ligger på den andra axeln, i meter (mitten).
- `start` (lista, får utelämnas): var sektionens linje börjar, [x, y] i meter.
- `end` (lista, får utelämnas): var sektionens linje slutar, [x, y] i meter.

Svar: `files`, `shows`, `count`, `levels`, `image`.

Exempel:

```sh
python tools/dataspatium.py run render_section --args '{"dataset": "Huset", "kind": "plan", "storey": "Plan 1", "cut_height": null, "axis": null, "at": null, "start": null, "end": null}'
```

```python
await dm_run("render_section", dataset="Huset", kind="plan", storey="Plan 1", cut_height=None, axis=None, at=None, start=None, end=None)
```

```r
dm_run("render_section", dataset = "Huset", kind = "plan", storey = "Plan 1", cut_height = NULL, axis = NULL, at = NULL, start = NULL, end = NULL)
```

## Planer, kartlager och ritningar

### query_plan

Läser en plan med ett av läsverktygen.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `tool` (text): ett läsverktyg, som get_plan_overview eller list_provisions.
- `arguments` (text, får utelämnas): dess argument som ett JSON-objekt, eller null.

Exempel:

```sh
python tools/dataspatium.py run query_plan --args '{"dataset": "Detaljplanen", "tool": "list_provisions", "arguments": {"kind": "anvandning"}}'
```

```python
await dm_run("query_plan", dataset="Detaljplanen", tool="list_provisions", arguments={"kind": "anvandning"})
```

```r
dm_run("query_plan", dataset = "Detaljplanen", tool = "list_provisions", arguments = list(kind = "anvandning"))
```

### check_plan_schema

Prövar en tysk plans fil mot egna schemafiler (XSD).

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): planen: datamängdens id eller exakta namn.
- `schemas_base64` (text): en ZIP med .xsd-filerna i sina mappar, som base64.
- `limit` (heltal, får utelämnas): högst så många avvikelser, null för 200.

Svar: `status`, `summary`, `namespace`, `schema_files`, `missing`, `unreadable`, `unresolved`, `findings`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run check_plan_schema --args '{"dataset": "Bebauungsplan", "schemas_base64": "UEsDBBQAAAAIAA==", "limit": 100}'
```

```python
await dm_run("check_plan_schema", dataset="Bebauungsplan", schemas_base64="UEsDBBQAAAAIAA==", limit=100)
```

```r
dm_run("check_plan_schema", dataset = "Bebauungsplan", schemas_base64 = "UEsDBBQAAAAIAA==", limit = 100)
```

### check_plan_changes

Prövar steg i en plan utan att ändra den.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.

Svar: `steps`, `wrong`, `preview`.

Exempel:

```sh
python tools/dataspatium.py run check_plan_changes --args '{"dataset": "Detaljplanen", "steps": [{"tool": "edit_provision", "objektid": "4b1c", "upper": 12}]}'
```

```python
await dm_run("check_plan_changes", dataset="Detaljplanen", steps=[{"tool": "edit_provision", "objektid": "4b1c", "upper": 12}])
```

```r
dm_run("check_plan_changes", dataset = "Detaljplanen", steps = list(list(tool = "edit_provision", objektid = "4b1c", upper = 12)))
```

### change_plan

Ändrar en plan med ett eller flera steg som ett ändringsset.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.
- `note` (text, får utelämnas): varför, i en mening som sparas med steget.

Svar: `done`, `steps`, `wrong`, `preview`.

Exempel:

```sh
python tools/dataspatium.py run change_plan --args '{"dataset": "Översiktsplanen", "steps": [{"tool": "edit_area", "objektid": "a12", "name": "Norra ängen"}], "note": "Nytt namn efter samrådet"}'
```

```python
await dm_run("change_plan", dataset="Översiktsplanen", steps=[{"tool": "edit_area", "objektid": "a12", "name": "Norra ängen"}], note="Nytt namn efter samrådet")
```

```r
dm_run("change_plan", dataset = "Översiktsplanen", steps = list(list(tool = "edit_area", objektid = "a12", name = "Norra ängen")), note = "Nytt namn efter samrådet")
```

### generate_plan_steps

Föreslår planbestämmelser ur en volymstudie.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen med volymen: datamängdens id eller exakta namn.
- `plan` (text, får utelämnas): detaljplanen som bestämmelserna gäller; null för en ny.

Svar: `dataset`, `plan`, `crs`, `ground`, `provisions`, `step_count`, `steps`.

Exempel:

```sh
python tools/dataspatium.py run generate_plan_steps --args '{"dataset": "Volymstudie", "plan": null}'
```

```python
await dm_run("generate_plan_steps", dataset="Volymstudie", plan=None)
```

```r
dm_run("generate_plan_steps", dataset = "Volymstudie", plan = NULL)
```

### check_plan_merge

Prövar att slå ihop två ändrade kopior av samma plan.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): planen som ändras: datamängdens id eller exakta namn.
- `copy` (text): den andra kopian, som inte ändras: datamängdens id eller exakta namn.
- `base` (text, får utelämnas): versionen som båda kopiorna utgår från: ett id ur bases; null för den närmaste.
- `choices` (text, får utelämnas): en sida för konflikterna, som ett JSON-objekt {"konfliktens nyckel": "ours" eller "theirs"}.
- `others` (text, får utelämnas): sidan för de konflikter som inte står i choices; null lämnar dem öppna: `ours`, `theirs`.

Svar: `bases`, `base`, `taken`, `taken_more`, `conflicts`, `conflicts_more`, `open`.

Exempel:

```sh
python tools/dataspatium.py run check_plan_merge --args '{"dataset": "Detaljplan för Kvarnen", "copy": "Kvarnen, kollegans kopia", "base": null, "choices": null, "others": null}'
```

```python
await dm_run("check_plan_merge", dataset="Detaljplan för Kvarnen", copy="Kvarnen, kollegans kopia", base=None, choices=None, others=None)
```

```r
dm_run("check_plan_merge", dataset = "Detaljplan för Kvarnen", copy = "Kvarnen, kollegans kopia", base = NULL, choices = NULL, others = NULL)
```

### merge_plans

Slår ihop två ändrade kopior av samma plan.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): planen som ändras: datamängdens id eller exakta namn.
- `copy` (text): den andra kopian, som inte ändras: datamängdens id eller exakta namn.
- `base` (text, får utelämnas): versionen som båda kopiorna utgår från: ett id ur bases; null för den närmaste.
- `choices` (text, får utelämnas): en sida för konflikterna, som ett JSON-objekt {"konfliktens nyckel": "ours" eller "theirs"}.
- `others` (text, får utelämnas): sidan för de konflikter som inte står i choices; null lämnar dem öppna: `ours`, `theirs`.

Svar: `done`, `rows`, `base`, `taken`, `taken_more`, `conflicts`, `conflicts_more`, `open`.

Exempel:

```sh
python tools/dataspatium.py run merge_plans --args '{"dataset": "Detaljplan för Kvarnen", "copy": "Kvarnen, kollegans kopia", "base": null, "choices": "{\"area:h:provision\": \"theirs\"}", "others": null}'
```

```python
await dm_run("merge_plans", dataset="Detaljplan för Kvarnen", copy="Kvarnen, kollegans kopia", base=None, choices="{\"area:h:provision\": \"theirs\"}", others=None)
```

```r
dm_run("merge_plans", dataset = "Detaljplan för Kvarnen", copy = "Kvarnen, kollegans kopia", base = NULL, choices = "{\"area:h:provision\": \"theirs\"}", others = NULL)
```

### query_layer

Läser ett kartlager med ett av läsverktygen.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `tool` (text): ett läsverktyg, som get_layer_overview eller list_features.
- `arguments` (text, får utelämnas): dess argument som ett JSON-objekt, eller null.

Exempel:

```sh
python tools/dataspatium.py run query_layer --args '{"dataset": "Vägar", "tool": "list_features", "arguments": {"contains": "Storgatan", "limit": 20}}'
```

```python
await dm_run("query_layer", dataset="Vägar", tool="list_features", arguments={"contains": "Storgatan", "limit": 20})
```

```r
dm_run("query_layer", dataset = "Vägar", tool = "list_features", arguments = list(contains = "Storgatan", limit = 20))
```

### check_layer_changes

Prövar steg i ett kartlager utan att ändra det.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.

Svar: `steps`, `wrong`, `preview`.

Exempel:

```sh
python tools/dataspatium.py run check_layer_changes --args '{"dataset": "Vägar", "steps": [{"tool": "set_values", "id": "3", "values": [{"field": "namn", "value": "Storgatan"}]}]}'
```

```python
await dm_run("check_layer_changes", dataset="Vägar", steps=[{"tool": "set_values", "id": "3", "values": [{"field": "namn", "value": "Storgatan"}]}])
```

```r
dm_run("check_layer_changes", dataset = "Vägar", steps = list(list(tool = "set_values", id = "3", values = list(list(field = "namn", value = "Storgatan")))))
```

### change_layer

Ändrar ett kartlager med ett eller flera steg som ett ändringsset.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; new-1, new-2 … betecknar det som tidigare steg gjort.
- `note` (text, får utelämnas): varför, i en mening som sparas med steget.

Svar: `done`, `steps`, `wrong`, `preview`.

Exempel:

```sh
python tools/dataspatium.py run change_layer --args '{"dataset": "Vägar", "steps": [{"tool": "set_values", "id": "3", "values": [{"field": "namn", "value": "Storgatan"}]}], "note": "Namnet rättat"}'
```

```python
await dm_run("change_layer", dataset="Vägar", steps=[{"tool": "set_values", "id": "3", "values": [{"field": "namn", "value": "Storgatan"}]}], note="Namnet rättat")
```

```r
dm_run("change_layer", dataset = "Vägar", steps = list(list(tool = "set_values", id = "3", values = list(list(field = "namn", value = "Storgatan")))), note = "Namnet rättat")
```

### check_drawing_changes

Prövar steg i en DXF-ritning utan att ändra den.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; ids är kolumnen id som den var före det första steget.

Svar: `steps`, `wrong`.

Exempel:

```sh
python tools/dataspatium.py run check_drawing_changes --args '{"dataset": "Plan 1", "steps": [{"tool": "move_objects", "ids": [4, 5], "dx": 100, "dy": 0}]}'
```

```python
await dm_run("check_drawing_changes", dataset="Plan 1", steps=[{"tool": "move_objects", "ids": [4, 5], "dx": 100, "dy": 0}])
```

```r
dm_run("check_drawing_changes", dataset = "Plan 1", steps = list(list(tool = "move_objects", ids = c(4, 5), dx = 100, dy = 0)))
```

### change_drawing

Ändrar en DXF-ritning med ett eller flera steg.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `steps` (text): stegen som en JSON-lista av {"tool": operationens namn, argumenten bredvid}; ids är kolumnen id som den var före det första steget.
- `note` (text, får utelämnas): varför, i en mening som sparas med steget.

Svar: `done`, `steps`, `wrong`, `objects`, `added`.

Exempel:

```sh
python tools/dataspatium.py run change_drawing --args '{"dataset": "Plan 1", "steps": [{"tool": "add_text", "at": [1000, 2000], "text": "Kök", "height": 200, "layer": "Text"}], "note": "Rummens namn"}'
```

```python
await dm_run("change_drawing", dataset="Plan 1", steps=[{"tool": "add_text", "at": [1000, 2000], "text": "Kök", "height": 200, "layer": "Text"}], note="Rummens namn")
```

```r
dm_run("change_drawing", dataset = "Plan 1", steps = list(list(tool = "add_text", at = c(1000, 2000), text = "Kök", height = 200, layer = "Text")), note = "Rummens namn")
```

### create_placed_scan

Lägger en skannad plankarta på plats med punktpar och säger felet i varje punkt.

Ändrar; från nivån BIM och GIS.

Argument:

- `plan` (text): planen: datamängdens id eller exakta namn.
- `sheet` (text): kartbladet: id eller exakt namn på en datamängd med bilder eller ett PDF-dokument.
- `file` (text, får utelämnas): bilden eller dokumentet i datamängden; null för det första.
- `page` (heltal, får utelämnas): PDF:ens sida; null för 1.
- `points` (lista): punkterna på bladet och samma punkter på marken: x och y som andelar av bildens bredd och höjd, 0–1, med öst och nord i meter; out: punkten räknas inte med.
- `points[].x` (tal)
- `points[].y` (tal)
- `points[].easting` (tal)
- `points[].northing` (tal)
- `points[].out` (ja eller nej, får utelämnas): true: punkten räknas inte med, och bara dess avstånd anges.
- `crs` (text, får utelämnas): punkternas koordinatsystem, till exempel EPSG:3006; null för planens eget.
- `transform` (text, får utelämnas): null för helmert: `helmert`, `affine`.
- `scale` (tal, får utelämnas): skalan som står på bladet, 1000 för 1:1000.
- `dpi` (tal, får utelämnas): bildpunkter per tum som pappret skannades med; för en PDF-sida är det känt.
- `accept_doubtful` (ja eller nej, får utelämnas): true: behåll kartan fast en punkt inte stämmer med de andra.

Svar: `placed`, `plan`, `sheet`, `file`, `page`, `crs`, `transform`, `points`, `mean_error`, `largest_error`, `doubtful_point`, `pixel`, `rotation`, `scale`, `uncertainty`, `raster`, `uncertain`.

Exempel:

```sh
python tools/dataspatium.py run create_placed_scan --args '{"plan": "Stadsplanen", "sheet": "Plankartor", "points": [{"x": 0.12, "y": 0.81, "easting": 674010.2, "northing": 6580020.5}, {"x": 0.86, "y": 0.79, "easting": 674310.8, "northing": 6580031.1}, {"x": 0.84, "y": 0.15, "easting": 674305.4, "northing": 6580292.7}], "scale": 1000}'
```

```python
await dm_run("create_placed_scan", plan="Stadsplanen", sheet="Plankartor", points=[{"x": 0.12, "y": 0.81, "easting": 674010.2, "northing": 6580020.5}, {"x": 0.86, "y": 0.79, "easting": 674310.8, "northing": 6580031.1}, {"x": 0.84, "y": 0.15, "easting": 674305.4, "northing": 6580292.7}], scale=1000)
```

```r
dm_run("create_placed_scan", plan = "Stadsplanen", sheet = "Plankartor", points = list(list(x = 0.12, y = 0.81, easting = 674010.2, northing = 6580020.5), list(x = 0.86, y = 0.79, easting = 674310.8, northing = 6580031.1), list(x = 0.84, y = 0.15, easting = 674305.4, northing = 6580292.7)), scale = 1000)
```

### find_scan_areas

Hittar ytorna på en plankarta som ligger på plats, som förslag som en person jämför med kartan.

Ändrar; från nivån BIM och GIS.

Argument:

- `plan` (text): planen: datamängdens id eller exakta namn.
- `sheet` (text, får utelämnas): bladet: datamängden det kom ur eller kartan på plats; null för det enda.
- `file` (text, får utelämnas): bladets fil, när datamängden har flera.
- `page` (heltal, får utelämnas): PDF:ens sida, när flera ligger på plats.
- `lines` (text, får utelämnas): vilka linjer som delar en detaljplans karta: alla, bara de breda eller inga (bara färgerna); null för alla: `all`, `wide`, `none`.
- `least_area` (tal, får utelämnas): den minsta ytan (m²); null för appens egen.
- `limit` (heltal, får utelämnas): hur många som svaret har, högst 200 (50 om inget anges).

Svar: `plan`, `by`, `count`, `truncated`, `crs`, `areas`, `not_kept`, `next`.

Exempel:

```sh
python tools/dataspatium.py run find_scan_areas --args '{"plan": "Stadsplanen", "lines": "all", "least_area": 20}'
```

```python
await dm_run("find_scan_areas", plan="Stadsplanen", lines="all", least_area=20)
```

```r
dm_run("find_scan_areas", plan = "Stadsplanen", lines = "all", least_area = 20)
```

### read_provisions

Läser bestämmelserna ur en gammal plans handlingar, med vad de kan vara i dag och hur säkert det är.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `plan` (text): planen: datamängdens id eller exakta namn.
- `source` (text): det som läses: id eller exakt namn på en datamängd med ett dokument eller bilder.
- `file` (text, får utelämnas): dokumentet eller bilden i datamängden; null för den första.
- `pages` (text, får utelämnas): PDF:ens sidor, som 1-3, 5; null för alla, högst 40 åt gången.
- `day` (text, får utelämnas): planens dag, som 1965-06-10; null för dagen då planen antogs eller fick laga kraft.
- `limit` (heltal, får utelämnas): hur många som svaret har, högst 200 (50 om inget anges).

Svar: `plan`, `source`, `day`, `found`, `pages`, `count`, `truncated`, `provisions`, `uncertain`, `next`.

Exempel:

```sh
python tools/dataspatium.py run read_provisions --args '{"plan": "Stadsplanen", "source": "Planbestämmelserna", "pages": "1-2", "day": "1965-06-10"}'
```

```python
await dm_run("read_provisions", plan="Stadsplanen", source="Planbestämmelserna", pages="1-2", day="1965-06-10")
```

```r
dm_run("read_provisions", plan = "Stadsplanen", source = "Planbestämmelserna", pages = "1-2", day = "1965-06-10")
```

### compute_earthworks

Räknar schakt och fyllning för ytor eller byggnader mot marken.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): ytorna: ett kartlager med polygoner, eller en byggnadsmodell vars byggnader tas.
- `ground` (text): marken: en datamängd med höjder (höjdraster, punkter, en yta eller ett punktmoln).
- `level` (tal, får utelämnas): nivån att schakta och fylla till, i meter i markens höjdsystem; null för ytans egen eller massbalans.
- `level_column` (text, får utelämnas): lagrets kolumn med en nivå för varje yta, som går före level.
- `planned` (text, får utelämnas): planerad mark i stället för nivåer: en annan datamängd med höjder, eller en modell med sin färdiga mark.
- `plots` (text, får utelämnas): ett lager vars polygoner volymerna delas upp på, till exempel tomter.
- `factor` (tal, får utelämnas): hur stor plats det schaktade tar löst mot dess volym i marken; null för inte uträknat, och antas aldrig.
- `limit` (heltal, får utelämnas): högst så många ytor och tomter i listan (100); summan har alla.

Svar: `dataset`, `ground`, `total`, `basis`, `areas`, `plots`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run compute_earthworks --args '{"dataset": "Terrasser", "ground": "Höjder", "level": 52.3, "level_column": null, "planned": null, "plots": "Tomter", "factor": 1.3, "limit": null}'
```

```python
await dm_run("compute_earthworks", dataset="Terrasser", ground="Höjder", level=52.3, level_column=None, planned=None, plots="Tomter", factor=1.3, limit=None)
```

```r
dm_run("compute_earthworks", dataset = "Terrasser", ground = "Höjder", level = 52.3, level_column = NULL, planned = NULL, plots = "Tomter", factor = 1.3, limit = NULL)
```

### create_earthworks_layer

Sparar schakt och fyllning som ett kartlager, även som bild.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): ytorna: ett kartlager med polygoner, eller en byggnadsmodell vars byggnader tas.
- `ground` (text): marken: en datamängd med höjder (höjdraster, punkter, en yta eller ett punktmoln).
- `level` (tal, får utelämnas): nivån att schakta och fylla till, i meter i markens höjdsystem; null för ytans egen eller massbalans.
- `level_column` (text, får utelämnas): lagrets kolumn med en nivå för varje yta, som går före level.
- `planned` (text, får utelämnas): planerad mark i stället för nivåer: en annan datamängd med höjder, eller en modell med sin färdiga mark.
- `plots` (text, får utelämnas): ett lager vars polygoner volymerna delas upp på, till exempel tomter.
- `factor` (tal, får utelämnas): hur stor plats det schaktade tar löst mot dess volym i marken; null för inte uträknat, och antas aldrig.
- `picture` (ja eller nej, får utelämnas): true för en bild av djupen också, att lägga på kartan.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.

Svar: `id`, `name`, `rows`, `picture`, `dataset`, `ground`, `total`, `basis`.

Exempel:

```sh
python tools/dataspatium.py run create_earthworks_layer --args '{"dataset": "Terrasser", "ground": "Höjder", "level": 52.3, "level_column": null, "planned": null, "plots": null, "factor": null, "picture": true, "name": null}'
```

```python
await dm_run("create_earthworks_layer", dataset="Terrasser", ground="Höjder", level=52.3, level_column=None, planned=None, plots=None, factor=None, picture=True, name=None)
```

```r
dm_run("create_earthworks_layer", dataset = "Terrasser", ground = "Höjder", level = 52.3, level_column = NULL, planned = NULL, plots = NULL, factor = NULL, picture = TRUE, name = NULL)
```

### create_layer_from_drawing

Gör en DXF-ritning till ett kartlager.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): ritningen: datamängdens id eller exakta namn.
- `crs` (text, får utelämnas): ritningens koordinatsystem, till exempel EPSG:3006, eller null för det som den anger eller passar i.
- `unit` (text, får utelämnas): ritningens enhet, eller null för den som den anger eller passar med: `mm`, `cm`, `dm`, `m`, `km`, `in`, `ft`, `yd`.
- `without_layers` (lista, får utelämnas): ritningens lager som ska utelämnas, med sina namn.
- `name` (text, får utelämnas): den nya datamängdens namn, eller null för appens eget.

Svar: `id`, `name`, `rows`, `crs`, `crs_from`, `unit`, `unit_from`.

Exempel:

```sh
python tools/dataspatium.py run create_layer_from_drawing --args '{"dataset": "Grundkarta", "crs": "EPSG:3006", "unit": null, "without_layers": ["Text"], "name": null}'
```

```python
await dm_run("create_layer_from_drawing", dataset="Grundkarta", crs="EPSG:3006", unit=None, without_layers=["Text"], name=None)
```

```r
dm_run("create_layer_from_drawing", dataset = "Grundkarta", crs = "EPSG:3006", unit = NULL, without_layers = list("Text"), name = NULL)
```

### find_place

Söker en ort eller adress på kartan.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `text` (text): orten, eller en adress där tjänsten har adresser.

Svar: `places`, `addresses`.

Exempel:

```sh
python tools/dataspatium.py run find_place --args '{"text": "Örebro"}'
```

```python
await dm_run("find_place", text="Örebro")
```

```r
dm_run("find_place", text = "Örebro")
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

```python
await dm_run("create_chart", dataset="Befolkning", name="Per kommun", type="bar", x="kommun", y="antal")
```

```r
dm_run("create_chart", dataset = "Befolkning", name = "Per kommun", type = "bar", x = "kommun", y = "antal")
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

```python
await dm_run("create_map", dataset="Skolor", name="Skolorna", basemap="none")
```

```r
dm_run("create_map", dataset = "Skolor", name = "Skolorna", basemap = "none")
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

```python
await dm_run("add_map_layer", chart="Skolorna", dataset="Vägar")
```

```r
dm_run("add_map_layer", chart = "Skolorna", dataset = "Vägar")
```

### change_map

Ändrar en sparad karta: färg efter värde, etiketter, teckenförklaring, lagrens ordning, utsnitt och skala.

Ändrar; från nivån BIM och GIS.

Argument:

- `chart` (text): kartans id eller exakta namn.
- `name` (text, får utelämnas): ett nytt namn.
- `basemap` (text, får utelämnas): none (ingen) eller osm (OpenStreetMap): `none`, `osm`.
- `legend` (ja eller nej, får utelämnas)
- `height` (heltal, får utelämnas): kartans höjd (px).
- `view` (objekt, får utelämnas): det som visas: bounds (väster, söder, öster, norr), eller center (longitud, latitud) med scale (10000 för 1:10 000), eller bara scale kring samma mitt; crs när koordinaterna inte är grader; all: true visar allt.
- `view.bounds` (lista, får utelämnas): väst, syd, öst, nord.
- `view.center` (lista, får utelämnas): longitud och latitud, eller öst och nord med crs.
- `view.scale` (tal, får utelämnas): 10000 för 1:10 000.
- `view.crs` (text, får utelämnas): koordinaternas system, som EPSG:3006; null för grader.
- `view.all` (ja eller nej, får utelämnas): true: ingen sparad del, allt visas.
- `order` (lista, får utelämnas): lagren uppifrån och ned; de som inte nämns ligger kvar under.
- `layers` (lista, får utelämnas): lagren som ändras: layer (namn, id eller plats uppifrån), color_by (kolumnen som ger färgen), mode (category, graduated eller plan_symbols), classes, values (egna färger och texter i teckenförklaringen), label (kolumnen som skrivs ut), opacity, visible, remove med mera.
- `layers[].layer` (text): lagrets namn, dess id eller dess plats uppifrån, som 1.
- `layers[].name` (text, får utelämnas): ett nytt namn.
- `layers[].remove` (ja eller nej, får utelämnas): true: ta bort lagret ur kartan; dess datamängd blir kvar.
- `layers[].visible` (ja eller nej, får utelämnas)
- `layers[].color_by` (text, får utelämnas): kolumnen vars värden ger färgerna; en tom text för en enda färg.
- `layers[].mode` (text, får utelämnas): null: graduated för tal, annars category. plan_symbols: en översiktsplans egna symboler: `category`, `graduated`, `plan_symbols`.
- `layers[].classes` (heltal, får utelämnas): hur många klasser tal delas in i.
- `layers[].values` (lista, får utelämnas): egna färger och texter i teckenförklaringen: value för en kategori, from och to för en klass av tal.
- `layers[].values[].value` (text, tal, ja eller nej, får utelämnas)
- `layers[].values[].from` (tal, får utelämnas)
- `layers[].values[].to` (tal, får utelämnas)
- `layers[].values[].color` (text, får utelämnas)
- `layers[].values[].label` (text, får utelämnas)
- `layers[].label` (text, får utelämnas): kolumnen som skrivs vid varje objekt på kartan och i dess bild, där en etikett inte hamnar på en annan; en tom text för ingen.
- `layers[].designations` (ja eller nej, får utelämnas): plan_symbols: markanvändningens beteckningar skrivs också.
- `layers[].color` (text, får utelämnas): en färg, som #2b6cb0.
- `layers[].opacity` (tal, får utelämnas): 0 till 1: fyllningen, eller ett helt bildlager.
- `layers[].weight` (tal, får utelämnas): linjens bredd (px).
- `layers[].radius` (tal, får utelämnas): en punkts radie (px).

Svar: `id`, `name`, `basemap`, `legend`, `height`, `view`, `layers`.

Exempel:

```sh
python tools/dataspatium.py run change_map --args '{"chart": "Skolorna", "legend": true, "view": {"center": [16.55, 59.61], "scale": 20000}, "layers": [{"layer": "Skolor", "color_by": "elever", "mode": "graduated", "classes": 4, "label": "namn"}]}'
```

```python
await dm_run("change_map", chart="Skolorna", legend=True, view={"center": [16.55, 59.61], "scale": 20000}, layers=[{"layer": "Skolor", "color_by": "elever", "mode": "graduated", "classes": 4, "label": "namn"}])
```

```r
dm_run("change_map", chart = "Skolorna", legend = TRUE, view = list(center = c(16.55, 59.61), scale = 20000), layers = list(list(layer = "Skolor", color_by = "elever", mode = "graduated", classes = 4, label = "namn")))
```

### render_chart

Ritar ett sparat diagram som en fil.

Läser.

Argument:

- `chart` (text): diagrammets id eller namn.
- `format` (text): filformat: `png`, `svg`, `pdf`.
- `group_column` (text, får utelämnas): kolumn som ger ett diagram per värde.

Svar: `done`, `files`, `problems`, `image`.

Exempel:

```sh
python tools/dataspatium.py run render_chart --args '{"chart": "Per kommun", "format": "png"}'
```

```python
await dm_run("render_chart", chart="Per kommun", format="png")
```

```r
dm_run("render_chart", chart = "Per kommun", format = "png")
```

### render_map

Ritar en plan, ett lager eller en DXF-ritning som bild, hela eller ett utsnitt.

Läser; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `bounds` (lista, får utelämnas): utsnittet, [minsta x, minsta y, största x, största y]: meter i koordinatsystemet som svaret anger, grader (longitud, latitud) eller en DXF:s egna enheter; null för hela.
- `background` (text, får utelämnas): ett raster att lägga under: datamängdens id eller exakta namn.

Svar: `file`, `bounds`, `crs`, `unit`, `units_per_pixel`, `note`, `image`.

Exempel:

```sh
python tools/dataspatium.py run render_map --args '{"dataset": "Detaljplanen", "bounds": [674100, 6580200, 674300, 6580350], "background": null}'
```

```python
await dm_run("render_map", dataset="Detaljplanen", bounds=[674100, 6580200, 674300, 6580350], background=None)
```

```r
dm_run("render_map", dataset = "Detaljplanen", bounds = c(674100, 6580200, 674300, 6580350), background = NULL)
```

### render_page

Ritar en sida i en PDF eller en bild i arbetsytan, hela eller ett utsnitt.

Läser.

Argument:

- `dataset` (text): ett dokument eller en bildsamling: datamängdens id eller exakta namn, från list_datasets.
- `file` (text, får utelämnas): filens namn i datamängden (den första).
- `page` (heltal, får utelämnas): sidan i PDF:en (1).
- `bounds` (lista, får utelämnas): utsnittet, [vänster, nederkant, höger, överkant] i mm på sidan eller i bildens pixlar; null för hela.

Svar: `file`, `shows`, `page`, `pages`, `size`, `bounds`, `unit`, `units_per_pixel`, `image`.

Exempel:

```sh
python tools/dataspatium.py run render_page --args '{"dataset": "Ritningarna", "file": null, "page": 2, "bounds": [0, 0, 200, 150]}'
```

```python
await dm_run("render_page", dataset="Ritningarna", file=None, page=2, bounds=[0, 0, 200, 150])
```

```r
dm_run("render_page", dataset = "Ritningarna", file = NULL, page = 2, bounds = c(0, 0, 200, 150))
```

### create_model_dashboard

Gör en färdig översikt av en modell.

Ändrar; från nivån BIM och GIS.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `dashboard`, `name`, `charts`, `figures`, `renewed`, `without_figures`, `gross_volumes`.

Exempel:

```sh
python tools/dataspatium.py run create_model_dashboard --args '{"dataset": "Hus A"}'
```

```python
await dm_run("create_model_dashboard", dataset="Hus A")
```

```r
dm_run("create_model_dashboard", dataset = "Hus A")
```

### create_height_profile

Gör en höjdprofil längs linjer, med diagram.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `dataset` (text): datamängden med linjerna: id eller exakt namn.
- `column` (text, får utelämnas): kolumnen med geometrierna, eller null för den troligaste.
- `label` (text, får utelämnas): kolumnen som namnger linjerna, eller null för deras radnummer.
- `rows` (heltal, får utelämnas): hur många rader uppifrån, eller null för bara den första.
- `step` (tal, får utelämnas): meter mellan punkterna, eller null för 10.

Svar: `id`, `name`, `chart`, `lines`, `points`, `with_height`.

Exempel:

```sh
python tools/dataspatium.py run create_height_profile --args '{"dataset": "Vägmitt", "column": "geometri", "label": "namn", "rows": 2, "step": 10}'
```

```python
await dm_run("create_height_profile", dataset="Vägmitt", column="geometri", label="namn", rows=2, step=10)
```

```r
dm_run("create_height_profile", dataset = "Vägmitt", column = "geometri", label = "namn", rows = 2, step = 10)
```

### create_dashboard

Skapar och sparar en dashboard av sparade diagram.

Ändrar.

Argument:

- `name` (text): dashboardens namn.
- `charts` (lista): diagrammen med id eller exakt namn, i ordning.
- `columns` (heltal, får utelämnas): hur många diagram bredvid varandra, 1 till 3; null är 2.
- `filters` (lista, får utelämnas): kolumner att filtrera alla diagrammen på, eller null.
- `description` (text, får utelämnas): vad den visar, eller null.

Svar: `id`, `name`, `charts`.

Exempel:

```sh
python tools/dataspatium.py run create_dashboard --args '{"name": "Månaden", "charts": ["Per kommun"], "columns": 2}'
```

```python
await dm_run("create_dashboard", name="Månaden", charts=["Per kommun"], columns=2)
```

```r
dm_run("create_dashboard", name = "Månaden", charts = list("Per kommun"), columns = 2)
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

```python
await dm_run("render_dashboard", dashboard="Månaden")
```

```r
dm_run("render_dashboard", dashboard = "Månaden")
```

## Dokument

### read_picture_text

Läser texten i bilder och skannade sidor, på den egna datorn.

Ändrar.

Argument:

- `dataset` (text): ett dokument eller en bildsamling: datamängdens id eller exakta namn, från list_datasets.
- `files` (lista, får utelämnas): bara de här filerna i datamängden, med namn; null för alla.
- `language` (text, får utelämnas): textens språk; null för appens. Engelska läses jämte: `sv`, `da`, `de`, `nb`, `nn`, `fi`, `is`, `en`.
- `limit` (heltal, får utelämnas): hur många tecken av texten som svaras (4000).

Svar: `dataset`, `language`, `files`, `text`, `truncated`, `left`, `uncertain`.

Exempel:

```sh
python tools/dataspatium.py run read_picture_text --args '{"dataset": "Skannade protokoll", "files": null, "language": "sv"}'
```

```python
await dm_run("read_picture_text", dataset="Skannade protokoll", files=None, language="sv")
```

```r
dm_run("read_picture_text", dataset = "Skannade protokoll", files = NULL, language = "sv")
```

### create_document

Sparar en dokumentmall.

Ändrar.

Argument:

- `name` (text): mallens namn.
- `body` (text): mallen: Markdown med taggar.

Svar: `id`, `name`.

Exempel:

```sh
python tools/dataspatium.py run create_document --args '{"name": "Rapport", "body": "# {{datamangd}}\n\n{{antal_rader}} rader.\n\n{{#tabell}}{{/tabell}}\n\n{{diagram \"Per kommun\"}}"}'
```

```python
await dm_run("create_document", name="Rapport", body="# {{datamangd}}\n\n{{antal_rader}} rader.\n\n{{#tabell}}{{/tabell}}\n\n{{diagram \"Per kommun\"}}")
```

```r
dm_run("create_document", name = "Rapport", body = "# {{datamangd}}\n\n{{antal_rader}} rader.\n\n{{#tabell}}{{/tabell}}\n\n{{diagram \"Per kommun\"}}")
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

```python
await dm_run("generate_document", document="Rapport", dataset="Befolkning", format="docx")
```

```r
dm_run("generate_document", document = "Rapport", dataset = "Befolkning", format = "docx")
```

## Filer

### import_file

Läser in en fil, en text eller en webbadress som datamängd.

Ändrar.

Argument:

- `name` (text, får utelämnas): filens namn med ändelse, till exempel kommuner.csv; datamängden får namn efter den.
- `address` (text, får utelämnas): en webbadress (https) att hämta filen från.
- `text` (text, får utelämnas): innehållet som text, till exempel CSV, JSON eller IFC.
- `content_base64` (text, får utelämnas): innehållet i vilken fil som helst som base64, högst 64 MB.

Svar: `datasets`, `notes`, `skipped`.

Exempel:

```sh
python tools/dataspatium.py run import_file --args '{"name": "kommuner.csv", "text": "kommun;antal\nAle;10\nBorås;3"}'
```

```python
await dm_run("import_file", name="kommuner.csv", text="kommun;antal\nAle;10\nBorås;3")
```

```r
dm_run("import_file", name = "kommuner.csv", text = "kommun;antal\nAle;10\nBorås;3")
```

### export_dataset

Skriver en datamängd som en fil.

Ändrar.

Argument:

- `dataset` (text): datamängdens id eller exakta namn, ur list_datasets.
- `format` (text): filformat; original: filen som den lästes in, oförändrad; plan-xplan: en tysk plan med ändringarna som gjorts i appen; bcf: en datamängd med ärenden, med kommentarer och bilder, som personen granskar när filen skrivs; de som hör till ett slag (modell-, plan-, raster- och grafformat) bara för en datamängd av det slaget, och felet räknar upp vad den här har: `xlsx`, `csv`, `pdf`, `ods`, `json`, `geojson`, `kml`, `gpx`, `gpkg`, `dxf`, `xml`, `sqlite`, `datapackage`, `dcat`, `quality`, `bcf`, `parquet`, `sav`, `dta`, `rds`, `graphml`, `gexf`, `graph-json`, `cypher`, `graph-csv`, `ifcx-original`, `document-originals`, `document-text`, `images-zip`, `images-sheet`, `plan-sheet`, `plan-sheet-svg`, `plan-provisions`, `plan-description`, `plan-interpretation`, `plan-original`, `plan-xplan`, `plan-delivery`, `plan-detaljplan`, `plan-oversiktsplan`, `model-original`, `model-view-reference`, `model-view-transfer`, `model-ifczip`, `model-ifcxml`, `model-ifcjson`, `model-selection`, `model-storeys`, `model-landxml`, `model-properties`, `model-quantities`, `model-svg`, `model-pdf`, `model-quantities-xlsx`, `model-glb`, `model-glb-elements`, `model-obj`, `model-stl`, `model-usdz`, `model-3mf`, `model-drawings`, `model-drawings-svg`, `model-drawings-dxf`, `model-drawings-bonsai`, `model-bip`, `model-trafikverket`, `model-cityjson`, `model-byggnad`, `model-control-plan`, `model-ifcx-changes`, `model-ifcx-layers`, `raster-original`, `raster-image`, `ids-original`, `schedule-pdf`, `original`.
- `sheets` (lista, får utelämnas): bara de här av en modells ritblad, med numret som list_sheets ger, för formaten model-drawings, model-drawings-svg och model-drawings-dxf; null för alla.
- `storeys` (lista, får utelämnas): bara de här våningarna, med namn: bladen med en plan av dem, för samma format, eller IFC-filerna i model-storeys, en per våning; null för alla.
- `paper` (text, får utelämnas): papperet, för en modells ritblad (A3, A2 eller A1) och för plan-sheet; null för varje blads eget.
- `scale` (heltal, får utelämnas): skalan, 50 för 1:50, för en modells ritblad och för plan-sheet; null för varje blads egen.

Svar: `done`, `files`, `problems`.

Exempel:

```sh
python tools/dataspatium.py run export_dataset --args '{"dataset": "Befolkning", "format": "xlsx"}'
```

```python
await dm_run("export_dataset", dataset="Befolkning", format="xlsx")
```

```r
dm_run("export_dataset", dataset = "Befolkning", format = "xlsx")
```

### list_ai_log

Listar det som AI:n och program utifrån har gjort i appen.

Läser.

Argument:

- `limit` (heltal, får utelämnas): högst så många rader, 200 eller färre (50).

Svar: `entries`, `total`, `removed_before`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_ai_log --args '{"limit": 20}'
```

```python
await dm_run("list_ai_log", limit=20)
```

```r
dm_run("list_ai_log", limit = 20)
```

### list_files

Listar filerna som kommandona har gjort.

Läser.

Inga argument.

Svar: `files`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run list_files
```

```python
await dm_run("list_files")
```

```r
dm_run("list_files")
```

### fetch_file

Lämnar ut en fil som ett kommando har gjort.

Ändrar.

Argument:

- `file` (text): filens exakta namn, ur list_files.

Svar: `name`, `type`, `size`, `encoding`, `content`, `changed_in_review`.

Exempel:

```sh
python tools/dataspatium.py run fetch_file --args '{"file": "Befolkning.xlsx"}'
```

```python
await dm_run("fetch_file", file="Befolkning.xlsx")
```

```r
dm_run("fetch_file", file = "Befolkning.xlsx")
```

### export_package

Packar datamängder i ett paket att dela.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `datasets` (lista, får utelämnas): datamängdernas id eller exakta namn, eller null för alla.
- `name` (text, får utelämnas): paketets namn.
- `message` (text, får utelämnas): ett meddelande till den som öppnar det.

Svar: `files`, `datasets`.

Exempel:

```sh
python tools/dataspatium.py run export_package --args '{"datasets": ["Huset"], "name": "Bygglov", "message": null}'
```

```python
await dm_run("export_package", datasets=["Huset"], name="Bygglov", message=None)
```

```r
dm_run("export_package", datasets = list("Huset"), name = "Bygglov", message = NULL)
```

### export_logbook

Skapar byggnadens loggbok som filer.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `formats` (lista, får utelämnas): filerna som görs: docx, pdf eller html att läsa, xlsx, csv eller json som data, icdd en länkad container (ISO 21597) med allt och det som ligger bredvid; null för docx.
- `name` (text, får utelämnas): byggnadens namn i loggboken, null för modellens.
- `with_model` (ja eller nej, får utelämnas): om IFC-filen ligger i containern (true).
- `with_datasets` (lista, får utelämnas): andra datamängder som följer med i containern, till exempel en underhållstabell: id eller exakta namn.
- `control_plan` (ja eller nej, får utelämnas): om kontrollplanens punkter och deras bilagor följer med (true).
- `consumption` (ja eller nej, får utelämnas): om byggnadens förbrukning per år och månad följer med (false): en enda bostads kan vara personuppgifter, så fråga personen.

Svar: `files`, `products`, `materials`, `hazards`, `documents`, `missing`, `waiting_steps`.

Exempel:

```sh
python tools/dataspatium.py run export_logbook --args '{"dataset": "Huset", "formats": ["docx", "icdd"], "with_datasets": ["Underhållsplan"]}'
```

```python
await dm_run("export_logbook", dataset="Huset", formats=["docx", "icdd"], with_datasets=["Underhållsplan"])
```

```r
dm_run("export_logbook", dataset = "Huset", formats = c("docx", "icdd"), with_datasets = list("Underhållsplan"))
```

### export_logbook_calendar

Skapar en kalenderfil med dagarna i byggnadens loggbok.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `files`, `days`, `past`.

Exempel:

```sh
python tools/dataspatium.py run export_logbook_calendar --args '{"dataset": "Huset"}'
```

```python
await dm_run("export_logbook_calendar", dataset="Huset")
```

```r
dm_run("export_logbook_calendar", dataset = "Huset")
```

### export_ventilation_basis

Skapar ett underlag till ventilationskontrollen (OVK) som PDF.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `files`, `sheets`, `drawings`, `papers`.

Exempel:

```sh
python tools/dataspatium.py run export_ventilation_basis --args '{"dataset": "Huset"}'
```

```python
await dm_run("export_ventilation_basis", dataset="Huset")
```

```r
dm_run("export_ventilation_basis", dataset = "Huset")
```

## Flöden

### create_flow

Skapar och sparar ett flöde av kommandon.

Ändrar.

Argument:

- `name` (text): flödets namn.
- `steps` (text): stegen som en JSON-lista.
- `description` (text, får utelämnas): vad flödet gör, eller null.
- `continue_on_error` (ja eller nej, får utelämnas): fortsätt efter ett steg som misslyckas; null är nej. Ett steg som personen säger nej till avslutar alltid flödet.

Svar: `id`, `name`, `steps`, `asks`.

Exempel:

```sh
python tools/dataspatium.py run create_flow --args '{"name": "Månadsexport", "steps": [{"type": "command", "params": {"command": "export_dataset", "args": {"dataset": "Befolkning", "format": "csv"}}}]}'
```

```python
await dm_run("create_flow", name="Månadsexport", steps=[{"type": "command", "params": {"command": "export_dataset", "args": {"dataset": "Befolkning", "format": "csv"}}}])
```

```r
dm_run("create_flow", name = "Månadsexport", steps = list(list(type = "command", params = list(command = "export_dataset", args = list(dataset = "Befolkning", format = "csv")))))
```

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

```python
await dm_run("run_flow", flow="Månadsrapport")
```

```r
dm_run("run_flow", flow = "Månadsrapport")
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

```python
await dm_run("run_plan", name="Två läsningar", steps=[{"type": "command", "params": {"command": "list_datasets", "args": {}}}])
```

```r
dm_run("run_plan", name = "Två läsningar", steps = list(list(type = "command", params = list(command = "list_datasets", args = list()))))
```

### check_flow

Prövar en plan med många kommandon utan att köra den.

Läser.

Argument:

- `steps` (text, får utelämnas): stegen som en JSON-lista, som i run_plan.
- `flow` (text, får utelämnas): eller ett sparat flöde: dess id eller namn.
- `preview` (ja eller nej, får utelämnas): pröva också stegen i change_model på en kopia av modellen (kräver appens Python, som startar efter personens ja).

Svar: `ok`, `wrong`, `unsure`, `waits`, `commands`, `changes`, `steps`.

Exempel:

```sh
python tools/dataspatium.py run check_flow --args '{"steps": [{"type": "command", "params": {"command": "read_rows", "args": {"dataset": "Kommuner"}}}], "flow": null, "preview": null}'
```

```python
await dm_run("check_flow", steps=[{"type": "command", "params": {"command": "read_rows", "args": {"dataset": "Kommuner"}}}], flow=None, preview=None)
```

```r
dm_run("check_flow", steps = list(list(type = "command", params = list(command = "read_rows", args = list(dataset = "Kommuner")))), flow = NULL, preview = NULL)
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

```python
await dm_run("run_script", script="Rensa")
```

```r
dm_run("run_script", script = "Rensa")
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

```python
await dm_run("run_r", code="nrow(dm_read(\"Befolkning\"))")
```

```r
dm_run("run_r", code = "nrow(dm_read(\"Befolkning\"))")
```

### start_python

Startar appens Python.

Ändrar.

Argument:

- `reason` (text, får utelämnas): varför, i en mening, som visas för personen.

Svar: `running`, `version`.

Exempel:

```sh
python tools/dataspatium.py run start_python --args '{"reason": null}'
```

```python
await dm_run("start_python", reason=None)
```

```r
dm_run("start_python", reason = NULL)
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

```python
await dm_run("run_python", code="print(len(dm_read(\"Befolkning\")))")
```

```r
dm_run("run_python", code = "print(len(dm_read(\"Befolkning\")))")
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

```python
await dm_run("cde_list_sources")
```

```r
dm_run("cde_list_sources")
```

### cde_list_projects

Listar en servers projekt.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; hette `cde_projects`.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.

Svar: `projects`, `withheld`.

Exempel:

```sh
python tools/dataspatium.py run cde_list_projects --args '{"source": "Dataregium"}'
```

```python
await dm_run("cde_list_projects", source="Dataregium")
```

```r
dm_run("cde_list_projects", source = "Dataregium")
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

```python
await dm_run("cde_list_topics", source="Dataregium", project="Bygglov")
```

```r
dm_run("cde_list_topics", source = "Dataregium", project = "Bygglov")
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

```python
await dm_run("cde_list_files", source="Dataregium", project="Bygglov")
```

```r
dm_run("cde_list_files", source = "Dataregium", project = "Bygglov")
```

### cde_list_versions

Läser en fils historik på servern: versionerna, vad de byggde på och vad avsändaren skrev.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `file` (text): filens exakta namn eller dokument-id.
- `limit` (heltal, får utelämnas): hur många punkter i historiken, nyast först (20, högst 100).

Svar: `file`, `document_id`, `entries`, `total`, `truncated`, `unlisted`, `unlisted_note`.

Exempel:

```sh
python tools/dataspatium.py run cde_list_versions --args '{"source": "Dataregium", "project": "Bygglov", "file": "hus.ifc", "limit": 10}'
```

```python
await dm_run("cde_list_versions", source="Dataregium", project="Bygglov", file="hus.ifc", limit=10)
```

```r
dm_run("cde_list_versions", source = "Dataregium", project = "Bygglov", file = "hus.ifc", limit = 10)
```

### cde_compare_versions

Jämför två versioner av en IFC-modell på servern.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `file` (text): filens exakta namn eller dokument-id.
- `a` (heltal): den tidigare versionen, med numret i cde_list_versions.
- `b` (heltal): den senare versionen, på samma sätt.
- `limit` (heltal, får utelämnas): hur många rader varje lista har som mest (200).

Svar: `file`, `document_id`, `a`, `b`, `counts`, `added`, `removed`, `changed`, `new_guids`, `apart`, `withheld`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run cde_compare_versions --args '{"source": "Dataregium", "project": "Bygglov", "file": "hus.ifc", "a": 3, "b": 4, "limit": null}'
```

```python
await dm_run("cde_compare_versions", source="Dataregium", project="Bygglov", file="hus.ifc", a=3, b=4, limit=None)
```

```r
dm_run("cde_compare_versions", source = "Dataregium", project = "Bygglov", file = "hus.ifc", a = 3, b = 4, limit = NULL)
```

### cde_fetch_file

Hämtar en fil från servern till en datamängd: den senaste versionen eller en äldre.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `file` (text): filens exakta namn eller dokument-id.
- `version` (heltal, får utelämnas): versionen som ska hämtas, med numret i cde_list_versions; null för den senaste.

Svar: `id`, `name`, `kind`, `server_version`, `other_copies`.

Exempel:

```sh
python tools/dataspatium.py run cde_fetch_file --args '{"source": "Dataregium", "project": "Bygglov", "file": "hus.ifc", "version": 2}'
```

```python
await dm_run("cde_fetch_file", source="Dataregium", project="Bygglov", file="hus.ifc", version=2)
```

```r
dm_run("cde_fetch_file", source = "Dataregium", project = "Bygglov", file = "hus.ifc", version = 2)
```

### cde_update_dataset

Ger en modell som hämtats från servern serverns senaste version, i samma datamängd.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.
- `own_changes` (text, får utelämnas): replace: ändringar som gjorts här och aldrig skickats ger plats åt serverns version och finns kvar i en sparad version; null för att avbryta om det finns några: `replace`.

Svar: `id`, `name`, `updated`, `from`, `server_version`, `own_changes`, `saved_version`, `note`.

Exempel:

```sh
python tools/dataspatium.py run cde_update_dataset --args '{"dataset": "hus", "own_changes": null}'
```

```python
await dm_run("cde_update_dataset", dataset="hus", own_changes=None)
```

```r
dm_run("cde_update_dataset", dataset = "hus", own_changes = NULL)
```

### cde_merge_dataset

Hämtar in serverns senaste version i en modell eller tabell och behåller ändringarna som gjorts här.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): modellen eller tabellen: datamängdens id eller exakta namn.
- `key` (text, får utelämnas): tabellens kolumn som skiljer raderna åt, en av dem i keys i svaret; tabellen minns valet.

Svar: `id`, `name`, `state`, `from`, `server_version`, `rooms`, `conflicts`, `keys`, `drafts`, `saved_version`, `said`.

Exempel:

```sh
python tools/dataspatium.py run cde_merge_dataset --args '{"dataset": "hus", "key": null}'
```

```python
await dm_run("cde_merge_dataset", dataset="hus", key=None)
```

```r
dm_run("cde_merge_dataset", dataset = "hus", key = NULL)
```

### cde_check_quantities

Säger om mängder och rumsgränser i en modell som servern slagit ihop följer formen.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `id`, `name`, `server_version`, `state`, `count`, `untried`, `elements`, `truncated`, `reason`.

Exempel:

```sh
python tools/dataspatium.py run cde_check_quantities --args '{"dataset": "hus"}'
```

```python
await dm_run("cde_check_quantities", dataset="hus")
```

```r
dm_run("cde_check_quantities", dataset = "hus")
```

### cde_compute_quantities

Räknar om de mängder och rumsgränser som blev gamla när servern slog ihop en modell.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start.

Argument:

- `dataset` (text): modellen: datamängdens id eller exakta namn.

Svar: `id`, `name`, `server_version`, `state`, `count`, `names`, `elements`, `nameless`, `truncated`, `reason`.

Exempel:

```sh
python tools/dataspatium.py run cde_compute_quantities --args '{"dataset": "hus"}'
```

```python
await dm_run("cde_compute_quantities", dataset="hus")
```

```r
dm_run("cde_compute_quantities", dataset = "hus")
```

### cde_send_library

Lägger ett typbibliotek på servern, efter granskningen före delning.

Ändrar; kan behöva fråga dig, och körs därför inte i ett flöde vid start; skickar text från appen; från nivån BIM och GIS.

Argument:

- `library` (text): biblioteket, en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `level` (text): vems bibliotek det blir: `user`, `asset`, `organisation`, `project`.
- `next_version_of` (text, får utelämnas): id eller exakt namn på det bibliotek på den nivån som detta är nästa version av; null för ett nytt bibliotek.
- `name` (text, får utelämnas): ett nytt biblioteks namn; null för datamängdens.

Svar: `level`, `library`, `name`, `version`, `same_file`, `missing`.

Exempel:

```sh
python tools/dataspatium.py run cde_send_library --args '{"library": "Typer", "source": "Dataregium", "project": "Bygglov", "level": "user", "next_version_of": null, "name": null}'
```

```python
await dm_run("cde_send_library", library="Typer", source="Dataregium", project="Bygglov", level="user", next_version_of=None, name=None)
```

```r
dm_run("cde_send_library", library = "Typer", source = "Dataregium", project = "Bygglov", level = "user", next_version_of = NULL, name = NULL)
```

### cde_read_topic

Läser ett ärende på servern, med kommentarer och utpekade element.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån BIM och GIS.

Argument:

- `source` (text): OpenCDE-källans id eller namn (cde_list_sources); den ska vara inloggad under Inhämta.
- `project` (text): projektets id eller exakta namn (cde_list_projects).
- `topic` (text): ärendets guid eller exakta rubrik.

Svar: `topic`, `comments`, `elements`, `viewpoints`, `truncated`.

Exempel:

```sh
python tools/dataspatium.py run cde_read_topic --args '{"source": "Dataregium", "project": "Bygglov", "topic": "Fukt i källaren"}'
```

```python
await dm_run("cde_read_topic", source="Dataregium", project="Bygglov", topic="Fukt i källaren")
```

```r
dm_run("cde_read_topic", source = "Dataregium", project = "Bygglov", topic = "Fukt i källaren")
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

```python
await dm_run("cde_create_topic", source="Dataregium", project="Bygglov", title="Fukt i källaren", description="Mätt 80 %", status="Open")
```

```r
dm_run("cde_create_topic", source = "Dataregium", project = "Bygglov", title = "Fukt i källaren", description = "Mätt 80 %", status = "Open")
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

```python
await dm_run("cde_add_comment", source="Dataregium", project="Bygglov", topic="Fukt i källaren", comment="Åtgärdat")
```

```r
dm_run("cde_add_comment", source = "Dataregium", project = "Bygglov", topic = "Fukt i källaren", comment = "Åtgärdat")
```

### cde_query_graph

Ställer en färdig fråga till modellens graf på servern.

Läser; kan behöva fråga dig, och körs därför inte i ett flöde vid start; från nivån Experimentell.

Argument:

- `dataset` (text): en IFC-modell: datamängdens id eller exakta namn, ur list_datasets.
- `query` (text, får utelämnas): frågans namn, eller null för att lista dem.
- `class` (text, får utelämnas): en IFC-klass, som IfcWall.
- `pset` (text, får utelämnas): egenskapsuppsättningens namn.
- `property` (text, får utelämnas): egenskapens namn.
- `global_id` (text, får utelämnas): ett objekts GlobalId.
- `since` (text, får utelämnas): ett versionsindex.

Exempel:

```sh
python tools/dataspatium.py run cde_query_graph --args '{"dataset": "Huset", "query": "storeys", "class": null, "pset": null, "property": null, "global_id": null, "since": null}'
```

```python
await dm_run("cde_query_graph", dataset="Huset", query="storeys", class_=None, pset=None, property=None, global_id=None, since=None)
```

```r
dm_run("cde_query_graph", dataset = "Huset", query = "storeys", class = NULL, pset = NULL, property = NULL, global_id = NULL, since = NULL)
```

## Varje kontroll och analys

Var och en körs med `run_check` eller `run_analysis`, eller med sin adress som kommando: `dataset`, argumenten här och `limit`. Det som inte är prövat står i `untried` med skälet och räknas aldrig som utan fynd. En kontroll läser, och ändrar inget.

### check.health

Prövar om modellens fil är hel: GlobalId, struktur, enheter, form och koppling till våningar (Modellhälsa).

För slagen: `model`.

Inga argument.

### check.design

Prövar utformningen: vägar till rummen, dörrar, trappor, räcken, fall och fri höjd (Designkontroller).

För slagen: `model`.

- `fall` (tal, får utelämnas): fallhöjden från vilken ett räcke krävs (m).
- `guard` (tal, får utelämnas): räckets minsta höjd (m).
- `headroom` (tal, får utelämnas): den minsta fria höjden över en trappa (m).
- `front` (tal, får utelämnas): det fria djup som krävs framför en dörr (m).
- `buried` (tal, får utelämnas): hur långt en del får gå in i en annan innan det sägs (m).
- `hang` (tal, får utelämnas): hur långt en del får hänga över ingenting (m).
- `toward` (tal, får utelämnas): hur långt isär två delar får stå och ändå räknas som möten (m).
- `bearing` (tal, får utelämnas): den kortaste längd en balks ände ska ligga på (m).

### check.rooms

Prövar rummen: nummer, area, våning och planerad area mot ritad (Rum).

För slagen: `model`.

- `differ` (tal, får utelämnas): hur mycket den ritade arean får skilja sig från den planerade (procent).
- `least` (tal, får utelämnas): rummets minsta area (m²).
- `only` (text, får utelämnas): ord i namnet på de rum som den minsta arean gäller.

### check.furniture

Prövar möblerna: fritt framför, passage och dörrar som slår i (Möblering).

För slagen: `model`.

- `front` (tal, får utelämnas): det fria djupet framför en möbel (m).
- `pass` (tal, får utelämnas): passagens minsta bredd (m).

### check.network

Prövar installationernas nät: lösa ändar, mått, system och fall (Installationernas nät).

För slagen: `model`.

- `fall` (tal, får utelämnas): avloppsrörets minsta fall (mm per m); kräver source.
- `source` (text, får utelämnas): varifrån det minsta fallet kommer.

### check.import

Prövar det som brukar gå fel i filen från programmet som skrev den (Efter import).

För slagen: `model`.

Inga argument.

### check.suspects

Letar delar som kan ha fel klass, efter form och läge (Misstänkt fel klass).

För slagen: `model`. Behöver: appens Python.

Inga argument.

### check.drawing

Jämför modellen med ritningarna som ligger som underlag: vad som saknas, är för mycket, är flyttat eller har fel mått (Modellen mot ritningen).

För slagen: `model`.

- `underlay` (text, får utelämnas): en ritning, med datamängdens id eller namn; null för alla som ligger under modellen.
- `storey` (text, får utelämnas): bara ritningarna under den här våningen.
- `layers` (lista, får utelämnas): vad lager och block är, när namnen inte säger det.
- `layers[].name` (text): lagrets eller blockets namn.
- `layers[].role` (text): tom: används inte: ``, `wall`, `slab`, `space`, `column`, `grid`, `door`, `window`, `label`.
- `exact_mm` (tal, får utelämnas): mindre skillnader räknas som lika (20).
- `near_mm` (tal, får utelämnas): hur långt bort en flyttad del söks (500).

### check.sheet_clashes

Letar texter och märken som krockar på modellens ritblad (Texterna på ritbladen).

För slagen: `model`.

- `drawing` (text, får utelämnas): en ritning, med dess namn; null för alla.
- `depth_mm` (tal, får utelämnas): hur långt in i varandra två texter måste ligga för att räknas, på papperet (0,2).

### check.logcheck

Prövar loggboken: händelser, dagar, avfall och återvinning (Loggboken).

För slagen: `model`.

Inga argument.

### check.road_delivery

Prövar en väg- eller järnvägsmodell inför leverans (Leveranskontroll).

För slagen: `model`.

- `ids` (text, får utelämnas): en IDS-fil att också pröva: en datamängd av slaget ids med id eller namn, eller namnet på en av appens.

### check.line_report

Prövar linjernas element: glapp, vinklar, lutning och ritad kurva (Linjerapport).

För slagen: `model`.

- `gap` (tal, får utelämnas): det största glappet mellan två element (mm).
- `angle` (tal, får utelämnas): den största vinkeln mellan två element (gon).

### check.road_parts

Prövar vägdelarnas uppgifter: hastighet, trafik och typ (Vägens delar).

För slagen: `model`.

Inga argument.

### check.line_check

Prövar vägens linjer mot gällande krav för en hastighet (Linjens geometri).

För slagen: `model`.

- `speed` (heltal, får utelämnas): referenshastigheten (km/h); utelämnad den som modellen säger: `30`, `40`, `50`, `60`, `70`, `80`, `90`, `100`, `110`, `120`.
- `line` (text, får utelämnas): en linje med namn eller GlobalId; utelämnad alla.
- `work` (text, får utelämnas): ny väg eller ombyggnad: `new`, `rebuilt`.
- `tilted` (ja eller nej, får utelämnas): vägen har skevning i kurvorna.
- `long` (ja eller nej, får utelämnas): vertikalkurvorna är långa.
- `lit` (ja eller nej, får utelämnas): vägen är belyst.
- `bus` (ja eller nej, får utelämnas): bussar ska köra på den.

### check.cant

Prövar spårets linjer: rälsförhöjning, brist, ramper och lutning (Rälsförhöjning).

För slagen: `model`.

- `speed` (tal): hastigheten (km/h).
- `category` (heltal, får utelämnas): tågkategorin.
- `line` (text, får utelämnas): en linje med namn eller GlobalId; utelämnad alla.
- `track` (text, får utelämnas): spårets slag: `main`, `other`, `side`.
- `traffic` (text, får utelämnas): trafiken: `freight`, `passenger`, `parking`.
- `work` (text, får utelämnas): nytt spår eller befintligt: `new`, `old`.
- `spike` (ja eller nej, får utelämnas): rälsen är fäst med spik.

### check.buried

Prövar ledningar i mark: täckning, avstånd, korsningar och vinklar i brunnar (Ledningar i mark).

För slagen: `model`.

- `pipe` (tal, får utelämnas): den minsta täckningen över ett rör (m).
- `cable` (tal, får utelämnas): den minsta täckningen över en kabel (m).
- `along` (tal, får utelämnas): det minsta avståndet mellan två som ligger längs varandra (m).
- `cross` (tal, får utelämnas): det minsta avståndet där två korsar varandra (m).
- `turn` (tal, får utelämnas): den största vinkeln i en brunn (grader).
- `source` (text, får utelämnas): varifrån gränserna kommer.
- `ground` (text, får utelämnas): en modell vars terräng är marken, med id eller namn; utelämnad modellens egen.

### check.terrain

Prövar terrängens yta: spikar, hål, dubbla trianglar och överlapp (Terrängmodell).

För slagen: `model`.

- `spike` (tal, får utelämnas): hur långt ett hörn får stå från sina grannar (m).

### check.cloud

Jämför byggdelarna med ett punktmoln (Punktmoln mot modell).

För slagen: `model`.

- `cloud` (text): punktmolnet, en datamängd med id eller namn.
- `ok` (tal, får utelämnas): avvikelsen som godtas (mm).
- `warn` (tal, får utelämnas): avvikelsen från vilken en del ligger fel (mm).
- `reach` (tal, får utelämnas): hur långt från en del en punkt räknas (mm).

### check.clearance

Prövar fri höjd längs en linje (Fri höjd).

För slagen: `model`.

- `line` (text, får utelämnas): linjen med namn eller GlobalId; utelämnad den första.
- `kind` (text, får utelämnas): vad höjden krävs av; auto tar det ur varje del, own är need: `auto`, `bridge`, `light`, `gantry`, `tunnel`, `wire`, `phase`, `crossing`, `riding`, `walking`, `walksign`, `own`.
- `need` (tal, får utelämnas): höjden som krävs med slaget own (m).
- `left` (tal, får utelämnas): körbanans bredd till vänster om linjen (m).
- `right` (tal, får utelämnas): körbanans bredd till höger om linjen (m).
- `beside` (tal, får utelämnas): hur långt utanför kanterna som ses efter (m).
- `snow` (tal, får utelämnas): snö och ny beläggning (m).
- `fall` (tal, får utelämnas): tvärfallet (procent).
- `way` (text, får utelämnas): vart vägen faller: från mitten åt båda håll, eller åt ett: `both`, `left`, `right`.

### check.sight

Prövar sikten längs en linje eller i en korsning (Sikt).

För slagen: `model`.

- `line` (text, får utelämnas): linjen med namn eller GlobalId; utelämnad den första.
- `other` (text, får utelämnas): den korsande linjen med namn eller GlobalId, med slaget crossing.
- `kind` (text, får utelämnas): sikten som krävs: för att stanna, vid ombyggnad, vid målpunkt, för buss, för omkörning, i korsning eller need: `car`, `rebuilt`, `target`, `bus`, `overtake`, `crossing`, `own`.
- `speed` (tal, får utelämnas): hastigheten (km/h).
- `need` (tal, får utelämnas): sikten som krävs med slaget own (m).
- `eye` (tal, får utelämnas): ögats höjd (m).
- `object` (tal, får utelämnas): höjden på det som ska synas (m).
- `left` (tal, får utelämnas): körbanans bredd till vänster om linjen (m).
- `right` (tal, får utelämnas): körbanans bredd till höger om linjen (m).
- `back` (tal, får utelämnas): ögats avstånd från vägen i en korsning (m).
- `every` (tal, får utelämnas): hur långt isär platserna ligger (m).
- `ground` (ja eller nej, får utelämnas): marken får skymma.
- `parts` (ja eller nej, får utelämnas): delarna får skymma.

### check.linedev

Jämför en väg med ett punktmoln, sektion för sektion (Avvikelse längs linjen).

För slagen: `model`.

- `cloud` (text): punktmolnet eller tabellen med punkter, en datamängd med id eller namn.
- `line` (text, får utelämnas): linjen med namn eller GlobalId; utelämnad den första.
- `of` (text, får utelämnas): vad som jämförs med punkterna: vägens lager eller alla delar: `road`, `all`.
- `left` (tal, får utelämnas): bredden till vänster om linjen (m).
- `right` (tal, får utelämnas): bredden till höger om linjen (m).
- `length` (tal, får utelämnas): sektionens längd (m).
- `ok` (tal, får utelämnas): avvikelsen som godtas (mm).
- `reach` (tal, får utelämnas): hur långt från ytan en punkt räknas (mm).
- `few` (heltal, får utelämnas): det minsta antal punkter som en sektion ur en tabell bedöms av.

### check.native

Letar det som modellen skriver på ett eget sätt där IFC har en plats (Native IFC).

För slagen: `model`. Behöver: appens Python.

Inga argument.

### check.basics

Prövar grunduppgifterna: filhuvud, koordinatsystem, namn, rumsnummer, egna uppsättningar och enheter (Grunduppgifter).

För slagen: `model`. Behöver: appens Python.

Inga argument.

### check.classes

Prövar IFC-klasserna: proxyelement, USERDEFINED utan namn, element utan typ och utanför strukturen (IFC-klasser).

För slagen: `model`. Behöver: appens Python.

Inga argument.

### check.topology

Prövar om väggarna sluter våningarna: rum, lösa ändar och ytterväggar per väderstreck (Topologi).

För slagen: `model`. Behöver: appens Python.

Inga argument.

### check.georef

Prövar var modellen och de länkade modellerna ligger på kartan och vad andra program kan läsa olika (Georeferering).

För slagen: `model`.

Inga argument.

### check.naming

Prövar namnen mot arbetsytans egna namnregler (Namnregler).

För slagen: `model`.

Inga argument.

### check.designations

Prövar referensbeteckningarna och installationernas namn: form, dubbletter och element utan beteckning (Beteckningar och system).

För slagen: `model`.

Inga argument.

### check.federated

Prövar modellen mot andra modeller: samma GlobalId, samma del två gånger, våningar, schema, läge och rutnät (Dubbletter mellan modeller).

För slagen: `model`.

- `against` (lista): de andra modellerna, med id eller namn.
- `overlap` (tal, får utelämnas): hur mycket av den större delen den andra måste täcka för att vara samma (procent).

### check.plan

Prövar detaljplanen mot Planbestämmelsekatalogen och reglerna för hur en plan är uppbyggd (Detaljplanens kontroll).

För slagen: `plan`.

Inga argument.

### check.comprehensive_plan

Prövar översiktsplanen: teman, innehåll, länsstyrelsens yttrande, ÖP-katalogen, kopplingen till texten och reglerna (Översiktsplanens kontroll).

För slagen: `plan`.

Inga argument.

### check.layers

Prövar kartlagrens geometrier: tomma, trasiga, självkorsande, dubbletter och lager utan koordinatsystem (Kartlagrens kontroll).

För slagen: `layers`.

Inga argument.

### check.graph

Prövar grafen: kanter utan nod, noder utan kanter, id två gånger och noder som liknar varandra (Grafens kontroll).

För slagen: `graph`.

Inga argument.

### check.document

Prövar om dokumentens sidor har text eller behöver läsas med OCR (Dokumentens kontroll).

För slagen: `document`.

Inga argument.

### check.images

Prövar om bilderna har plats och tid (Bildernas kontroll).

För slagen: `images`.

Inga argument.

### analysis.trend

Räknar en rät linje genom ett värde per period: hur mycket det ändras (Trend).

För slagen: `table`.

- `period` (text): kolumnen med perioderna, till exempel år.
- `value` (text): kolumnen med talen.
- `by` (text, får utelämnas): hur en periods rader läggs ihop: `mean`, `sum`.

### analysis.crosstab

Räknar hur två kategorier samvarierar, med ett chi²-test (Korstabell).

För slagen: `table`.

- `row` (text): kolumnen på raderna.
- `column` (text): kolumnen på kolumnerna.
- `percent` (text, får utelämnas): andelar av raden eller kolumnen i stället för antal: `none`, `row`, `column`.

### analysis.correlation

Räknar hur starkt talkolumner hänger ihop, parvis (Korrelation).

För slagen: `table`.

- `columns` (lista): två talkolumner eller fler.
- `method` (text, får utelämnas): spearman räknar på rangordning: `pearson`, `spearman`.

### analysis.test

Prövar om en skillnad kan vara slumpen (Hypotestest).

För slagen: `table`.

- `kind` (text, får utelämnas): testet (förval t_two: medelvärdet i två grupper): `t_two`, `t_one`, `t_paired`, `wilcox`, `anova`, `kruskal`.
- `value` (text): kolumnen med talen.
- `group` (text, får utelämnas): kolumnen med grupperna.
- `second` (text, får utelämnas): den andra talkolumnen, för t_paired.
- `mean` (tal, får utelämnas): vad medelvärdet jämförs med, för t_one.

### analysis.regression

Räknar hur en kolumn beror på andra (Regression).

För slagen: `table`.

- `target` (text): kolumnen att förklara.
- `predictors` (lista): kolumnerna som förklarar den.
- `kind` (text, får utelämnas): ett tal, två utfall eller fler än två klasser: `linear`, `logistic`, `multinomial`.

### analysis.tree

Delar raderna efter förklarande kolumner så att målet blir så lika som möjligt (Beslutsträd).

För slagen: `table`.

- `target` (text): kolumnen att bestämma.
- `predictors` (lista): kolumnerna som förklarar den.
- `kind` (text, får utelämnas): om målet är en klass eller ett tal: `auto`, `class`, `number`.
- `depth` (heltal, får utelämnas): högsta antal delningar efter varandra.

### analysis.cluster

Delar raderna i grupper som liknar varandra, med k-means (Klustring).

För slagen: `table`.

- `columns` (lista): talkolumnerna att gruppera efter.
- `groups` (heltal, får utelämnas): antal grupper (förval 3).
- `scale` (ja eller nej, får utelämnas): ge kolumnerna samma vikt (förval sant).

### analysis.text_summary

Räknar sidor, stycken och ord per dokument (Översikt).

För slagen: `document`.

- `document` (text, får utelämnas): ett dokuments namn; utelämnat alla.

### analysis.words

Räknar de vanligaste orden (Ordfrekvens).

För slagen: `document`.

- `document` (text, får utelämnas): ett dokuments namn; utelämnat alla.
- `language` (text, får utelämnas): språket på småorden som utelämnas (förval appens): `sv`, `en`, `da`, `nb`, `nn`, `fi`, `is`, `de`.
- `keep_small` (ja eller nej, får utelämnas): räkna också småorden (och, att …).
- `leave_out` (text, får utelämnas): fler ord att utelämna, med komma.
- `shortest` (heltal, får utelämnas): kortaste ord som räknas (förval 2).
- `numbers` (ja eller nej, får utelämnas): räkna också tal.
- `top` (heltal, får utelämnas): hur många ord (förval 100).

### analysis.keyword_in_context

Letar ett ord och visar orden omkring det (Nyckelord i kontext).

För slagen: `document`.

- `word` (text): ordet eller uttrycket.
- `document` (text, får utelämnas): ett dokuments namn; utelämnat alla.
- `whole` (ja eller nej, får utelämnas): bara hela ord.
- `same_case` (ja eller nej, får utelämnas): skilj på stora och små bokstäver.
- `regex` (ja eller nej, får utelämnas): läs ordet som ett reguljärt uttryck.

### analysis.word_pairs

Räknar ord som står nära varandra (Samförekomster).

För slagen: `document`.

- `document` (text, får utelämnas): ett dokuments namn; utelämnat alla.
- `language` (text, får utelämnas): språket på småorden som utelämnas (förval appens): `sv`, `en`, `da`, `nb`, `nn`, `fi`, `is`, `de`.
- `leave_out` (text, får utelämnas): fler ord att utelämna, med komma.
- `within` (heltal, får utelämnas): hur många ord ifrån varandra; 0 är samma stycke (förval).
- `top` (heltal, får utelämnas): hur många par (förval 100).

### analysis.graph_summary

Räknar grafens noder, kanter, täthet, grad och komponenter (Sammanfattning).

För slagen: `graph`.

Inga argument.

### analysis.degrees

Räknar kanterna ut från och in till varje nod (Grad).

För slagen: `graph`.

Inga argument.

### analysis.components

Räknar de delar av grafen som hänger ihop (Komponenter).

För slagen: `graph`.

Inga argument.

### analysis.pagerank

Räknar PageRank per nod: hur mycket andra pekar på den (PageRank).

För slagen: `graph`.

Inga argument.

### analysis.communities

Räknar täta grupper av noder (Samhällen).

För slagen: `graph`.

Inga argument.

### analysis.centrality

Räknar hur nära och hur mellanliggande varje nod är (Centralitet).

För slagen: `graph`.

Inga argument.

### analysis.shortest_path

Räknar den kortaste vägen mellan två noder (Kortaste väg).

För slagen: `graph`.

- `start` (text): en nod med id eller namn.
- `end` (text): en nod med id eller namn.
- `both_ways` (ja eller nej, får utelämnas): följ kanterna också mot riktningen (förval sant).

### analysis.graph_pattern

Letar noder med en relation mellan sig (Mönster).

För slagen: `graph`.

- `first` (text, får utelämnas): den första nodens etikett; utelämnad vilken som helst.
- `relation` (text, får utelämnas): relationens typ; utelämnad vilken som helst.
- `second` (text, får utelämnas): den andra nodens etikett; utelämnad vilken som helst.
- `direction` (text, får utelämnas): åt vilket håll relationen går från den första: `out`, `in`, `both`.
- `property` (text, får utelämnas): en egenskap hos den första noden att välja efter, som name.
- `operator` (text, får utelämnas): hur egenskapen jämförs (förval =): `=`, `<>`, `<`, `<=`, `>`, `>=`, `CONTAINS`, `STARTS WITH`.
- `value` (text, får utelämnas): vad den jämförs med.
- `most` (heltal, får utelämnas): högsta antal rader som söks (förval 200).

### analysis.subgraph

Tar ut noderna med vissa etiketter och kanterna mellan dem (Delgraf).

För slagen: `graph`.

- `labels` (lista, får utelämnas): nodernas etiketter; utelämnade alla.
- `types` (lista, får utelämnas): kanternas typer; utelämnade alla.

### analysis.graph_layout

Räknar nodernas lägen i en ritning av grafen (Layout).

För slagen: `graph`.

- `rounds` (heltal, får utelämnas): antal varv (förval 60).

### analysis.graph_table

Ger grafens noder eller kanter som tabell (Tabeller).

För slagen: `graph`.

- `part` (text, får utelämnas): vilka (förval noderna): `nodes`, `edges`.

### analysis.image_overview

Räknar bilderna per typ, kamera, år eller månad (Översikt).

För slagen: `images`.

- `by` (text, får utelämnas): vad de räknas efter (förval typ): `type`, `camera`, `year`, `month`.

### analysis.image_duplicates

Letar bilder som liknar varandra (Dubbletter).

För slagen: `images`.

- `distance` (heltal, får utelämnas): hur mycket de får skilja sig, i bitar av 64 (förval 5).

### analysis.measure

Räknar yta, längd, mittpunkt och utbredning per objekt på kartan (Mått).

För slagen: `table`, `images`, `plan`.

Inga argument.

### analysis.points_in_areas

Räknar punkter per område, eller ger varje punkt sitt område (Punkter i områden).

För slagen: `table`, `images`, `plan`.

- `areas` (text): en datamängd med ytor med id eller namn, eller boundary:<id> av appens egna, som boundary:kommuner.
- `each_point` (ja eller nej, får utelämnas): en rad per punkt med dess område i stället för en rad per område.
- `sum` (text, får utelämnas): en talkolumn att summera per område.

### analysis.nearest

Räknar det närmaste objektet i en annan datamängd, och avståndet (Närmaste).

För slagen: `table`, `images`, `plan`.

- `to` (text): den andra datamängden, med id eller namn.

### analysis.buffer

Räknar ytan inom ett avstånd från varje objekt (Buffert).

För slagen: `table`, `images`, `plan`.

- `radius` (tal): avståndet (m).

### analysis.overlay

Räknar ytorna som två datamängder har gemensamt, eller det som bara den första har (Överlagring).

För slagen: `table`, `plan`.

- `other` (text): den andra datamängden, med id eller namn.
- `keep` (text, får utelämnas): det gemensamma, eller det som bara den första har: `intersect`, `difference`.

### analysis.dissolve

Slår ihop ytor med samma värde i en kolumn (Sammanslagning).

För slagen: `table`, `plan`.

- `by` (text, får utelämnas): kolumnen; utelämnad slås alla ytor ihop.

### analysis.simplify

Räknar hur många punkter formerna får med en tolerans (Förenkling).

För slagen: `table`, `plan`.

- `tolerance` (tal): hur långt linjen får flytta sig (m).

### analysis.terrain_model

Räknar höjdkurvor ur markhöjdmodellen över det datamängden täcker (Höjdmodell).

För slagen: `table`, `images`, `plan`. Behöver: nätet.

- `cell` (tal, får utelämnas): avståndet mellan höjderna (m; förval 2).
- `interval` (tal, får utelämnas): mellan kurvorna (m); utelämnat efter marken.

### check.defects

Samlar modellens brister ur alla kontroller i en lista, de allvarligaste först (Brister).

För slagen: `model`.

Inga argument.

### check.quality

Säger hur det gick i varje kontroll som är gjord av modellen, och vilka som inte är gjorda (Kvalitetsrapport).

För slagen: `model`.

Inga argument.

### check.void_provisions

Prövar hålförslagen mot det som går genom dem och det de sitter i (Hålförslag).

För slagen: `model`.

Inga argument.

### check.fire_penetrations

Listar rör, kanaler och kablar genom väggar och bjälklag med brandklass, och om modellen visar en tätning (Brandtätning).

För slagen: `model`.

Inga argument.

### check.bsdd

Slår upp modellens klasser i bSDD och prövar det som bär dem (Klasser och värden mot bSDD).

För slagen: `model`. Behöver: nätet.

- `dictionaries` (lista, får utelämnas): vad bSDD kallar ett system utan adress, var och en som system=adress.

### check.class_edition

Prövar modellens klasser mot en annan utgåva av samma system, ur en egen tabell (Ny utgåva av klassifikationen).

För slagen: `model`.

- `edition` (text): tabellen med den andra utgåvan, med id eller namn.
- `system` (text, får utelämnas): modellens klassifikationssystem, när den har flera.

### check.ventilation

Säger om byggnaden behöver OVK, hur ofta och när nästa ska göras, för varje ventilationssystem (Ventilationskontroll, OVK).

För slagen: `model`.

- `building` (text, får utelämnas): vad byggnaden är: small (en- eller tvåbostadshus), care (skola, vård), other (annat): `small`, `care`, `other`, `farm`, `industry`, `defence`.
- `system` (text, får utelämnas): hur den ventileras: `S`, `F`, `FX`, `FT`, `FTX`.
- `last` (text, får utelämnas): dagen för den senaste kontrollen, ÅÅÅÅ-MM-DD.
- `due` (text, får utelämnas): dagen då den skulle ha varit gjord, ÅÅÅÅ-MM-DD.
- `later` (text, får utelämnas): den senare dag som kommunen har beslutat, ÅÅÅÅ-MM-DD.
- `named` (text, får utelämnas): ett av modellens ventilationssystem, med namn eller GlobalId; utelämnat: vart och ett.

### check.plan_fit

Prövar byggnaden mot en detaljplan: användning, höjder, areor, prickmark och avstånd (Pröva mot detaljplanen).

För slagen: `model`.

- `plan` (text, får utelämnas): planen, med id eller namn; utelämnad den som gäller på platsen.
- `complement` (ja eller nej, får utelämnas): också som komplementbyggnad utan bygglov (false).

### check.site_trial

Provar byggnaden på en plats mot planen, kartlagren och husen runt om (Prova en plats).

För slagen: `model`.

- `east` (tal): öst i SWEREF 99 TM (m).
- `north` (tal): nord i SWEREF 99 TM (m).
- `turn` (tal, får utelämnas): vriden så många grader (0).

### check.rules

Prövar modellen mot byggreglerna: tillgänglighet, säkerhet och brand, regel för regel (Regler med paragraf).

För slagen: `model`. Behöver: appens Python.

Inga argument.

### check.permit

Prövar om modellen har det som behövs för ett bygglov (Redo för bygglov).

För slagen: `model`.

Inga argument.

### check.received_package

Prövar filerna i ett mottaget ansökningspaket mot innehållsförteckningen (Granska lovmodellen).

För slagen: `model`.

Inga argument.

### check.control_plan

Prövar vad kontrollplanen saknar: vem, metod, krav, underlag, organisation och intyg (Kontrollplan).

För slagen: `model`.

Inga argument.

### check.as_built

Jämför det byggda med den version som fick bygglov: läge, areor, höjder och element (Byggt enligt lovet).

För slagen: `model`.

- `approved` (text): modellen som bygglovet gavs för, med id eller namn.

### check.norway

Prövar byggnaden mot norska regler: höjd, planens höjder, avstånd till gränsen och det som får byggas utan ansökan (Pröva mot plan- og bygningsloven).

För slagen: `model`.

- `fetch` (ja eller nej, får utelämnas): hämta också fastighetsgränserna, med samtycke till nätet (false).

### check.germany

Prövar byggnaden mot Bebauungsplan, BauNVO och delstatens krav på avstånd (Pröva mot Bebauungsplan och Bauordnung).

För slagen: `model`.

- `plot` (tal, får utelämnas): tomtens area (m²).
- `side` (tal, får utelämnas): garage, parkering och biytor (m²).
- `zone` (text, får utelämnas): områdets slag: trade (Gewerbe- eller Industriegebiet) eller other: `other`, `trade`.
- `law` (text, får utelämnas): 34 när ingen Bebauungsplan bestämmer avstånden och platsen ligger i bebyggt område (BauGB § 34): `34`.
- `day` (text, får utelämnas): ärendets dag (ÅÅÅÅ-MM-DD); annars den som är sparad med modellen, eller i dag.
- `fetch` (ja eller nej, får utelämnas): hämta också fastigheterna, och med law 34 byggnaderna runt om, med samtycke till nätet (false).

### check.floor_area

Prövar byggnadens yta mot byggrätten i Danmark, Finland, Åland, Färöarna eller Grönland (Bebyggelsesprocent, Våningsyta, Byggrätt).

För slagen: `model`.

- `country` (text, får utelämnas): vilket lands regler, när arbetsytan visar flera: `DK`, `FI`, `AX`, `FO`, `GL`.
- `kind` (text, får utelämnas): vad som byggs (Danmark, Färöarna; etage eller other på Grönland): `etage`, `row`, `semi`, `detached`, `summer`, `other`.
- `plot` (tal, får utelämnas): tomtens yta (m²).
- `allowed` (tal, får utelämnas): det planen tillåter: procent i Danmark och Färöarna, annars m².
- `others` (tal, får utelämnas): andra byggnader på tomten (m²).
- `homes` (heltal, får utelämnas): antalet bostäder.

### check.bridge_list

Prövar om varje objekt har brolistans 19 uppgifter och om de kan stämma (Trafikverkets brolista).

För slagen: `model`.

Inga argument.

### analysis.model_board

Samlar modellens nyckeltal: byggdelar, areor, kontroller, ärenden, klimat, kostnad och tid (Instrumentpanel).

För slagen: `model`.

Inga argument.

### analysis.road_quantities

Delar en vägs mängder per sträcka längs linjen (Mängder längs väg).

För slagen: `model`.

- `step` (heltal, får utelämnas): meter per sträcka, 0 för vägens egna delar (20): `20`, `50`, `100`, `0`.
- `by` (text, får utelämnas): vad raderna delas efter: namn, typnamn eller material: `namn`, `typnamn`, `material`.
- `measured` (ja eller nej, får utelämnas): mät formerna i stället för att ta filens mängder (false).

### analysis.areas

Summerar rummens och våningarnas areor (Areor).

För slagen: `model`.

- `by` (text, får utelämnas): storeys (våningar) eller rooms (rum) enligt filen, measured eller measured_rooms uppmätt på formerna, summary (Sverige: byggnadsarea BYA, bruttoarea BTA och öppenarea OPA, samma tal som i situationsplanen), eller living (tysk boarea): `storeys`, `rooms`, `measured`, `measured_rooms`, `summary`, `living`.
- `unheated` (ja eller nej, får utelämnas): vid mätning räknas ett rum utan temperatur som ouppvärmt (false).

### analysis.energy_difference

Räknar skillnaden mellan uppmätt och simulerad energi per månad och år (Förbrukning i Loggbok).

För slagen: `model`.

Inga argument.

### analysis.energy

Räknar klimatskalets U-värden och energin mot landets regler (Energi).

För slagen: `model`.

- `by` (text, får utelämnas): vad som räknas: Um per byggnadsdel (parts) eller objekt (elements), energiprestandatalet (number), eller en vy för ett annat lands regler: `parts`, `elements`, `number`, `frame`, `windows`, `loss`, `change`, `summer`, `transmission`, `measures`, `supply`.
- `edition` (text, får utelämnas): de svenska reglerna; utelämnade de som gäller ärendets dag: `bfs2026`, `bbr29`.
- `building` (text, får utelämnas): byggnadsslaget som Um hålls mot (multi): `house1`, `house2`, `multi`, `premises`, `small`.
- `bridges` (tal, får utelämnas): köldbryggornas förlust (W/K).
- `heated_area` (tal, får utelämnas): uppvärmd area för number (m²); utelämnad uppmätt.
- `category` (text, får utelämnas): byggnadens användning, för number: `house`, `multi`, `office`, `education`, `hospital`, `lodging`, `sport`, `retail`, `other`.
- `table` (heltal, får utelämnas): tabellen med gränsvärden, för number: 1 ny byggnad, 2 ny nollutsläppsbyggnad, 3 ändrad eller befintlig, 7 befintlig lokalbyggnad från 2030: `1`, `2`, `3`, `7`.
- `publicly_owned` (ja eller nej, får utelämnas): om ett offentligt organ äger byggnaden, för number.
- `municipality` (text, får utelämnas): kommunen, för number.
- `electricity` (tal, får utelämnas): köpt el per år (kWh), för number.
- `district_heating` (tal, får utelämnas): fjärrvärme per år (kWh), för number.
- `district_cooling` (tal, får utelämnas): fjärrkyla per år (kWh), för number.
- `biofuel` (tal, får utelämnas): förnybara bränslen per år (kWh), för number.
- `fossil` (tal, får utelämnas): fossila bränslen per år (kWh), för number.

### analysis.building

Räknar dagsljus, utrymningsavstånd, ventilation, efterklang, värme, kyla, solceller eller soltimmar (Byggnadsanalys).

För slagen: `model`.

- `kind` (text): vilken analys: `daylight`, `escape`, `air`, `reverberation`, `heat`, `cooling`, `solar`, `sun`.
- `place` (text, får utelämnas): orten för vintertemperaturen eller solen, för heat och solar.
- `day` (text, får utelämnas): dagen, ÅÅÅÅ-MM-DD, för sun och cooling.
- `start` (text, får utelämnas): soltimmarna från den här tiden, TT:MM.
- `end` (text, får utelämnas): soltimmarna till den här tiden, TT:MM.
- `use` (text, får utelämnas): vad rummen används till, för air: `dwelling`, `work`.
- `occupancy` (text, får utelämnas): reglernas verksamhetsklass, för escape.
- `sprinklers` (ja eller nej, får utelämnas): om det finns sprinkler, för escape.
- `room_height` (tal, får utelämnas): rummens höjd (m), för escape.
- `transmittance` (tal, får utelämnas): ljuset som glaset släpper igenom, för daylight.
- `target` (tal, får utelämnas): efterklangstiden som eftersträvas (s).
- `indoor` (tal, får utelämnas): temperaturen inne (°C), för heat.
- `airflow` (tal, får utelämnas): luften som byts (l/s), för heat.
- `recovery` (tal, får utelämnas): värmen som återvinns ur luften (%), för heat.

### analysis.way

Mäter kortaste gångvägen mellan två platser, med trappa eller hiss, och den trängsta punkten (Gångvägar).

För slagen: `model`.

- `start` (lista): där vägen börjar i modellen, [x, y, z] med z som golvets höjd (m).
- `end` (lista): där vägen slutar, på samma sätt.
- `width` (tal, får utelämnas): den minsta fria bredd som söks (0,6 m, appens eget värde).
- `lift` (ja eller nej, får utelämnas): false håller sig till trapporna (true).

### analysis.quantity_list

Listar varje mängd som filen anger, summerad per klass (Mängdlista).

För slagen: `model`.

Inga argument.

### analysis.schedule

Gör en förteckning, som dörrar, fönster eller rum (Förteckning).

För slagen: `model`.

- `template` (text, får utelämnas): en av appens förteckningar (doors): `doors`, `windows`, `rooms`, `walls`, `materials`, `finishes`, `finishbuy`, `members`, `cutting`, `bars`, `pipes`, `ducts`, `installations`, `installorder`, `pipecut`, `ductcut`, `strata`, `alongline`, `roadequipment`, `provisions`.
- `definition` (text, får utelämnas): en egen definition som JSON, i stället för en mall.

### analysis.waste_inventory

Räknar vad som kan återanvändas, avfall per fraktion och farliga ämnen (Materialinventering).

För slagen: `model`.

- `view` (text, får utelämnas): vad som visas: reuse (återanvändning), fractions (fraktioner), layers (skikt), hazards (farliga ämnen), flow (före och efter) eller elements (alla byggdelar): `reuse`, `fractions`, `layers`, `hazards`, `flow`, `elements`.
- `measure` (text, får utelämnas): vad flow räknar: mass (massa), volume (volym) eller per_area (per area): `mass`, `volume`, `per_area`.

### analysis.service_life

Räknar när byggdelarna byts, av deras livslängder (Livslängd och byten).

För slagen: `model`.

- `start` (heltal, får utelämnas): det första året; utelämnat i år eller det som sparats.
- `years` (heltal, får utelämnas): hur många år som räknas (50).

### analysis.air_flow

Räknar flöde och hastighet i kanalerna av donens flöden (Luftflöde).

För slagen: `model`.

- `velocity` (tal, får utelämnas): högsta tillåtna hastighet (m/s); utelämnad modellens.
- `source` (text, får utelämnas): varifrån den högsta hastigheten kommer.

### analysis.pressure_drop

Räknar tryckfallet genom kanaler eller rör, del för del (Tryckfall).

För slagen: `model`.

- `medium` (text, får utelämnas): vad som strömmar; utelämnat luft (air) när modellen har kanaler, annars water (vatten): `air`, `water`.
- `temperature` (tal, får utelämnas): temperaturen (°C).
- `density` (tal, får utelämnas): densiteten (kg/m³), med viskositeten i stället för temperaturen.
- `viscosity` (tal, får utelämnas): den kinematiska viskositeten (mm²/s).
- `roughness` (tal, får utelämnas): insidans råhet (mm).

### analysis.duct_sound

Räknar ljudet från ventilationen i varje rum (Ljud).

För slagen: `model`.

- `reverberation` (tal, får utelämnas): rummens efterklangstid (s).
- `distance` (tal, får utelämnas): hur långt från donet lyssnaren är (m).
- `highest` (tal, får utelämnas): högsta tillåtna nivå, dB(A).
- `source` (text, får utelämnas): varifrån talen kommer.

### analysis.electrical_load

Räknar last, ström och spänningsfall för varje grupp (Elgrupper).

För slagen: `model`.

- `voltage` (tal, får utelämnas): fasspänningen (V).
- `phases` (heltal, får utelämnas): faserna i grupper som inte anger dem: `1`, `3`.
- `outlet` (tal, får utelämnas): lasten per uttag (W).
- `temperature` (tal, får utelämnas): ledarnas temperatur (°C).
- `highest_drop` (tal, får utelämnas): högsta tillåtna spänningsfall (%).
- `source` (text, får utelämnas): varifrån talen kommer.

### analysis.water_way

Visar vart vattnet rinner på marken, från en plats eller för hela ytan (Vattnets väg).

För slagen: `model`.

- `ground` (text, får utelämnas): markens namn eller id; utelämnat den första.
- `fill` (tal, får utelämnas): djupet på en svacka som fylls (m).
- `x` (tal, får utelämnas): platsens x i modellen (m).
- `y` (tal, får utelämnas): platsens y i modellen (m).

### analysis.properties

Räknar värdena på en egenskap, eller hur ifyllda alla är (Egenskaper).

För slagen: `model`.

- `set` (text, får utelämnas): egenskapsmängden, när flera har egenskapen.
- `property` (text, får utelämnas): egenskapen; utelämnad ifyllnadsgraden för alla.

### analysis.entity_types

Räknar filens objekt av varje klass (Entiteter).

För slagen: `model`.

Inga argument.

### analysis.drawing_quantities

Räknar antal, längd och area i en ritning (Mängder).

För slagen: `model`.

- `by` (text, får utelämnas): vad raderna delas efter: layer (lager) eller type (typ): `layer`, `type`.
- `then` (text, får utelämnas): vad de delas efter sedan: `layer`, `type`.

### analysis.issue_summary

Räknar projektets sparade ärenden per status, typ eller byggdel (Ärenden).

För slagen: `model`.

- `table` (text, får utelämnas): den sparade tabellen med ärenden; utelämnad modellens egen.
- `by` (text, får utelämnas): vad de räknas efter (status): `status`, `type`, `priority`, `assigned_to`, `element_type`, `storey`.
- `then` (text, får utelämnas): och efter det sedan: `status`, `type`, `priority`, `assigned_to`, `element_type`, `storey`.

### analysis.spatial_structure

Visar tomten, byggnaden, våningarna och rummen som ett träd (Rumslig struktur).

För slagen: `model`. Behöver: appens Python.

Inga argument.

### analysis.property_sets

Gör en tabell av egenskaperna för alla element av en klass (Egenskapsmängder).

För slagen: `model`. Behöver: appens Python.

- `ifc_class` (text, får utelämnas): klassen, med dess underklasser (IfcElement).
- `quantities` (ja eller nej, får utelämnas): också mängduppsättningarna (false).

### analysis.ifc_selection

Väljer element med ett uttryck i IfcOpenShells urvalsspråk (IFC-urval).

För slagen: `model`. Behöver: appens Python.

- `query` (text): uttrycket.

### analysis.geometry

Mäter elementens volym, yta och mått på formen (Geometrimått).

För slagen: `model`. Behöver: appens Python.

- `ifc_class` (text, får utelämnas): klassen, med dess underklasser (IfcElement).

### analysis.ifc_graph

Läser filen som en graf av objekt och relationer (IFC-graf).

För slagen: `model`.

- `part` (text, får utelämnas): vilken tabell: nodes (noder) eller edges (relationer): `nodes`, `edges`.

### analysis.plan_summary

Sammanfattar planen: uppgifter, antal bestämmelser och katalogens svar (Sammanfattning).

För slagen: `plan`.

Inga argument.

### analysis.plan_provisions

Listar planens bestämmelser med läget i katalogen (Bestämmelser).

För slagen: `plan`.

Inga argument.

### analysis.plan_areas

Summerar planens areor per användning (Areor).

För slagen: `plan`.

Inga argument.

### analysis.plan_catalog

Prövar varje bestämmelse mot Boverkets katalog (Katalogkontroll).

För slagen: `plan`.

Inga argument.

### analysis.plan_search

Söker i Boverkets katalog över planbestämmelser (Sök i katalogen).

För slagen: `plan`.

- `query` (text): ord i bestämmelsen, eller dess beteckning.
- `type` (text, får utelämnas): bestämmelsens typ: `anvandning`, `egenskap`, `administrativ`, `overgang`.
- `land` (text, får utelämnas): slaget av mark: `Kvartersmark`, `Allmän plats`, `Vattenområde`, `Planområdet`.
- `expired` (ja eller nej, får utelämnas): också bestämmelser som inte gäller längre (false).
