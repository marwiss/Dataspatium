# Commands

The commands are the app's functions without its interface: in flows, from the command line and for an AI (through MCP), and in the app's Python and R. The same thing has the same name everywhere. This page is written from the app's register. On the command line `python tools/dataspatium.py run <command> --help` gives the same, also when the app is closed.

- A command that changes something is approved in the app before it runs, except in a flow you start yourself.
- Text sent to a server goes through the review before sharing first. With nobody at the screen nothing is sent.
- Arguments that may be null can be left out. Arguments that are JSON can be written as text or as objects and lists.
- An operation is also a command by its address: `table.rename_column` or `model.create_wall`, with `dataset` and the operation's arguments. The model's operations are in [Model operations](modelloperationer.md).
- An old name works but is not listed. The answer gives the new one in `renamed_to`.
- In the app's Python and R `dm_run` runs a command, `dm_commands` lists them and `dm_help` shows the arguments. In Python `await` stands before it. This is for code that you run yourself: the console, a notebook or a saved script, never a step in a recipe or a chart's code. After a no the run does not ask again.
- In R an expression that has asked for a command is evaluated again from its start, with the answer in place. Variables, files and random numbers are put back first. So write `answer <- dm_run(…)` on a line of its own when you can, above all in a long loop. A list of a single value is written `list(…)`.

## Datasets

### list_datasets

Lists the datasets of the workspace.

Reads.

No arguments.

Answer: `datasets`.

Example:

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

Describes a dataset: kind, columns with types, rows and the recipe so far.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `id`, `name`, `kind`, `rows`, `columns`, `facts`, `recipe`.

Example:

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

Reads rows, filtered and in order.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `columns` (list, may be left out): column names, or null for all.
- `filters` (list, may be left out): conditions that must all hold, or null.
- `order_by` (text, may be left out): column to sort by.
- `descending` (yes or no, may be left out): sort from the largest.
- `limit` (whole number, may be left out): rows to return, 1–200.
- `offset` (whole number, may be left out): rows to skip.

Answer: `columns`, `rows`, `truncated`, `total`.

Example:

```sh
python tools/dataspatium.py run read_rows --args '{"dataset": "Befolkning", "columns": ["kommun", "antal"], "filters": [{"column": "antal", "op": ">", "value": 1000}], "limit": 10}'
```

```python
await dm_run("read_rows", dataset="Befolkning", columns=["kommun", "antal"], filters=[{"column": "antal", "op": ">", "value": 1000}], limit=10)
```

```r
dm_run("read_rows", dataset = "Befolkning", columns = c("kommun", "antal"), filters = list(list(column = "antal", op = ">", value = 1000)), limit = 10)
```

### summarize_column

Summarises a column: missing values, min, max, mean, sum and the most common values.

Reads; was `column_stats`.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `column` (text): column name.

Answer: `column`, `type`, `rows`, `values`, `missing`, `distinct`, `min`, `max`, `mean`, `sum`, `top`.

Example:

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

Runs an SQL statement that only reads.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `sql` (text): the statement.

Answer: `columns`, `rows`, `truncated`.

Example:

```sh
python tools/dataspatium.py run run_sql --args '{"dataset": "Befolkning", "sql": "select kommun, sum(antal) as summa from data group by kommun"}'
```

```python
await dm_run("run_sql", dataset="Befolkning", sql="select kommun, sum(antal) as summa from data group by kommun")
```

```r
dm_run("run_sql", dataset = "Befolkning", sql = "select kommun, sum(antal) as summa from data group by kommun")
```

### list_items

Lists saved things: flows, charts, dashboards, templates, scripts or lists.

Reads.

Arguments:

- `type` (text): what to list: `flows`, `charts`, `dashboards`, `documents`, `scripts`, `lists`.

Answer: `items`.

Example:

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

Runs a saved list or question and keeps its hits as a dataset.

Changes; was `list_to_dataset`.

Arguments:

- `list` (text): list id or name.
- `name` (text, may be left out): the new dataset's name, or null for the list's.

Answer: `done`, `files`, `problems`.

Example:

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

Fetches a dataset again from its source and replays its recipe.

Changes.

Arguments:

- `dataset` (text, may be left out): dataset id or name, or null for all.

Answer: `done`, `files`, `problems`.

Example:

```sh
python tools/dataspatium.py run refresh_dataset --args '{"dataset": "Befolkning"}'
```

```python
await dm_run("refresh_dataset", dataset="Befolkning")
```

```r
dm_run("refresh_dataset", dataset = "Befolkning")
```

## Operations

### list_operations

Lists the operations on tables, geometry and graphs, or the modelling operations.

Reads; was `model_operations`.

Arguments:

- `group` (text, may be left out): table (also null): everything apply_operation runs; model: the modelling operations of ifc-model-ops and the model's read tools; or one part of table (column, values, rows, structure, calc, timeseries, regex, geo, graph, model_file, plan, code).

Answer: `operations`, `groups`, `form`, `version`.

Example:

```sh
python tools/dataspatium.py run list_operations --args '{"group": "model"}'
```

```python
await dm_run("list_operations", group="model")
```

```r
dm_run("list_operations", group = "model")
```

### describe_operation

Describes an operation with its arguments.

Reads.

Arguments:

- `operation` (text): an address from list_operations, such as table.rename_column or model.create_wall; without a group, table's comes first.

Answer: `address`, `id`, `group`, `for`, `title`, `help`, `parameters`, `writes`.

Example:

```sh
python tools/dataspatium.py run describe_operation --args '{"operation": "model.create_wall"}'
```

```python
await dm_run("describe_operation", operation="model.create_wall")
```

```r
dm_run("describe_operation", operation = "model.create_wall")
```

### apply_operation

Runs an operation on a dataset, as a recipe step that can be undone.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `operation` (text): operation id from list_operations.
- `params` (text): the parameters as a JSON object, e.g. {"column": "a", "name": "b"}.

Answer: `done`, `rows`, `columns`, `changed`.

Example:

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

Undoes the last step of a dataset's recipe.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `undone`.

Example:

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

Does the recipe of one dataset again on another.

Changes.

Arguments:

- `from` (text): dataset whose recipe is used.
- `to` (text): dataset it is done on.

Answer: `done`, `files`, `problems`.

Example:

```sh
python tools/dataspatium.py run replay_recipe --args '{"from": "Befolkning 2024", "to": "Befolkning 2025"}'
```

```python
await dm_run("replay_recipe", from_="Befolkning 2024", to="Befolkning 2025")
```

```r
dm_run("replay_recipe", from = "Befolkning 2024", to = "Befolkning 2025")
```

## Building models

### query_model

Reads a building model with one of the read tools.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `tool` (text): a read tool, such as get_model_overview or query_elements.
- `arguments` (text, may be left out): its arguments as a JSON object, or null.

Example:

```sh
python tools/dataspatium.py run query_model --args '{"dataset": "Huset", "tool": "list_storeys", "arguments": {}}'
```

```python
await dm_run("query_model", dataset="Huset", tool="list_storeys", arguments={})
```

```r
dm_run("query_model", dataset = "Huset", tool = "list_storeys", arguments = list())
```

### check_model_changes

Tries modelling steps without changing the model.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made.
- `preview` (yes or no, may be left out): also try the steps on a copy of the model (needs the app's Python running).

Answer: `steps`, `wrong`, `preview`.

Example:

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

Changes a building model with one or more steps as one change set.

Changes; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made.
- `note` (text, may be left out): why, in a sentence, kept with the step.

Answer: `done`, `steps`, `errors`, `findings`, `created`, `changed`, `deleted`, `notes`, `losses`, `changeset_id`, `wrong`, `preview`.

Example:

```sh
python tools/dataspatium.py run change_model --args '{"dataset": "Huset", "steps": [{"tool": "set_status", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "status": "EXISTING"}], "note": "Befintlig vägg"}'
```

```python
await dm_run("change_model", dataset="Huset", steps=[{"tool": "set_status", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "status": "EXISTING"}], note="Befintlig vägg")
```

```r
dm_run("change_model", dataset = "Huset", steps = list(list(tool = "set_status", ids = list("2O2Fr$t4X7Zf8NOew3FLOH"), status = "EXISTING")), note = "Befintlig vägg")
```

## Charts, maps and dashboards

### create_chart

Makes and saves a chart.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `name` (text): the chart's name.
- `type` (text): the chart type: `bar`, `barh`, `line`, `timeseries`, `area`, `point`, `histogram`, `heatmap`, `boxplot`, `pie`.
- `x` (text): the column on the x axis.
- `y` (text, may be left out): the column on the y axis, or null to count rows.
- `color` (text, may be left out): the column that colours the series, or null.
- `aggregate` (text, may be left out): the aggregate for y, or null.

Answer: `id`, `name`, `type`.

Example:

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

Makes and saves a map.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `name` (text): the map's name.
- `basemap` (text, may be left out): none (also null) or osm.

Answer: `id`, `name`, `layers`.

Example:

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

Adds a layer to a saved map.

Changes; from the tier BIM and GIS.

Arguments:

- `chart` (text): the map chart's id or exact name.
- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `id`, `layers`.

Example:

```sh
python tools/dataspatium.py run add_map_layer --args '{"chart": "Skolorna", "dataset": "Vägar"}'
```

```python
await dm_run("add_map_layer", chart="Skolorna", dataset="Vägar")
```

```r
dm_run("add_map_layer", chart = "Skolorna", dataset = "Vägar")
```

### render_chart

Draws a saved chart as a file.

Changes.

Arguments:

- `chart` (text): chart id or name.
- `format` (text): file format: `png`, `svg`, `pdf`.
- `group_column` (text, may be left out): column to make one chart per value of.

Answer: `done`, `files`, `problems`.

Example:

```sh
python tools/dataspatium.py run render_chart --args '{"chart": "Per kommun", "format": "png"}'
```

```python
await dm_run("render_chart", chart="Per kommun", format="png")
```

```r
dm_run("render_chart", chart = "Per kommun", format = "png")
```

### render_dashboard

Writes a saved dashboard as an HTML file.

Changes; was `dashboard_html`.

Arguments:

- `dashboard` (text): dashboard id or name.

Answer: `done`, `files`, `problems`.

Example:

```sh
python tools/dataspatium.py run render_dashboard --args '{"dashboard": "Månaden"}'
```

```python
await dm_run("render_dashboard", dashboard="Månaden")
```

```r
dm_run("render_dashboard", dashboard = "Månaden")
```

## Documents

### create_document

Saves a document template.

Changes.

Arguments:

- `name` (text): the template's name.
- `body` (text): the template: Markdown with tags.

Answer: `id`, `name`.

Example:

```sh
python tools/dataspatium.py run create_document --args '{"name": "Rapport", "body": "# {{datamangd}}\n\n{{tabell}}"}'
```

```python
await dm_run("create_document", name="Rapport", body="# {{datamangd}}\n\n{{tabell}}")
```

```r
dm_run("create_document", name = "Rapport", body = "# {{datamangd}}\n\n{{tabell}}")
```

### generate_document

Fills a document template with a dataset's data.

Changes; was `make_document`.

Arguments:

- `document` (text): template id or name.
- `dataset` (text): dataset id or exact name, from list_datasets.
- `format` (text): file format: `docx`, `pdf`, `html`, `md`, `tex`.
- `group_column` (text, may be left out): column to make one document per value of.

Answer: `done`, `files`, `problems`.

Example:

```sh
python tools/dataspatium.py run generate_document --args '{"document": "Rapport", "dataset": "Befolkning", "format": "docx"}'
```

```python
await dm_run("generate_document", document="Rapport", dataset="Befolkning", format="docx")
```

```r
dm_run("generate_document", document = "Rapport", dataset = "Befolkning", format = "docx")
```

## Files

### export_dataset

Writes a dataset as a file.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `format` (text): file format: `csv`, `xlsx`, `ods`, `json`, `geojson`, `xml`, `sqlite`.

Answer: `done`, `files`, `problems`.

Example:

```sh
python tools/dataspatium.py run export_dataset --args '{"dataset": "Befolkning", "format": "xlsx"}'
```

```python
await dm_run("export_dataset", dataset="Befolkning", format="xlsx")
```

```r
dm_run("export_dataset", dataset = "Befolkning", format = "xlsx")
```

### list_files

Lists the files the commands have made.

Reads.

No arguments.

Answer: `files`.

Example:

```sh
python tools/dataspatium.py run list_files
```

```python
await dm_run("list_files")
```

```r
dm_run("list_files")
```

## Flows

### run_flow

Runs a saved flow.

Changes.

Arguments:

- `flow` (text): flow id or name.

Answer: `ok`, `steps`, `files`.

Example:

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

Runs steps once without saving them as a flow.

Changes.

Arguments:

- `name` (text): what the plan is called.
- `steps` (text): the steps as a JSON array.

Answer: `ok`, `steps`, `files`, `stopped`.

Example:

```sh
python tools/dataspatium.py run run_plan --args '{"name": "Två läsningar", "steps": [{"type": "command", "params": {"command": "list_datasets", "args": {}}}]}'
```

```python
await dm_run("run_plan", name="Två läsningar", steps=[{"type": "command", "params": {"command": "list_datasets", "args": {}}}])
```

```r
dm_run("run_plan", name = "Två läsningar", steps = list(list(type = "command", params = list(command = "list_datasets", args = list()))))
```

## Code

### run_script

Runs a saved R or Python script.

Changes.

Arguments:

- `script` (text): script id or name, from list_items scripts.

Answer: `done`, `files`, `problems`.

Example:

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

Runs R code in the app's R.

Changes.

Arguments:

- `code` (text): R code.

Answer: `output`, `cut`, `datasets`, `plots`.

Example:

```sh
python tools/dataspatium.py run run_r --args '{"code": "nrow(dm_read(\"Befolkning\"))"}'
```

```python
await dm_run("run_r", code="nrow(dm_read(\"Befolkning\"))")
```

```r
dm_run("run_r", code = "nrow(dm_read(\"Befolkning\"))")
```

### run_python

Runs Python code in the app's Python.

Changes.

Arguments:

- `code` (text): Python code.

Answer: `output`, `cut`, `datasets`, `plots`.

Example:

```sh
python tools/dataspatium.py run run_python --args '{"code": "print(len(dm_read(\"Befolkning\")))"}'
```

```python
await dm_run("run_python", code="print(len(dm_read(\"Befolkning\")))")
```

```r
dm_run("run_python", code = "print(len(dm_read(\"Befolkning\")))")
```

## The OpenCDE server

### cde_list_sources

Lists the OpenCDE sources and whether they are signed in.

Reads; was `list_cde_sources`.

No arguments.

Answer: `sources`.

Example:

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

Lists a server's projects.

Reads; may have to ask you, so it does not run in a flow at start; was `cde_projects`.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Inhämta.

Answer: `projects`.

Example:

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

Lists a project's issues.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS; was `cde_topics`.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Inhämta.
- `project` (text): the project's id or exact name (cde_list_projects).

Answer: `columns`, `rows`, `truncated`, `total`.

Example:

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

Lists a project's files.

Reads; may have to ask you, so it does not run in a flow at start; was `cde_files`.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Inhämta.
- `project` (text): the project's id or exact name (cde_list_projects).

Answer: `files`.

Example:

```sh
python tools/dataspatium.py run cde_list_files --args '{"source": "Dataregium", "project": "Bygglov"}'
```

```python
await dm_run("cde_list_files", source="Dataregium", project="Bygglov")
```

```r
dm_run("cde_list_files", source = "Dataregium", project = "Bygglov")
```

### cde_fetch_file

Fetches a file from the server as a dataset.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Inhämta.
- `project` (text): the project's id or exact name (cde_list_projects).
- `file` (text): the file's exact name or document id.

Answer: `id`, `name`, `kind`.

Example:

```sh
python tools/dataspatium.py run cde_fetch_file --args '{"source": "Dataregium", "project": "Bygglov", "file": "hus.ifc"}'
```

```python
await dm_run("cde_fetch_file", source="Dataregium", project="Bygglov", file="hus.ifc")
```

```r
dm_run("cde_fetch_file", source = "Dataregium", project = "Bygglov", file = "hus.ifc")
```

### cde_create_topic

Creates an issue on the server, after the review before sharing.

Changes; may have to ask you, so it does not run in a flow at start; sends text from the app; from the tier BIM and GIS.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Inhämta.
- `project` (text): the project's id or exact name (cde_list_projects).
- `title` (text): the title.
- `description` (text, may be left out): the description.
- `status` (text, may be left out): topic_status.
- `priority` (text, may be left out): priority.
- `type` (text, may be left out): topic_type.

Answer: `guid`, `number`, `title`, `changed_in_review`.

Example:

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

Comments on an issue on the server, after the review before sharing.

Changes; may have to ask you, so it does not run in a flow at start; sends text from the app; from the tier BIM and GIS; was `cde_comment`.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Inhämta.
- `project` (text): the project's id or exact name (cde_list_projects).
- `topic` (text): the topic's guid or exact title.
- `comment` (text): the comment.

Answer: `guid`, `topic`, `changed_in_review`.

Example:

```sh
python tools/dataspatium.py run cde_add_comment --args '{"source": "Dataregium", "project": "Bygglov", "topic": "Fukt i källaren", "comment": "Åtgärdat"}'
```

```python
await dm_run("cde_add_comment", source="Dataregium", project="Bygglov", topic="Fukt i källaren", comment="Åtgärdat")
```

```r
dm_run("cde_add_comment", source = "Dataregium", project = "Bygglov", topic = "Fukt i källaren", comment = "Åtgärdat")
```
