# Commands

The commands are the app's functions without its interface: in flows, from the command line and for an AI (through MCP), and in the app's Python and R. The same thing has the same name everywhere. This page is written from the app's register. On the command line `python tools/dataspatium.py run <command> --help` gives the same, also when the app is closed.

- A command that changes something is approved in the app before it runs, except in a flow you start yourself.
- Text sent to a server goes through the review before sharing first. With nobody at the screen nothing is sent.
- Arguments that may be null can be left out. Arguments that are JSON can be written as text or as objects and lists.
- An operation is also a command by its address: `table.rename_column` or `model.create_wall`, with `dataset` and the operation's arguments. The model's operations are in [Model operations](modelloperationer.md); `list_operations` lists those of plans, map layers and drawings.
- An AI gets the number of a run when a command takes longer than about 50 seconds. `read_run` gets the answer and `stop_run` stops it. They exist only for the AI connection that started the command. A change is made whole or not at all. The steps a plan or a flow had time for stay, and the answer names them.
- A picture in an answer stands in `image` with `mime_type`, `base64`, `width` and `height`. An AI gets it as a picture. At most 1,000,000 characters of base64 fit.
- A command from outside answers when what it changed is saved in the browser. When that takes more than five seconds, as in a large model, the answer has `saving`, and so has each later answer until it is saved: leave the tab open meanwhile. When it could not be saved, `save_error` says why. When the save fails after an answer with `saving`, the next answer has `save_error`, also that of a read such as `list_datasets`, in a new session and to another program, until it is saved: so ask once more after `saving`.
- An old name works but is not listed. The answer gives the new one in `renamed_to`.
- In the app's Python and R `dm_run` runs a command, `dm_commands` lists them and `dm_help` shows the arguments. In Python `await` stands before it. This is for code that you run yourself: the console, a notebook or a saved script, never a step in a recipe or a chart's code. After a no the run does not ask again.
- In R an expression that has asked for a command is evaluated again from its start, with the answer in place. Variables, files and random numbers are put back first. So write `answer <- dm_run(…)` on a line of its own when you can, above all in a long loop. A list of a single value is written `list(…)`.

## Datasets

### list_datasets

Lists the datasets of the workspace.

Reads.

No arguments.

Answer: `datasets`, `withheld`.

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
- `filters[].column` (text): column name.
- `filters[].op` (text): comparison; != also finds the rows where the column is empty: `=`, `!=`, `<`, `<=`, `>`, `>=`, `contains`, `starts_with`, `is_null`, `not_null`.
- `filters[].value` (text, number, yes or no, may be left out): value to compare with; null for is_null and not_null.
- `order_by` (text, may be left out): column to sort by.
- `descending` (yes or no, may be left out): sort from the largest.
- `limit` (whole number, may be left out): rows to return, 1–200.
- `offset` (whole number, may be left out): rows to skip.

Answer: `columns`, `rows`, `truncated`, `total`, `empty`.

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

### search_rows

Searches the content of the datasets for words.

Reads.

Arguments:

- `text` (text): the words to look for.
- `datasets` (list, may be left out): dataset ids or exact names, from list_datasets, or null for all.
- `limit` (whole number, may be left out): rows of each dataset (5).

Answer: `results`, `withheld`.

Example:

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

### create_grouped_table

Groups a table and adds it up into a new dataset.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `group_by` (list, may be left out): the columns to group by, or null for the whole table.
- `measures` (list): what to work out for each group.
- `measures[].function` (text): `sum`, `avg`, `min`, `max`, `count`, `count_distinct`, `median`.
- `measures[].column` (text, may be left out): the column to measure; null only for count, which then counts the rows.
- `measures[].name` (text, may be left out): the new column's name, or null for the function and the column.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.

Answer: `id`, `name`, `rows`, `columns`.

Example:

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

Joins two datasets on common keys into a new one.

Changes.

Arguments:

- `left` (text): dataset id or exact name, from list_datasets.
- `right` (text): dataset id or exact name, from list_datasets.
- `keys` (list): the pairs of columns that must be equal, all of them.
- `keys[].left` (text)
- `keys[].right` (text)
- `type` (text, may be left out): left keeps every row of left, inner only those with a match (left): `left`, `inner`.
- `columns` (list, may be left out): the columns to take from right, or null for all but the keys.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.

Answer: `id`, `name`, `rows`, `columns`, `unmatched`.

Example:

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

Puts the rows of several datasets together into a new one.

Changes.

Arguments:

- `datasets` (list): dataset ids or exact names, in the order of the rows.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.
- `source_column` (text, may be left out): the name of a new first column with the name of the dataset each row came from, or null for none.

Answer: `id`, `name`, `rows`, `columns`.

Example:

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

Finds different spellings of the same value in a column.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `column` (text): column name.
- `limit` (whole number, may be left out): the most groups (50).

Answer: `column`, `groups`, `truncated`.

Example:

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

Lists a table's own rules, and those the app suggests.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `suggested` (yes or no, may be left out): also the rules the app suggests, null for no.

Answer: `dataset`, `rules`, `suggested`, `withheld`.

Example:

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

Adds a rule to a table.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `rule` (object): the rule: its type and the fields that type takes, the others null or left out.
- `rule.type` (text): what the rule asks of the rows: `notnull`, `unique`, `range`, `inset`, `not_in`, `regex`, `format`, `length`, `whitespace`, `parsable`, `identifier`, `compare`, `reference`, `completeness`, `outliers`, `sql`.
- `rule.column` (text, may be left out): the column; not for unique and sql.
- `rule.columns` (list, may be left out): unique: the columns that together are never the same twice.
- `rule.min` (number, text, may be left out): range and length: the lowest allowed.
- `rule.max` (number, text, may be left out): range and length: the highest allowed.
- `rule.values` (list, may be left out): inset: the allowed values; not_in: the forbidden ones.
- `rule.pattern` (text, may be left out): regex: a JavaScript regular expression that the value holds.
- `rule.format` (text, may be left out): format: a ready-made pattern: `email`, `url`, `iso_date`, `se_postnr`, `se_kommunkod`, `se_lanskod`, `postnr4`, `fi_postnr`, `is_postnr`.
- `rule.target` (text, may be left out): parsable: what the text can be read as: `number`, `integer`, `date`, `datetime`, `boolean`.
- `rule.kind` (text, may be left out): identifier: the kind of identity number, whose check digit is tried: `se_pnr`, `se_orgnr`, `no_fnr`, `dk_cpr`, `fi_hetu`, `is_kt`, `de_idnr`, `de_stnr`, `de_svnr`.
- `rule.operator` (text, may be left out): compare: how column stands to column2: `lt`, `le`, `eq`, `ne`, `ge`, `gt`.
- `rule.column2` (text, may be left out): compare: the other column.
- `rule.dataset` (text, may be left out): reference: the dataset that has the values, by id or exact name.
- `rule.ref_column` (text, may be left out): reference: its column with the values.
- `rule.min_share` (number, may be left out): completeness: how many percent of the rows have a value, at least.
- `rule.method` (text, may be left out): outliers: standard deviations from the mean (sd, the usual) or quartile distances (iqr): `sd`, `iqr`.
- `rule.factor` (number, may be left out): outliers: how many of them, null for 3 (sd) or 1.5 (iqr).
- `rule.expression` (text, may be left out): sql: an SQLite condition on the row that is to be true; it only reads.

Answer: `dataset`, `id`, `text`.

Example:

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

Takes a rule away from a table.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `rule` (text): the rule's id, from list_table_rules.

Answer: `dataset`, `deleted`, `left`.

Example:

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

Makes a new dataset of the rows that break a rule.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `rule` (text): the rule's id, from list_table_rules.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.

Answer: `id`, `name`, `rows`, `columns`.

Example:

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

Lists the deliveries of a delivery plan and what is received, approved or missing.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `dataset`, `deliveries`.

Example:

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

Marks a delivery as received or missing.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `number` (whole number): the delivery's number, from list_deliveries.
- `state` (text): what the delivery is; open takes the mark away: `received`, `missing`, `open`.
- `day` (text, may be left out): the day as YYYY-MM-DD; null for today.

Answer: `dataset`, `number`, `delivery`, `due`, `state`, `received`, `approved`, `missing`.

Example:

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

Lists saved things: flows, charts, dashboards, templates, scripts or lists.

Reads.

Arguments:

- `type` (text): what to list: `flows`, `charts`, `dashboards`, `documents`, `scripts`, `lists`.

Answer: `items`, `withheld`.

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

### list_versions

Lists a dataset's saved versions.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `dataset`, `versions`.

Example:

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

Saves the dataset as it is now as a version.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `label` (text, may be left out): what the version is called; null for Version and its number.

Answer: `dataset`, `version`.

Example:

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

Puts a dataset back to a saved version.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `version` (whole number): the version's number, from list_versions.

Answer: `dataset`, `version`, `kept`, `waiting_steps`.

Example:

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

Lists the issues in the app, with comments and the elements they point at.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text, may be left out): the issues' dataset: id or exact name; null for all.
- `issue` (text, may be left out): only this one: its guid or exact title; null for all.
- `status` (text, may be left out): only those with this status; null for all.
- `elements` (list, may be left out): only those that point at any of these GlobalIds; null for all.

Answer: `datasets`, `issues`, `total`, `truncated`, `withheld`.

Example:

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

Makes an issue in the app, with elements of a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text, may be left out): the dataset of issues it goes into: id or exact name, from list_issues; null for a new one.
- `name` (text, may be left out): what a new dataset is called; null for Issues and the model's name.
- `title` (text): the title.
- `description` (text, may be left out): what it is about; null for none.
- `type` (text, may be left out): the kind of issue, such as Issue, Request or Clash; null for Issue.
- `status` (text, may be left out): the status, null for Open; one that says approved is the person's own to give and is refused.
- `priority` (text, may be left out): the priority; null for none.
- `assigned_to` (text, may be left out): who is to see to it, as the project writes it; null for nobody.
- `due_date` (text, may be left out): the day it is to be done, as 2026-12-31; null for none.
- `labels` (text, may be left out): labels with commas between; null for none.
- `comment` (text, may be left out): a first comment; null for none.
- `model` (text, may be left out): the model the elements are in: dataset id or exact name; null without elements.
- `elements` (list, may be left out): GlobalId of the model's elements it points at; they get a camera towards them. null for none.
- `author` (text, may be left out): who writes it, as the person says; null for Dataspatium.

Answer: `dataset`, `issue`.

Example:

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

Changes or comments on an issue in the app.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the dataset of issues: id or exact name, from list_issues.
- `issue` (text): the issue: its guid or exact title.
- `title` (text, may be left out): the title; null leaves it.
- `description` (text, may be left out): what it is about; null leaves it, empty takes it away.
- `type` (text, may be left out): the kind of issue, such as Issue, Request or Clash; null leaves it, empty takes it away.
- `status` (text, may be left out): the status; one that says approved is the person's own to give and is refused; null leaves it.
- `priority` (text, may be left out): the priority; null leaves it, empty takes it away.
- `assigned_to` (text, may be left out): who is to see to it, as the project writes it; null leaves it, empty takes it away.
- `due_date` (text, may be left out): the day it is to be done, as 2026-12-31; null leaves it, empty takes it away.
- `labels` (text, may be left out): labels with commas between; null leaves it, empty takes it away.
- `comment` (text, may be left out): a comment to add; null for none.
- `model` (text, may be left out): the model the elements are in: dataset id or exact name; null without elements.
- `elements` (list, may be left out): GlobalId of more elements it points at; null for none.
- `author` (text, may be left out): who writes it, as the person says; null for Dataspatium.

Answer: `dataset`, `changed`, `issue`.

Example:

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

Compares a dataset with a saved version of it.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `version` (whole number, may be left out): the number of the saved version, or null for the latest; the answer lists them all.
- `limit` (whole number, may be left out): the most rows of each list (200).

Answer: `dataset`, `kind`, `version`, `versions`, `rows`, `columns`, `parts`, `elements`, `new_guids`, `groups`, `templates`, `schedules`, `costs`, `shapes_unsure`, `not_compared`.

Example:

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

Lists the sources that can be fetched from.

Reads; may have to ask you, so it does not run in a flow at start.

Arguments:

- `kind` (text, may be left out): only this kind, or null for all: `api`, `database`, `example`, `boundaries`, `sample_model`.
- `text` (text, may be left out): words that the name or description must have.
- `source` (text, may be left out): one source's id or exact name, to get its endpoints.

Answer: `sources`, `more`, `endpoints`, `endpoints_more`, `withheld`.

Example:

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

Fetches from a source into a new dataset.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `source` (text): the source's id or exact name, from list_sources.
- `endpoint` (text, may be left out): the endpoint's id or exact name, or the database's table; null when there is only one.
- `values` (text, may be left out): the endpoint's parameters as a JSON object, e.g. {"q": "detaljplan"}.
- `name` (text, may be left out): the new dataset's name, or null for the source's own.
- `max_pages` (whole number, may be left out): the most pages to fetch, or null for the source's own limit.

Answer: `id`, `name`, `kind`, `rows`, `truncated`.

Example:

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

Lists the files a search result points at.

Reads.

Arguments:

- `dataset` (text): the dataset of the search: id or exact name.

Answer: `dataset`, `source`, `at_a_time`, `more`, `files`.

Example:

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

Fetches files a search result points at into new datasets.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the dataset of the search: id or exact name.
- `files` (list): the files' addresses, or their names when no two have the same.

Answer: `datasets`, `errors`.

Example:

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

Creates a new dataset: an empty model, plan, map layer or table, or the result of an SQL statement or an analysis.

Changes.

Arguments:

- `kind` (text): what to make: `model`, `plan`, `detailed_plan`, `german_plan`, `layer`, `table`, `sql`, `analysis`.
- `name` (text, may be left out): the new dataset's name, or null for the kind's own.
- `values` (text, may be left out): the kind's fields as a JSON object, or null for the defaults.

Answer: `id`, `name`, `kind`, `rows`.

Example:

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

Changes a dataset's name, folder, tags or description.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `name` (text, may be left out): the new name, or null to keep it.
- `folder` (text, may be left out): the folder, with / between folders, or null to keep it.
- `tags` (list, may be left out): all its tags, or null to keep them.
- `description` (text, may be left out): the new description, or null to keep it.

Answer: `id`, `name`, `folder`, `tags`, `description`.

Example:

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

Copies a dataset.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `name` (text, may be left out): the copy's name, or null for a name after the original's.

Answer: `id`, `name`, `kind`, `rows`.

Example:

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

Moves a dataset to the trash.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `id`, `name`, `in_trash`.

Example:

```sh
python tools/dataspatium.py run delete_dataset --args '{"dataset": "Gammal kopia"}'
```

```python
await dm_run("delete_dataset", dataset="Gammal kopia")
```

```r
dm_run("delete_dataset", dataset = "Gammal kopia")
```

## Operations

### list_operations

Lists the operations on tables, geometry and graphs, or the operations on models, plans, map layers and drawings.

Reads; was `model_operations`.

Arguments:

- `group` (text, may be left out): table (also null): everything apply_operation runs; check: the checks run_check runs; analysis: the analyses run_analysis runs; model: the modelling operations of ifc-model-ops and the model's read tools; plan, layer, drawing: those of plans, map layers and DXF drawings; or one part of table (column, values, rows, structure, calc, timeseries, regex, geo, graph, model_file, plan, code).
- `text` (text, may be left out): words to search for, all of them, in Swedish, English or German; the operations whose name has them come first; with group null in every group.

Answer: `operations`, `groups`, `form`, `version`, `partly`, `example`.

Example:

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

Describes an operation with its arguments.

Reads.

Arguments:

- `operation` (text): an address, such as table.rename_column, model.create_wall, layer.add_feature, check.health or analysis.trend; without a group, table's comes first.

Answer: `address`, `id`, `group`, `for`, `title`, `help`, `parameters`, `writes`, `parts`.

Example:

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

Runs an operation on a dataset, as a recipe step that can be undone.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `operation` (text): operation id from list_operations.
- `params` (text): the parameters as a JSON object, e.g. {"column": "a", "name": "b"}.

Answer: `done`, `rows`, `columns`, `changed`, `note`.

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

Undoes the last step in a dataset, also sheets, underlays, the rules of a table or a schedule and design alternatives that a command has changed.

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

## Checks and analyses

### check_table_rules

Tries a table against its own rules.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `rules` (list, may be left out): only these rules, by id, null for all.
- `limit` (whole number, may be left out): at most this many examples of each rule, null for 5.

Answer: `dataset`, `rows`, `passed`, `failed`, `results`, `withheld`.

Example:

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

Lists the checks there are, for a dataset or all of them.

Reads.

Arguments:

- `dataset` (text, may be left out): dataset id or exact name: only those for its kind; null for all.

Answer: `checks`.

Example:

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

Runs a check on a dataset and gives the findings, and what was not tried.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `check` (text): a check from list_checks, such as check.health.
- `arguments` (text, may be left out): the check's arguments as JSON (describe_operation), or null for its own defaults.
- `limit` (whole number, may be left out): how many rows to answer, at most 200 (default 50).
- `offset` (whole number, may be left out): how many rows to skip; the next rows when truncated is true.

Answer: `status`, `address`, `dataset`, `summary`, `columns`, `rows`, `total`, `truncated`, `untried`, `notes`, `checks`, `details`.

Example:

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

Compares two inspections element by element.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): a table of findings from an inspection: dataset id or exact name.
- `other` (text): the other inspection of the same building, in either order.
- `change` (text, may be left out): only the elements this happened to, or null for all: `worse`, `new`, `same`, `better`, `unsure`, `gone`, `removed`, `apart`.
- `limit` (whole number, may be left out): the most elements to list, or null for 200.

Answer: `earlier`, `later`, `counts`, `more`, `elements`.

Example:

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

Saves a comparison of two inspections as a table.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): a table of findings from an inspection: dataset id or exact name.
- `other` (text): the other inspection of the same building, in either order.

Answer: `id`, `name`, `kind`, `rows`, `counts`.

Example:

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

Lists the analyses there are, for a dataset or all of them.

Reads.

Arguments:

- `dataset` (text, may be left out): dataset id or exact name: only those for its kind; null for all.

Answer: `analyses`.

Example:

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

Runs an analysis on a dataset and gives its table, and what could not be reckoned.

Reads.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `analysis` (text): an analysis from list_analyses, such as analysis.trend.
- `arguments` (text, may be left out): the analysis's arguments as JSON (describe_operation), or null for its own defaults.
- `limit` (whole number, may be left out): how many rows to answer, at most 200 (default 50).
- `offset` (whole number, may be left out): how many rows to skip; the next rows when truncated is true.

Answer: `status`, `address`, `dataset`, `summary`, `columns`, `rows`, `total`, `truncated`, `untried`, `notes`, `facts`.

Example:

```sh
python tools/dataspatium.py run run_analysis --args '{"dataset": "Befolkning", "analysis": "analysis.trend", "arguments": {"period": "år", "value": "antal"}}'
```

```python
await dm_run("run_analysis", dataset="Befolkning", analysis="analysis.trend", arguments={"period": "år", "value": "antal"})
```

```r
dm_run("run_analysis", dataset = "Befolkning", analysis = "analysis.trend", arguments = list(period = "år", value = "antal"))
```

## Building models

### query_model

Reads a building model with one of the read tools.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `tool` (text): a read tool, such as get_model_overview or query_elements.
- `arguments` (text, may be left out): its arguments as a JSON object, or null. query_elements: ifc_class, storey, name_contains, type_name, property_set, property_name, property_value, missing_property, limit; get_element: id or guid; get_topology: storey; get_parameters: ids; search_ifc_class: query, limit; get_class_suspects: check, limit; the others take none.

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

### check_ids

Tries a model against an IDS.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `ids` (text): the IDS: in the app a dataset id or name, on the server a document id.
- `limit` (whole number, may be left out): at most this many rows in the answer, the specifications counted in, null for 200.

Answer: `title`, `status`, `specifications`, `failed`, `not_applicable`, `results`, `truncated`.

Example:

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

Tries a model against the IFC schema.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `express_rules` (yes or no, may be left out): also the schema's EXPRESS rules, null for no.
- `limit` (whole number, may be left out): at most this many findings in the answer, null for 200.

Answer: `errors`, `warnings`, `findings`, `truncated`.

Example:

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

Finds clashes between elements in one or two models.

Reads; from the tier BIM and GIS.

Arguments:

- `a` (object): the first set.
- `a.dataset` (text): the model: dataset id or exact name.
- `a.types` (list, may be left out): IFC classes, each with its subclasses, null for every element.
- `a.where` (object, may be left out): conditions that must all hold, null for none.
- `a.where.storey` (text, may be left out): only what stands on this storey, by its exact name.
- `a.where.system` (text, may be left out): only what belongs to this system (IfcSystem and its kinds), by its exact name.
- `a.where.property` (object, may be left out): only what has this property, the element's own value before its type's.
- `a.where.property.set` (text): the property set, such as Pset_DoorCommon.
- `a.where.property.name` (text): the property, such as FireRating.
- `a.where.property.value` (text, number, yes or no, may be left out): its value, null for any: a text to the letter, a number in the file's unit, or true or false for a boolean; the text "true" is no boolean.
- `a.where.property.missing` (yes or no, may be left out): true for the elements that lack the property, and then value is null; null for false.
- `b` (object): the second set. The same fields as `a`.
- `mode` (text): what counts as a clash: `intersection`, `clearance`.
- `tolerance` (number, may be left out): how deep elements may go into each other, in metres, null for 0.002, the default that the app and the server share.
- `clearance` (number, may be left out): the distance asked for in mode clearance, null for 0.05.
- `limit` (whole number, may be left out): at most this many findings in the answer, null for 200.
- `group_by` (text, may be left out): element sorts the clashes into groups, each clash under the one of its two elements that has the most clashes, a when equal; null for no groups: `element`.
- `group_limit` (whole number, may be left out): at most this many groups in the answer, null for 200; read only with group_by.

Answer: `count`, `set_a`, `set_b`, `untried`, `clashes`, `truncated`, `groups`, `group_count`, `groups_truncated`, `empty`, `note`.

Example:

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

Finds elements by class, name, storey and type.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `ifc_class` (text, may be left out): An IFC class, such as IfcDoor.
- `name` (text, may be left out): A part of the name.
- `storey` (text, may be left out): The whole name of a storey, with no regard to capitals.
- `type_name` (text, may be left out): A part of the type's name.
- `limit` (whole number, may be left out): The most listed (50).
- `offset` (whole number, may be left out): How many to pass over first (0).

Answer: `count`, `classes`, `elements`, `more`.

Example:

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

Reads what the file says of one object.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `id` (whole number, text): Its STEP id or GlobalId.

Answer: `id`, `global_id`, `ifc_class`, `name`, `predefined_type`, `storey`, `type`, `place`, `attributes`, `properties`, `quantities`, `type_properties`, `cut`, `materials`, `classifications`, `relations`, `documents`, `tasks`, `task`.

Example:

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

Lists the rooms with their area and height, and what lies in them.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `storey` (text, may be left out): The whole name of a storey, with no regard to capitals.
- `contents` (yes or no, may be left out): Whether to say what lies in each room (false).
- `limit` (whole number, may be left out): The most listed (50).
- `offset` (whole number, may be left out): How many to pass over first (0).

Answer: `count`, `rooms`, `more`, `unread`.

Example:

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

Lists what seems to have the wrong class, and the steps that would change it.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `rules` (list, may be left out): Only these rules (all).
- `limit` (whole number, may be left out): The most findings given (200).

Answer: `schema`, `rules`, `findings`, `more`, `steps`, `room_steps`, `bodies`, `unread`.

Example:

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

Says what a library's file says of itself: name, version, date, publisher, address and license.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `schema`, `count`, `libraries`.

Example:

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

Says whether the files that flats were fetched from have changed since.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.

Answer: `count`, `changed`, `flats`.

Example:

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

Asks the address in the file of a library of types whether there is a newer version.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `library` (text): the library, an IFC model: dataset id or exact name, from list_datasets.

Answer: `id`, `name`, `address`, `state`, `here`, `there`, `same_version`, `older`, `license_changed`, `own_changes`.

Example:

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

Compares two versions of a model, element by element.

Reads; from the tier BIM and GIS.

Arguments:

- `a` (text): The earlier version: dataset id or exact name, from list_datasets.
- `b` (text): The later version, in the same way.
- `by_guid` (yes or no, may be left out): Compare by GlobalId alone, without STEP ids (false).
- `whole` (yes or no, may be left out): true always reads the whole files and false only what the changed rows concern; null chooses, and the answer is the same.
- `entries` (whole number, may be left out): The most elements each list names (200); truncated says when there are more.

Answer: `by`, `unit_scale`, `added`, `removed`, `changed`, `replaced`, `replaced_count`, `replaced_unsure`, `replaced_unsure_count`, `undrawn`, `truncated`, `unplaced`, `unplaced_count`, `shared`, `shared_count`, `same`, `dangling`, `dangling_count`, `nameless`, `nameless_count`, `unread`, `unread_count`, `read`, `why`.

Example:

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

Compares groups, property templates, schedules and costs of two models.

Reads; from the tier BIM and GIS.

Arguments:

- `a` (text): The earlier model: dataset id or exact name, from list_datasets.
- `b` (text): The later model, in the same way.
- `limit` (whole number, may be left out): the most rows of each list (200).

Answer: `a`, `b`, `new_guids`, `groups`, `templates`, `schedules`, `costs`, `not_compared`.

Example:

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

Lists the rules that give a schedule's tasks their elements, and what they take.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `schedule` (text, may be left out): the schedule's name, number or GlobalId, or null when the model has one.
- `with_steps` (yes or no, may be left out): true for the steps that make the links.

Answer: `dataset`, `schedule`, `rules`, `adds`, `without_task`, `without_elements`, `steps`, `more_steps`.

Example:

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

Sets the rules that give a schedule's tasks their elements.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `schedule` (text, may be left out): the schedule's name, number or GlobalId, or null when the model has one.
- `rules` (list): all the rules, in their order; an empty list takes them away.
- `rules[].task` (text, may be left out): the task by its GlobalId, code or name; null with by.
- `rules[].by` (text, may be left out): instead of one task, every task whose code stands in this field of the element: `tag`, `type_name`, `object_type`, `classification`, `name`, `storey`, `property`.
- `rules[].storey` (text, may be left out)
- `rules[].ifc_class` (text, may be left out)
- `rules[].type` (text, may be left out): the type's name or the element's ObjectType.
- `rules[].property` (text, may be left out): a property as Set.Name, such as Pset_WallCommon.LoadBearing.
- `rules[].value` (text, may be left out): the property's value; null for any that is filled in.

Answer: `dataset`, `schedule`, `rules`, `adds`, `without_task`, `without_elements`, `steps`, `more_steps`.

Example:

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

Makes a list of setting-out points of a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `ifc_class` (text, may be left out): the elements whose corners are wanted, by their IFC class with its subclasses, such as IfcFooting, IfcColumn or IfcWall.
- `elements` (list, may be left out): these elements instead, by their GlobalIds.
- `grid` (yes or no, may be left out): the crossings of the grid's axes too; null for yes when the model has a grid.
- `storey` (text, may be left out): only this storey, by its name.
- `prefix` (text, may be left out): a text before every number, such as P.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.

Answer: `id`, `name`, `points`, `without`, `crs`.

Example:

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

Holds points measured in against the model's setting-out points.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `ifc_class` (text, may be left out): the elements whose corners are wanted, by their IFC class with its subclasses, such as IfcFooting, IfcColumn or IfcWall.
- `elements` (list, may be left out): these elements instead, by their GlobalIds.
- `grid` (yes or no, may be left out): the crossings of the grid's axes too; null for yes when the model has a grid.
- `storey` (text, may be left out): only this storey, by its name.
- `prefix` (text, may be left out): a text before every number, such as P.
- `measured` (text): the table of points measured in: dataset id or exact name.
- `tolerance_mm` (number): the tolerance in plan and in height, in millimetres: the project's own, asked of the person.

Answer: `dataset`, `measured`, `tolerance_mm`, `compared`, `not_measured`, `unknown`, `x_is_north`, `outside`, `points`, `truncated`.

Example:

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

Lists the files kept for the building's diary.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `dataset`, `files`.

Example:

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

Keeps a file for the building's diary beside the model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `name` (text, may be left out): the file's name with its ending; null for the name it has in the dataset it comes from.
- `content_base64` (text, may be left out): the content as base64.
- `from` (text, may be left out): or a dataset of documents or pictures that has the file: id or exact name.
- `file` (text, may be left out): the file in that dataset, null for the first.

Answer: `dataset`, `identification`, `name`, `type`, `bytes`, `was_there`.

Example:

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

Deletes a file of the diary that nothing in the model names.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `identification` (text): the file's identification, sha256: and its sum, from list_logbook_files.

Answer: `dataset`, `name`, `deleted`.

Example:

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

Lists the points of a model's control plan.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `dataset`, `points`.

Example:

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

Adds a control point to a model's control plan.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `title` (text): what is checked.
- `requirement` (text, may be left out): the requirement it is checked against, as it is to be cited; null when it is not said.
- `basis` (text, may be left out): the basis, such as a drawing or an instruction; null when it is not said.
- `method` (text, may be left out): how it is checked; null when it is not said: `visual`, `measure`, `test`, `pressure`, `photo`, `inspection`, `standard`, `self`, `ids`.
- `who` (text, may be left out): who checks; null when it is not said.
- `role` (text, may be left out): that person's role; ka is the controlling official (kontrollansvarig); null when it is not said: `client`, `ka`, `designer`, `contractor`, `expert`, `ventilation`, `body`, `assessor`.
- `stage` (text, may be left out): when in the work, such as before casting; null when it is not said.
- `due` (text, may be left out): the day, as 2027-03-01; null when it is not said.
- `documentation` (text, may be left out): what is to show that it was checked; null when it is not said: `photo`, `self`, `inspection`, `certificate`, `test`, `measure`, `protocol`.
- `properties` (list, may be left out): the technical requirements of PBL 8 kap. 4 § it is about, by number; only in Sweden; null for none.
- `elements` (list, may be left out): GlobalIds of the elements it is about; null for none.

Answer: `dataset`, `point`.

Example:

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

Changes a control point that has not been checked yet.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `point` (text): the control point: its id or exact title, from list_control_points.
- `title` (text, may be left out): what is checked; null leaves it.
- `requirement` (text, may be left out): the requirement it is checked against, as it is to be cited; null leaves it, empty takes it away.
- `basis` (text, may be left out): the basis, such as a drawing or an instruction; null leaves it, empty takes it away.
- `method` (text, may be left out): how it is checked; null leaves it, empty takes it away: `visual`, `measure`, `test`, `pressure`, `photo`, `inspection`, `standard`, `self`, `ids`, ``.
- `who` (text, may be left out): who checks; null leaves it, empty takes it away.
- `role` (text, may be left out): that person's role; ka is the controlling official (kontrollansvarig); null leaves it, empty takes it away: `client`, `ka`, `designer`, `contractor`, `expert`, `ventilation`, `body`, `assessor`, ``.
- `stage` (text, may be left out): when in the work, such as before casting; null leaves it, empty takes it away.
- `due` (text, may be left out): the day, as 2027-03-01; null leaves it, empty takes it away.
- `documentation` (text, may be left out): what is to show that it was checked; null leaves it, empty takes it away: `photo`, `self`, `inspection`, `certificate`, `test`, `measure`, `protocol`, ``.
- `properties` (list, may be left out): the technical requirements of PBL 8 kap. 4 § it is about, by number; only in Sweden; null leaves them, an empty list takes them away.

Answer: `dataset`, `changed`, `point`.

Example:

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

Deletes a control point that has not been checked yet.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `point` (text): the control point: its id or exact title, from list_control_points.

Answer: `dataset`, `deleted`.

Example:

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

Lists the coordination models and how their files stand now.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text, may be left out): only those of this model, or null for all.

Answer: `models`, `withheld`.

Example:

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

Saves a coordination model: which files, which version and who answers for each.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.
- `files` (list, may be left out): the models to link to it, or null for those linked now.
- `responsible` (list, may be left out): who answers for which file.
- `responsible[].dataset` (text)
- `responsible[].responsible` (text): a company, a discipline or a role.
- `keep_versions` (yes or no, may be left out): true to keep a version of each file too, so that it can be shown later; it takes as much room as the files.

Answer: `id`, `name`, `model`, `saved_at`, `files`, `views`, `issues`.

Example:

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

Saves the present state in a coordination model.

Changes; from the tier BIM and GIS.

Arguments:

- `coordination` (text): the coordination model: dataset id or exact name, from list_coordination_models.
- `name` (text, may be left out): a new name, or null to keep it.
- `responsible` (list, may be left out): who answers for which file.
- `responsible[].dataset` (text)
- `responsible[].responsible` (text): a company, a discipline or a role.
- `keep_versions` (yes or no, may be left out): true to keep a version of each file too, so that it can be shown later; it takes as much room as the files.

Answer: `id`, `name`, `model`, `saved_at`, `files`, `views`, `issues`.

Example:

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

Links just the files a coordination model saved.

Changes; from the tier BIM and GIS.

Arguments:

- `coordination` (text): the coordination model: dataset id or exact name, from list_coordination_models.

Answer: `id`, `name`, `model`, `saved_at`, `files`, `views`, `issues`, `missing`.

Example:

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

Lists the model's design alternatives and compares their quantities.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `question` (text, may be left out): only this question, with its comparison; null for all without.

Answer: `dataset`, `questions`, `comparison`.

Example:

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

Adds an open question with design alternatives to a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `question` (text): what is not decided yet, such as Trappans läge.
- `alternatives` (list): the alternatives, in their order.
- `alternatives[].name` (text)
- `alternatives[].elements` (list): the GlobalIds of its elements.
- `shown` (text, may be left out): the alternative to show, or null for all.

Answer: `dataset`, `question`, `shown`, `alternatives`.

Example:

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

Changes a question: its alternatives, its name or which one is shown.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `question` (text): the question's name, from list_design_questions.
- `name` (text, may be left out): a new name, or null to keep it.
- `alternatives` (list, may be left out): all the alternatives, or null to keep them.
- `alternatives[].name` (text)
- `alternatives[].elements` (list): the GlobalIds of its elements.
- `shown` (text, may be left out): the alternative to show, an empty text for all, or null to keep it.

Answer: `dataset`, `question`, `shown`, `alternatives`.

Example:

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

Deletes a question and its alternatives; the elements stay.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `question` (text): the question's name, from list_design_questions.

Answer: `dataset`, `question`, `deleted`.

Example:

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

Lists a model's quantities, by type, storey or material.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `groups` (list, may be left out): what the rows are of, at most two (type, the IFC class).
- `category` (text, may be left out): only this category of the model's table, such as byggdel (building elements), or null for all; it is not an IFC class.
- `source` (text, may be left out): the file's quantity sets, the file and the geometry for what it lacks, or the geometry (file): `file`, `mixed`, `geometry`.
- `against` (text, may be left out): another model (dataset id or exact name), or the number of a saved version of this one, to list what differs from it.
- `limit` (whole number, may be left out): the most rows of each list (200).

Answer: `dataset`, `source`, `columns`, `rows`, `more`, `elements`, `measured`, `without`, `coverage`, `differences`.

Example:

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

Saves a model's quantities as a quantity list.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `groups` (list, may be left out): what the rows are of, at most two (type, the IFC class).
- `category` (text, may be left out): only this category of the model's table, such as byggdel (building elements), or null for all.
- `source` (text, may be left out): the file's quantity sets, the file and the geometry for what it lacks, or the geometry (file): `file`, `mixed`, `geometry`.
- `name` (text, may be left out): the new dataset's name, or null for a name after the model's.

Answer: `id`, `name`, `rows`, `without`, `coverage`.

Example:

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

Lists a model's cost schedules, what the items cost and which building elements have no cost.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `schedule` (text, may be left out): only this schedule, by its name or GlobalId.
- `limit` (whole number, may be left out): the most rows of each list (200).

Answer: `dataset`, `currency`, `schedules`, `items`, `more`, `elements`.

Example:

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

Computes a model's climate impact in the construction stage.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `by` (text, may be left out): the categories of the Swedish declaration or the layers of the building; null for what the country's rules use: `category`, `layer`.
- `value` (text, may be left out): which of Boverket's two A1-A3 values (conservative); other databases have one: `conservative`, `typical`.
- `limit` (whole number, may be left out): the most materials named in lacking (200).

Answer: `dataset`, `by`, `source`, `value`, `total_kg`, `complete`, `area_m2`, `per_m2_kg`, `groups`, `site_energy`, `rows`, `counted`, `lacking`, `lacking_more`, `without_a4`, `without_a5`, `proposed`, `is_external`, `undecided`, `uncertain`, `left_out`.

Example:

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

Computes a model's climate impact over its whole life cycle, module by module.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `value` (text, may be left out): which of Boverket's two A1-A3 values (conservative); other databases have one: `conservative`, `typical`.

Answer: `dataset`, `source`, `value`, `years`, `replacements`, `area_m2`, `total_kg`, `per_m2_kg`, `complete`, `modules`, `groups`, `limits`, `open`, `energy_withheld`, `is_external`, `left_out`.

Example:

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

Lists a model's materials with their climate resource and what lacks a figure.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `lacking` (yes or no, may be left out): true: only the materials that lack a figure.
- `text` (text, may be left out): words to search the database's resources for.
- `limit` (whole number, may be left out): the most lines of each list (200).

Answer: `dataset`, `source`, `materials`, `more`, `resources`, `resources_more`.

Example:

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

Chooses climate resources for a model's materials.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `resources` (text): a resource for each material, as JSON: {"the material's key or name": resource id, null or ""}.

Answer: `dataset`, `changed`, `lacking`.

Example:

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

Sets the data for the climate calculation of a model's whole life.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `declarations` (text, may be left out): JSON: {"the material's key or name" (list_climate_materials): {"number", "value": kg CO2e per unit for A1-A3, "unit": kg, m3, m2 or st, "indicator": GWP-GHG, GWP-fossil or GWP-total, "for_waste": true when it counts for the waste too} or null}.
- `materials` (text, may be left out): JSON: {"the material's key or name": {"source", "kind": epd or default, "unit", "indicator", "no_biogenic": true when the product holds no biogenic carbon, "service_life": whole years, "values": {module: kg CO2e per unit}} or null}; modules a1a3, a4, a5, b1, b2, b3, c1, c2, c3, c4, d1.
- `lives` (text, may be left out): JSON: {"the type's name, or the IFC class of elements without a type": {"years": whole years, "source"} or null}.
- `building` (text, may be left out): JSON: {module: {"kg": kg CO2e, "per_m2": true when it is per square metre of gross floor area, "kind": own or default, "source"} or null}; modules b1, b2, b3, b4, c1, c2, c3, c4, d1.

Answer: `dataset`, `changed`, `open`.

Example:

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

Tries modelling steps without changing the model.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made.
- `preview` (yes or no, may be left out): also try the steps on a copy of the model (needs the app's Python, which starts after the person's yes).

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

Answer: `done`, `steps`, `errors`, `findings`, `created`, `changed`, `deleted`, `warnings`, `notes`, `losses`, `changeset_id`, `wrong`, `preview`, `clashes`.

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

### generate_site_steps

Proposes the steps of a site model from an area on the map.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `area` (text): the area in WGS 84 as JSON: [west, south, east, north] or its points [[longitude, latitude], …].
- `dataset` (text, may be left out): the model placed on the map that the steps are for, null for a new one.
- `cell` (number, may be left out): the terrain's cell in metres, null for the finest that the area allows.
- `terrain` (yes or no, may be left out): false leaves the terrain out, null: with it.
- `layers` (text, may be left out): what stands and lies there, as JSON: [{"kind": buildings, boundaries, plan, roads, water, landcover or trees, "dataset": id or name, "heights": a point cloud for the buildings' heights, "most": the most trees}].
- `building_height` (number, may be left out): a building's height in metres where the source has none (6).
- `road_width` (number, may be left out): a road's width in metres where the source has none (6).

Answer: `dataset`, `area_m2`, `cell_m`, `municipality`, `crs`, `elevation`, `new_model`, `layers`, `step_count`, `steps`.

Example:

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

Computes a model's place on the map from points known in both.

Reads; from the tier BIM and GIS.

Arguments:

- `points` (text): the points as JSON: [{"x", "y" in the model in metres, "east", "north" on the map}, …].
- `crs` (text): the map's system, such as EPSG:3006.
- `height` (number, may be left out): the height above the sea of the model's zero, null when it is not known.

Answer: `crs`, `eastings`, `northings`, `rotation`, `latitude`, `longitude`, `scale`, `residuals_m`, `rms_m`, `checked`, `steps`.

Example:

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

Lists a model's sheets with their settings and title block.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `sheets`, `title_block`, `defined`, `storeys`, `documents`.

Example:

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

Lists the settings a sheet can have.

Reads; from the tier BIM and GIS.

Arguments:

- `kind` (text, may be left out): only those of this kind, null for all: `plan`, `ceiling`, `section`, `elevation`, `schedule`.

Answer: `settings`.

Example:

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

Adds a sheet to a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `settings` (text): the settings as a JSON object {name: value}, as list_sheet_settings has them; in update_sheet null takes one away.
- `before` (whole number, may be left out): the number of the sheet it goes before, null for last.

Answer: `sheet`, `title`, `settings`, `sheets`, `note`.

Example:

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

Counts the sheets create_sheets would make.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `of` (text): storeys: a plan of each storey (or a ceiling plan, with kind in settings); rooms: a plan of each room, cut to it; walls: every wall of each room seen from inside, the interior elevations: `storeys`, `rooms`, `walls`.
- `settings` (text, may be left out): the settings all of them share as a JSON object, as list_sheet_settings has them: paper, scale, tags, measures and so on; null for the usual.
- `storeys` (list, may be left out): only these storeys, by name; null for all.
- `rooms` (list, may be left out): only these rooms, by number and name as list_rooms has them; null for all.
- `sides` (list, may be left out): for walls: only those that lie to the north, east, south or west; null for all.
- `per_sheet` (whole number, may be left out): the most drawings on one sheet, laid in a grid; null for 1, and for walls all of a room's.
- `name` (text, may be left out): the drawings' names as a pattern with {storey}, {room}, {side}, {detail} (the place on the sheet: 1, 2 …) and {n} (the sheet's number; {nnn} for 001); the name is printed on the sheet; null for the app's own.
- `start` (whole number, may be left out): the number {n} has on the first sheet, null for its place among the sheets.
- `before` (whole number, may be left out): the number of the sheet they go before, null for last.

Answer: `sheets`, `views`, `rooms`, `list`, `left_out`, `note`.

Example:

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

Makes many sheets at once: per storey, per room or of every room's walls.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `of` (text): storeys: a plan of each storey (or a ceiling plan, with kind in settings); rooms: a plan of each room, cut to it; walls: every wall of each room seen from inside, the interior elevations: `storeys`, `rooms`, `walls`.
- `settings` (text, may be left out): the settings all of them share as a JSON object, as list_sheet_settings has them: paper, scale, tags, measures and so on; null for the usual.
- `storeys` (list, may be left out): only these storeys, by name; null for all.
- `rooms` (list, may be left out): only these rooms, by number and name as list_rooms has them; null for all.
- `sides` (list, may be left out): for walls: only those that lie to the north, east, south or west; null for all.
- `per_sheet` (whole number, may be left out): the most drawings on one sheet, laid in a grid; null for 1, and for walls all of a room's.
- `name` (text, may be left out): the drawings' names as a pattern with {storey}, {room}, {side}, {detail} (the place on the sheet: 1, 2 …) and {n} (the sheet's number; {nnn} for 001); the name is printed on the sheet; null for the app's own.
- `start` (whole number, may be left out): the number {n} has on the first sheet, null for its place among the sheets.
- `before` (whole number, may be left out): the number of the sheet they go before, null for last.

Answer: `sheets`, `views`, `rooms`, `list`, `left_out`, `total`, `note`.

Example:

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

Changes a sheet's settings.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `sheet` (whole number): the sheet's number, from list_sheets.
- `settings` (text): the settings as a JSON object {name: value}, as list_sheet_settings has them; in update_sheet null takes one away.

Answer: `sheet`, `title`, `settings`, `before`, `note`.

Example:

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

Takes a sheet away from a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `sheet` (whole number): the sheet's number, from list_sheets.

Answer: `deleted`, `sheets`.

Example:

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

Changes the title block of a model's sheets.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `property` (text, may be left out): the property's designation, empty for the model's own.
- `drawn` (text, may be left out): who has drawn the sheets.
- `responsible` (text, may be left out): who answers for them.
- `logo` (text, may be left out): the logotype: the id or exact name of a dataset with the picture (PNG, JPEG or SVG), empty to take it away.
- `logo_file` (text, may be left out): the picture in that dataset, null for the first.

Answer: `title_block`.

Example:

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

Draws a sheet as a picture or a PDF.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `sheet` (whole number): the sheet's number, from list_sheets.
- `format` (text, may be left out): null for png: `png`, `svg`, `pdf`.

Answer: `file`, `title`, `note`, `image`.

Example:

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

Lays a PDF page, a DXF drawing or a picture under a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `drawing` (text): the drawing: the id or exact name of a dataset with a PDF document, a DXF drawing or pictures.
- `file` (text, may be left out): the document or the picture in the dataset, null for the first.
- `page` (whole number, may be left out): the PDF's page, null for 1.
- `part` (whole number, may be left out): which of several drawings on the page, null for the storey's.
- `storey` (text, may be left out): the storey's name, building/name or GlobalId, null for the lowest in use.
- `scale` (number, may be left out): how many times larger the building is than the drawing: 100 for 1:100; null for what the drawing states.
- `origin` (list, may be left out): where the drawing's lower left corner (a DXF's zero) lies, [x, y] in metres in the storey's plane.
- `rotation` (number, may be left out): degrees counter-clockwise.
- `drawing_points` (list, may be left out): two points of the drawing, [[x, y], [x, y]]: millimetres of paper from the page's lower left corner, a DXF's own units, or a picture's pixels from its lower left corner; together with model_points they give the scale, the origin and the rotation, together with length or paper_length the scale alone.
- `model_points` (list, may be left out): where those two points lie, [[x, y], [x, y]] in metres in the storey's plane.
- `length` (number, may be left out): how far apart the two drawing_points are in the building, metres, in place of model_points.
- `paper_length` (number, may be left out): how far apart they are on the printed paper, centimetres, as read on a ruler; scale is then the scale the drawing states, null for 100.
- `corners` (list, may be left out): for a photo taken askew: the four corners of something that is a rectangle (the drawing's frame, the paper), in the picture's pixels from its lower left corner; the picture is shown straight, and drawing_points are still the pixels of the picture as it came.
- `units` (text, may be left out): a DXF's units, null for what the file says: `m`, `cm`, `mm`, `in`, `ft`.
- `opacity` (number, may be left out): 0 to 1, null for 0.6.

Answer: `underlay`, `drawing`, `name`, `kind`, `file`, `page`, `storey`, `origin`, `scale`, `rotation`, `units`, `visible`, `opacity`, `replaced`, `paper`, `scale_stated`, `scales_mentioned`, `scale_from`, `scale_sure`, `placed_by`, `place_sure`, `extent`, `parts`, `uncertain`.

Example:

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

Lists the underlays of a model.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `underlays`.

Example:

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

Takes an underlay away from a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `underlay` (whole number, may be left out): the underlay's number, from list_underlays; null when the model has one.

Answer: `deleted`, `left`.

Example:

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

Reads the storeys' levels, the floors, the openings' heights and the roof out of sections and elevations.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `drawing` (text): the dataset with the PDF or the DXF drawing: id or exact name.
- `file` (text, may be left out): one document of the dataset, null for all.
- `pages` (list, may be left out): the pages to read, or a DXF file's drawings counted from the left, null for those that say they are a section or an elevation.
- `scale` (number, may be left out): 100 for 1:100, null for the scale each page states.

Answer: `pages`, `storeys`, `floors`, `roof`, `notes`, `steps`.

Example:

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

Reads building parts out of an underlay: walls, doors, windows, columns, openings in floors, stairs, ramps, railings, spaces and the grid.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `underlay` (whole number, may be left out): the underlay's number, from list_underlays; null when the model has one.
- `roles` (text, may be left out): what layers and blocks are, as a JSON object {name: role} over what their names propose: wall, slab, space, column, grid, door, window, stair, label, or null for nothing; a block is door, window, column or stair.
- `stairs` (text, may be left out): what a person says of stairs found, as a JSON object {find id: {"risers": from floor to floor, "reverse": true to swap foot and top, false when the direction is right}}.
- `part` (whole number, may be left out): which of several drawings in the file, null for the storey's.
- `join` (yes or no, may be left out): false to read this sheet alone when the storey is divided on two, null to put them together.
- `wall_height` (number, may be left out): metres, null for the height to the storey above, else 3.
- `door_height` (number, may be left out): metres, null for 2.1.
- `window_height` (number, may be left out): metres, null for 1.2.
- `sill` (number, may be left out): the height under a window in metres, null for 0.9.
- `slab_thickness` (number, may be left out): metres, null for 0.25.
- `stair_rise` (number, may be left out): what a stair rises in metres, null for the height to the storey above, else 3.
- `leave_out` (list, may be left out): finds, by their id, to leave out of the steps.
- `uncertain` (yes or no, may be left out): whether the steps have the uncertain finds too, null for yes.
- `heights_from` (text, may be left out): the dataset with the PDF or DXF drawing whose sections and elevations say how high the doors and windows sit, how thick the floor is and how high the top storey's walls are (often the drawing itself); null to use the measures given.

Answer: `underlay`, `storey`, `read_from`, `scale`, `scale_stated`, `scale_suggested`, `door_width`, `exact_mm`, `layers`, `parts`, `joined`, `not_joined`, `measures`, `counts`, `uncertain`, `finds`, `finds_cut`, `not_read`, `notes`, `steps`.

Example:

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

Reads the lines, fill and typeface of an underlay.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `underlay` (whole number, may be left out): the underlay's number, from list_underlays; null when the model has one.
- `scale` (number, may be left out): the scale the model's drawing is to have, 100 for 1:100: needed for a DXF's texts and hatchings.

Answer: `underlay`, `drawing`, `look`, `text_height`, `font`, `walls_by_name`, `notes`.

Example:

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

Changes the lines, fill and text of the model's drawings.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `drawing` (text, may be left out): one drawing by its name; null for all.
- `look` (object, may be left out): as read_drawing_look answers it.
- `look.cut` (number, may be left out): width of the lines of what is cut, mm on paper.
- `look.open` (number, may be left out): width of cut doors, windows and railings, mm.
- `look.seen` (number, may be left out): width of what is seen, mm.
- `look.ink` (text, may be left out): the colour of the lines, #rrggbb.
- `look.fill` (text, may be left out): what fills walls and the like where they are cut, whatever their material: `none`, `solid`, `lines`.
- `look.fill_color` (text, may be left out): the fill's colour, #rrggbb.
- `look.angles` (list, may be left out): one or two angles of the fill's lines, degrees.
- `look.spacing` (number, may be left out): between the fill's lines, mm on paper.
- `look.hatch` (number, may be left out): width of the fill's lines, mm.
- `look.wide` (number, may be left out): the texts' width, 1 for the app's own typeface.
- `look.italic` (yes or no, may be left out): slanted texts.
- `text_height` (number, may be left out): the capitals' height, mm on paper.
- `reset` (yes or no, may be left out): true takes the look away.

Answer: `drawings`.

Example:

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

Lists the last and the next ventilation control (OVK) of all the models.

Reads; from the tier BIM and GIS.

No arguments.

Answer: `controls`, `unread`.

Example:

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

Lists the type libraries and the types in them.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `library` (text, may be left out): a library from this command, to get its types.

Answer: `libraries`, `library`, `types`, `truncated`.

Example:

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

Reads a section of the building regulations.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `rule` (text, may be left out): a rule's id, such as ramp-slope.
- `regulation` (text, may be left out): the regulation, such as BFS 2024:12.
- `paragraph` (text, may be left out): chapter and section, such as 2-4.

Example:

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

Searches for classes in the free dictionaries of bSDD.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `text` (text): the words to search for.
- `limit` (whole number, may be left out): the most classes (10).

Answer: `classes`, `truncated`, `dictionaries`.

Example:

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

Draws a picture of the model from a view.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `view` (text, may be left out): the named view (iso): `iso`, `top`, `front`, `back`, `left`, `right`, `bottom`.
- `azimuth` (number, may be left out): degrees clockwise from the model's north, the side the camera looks from.
- `elevation` (number, may be left out): degrees above the horizon (30).
- `storey` (text, may be left out): only this storey.
- `ifc_class` (text, may be left out): only this IFC class with its subclasses, such as IfcWall.
- `ids` (list, may be left out): STEP ids or GlobalIds to mark, at most 500.
- `isolate` (yes or no, may be left out): draw only the elements in ids.
- `projection` (text, may be left out): how the depth is drawn (perspective): `perspective`, `orthographic`.

Answer: `files`, `shows`, `count`, `image`.

Example:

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

Draws a picture of a storey's plan or a section.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `kind` (text): a storey's plan or a vertical section: `plan`, `section`.
- `storey` (text, may be left out): the storey; a plan needs it.
- `cut_height` (number, may be left out): metres above the floor where the plan is cut (1.2).
- `axis` (text, may be left out): the axis the section runs along (x): `x`, `y`.
- `at` (number, may be left out): where the section lies on the other axis, in metres (the middle).
- `start` (list, may be left out): where the section's line begins, [x, y] in metres.
- `end` (list, may be left out): where the section's line ends, [x, y] in metres.

Answer: `files`, `shows`, `count`, `levels`, `image`.

Example:

```sh
python tools/dataspatium.py run render_section --args '{"dataset": "Huset", "kind": "plan", "storey": "Plan 1", "cut_height": null, "axis": null, "at": null, "start": null, "end": null}'
```

```python
await dm_run("render_section", dataset="Huset", kind="plan", storey="Plan 1", cut_height=None, axis=None, at=None, start=None, end=None)
```

```r
dm_run("render_section", dataset = "Huset", kind = "plan", storey = "Plan 1", cut_height = NULL, axis = NULL, at = NULL, start = NULL, end = NULL)
```

## Plans, map layers and drawings

### query_plan

Reads a plan with one of the read tools.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `tool` (text): a read tool, such as get_plan_overview or list_provisions.
- `arguments` (text, may be left out): its arguments as a JSON object, or null.

Example:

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

Tries a German plan's file against schema files of your own (XSD).

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the plan: dataset id or exact name.
- `schemas_base64` (text): a ZIP of the .xsd files, in their folders, as base64.
- `limit` (whole number, may be left out): at most this many findings, null for 200.

Answer: `status`, `summary`, `namespace`, `schema_files`, `missing`, `unreadable`, `unresolved`, `findings`, `truncated`.

Example:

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

Tries steps in a plan without changing it.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made.

Answer: `steps`, `wrong`, `preview`.

Example:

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

Changes a plan with one or more steps as one change set.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made.
- `note` (text, may be left out): why, in a sentence, kept with the step.

Answer: `done`, `steps`, `wrong`, `preview`.

Example:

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

Proposes plan provisions from a volume study.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model with the volume: dataset id or exact name, from list_datasets.
- `plan` (text, may be left out): the detailed plan the provisions are for, null for a new one.

Answer: `dataset`, `plan`, `crs`, `ground`, `provisions`, `step_count`, `steps`.

Example:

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

Tries a merge of two edited copies of one plan.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the plan that is changed: dataset id or exact name, from list_datasets.
- `copy` (text): the other copy, which stays as it is: dataset id or exact name, from list_datasets.
- `base` (text, may be left out): the version both copies came from: an id of bases, null for the nearest.
- `choices` (text, may be left out): a side for conflicts, as a JSON object {"the conflict's key": "ours" or "theirs"}.
- `others` (text, may be left out): the side for the conflicts not in choices, null to leave them open: `ours`, `theirs`.

Answer: `bases`, `base`, `taken`, `taken_more`, `conflicts`, `conflicts_more`, `open`.

Example:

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

Merges two edited copies of one plan.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the plan that is changed: dataset id or exact name, from list_datasets.
- `copy` (text): the other copy, which stays as it is: dataset id or exact name, from list_datasets.
- `base` (text, may be left out): the version both copies came from: an id of bases, null for the nearest.
- `choices` (text, may be left out): a side for conflicts, as a JSON object {"the conflict's key": "ours" or "theirs"}.
- `others` (text, may be left out): the side for the conflicts not in choices, null to leave them open: `ours`, `theirs`.

Answer: `done`, `rows`, `base`, `taken`, `taken_more`, `conflicts`, `conflicts_more`, `open`.

Example:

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

Reads a map layer with one of the read tools.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `tool` (text): a read tool, such as get_layer_overview or list_features.
- `arguments` (text, may be left out): its arguments as a JSON object, or null.

Example:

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

Tries steps in a map layer without changing it.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made.

Answer: `steps`, `wrong`, `preview`.

Example:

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

Changes a map layer with one or more steps as one change set.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made.
- `note` (text, may be left out): why, in a sentence, kept with the step.

Answer: `done`, `steps`, `wrong`, `preview`.

Example:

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

Tries steps in a DXF drawing without changing it.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; ids are the column id as it was before the first step.

Answer: `steps`, `wrong`.

Example:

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

Changes a DXF drawing with one or more steps.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `steps` (text): the steps as a JSON array of {"tool": operation name, its arguments beside it}; ids are the column id as it was before the first step.
- `note` (text, may be left out): why, in a sentence, kept with the step.

Answer: `done`, `steps`, `wrong`, `objects`, `added`.

Example:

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

Puts a scanned plan map in its place with pairs of points and tells the error in each.

Changes; from the tier BIM and GIS.

Arguments:

- `plan` (text): the plan: dataset id or exact name.
- `sheet` (text): the map sheet: the id or exact name of a dataset with pictures or a PDF document.
- `file` (text, may be left out): the picture or the document in the dataset, null for the first.
- `page` (whole number, may be left out): the PDF's page, null for 1.
- `points` (list): the points on the sheet and the same points on the ground.
- `points[].x` (number)
- `points[].y` (number)
- `points[].easting` (number)
- `points[].northing` (number)
- `points[].out` (yes or no, may be left out): true: the point takes no part, and only its distance is told.
- `crs` (text, may be left out): the points' system as EPSG:3006 and so on, null for the plan's own.
- `transform` (text, may be left out): null for helmert: `helmert`, `affine`.
- `scale` (number, may be left out): the scale the sheet states, 1000 for 1:1000.
- `dpi` (number, may be left out): the pixels per inch the paper was scanned with; a PDF's page is known.
- `accept_doubtful` (yes or no, may be left out): true: keep it though one point does not agree with the rest.

Answer: `placed`, `plan`, `sheet`, `file`, `page`, `crs`, `transform`, `points`, `mean_error`, `largest_error`, `doubtful_point`, `pixel`, `rotation`, `scale`, `uncertainty`, `raster`, `uncertain`.

Example:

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

Finds the areas of a plan map in its place, as proposals that a person compares with the map.

Changes; from the tier BIM and GIS.

Arguments:

- `plan` (text): the plan: dataset id or exact name.
- `sheet` (text, may be left out): the sheet: the dataset it came from or the placed map, null for the only one.
- `file` (text, may be left out): the sheet's file, when the dataset has several.
- `page` (whole number, may be left out): the PDF's page, when several are placed.
- `lines` (text, may be left out): which lines divide the map of a detailed plan: all, only the wide ones, or none (its colours alone); null for all: `all`, `wide`, `none`.
- `least_area` (number, may be left out): the smallest area (m²), null for the app's own.
- `limit` (whole number, may be left out): how many to answer, at most 200 (default 50).

Answer: `plan`, `by`, `count`, `truncated`, `crs`, `areas`, `not_kept`, `next`.

Example:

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

Reads the provisions out of an old plan's documents, with what they may be today and how sure that is.

Changes; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `plan` (text): the plan: dataset id or exact name.
- `source` (text): what is read: the id or exact name of a dataset with a document or pictures.
- `file` (text, may be left out): the document or the picture in the dataset, null for the first.
- `pages` (text, may be left out): the PDF's pages, as 1-3, 5; null for all, at most 40 at a time.
- `day` (text, may be left out): the plan's day as 1965-06-10, null for the day the plan was adopted or got legal force.
- `limit` (whole number, may be left out): how many to answer, at most 200 (default 50).

Answer: `plan`, `source`, `day`, `found`, `pages`, `count`, `truncated`, `provisions`, `uncertain`, `next`.

Example:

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

Works out cut and fill for areas or buildings against the ground.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the areas: a map layer with polygons, or a building model whose buildings are taken.
- `ground` (text): the ground: a dataset with heights (a height raster, points, a surface or a point cloud).
- `level` (number, may be left out): the level to cut and fill to, in metres in the ground's height system; null for each area's own or the balance.
- `level_column` (text, may be left out): the layer's column with a level for each area, which goes before level.
- `planned` (text, may be left out): a planned ground instead of levels: another dataset with heights, or a model with its finished ground.
- `plots` (text, may be left out): a layer whose polygons the volumes are divided among, such as plots.
- `factor` (number, may be left out): how much room what is dug takes loose, over its volume in the ground; null for not worked out, and never assumed.
- `limit` (whole number, may be left out): the most areas and plots listed (100); the total has them all.

Answer: `dataset`, `ground`, `total`, `basis`, `areas`, `plots`, `truncated`.

Example:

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

Saves cut and fill as a map layer, as a picture too.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the areas: a map layer with polygons, or a building model whose buildings are taken.
- `ground` (text): the ground: a dataset with heights (a height raster, points, a surface or a point cloud).
- `level` (number, may be left out): the level to cut and fill to, in metres in the ground's height system; null for each area's own or the balance.
- `level_column` (text, may be left out): the layer's column with a level for each area, which goes before level.
- `planned` (text, may be left out): a planned ground instead of levels: another dataset with heights, or a model with its finished ground.
- `plots` (text, may be left out): a layer whose polygons the volumes are divided among, such as plots.
- `factor` (number, may be left out): how much room what is dug takes loose, over its volume in the ground; null for not worked out, and never assumed.
- `picture` (yes or no, may be left out): true for a picture of the depths too, to lay on the map.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.

Answer: `id`, `name`, `rows`, `picture`, `dataset`, `ground`, `total`, `basis`.

Example:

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

Makes a DXF drawing a map layer.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the drawing: dataset id or exact name.
- `crs` (text, may be left out): the drawing's coordinate system, such as EPSG:3006, or null for the one it names or fits.
- `unit` (text, may be left out): the drawing's unit, or null for the one it names or fits: `mm`, `cm`, `dm`, `m`, `km`, `in`, `ft`, `yd`.
- `without_layers` (list, may be left out): the drawing's layers to leave out, by their names.
- `name` (text, may be left out): the new dataset's name, or null for the app's own.

Answer: `id`, `name`, `rows`, `crs`, `crs_from`, `unit`, `unit_from`.

Example:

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

Searches for a place or an address on the map.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `text` (text): the place, or an address where the service has them.

Answer: `places`, `addresses`.

Example:

```sh
python tools/dataspatium.py run find_place --args '{"text": "Örebro"}'
```

```python
await dm_run("find_place", text="Örebro")
```

```r
dm_run("find_place", text = "Örebro")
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

### change_map

Changes a saved map: colour by value, labels, legend, the order of the layers, extent and scale.

Changes; from the tier BIM and GIS.

Arguments:

- `chart` (text): the map chart's id or exact name.
- `name` (text, may be left out): a new name.
- `basemap` (text, may be left out): none or osm (OpenStreetMap): `none`, `osm`.
- `legend` (yes or no, may be left out)
- `height` (whole number, may be left out): the map's height (px).
- `view` (object, may be left out): the part shown: bounds, or a centre with a scale, or a scale alone about the same centre.
- `view.bounds` (list, may be left out): west, south, east, north.
- `view.center` (list, may be left out): longitude and latitude, or easting and northing with crs.
- `view.scale` (number, may be left out): 10000 for 1:10 000.
- `view.crs` (text, may be left out): the coordinates' system as EPSG:3006, null for degrees.
- `view.all` (yes or no, may be left out): true: no saved part, everything is shown.
- `order` (list, may be left out): the layers from the top down; those not named stay under them.
- `layers` (list, may be left out): the layers to change.
- `layers[].layer` (text): the layer's name, its id, or its place from the top as 1.
- `layers[].name` (text, may be left out): a new name.
- `layers[].remove` (yes or no, may be left out): true: take the layer out of the map; its dataset stays.
- `layers[].visible` (yes or no, may be left out)
- `layers[].color_by` (text, may be left out): the column whose values give the colours; an empty text for one colour.
- `layers[].mode` (text, may be left out): null: graduated for numbers, else category. plan_symbols: a comprehensive plan's own symbols: `category`, `graduated`, `plan_symbols`.
- `layers[].classes` (whole number, may be left out): how many classes numbers are divided into.
- `layers[].values` (list, may be left out): own colours and legend texts: value for a category, from and to for a class of numbers.
- `layers[].values[].value` (text, number, yes or no, may be left out)
- `layers[].values[].from` (number, may be left out)
- `layers[].values[].to` (number, may be left out)
- `layers[].values[].color` (text, may be left out)
- `layers[].values[].label` (text, may be left out)
- `layers[].label` (text, may be left out): the column written beside each object on the map and in its picture, where one label does not lie on another; an empty text for none.
- `layers[].designations` (yes or no, may be left out): plan_symbols: the land uses' designations are written too.
- `layers[].color` (text, may be left out): one colour as #2b6cb0.
- `layers[].opacity` (number, may be left out): 0 to 1: the fill, or a picture layer as a whole.
- `layers[].weight` (number, may be left out): the line's width (px).
- `layers[].radius` (number, may be left out): a point's radius (px).

Answer: `id`, `name`, `basemap`, `legend`, `height`, `view`, `layers`.

Example:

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

Draws a saved chart as a file.

Reads.

Arguments:

- `chart` (text): chart id or name.
- `format` (text): file format: `png`, `svg`, `pdf`.
- `group_column` (text, may be left out): column to make one chart per value of.

Answer: `done`, `files`, `problems`, `image`.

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

### render_map

Draws a plan, a layer or a DXF drawing as a picture, the whole or a part.

Reads; from the tier BIM and GIS.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `bounds` (list, may be left out): the part to draw, [least x, least y, greatest x, greatest y]: metres in the coordinate system the answer names, degrees (longitude, latitude), or a DXF's own units; null for all of it.
- `background` (text, may be left out): a raster to lay under it: dataset id or exact name.

Answer: `file`, `bounds`, `crs`, `unit`, `units_per_pixel`, `note`, `image`.

Example:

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

Draws a page of a PDF or a picture in the workspace, the whole or a part.

Reads.

Arguments:

- `dataset` (text): a document or a collection of pictures: dataset id or exact name, from list_datasets.
- `file` (text, may be left out): the file's name in the dataset (the first).
- `page` (whole number, may be left out): the page of the PDF (1).
- `bounds` (list, may be left out): the part to draw, [left, lower, right, upper] in mm on the page or in the picture's pixels; null for all of it.

Answer: `file`, `shows`, `page`, `pages`, `size`, `bounds`, `unit`, `units_per_pixel`, `image`.

Example:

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

Makes a ready dashboard of a model.

Changes; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `dashboard`, `name`, `charts`, `figures`, `renewed`, `without_figures`, `gross_volumes`.

Example:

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

Makes a height profile along lines, with a chart.

Changes; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `dataset` (text): the dataset with the lines: id or exact name.
- `column` (text, may be left out): the column with the geometries, or null for the likeliest.
- `label` (text, may be left out): the column that names the lines, or null for their row numbers.
- `rows` (whole number, may be left out): how many rows from the top, or null for the first alone.
- `step` (number, may be left out): metres between the points, or null for 10.

Answer: `id`, `name`, `chart`, `lines`, `points`, `with_height`.

Example:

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

Makes and saves a dashboard of saved charts.

Changes.

Arguments:

- `name` (text): the dashboard's name.
- `charts` (list): the charts by id or exact name, in order.
- `columns` (whole number, may be left out): how many charts beside each other, 1 to 3; null is 2.
- `filters` (list, may be left out): columns to filter all the charts by, or null.
- `description` (text, may be left out): what it shows, or null.

Answer: `id`, `name`, `charts`.

Example:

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

### read_picture_text

Reads the text in pictures and scanned pages, on this computer.

Changes.

Arguments:

- `dataset` (text): a document or a collection of pictures: dataset id or exact name, from list_datasets.
- `files` (list, may be left out): only these files in the dataset, by name; null for all.
- `language` (text, may be left out): the text's language; null for the app's. English is read alongside: `sv`, `da`, `de`, `nb`, `nn`, `fi`, `is`, `en`.
- `limit` (whole number, may be left out): how many characters of the text to answer (4000).

Answer: `dataset`, `language`, `files`, `text`, `truncated`, `left`, `uncertain`.

Example:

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

Saves a document template.

Changes.

Arguments:

- `name` (text): the template's name.
- `body` (text): the template: Markdown with tags.

Answer: `id`, `name`.

Example:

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

### import_file

Reads a file, a text or a web address in as a dataset.

Changes.

Arguments:

- `name` (text, may be left out): the file's name with its ending, such as kommuner.csv; the dataset is named after it.
- `address` (text, may be left out): a web address (https) to fetch the file from.
- `text` (text, may be left out): the content as text, such as CSV, JSON or IFC.
- `content_base64` (text, may be left out): the content of any file as base64, at most 64 MB.

Answer: `datasets`, `notes`, `skipped`.

Example:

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

Writes a dataset as a file.

Changes.

Arguments:

- `dataset` (text): dataset id or exact name, from list_datasets.
- `format` (text): file format; original: the file as it was read in, unchanged; plan-xplan: a German plan with the changes made in the app; bcf: a dataset of issues with their comments and pictures, which the person reviews as the file is made; those of a kind (model-, plan-, raster-, graph formats) only for a dataset of that kind, and the error lists what this one has: `xlsx`, `csv`, `pdf`, `ods`, `json`, `geojson`, `kml`, `gpx`, `gpkg`, `dxf`, `xml`, `sqlite`, `datapackage`, `dcat`, `quality`, `bcf`, `parquet`, `sav`, `dta`, `rds`, `graphml`, `gexf`, `graph-json`, `cypher`, `graph-csv`, `ifcx-original`, `document-originals`, `document-text`, `images-zip`, `images-sheet`, `plan-sheet`, `plan-sheet-svg`, `plan-provisions`, `plan-description`, `plan-interpretation`, `plan-original`, `plan-xplan`, `plan-delivery`, `plan-detaljplan`, `plan-oversiktsplan`, `model-original`, `model-view-reference`, `model-view-transfer`, `model-ifczip`, `model-ifcxml`, `model-ifcjson`, `model-selection`, `model-storeys`, `model-landxml`, `model-properties`, `model-quantities`, `model-svg`, `model-pdf`, `model-quantities-xlsx`, `model-glb`, `model-glb-elements`, `model-obj`, `model-stl`, `model-usdz`, `model-3mf`, `model-drawings`, `model-drawings-svg`, `model-drawings-dxf`, `model-drawings-bonsai`, `model-bip`, `model-trafikverket`, `model-cityjson`, `model-byggnad`, `model-control-plan`, `model-ifcx-changes`, `model-ifcx-layers`, `raster-original`, `raster-image`, `ids-original`, `schedule-pdf`, `original`.
- `sheets` (list, may be left out): only these of a model's sheets, by the number list_sheets gives, for the formats model-drawings, model-drawings-svg and model-drawings-dxf; null for all.
- `storeys` (list, may be left out): only these storeys, by name: the sheets with a plan of them, for the same formats, or the IFC files of model-storeys, one per storey; null for all.
- `paper` (text, may be left out): the paper, for a model's sheets (A3, A2 or A1) and for plan-sheet; null for each sheet's own.
- `scale` (whole number, may be left out): the scale, 50 for 1:50, for a model's sheets and for plan-sheet; null for each sheet's own.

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

### list_ai_log

Lists what the AI and programs from outside have done in the app.

Reads.

Arguments:

- `limit` (whole number, may be left out): how many entries at most, 200 or fewer (50).

Answer: `entries`, `total`, `removed_before`, `withheld`.

Example:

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

Lists the files the commands have made.

Reads.

No arguments.

Answer: `files`, `withheld`.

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

### fetch_file

Hands out a file that a command has made.

Changes.

Arguments:

- `file` (text): the file's exact name, from list_files.

Answer: `name`, `type`, `size`, `encoding`, `content`, `changed_in_review`.

Example:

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

Packs datasets into a package to share.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `datasets` (list, may be left out): dataset ids or exact names, or null for all.
- `name` (text, may be left out): the package's name.
- `message` (text, may be left out): a message to the one who opens it.

Answer: `files`, `datasets`.

Example:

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

Makes the building's logbook as files.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `formats` (list, may be left out): the files to make: docx, pdf or html to read, xlsx, csv or json as data, icdd a linked container (ISO 21597) with all of it and what lies beside; null for docx.
- `name` (text, may be left out): the building's name in the logbook, null for the model's.
- `with_model` (yes or no, may be left out): whether the IFC file lies in the container (true).
- `with_datasets` (list, may be left out): other datasets that go along in the container, such as a table of maintenance: ids or exact names.
- `control_plan` (yes or no, may be left out): whether the control plan's points and their attachments go along (true).
- `consumption` (yes or no, may be left out): whether the building's consumption by the year and the month goes along (false): that of one home may be personal data, so ask the person.

Answer: `files`, `products`, `materials`, `hazards`, `documents`, `missing`, `waiting_steps`.

Example:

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

Makes a calendar file of the days in the building's logbook.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `files`, `days`, `past`.

Example:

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

Makes the basis for the ventilation control (OVK) as a PDF.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `files`, `sheets`, `drawings`, `papers`.

Example:

```sh
python tools/dataspatium.py run export_ventilation_basis --args '{"dataset": "Huset"}'
```

```python
await dm_run("export_ventilation_basis", dataset="Huset")
```

```r
dm_run("export_ventilation_basis", dataset = "Huset")
```

## Flows

### create_flow

Makes and saves a flow of commands.

Changes.

Arguments:

- `name` (text): the flow's name.
- `steps` (text): the steps as a JSON array.
- `description` (text, may be left out): what the flow does, or null.
- `continue_on_error` (yes or no, may be left out): go on after a step that fails; null is no. A step the person says no to always ends the flow.

Answer: `id`, `name`, `steps`, `asks`.

Example:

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

### check_flow

Tries a plan of many commands without running it.

Reads.

Arguments:

- `steps` (text, may be left out): the steps as a JSON array, as in run_plan.
- `flow` (text, may be left out): or a saved flow: its id or name.
- `preview` (yes or no, may be left out): also try the steps of change_model on a copy of the model (needs the app's Python, which starts after the person's yes).

Answer: `ok`, `wrong`, `unsure`, `waits`, `commands`, `changes`, `steps`.

Example:

```sh
python tools/dataspatium.py run check_flow --args '{"steps": [{"type": "command", "params": {"command": "read_rows", "args": {"dataset": "Kommuner"}}}], "flow": null, "preview": null}'
```

```python
await dm_run("check_flow", steps=[{"type": "command", "params": {"command": "read_rows", "args": {"dataset": "Kommuner"}}}], flow=None, preview=None)
```

```r
dm_run("check_flow", steps = list(list(type = "command", params = list(command = "read_rows", args = list(dataset = "Kommuner")))), flow = NULL, preview = NULL)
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

### start_python

Starts the app's Python.

Changes.

Arguments:

- `reason` (text, may be left out): why, in a sentence, shown to the person.

Answer: `running`, `version`.

Example:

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

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.

Answer: `projects`, `withheld`.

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

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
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

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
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

### cde_list_versions

Reads a file's history on the server: the versions, what they were built on and what the sender wrote.

Reads; may have to ask you, so it does not run in a flow at start.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
- `project` (text): the project's id or exact name (cde_list_projects).
- `file` (text): the file's exact name or document id.
- `limit` (whole number, may be left out): how many points of the history, newest first (20, at most 100).

Answer: `file`, `document_id`, `entries`, `total`, `truncated`, `unlisted`, `unlisted_note`.

Example:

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

Compares two versions of an IFC model on the server.

Reads; may have to ask you, so it does not run in a flow at start.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
- `project` (text): the project's id or exact name (cde_list_projects).
- `file` (text): the file's exact name or document id.
- `a` (whole number): the earlier version, by its number in cde_list_versions.
- `b` (whole number): the later version, in the same way.
- `limit` (whole number, may be left out): the most rows of each list (200).

Answer: `file`, `document_id`, `a`, `b`, `counts`, `added`, `removed`, `changed`, `new_guids`, `apart`, `withheld`, `truncated`.

Example:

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

Fetches a file from the server as a dataset: the latest version or an older one.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
- `project` (text): the project's id or exact name (cde_list_projects).
- `file` (text): the file's exact name or document id.
- `version` (whole number, may be left out): the version to fetch, by its number in cde_list_versions; null for the latest.

Answer: `id`, `name`, `kind`, `server_version`, `other_copies`.

Example:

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

Gives a model fetched from the server the server's latest version, in the same dataset.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the model: dataset id or exact name.
- `own_changes` (text, may be left out): replace: changes made here and never sent give way to the server's version, kept in a saved version; null to stop when there are any: `replace`.

Answer: `id`, `name`, `updated`, `from`, `server_version`, `own_changes`, `saved_version`, `note`.

Example:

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

Brings the server's latest version into a model or a table and keeps the changes made here.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the model or table: dataset id or exact name.
- `key` (text, may be left out): a table's column that tells its rows, one of the keys answered; remembered for the table.

Answer: `id`, `name`, `state`, `from`, `server_version`, `rooms`, `conflicts`, `keys`, `drafts`, `saved_version`, `said`.

Example:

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

Says whether the quantities and room boundaries of a model the server merged follow the shape.

Reads; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `id`, `name`, `server_version`, `state`, `count`, `untried`, `elements`, `truncated`, `reason`.

Example:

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

Works out anew the quantities and room boundaries left stale when the server merged a model.

Changes; may have to ask you, so it does not run in a flow at start.

Arguments:

- `dataset` (text): the model: dataset id or exact name.

Answer: `id`, `name`, `server_version`, `state`, `count`, `names`, `elements`, `nameless`, `truncated`, `reason`.

Example:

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

Puts a library of types on the server, after the review before sharing.

Changes; may have to ask you, so it does not run in a flow at start; sends text from the app; from the tier BIM and GIS.

Arguments:

- `library` (text): the library, an IFC model: dataset id or exact name, from list_datasets.
- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
- `project` (text): the project's id or exact name (cde_list_projects).
- `level` (text): whose library it becomes: `user`, `asset`, `organisation`, `project`.
- `next_version_of` (text, may be left out): the id or exact name of the library on that level that this is the next version of; null for a new library.
- `name` (text, may be left out): a new library's name; null for the dataset's.

Answer: `level`, `library`, `name`, `version`, `same_file`, `missing`.

Example:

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

Reads an issue on the server, with comments and the elements it points at.

Reads; may have to ask you, so it does not run in a flow at start; from the tier BIM and GIS.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
- `project` (text): the project's id or exact name (cde_list_projects).
- `topic` (text): the topic's guid or exact title.

Answer: `topic`, `comments`, `elements`, `viewpoints`, `truncated`.

Example:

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

Creates an issue on the server, after the review before sharing.

Changes; may have to ask you, so it does not run in a flow at start; sends text from the app; from the tier BIM and GIS.

Arguments:

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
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

- `source` (text): the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import.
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

### cde_query_graph

Asks the server's graph of the model a ready-made query.

Reads; may have to ask you, so it does not run in a flow at start; from the tier Experimental.

Arguments:

- `dataset` (text): an IFC model: dataset id or exact name, from list_datasets.
- `query` (text, may be left out): the query's name, or null to list them.
- `class` (text, may be left out): an IFC class, such as IfcWall.
- `pset` (text, may be left out): the property set's name.
- `property` (text, may be left out): the property's name.
- `global_id` (text, may be left out): an object's GlobalId.
- `since` (text, may be left out): a version index.

Example:

```sh
python tools/dataspatium.py run cde_query_graph --args '{"dataset": "Huset", "query": "storeys", "class": null, "pset": null, "property": null, "global_id": null, "since": null}'
```

```python
await dm_run("cde_query_graph", dataset="Huset", query="storeys", class_=None, pset=None, property=None, global_id=None, since=None)
```

```r
dm_run("cde_query_graph", dataset = "Huset", query = "storeys", class = NULL, pset = NULL, property = NULL, global_id = NULL, since = NULL)
```

## Every check and analysis

Each is run with `run_check` or `run_analysis`, or by its address as a command: `dataset`, the arguments here and `limit`. What was not tried stands in `untried` with the reason and never counts as no findings. A check reads, and changes nothing.

### check.health

Tries whether the model's file is whole: GlobalIds, structure, units, shapes and storeys (Model health).

For the kinds: `model`.

No arguments.

### check.design

Tries the design: ways to the rooms, doors, stairs, guards, falls and headroom (Design checks).

For the kinds: `model`.

- `fall` (number, may be left out): the height to fall from which a guard is asked for (m).
- `guard` (number, may be left out): the least height of a guard (m).
- `headroom` (number, may be left out): the least free height over a stair (m).
- `front` (number, may be left out): the free depth asked for before a door (m).
- `buried` (number, may be left out): how far a part may go into another before it is said (m).
- `hang` (number, may be left out): how far a part may hang over nothing (m).
- `toward` (number, may be left out): how far apart two parts may stand and still be taken to meet (m).
- `bearing` (number, may be left out): the shortest length a beam's end is to rest on (m).

### check.rooms

Tries the rooms: numbers, areas, storeys and planned area against drawn (Rooms).

For the kinds: `model`.

- `differ` (number, may be left out): how much the drawn area may differ from the planned (percent).
- `least` (number, may be left out): the least area of a room (m²).
- `only` (text, may be left out): words in the name of the rooms the least area holds for.

### check.furniture

Tries the furniture: free in front, passages and doors that hit it (Furniture).

For the kinds: `model`.

- `front` (number, may be left out): the free depth before a piece (m).
- `pass` (number, may be left out): the least width of a passage (m).

### check.network

Tries the networks of pipes, ducts and cables: loose ends, sizes, systems and falls (Networks).

For the kinds: `model`.

- `fall` (number, may be left out): the least fall of a waste pipe (mm per m); needs source.
- `source` (text, may be left out): where the least fall comes from.

### check.import

Tries what usually goes wrong in a file from the program that wrote it (After import).

For the kinds: `model`.

No arguments.

### check.suspects

Looks for parts whose class may be another, by shape and place (Suspected class).

For the kinds: `model`. Needs: the app's Python.

No arguments.

### check.drawing

Compares the model with the drawings laid as underlays: what is missing, too much, moved or of another measure (The model against the drawing).

For the kinds: `model`.

- `underlay` (text, may be left out): one drawing, by its dataset's id or name; null for all that lie under the model.
- `storey` (text, may be left out): only the drawings under this storey.
- `layers` (list, may be left out): what layers and blocks are, where their names do not say it.
- `layers[].name` (text): the layer's or the block's name.
- `layers[].role` (text): empty: not used: ``, `wall`, `slab`, `space`, `column`, `grid`, `door`, `window`, `label`.
- `exact_mm` (number, may be left out): smaller differences count as alike (20).
- `near_mm` (number, may be left out): how far away a moved part is looked for (500).

### check.sheet_clashes

Looks for texts and marks that clash on the model's sheets (The texts on the sheets).

For the kinds: `model`.

- `drawing` (text, may be left out): one drawing by its name; null for all.
- `depth_mm` (number, may be left out): how far two texts must lie in each other to be told of, on the paper (0.2).

### check.logcheck

Tries the logbook: events, days, waste and recovery (The logbook).

For the kinds: `model`.

No arguments.

### check.road_delivery

Tries a road or railway model before delivery (Delivery check).

For the kinds: `model`.

- `ids` (text, may be left out): an IDS file to try too: a dataset of the kind ids by id or name, or the name of one of the app's.

### check.line_report

Tries the lines' elements: gaps, angles, gradients and the drawn curve (Line report).

For the kinds: `model`.

- `gap` (number, may be left out): the largest gap between two elements (mm).
- `angle` (number, may be left out): the largest turn between two elements (gon).

### check.road_parts

Tries the facts of the road's parts: speed, traffic and type (The road's parts).

For the kinds: `model`.

No arguments.

### check.line_check

Tries a road's lines against the requirements in force for a speed (The line's geometry).

For the kinds: `model`.

- `speed` (whole number, may be left out): the reference speed (km/h); left out, the one the model says: `30`, `40`, `50`, `60`, `70`, `80`, `90`, `100`, `110`, `120`.
- `line` (text, may be left out): a line by its name or GlobalId; left out, all of them.
- `work` (text, may be left out): a new road or one rebuilt: `new`, `rebuilt`.
- `tilted` (yes or no, may be left out): the road has crossfall in its curves.
- `long` (yes or no, may be left out): the vertical curves are long.
- `lit` (yes or no, may be left out): the road is lit.
- `bus` (yes or no, may be left out): buses are to run on it.

### check.cant

Tries a track's lines: cant, deficiency, ramps and gradients (Cant).

For the kinds: `model`.

- `speed` (number): the speed (km/h).
- `category` (whole number, may be left out): the train category.
- `line` (text, may be left out): a line by its name or GlobalId; left out, all of them.
- `track` (text, may be left out): the kind of track: `main`, `other`, `side`.
- `traffic` (text, may be left out): the traffic: `freight`, `passenger`, `parking`.
- `work` (text, may be left out): a new track or an old one: `new`, `old`.
- `spike` (yes or no, may be left out): the rails are fastened with spikes.

### check.buried

Tries pipes and cables in the ground: cover, distances, crossings and turns in chambers (Buried pipes).

For the kinds: `model`.

- `pipe` (number, may be left out): the least cover over a pipe (m).
- `cable` (number, may be left out): the least cover over a cable (m).
- `along` (number, may be left out): the least distance between two side by side (m).
- `cross` (number, may be left out): the least distance where two cross (m).
- `turn` (number, may be left out): the largest turn in a chamber (degrees).
- `source` (text, may be left out): where the limits come from.
- `ground` (text, may be left out): a model whose terrain is the ground, by id or name; left out, the model's own.

### check.terrain

Tries the terrain's surface: spikes, holes, double triangles and overlaps (Terrain model).

For the kinds: `model`.

- `spike` (number, may be left out): how far a corner may stand from its neighbours (m).

### check.cloud

Holds the elements against a point cloud (Point cloud against model).

For the kinds: `model`.

- `cloud` (text): the point cloud, a dataset by id or name.
- `ok` (number, may be left out): the deviation that is accepted (mm).
- `warn` (number, may be left out): the deviation from which an element is out (mm).
- `reach` (number, may be left out): how far from an element a point counts (mm).

### check.clearance

Tries the clearance along a line (Clearance).

For the kinds: `model`.

- `line` (text, may be left out): the line by its name or GlobalId; left out, the first.
- `kind` (text, may be left out): what the height is asked of; auto takes it from each part, own is need: `auto`, `bridge`, `light`, `gantry`, `tunnel`, `wire`, `phase`, `crossing`, `riding`, `walking`, `walksign`, `own`.
- `need` (number, may be left out): the height asked for with kind own (m).
- `left` (number, may be left out): the carriageway's width to the left of the line (m).
- `right` (number, may be left out): the carriageway's width to the right of the line (m).
- `beside` (number, may be left out): how far outside the edges is looked at (m).
- `snow` (number, may be left out): the depth of snow and new paving (m).
- `fall` (number, may be left out): the crossfall (percent).
- `way` (text, may be left out): the way the road falls: from the middle to both sides, or to one: `both`, `left`, `right`.

### check.sight

Tries the sight along a line or at a crossing (Sight).

For the kinds: `model`.

- `line` (text, may be left out): the line by its name or GlobalId; left out, the first.
- `other` (text, may be left out): the crossing line by its name or GlobalId, with kind crossing.
- `kind` (text, may be left out): the sight asked for: to stop, on a rebuilt road, at a target, for buses, to overtake, at a crossing, or need: `car`, `rebuilt`, `target`, `bus`, `overtake`, `crossing`, `own`.
- `speed` (number, may be left out): the speed (km/h).
- `need` (number, may be left out): the sight asked for with kind own (m).
- `eye` (number, may be left out): the eye's height (m).
- `object` (number, may be left out): the height of what is to be seen (m).
- `left` (number, may be left out): the carriageway's width to the left of the line (m).
- `right` (number, may be left out): the carriageway's width to the right of the line (m).
- `back` (number, may be left out): the eye's distance from the road at a crossing (m).
- `every` (number, may be left out): how far apart the places are (m).
- `ground` (yes or no, may be left out): the ground may hide.
- `parts` (yes or no, may be left out): the elements may hide.

### check.linedev

Holds a road against a point cloud, section by section (Deviation along the line).

For the kinds: `model`.

- `cloud` (text): the point cloud or the table of points, a dataset by id or name.
- `line` (text, may be left out): the line by its name or GlobalId; left out, the first.
- `of` (text, may be left out): what is held against the points: the road's layers or every part: `road`, `all`.
- `left` (number, may be left out): the width to the left of the line (m).
- `right` (number, may be left out): the width to the right of the line (m).
- `length` (number, may be left out): a section's length (m).
- `ok` (number, may be left out): the deviation that is accepted (mm).
- `reach` (number, may be left out): how far from the surface a point counts (mm).
- `few` (whole number, may be left out): the least points a section of a table is judged by.

### check.native

Looks for what the model writes in a way of its own where IFC has a place (Native IFC).

For the kinds: `model`. Needs: the app's Python.

No arguments.

### check.basics

Tries the basic facts: header, coordinate system, names, room numbers, own sets and units (Basic requirements).

For the kinds: `model`. Needs: the app's Python.

No arguments.

### check.classes

Tries the IFC classes: proxies, USERDEFINED without a name, elements without a type and outside the structure (IFC classes).

For the kinds: `model`. Needs: the app's Python.

No arguments.

### check.topology

Tries whether the walls close the storeys: rooms, loose ends and external walls per direction (Topology).

For the kinds: `model`. Needs: the app's Python.

No arguments.

### check.georef

Tries where the model and its linked models lie on the map and what other programs may read differently (Georeferencing).

For the kinds: `model`.

No arguments.

### check.naming

Tries the names against the workspace's own naming rules (Naming rules).

For the kinds: `model`.

No arguments.

### check.designations

Tries the reference designations and the names of the installations: form, doubles and elements without one (Designations and systems).

For the kinds: `model`.

No arguments.

### check.federated

Tries the model against other models: the same GlobalId, the same part twice, storeys, schema, place and grid (Duplicates between models).

For the kinds: `model`.

- `against` (list): the other models, by id or name.
- `overlap` (number, may be left out): how much of the larger part the other must cover to be the same (percent).

### check.plan

Tries a detailed plan against the catalogue of provisions and the rules for how a plan is built (The detailed plan's check).

For the kinds: `plan`.

No arguments.

### check.comprehensive_plan

Tries a comprehensive plan: themes, content, the county board's statement, the catalogue, the links to the text and the rules (The comprehensive plan's check).

For the kinds: `plan`.

No arguments.

### check.layers

Tries the geometries of map layers: empty, broken, crossing themselves, doubles and layers without a coordinate system (The map layers' check).

For the kinds: `layers`.

No arguments.

### check.graph

Tries the graph: edges without a node, nodes without edges, ids twice and nodes that look alike (The graph's check).

For the kinds: `graph`.

No arguments.

### check.document

Tries whether the documents' pages have text or need OCR (The documents' check).

For the kinds: `document`.

No arguments.

### check.images

Tries whether the pictures have a place and a time (The pictures' check).

For the kinds: `images`.

No arguments.

### analysis.trend

Reckons a straight line through a value per period: how much it changes (Trend).

For the kinds: `table`.

- `period` (text): the column with the periods, such as years.
- `value` (text): the column with the numbers.
- `by` (text, may be left out): how the rows of a period are put together: `mean`, `sum`.

### analysis.crosstab

Reckons how two categories vary together, with a chi² test (Crosstab).

For the kinds: `table`.

- `row` (text): the column on the rows.
- `column` (text): the column on the columns.
- `percent` (text, may be left out): shares of the row or the column instead of numbers: `none`, `row`, `column`.

### analysis.correlation

Reckons how strongly columns of numbers go together, in pairs (Correlation).

For the kinds: `table`.

- `columns` (list): two columns of numbers or more.
- `method` (text, may be left out): spearman reckons on ranks: `pearson`, `spearman`.

### analysis.test

Tries whether a difference may be chance (Hypothesis test).

For the kinds: `table`.

- `kind` (text, may be left out): the test (default t_two: the means of two groups): `t_two`, `t_one`, `t_paired`, `wilcox`, `anova`, `kruskal`.
- `value` (text): the column with the numbers.
- `group` (text, may be left out): the column with the groups.
- `second` (text, may be left out): the second column of numbers, for t_paired.
- `mean` (number, may be left out): what the mean is held against, for t_one.

### analysis.regression

Reckons how a column depends on others (Regression).

For the kinds: `table`.

- `target` (text): the column to explain.
- `predictors` (list): the columns that explain it.
- `kind` (text, may be left out): a number, two outcomes, or more than two classes: `linear`, `logistic`, `multinomial`.

### analysis.tree

Splits the rows by explaining columns so that the target is as alike as it can be (Decision tree).

For the kinds: `table`.

- `target` (text): the column to name or predict.
- `predictors` (list): the columns that explain it.
- `kind` (text, may be left out): whether the target is a class or a number: `auto`, `class`, `number`.
- `depth` (whole number, may be left out): the most splits after each other.

### analysis.cluster

Splits the rows into groups that are alike, with k-means (Clustering).

For the kinds: `table`.

- `columns` (list): the columns of numbers to group by.
- `groups` (whole number, may be left out): how many groups (default 3).
- `scale` (yes or no, may be left out): give the columns the same weight (default true).

### analysis.text_summary

Counts pages, paragraphs and words per document (Overview).

For the kinds: `document`.

- `document` (text, may be left out): one document's name; left out, all of them.

### analysis.words

Counts the most common words (Word frequency).

For the kinds: `document`.

- `document` (text, may be left out): one document's name; left out, all of them.
- `language` (text, may be left out): the language of the small words left out (default the app's): `sv`, `en`, `da`, `nb`, `nn`, `fi`, `is`, `de`.
- `keep_small` (yes or no, may be left out): count the small words too (och, att …).
- `leave_out` (text, may be left out): more words to leave out, with commas.
- `shortest` (whole number, may be left out): the shortest word counted (default 2).
- `numbers` (yes or no, may be left out): count numbers too.
- `top` (whole number, may be left out): how many words (default 100).

### analysis.keyword_in_context

Finds a word and shows the words round it (Keywords in context).

For the kinds: `document`.

- `word` (text): the word or phrase.
- `document` (text, may be left out): one document's name; left out, all of them.
- `whole` (yes or no, may be left out): whole words only.
- `same_case` (yes or no, may be left out): tell capitals from small letters.
- `regex` (yes or no, may be left out): read the word as a regular expression.

### analysis.word_pairs

Counts words that stand near each other (Co-occurrences).

For the kinds: `document`.

- `document` (text, may be left out): one document's name; left out, all of them.
- `language` (text, may be left out): the language of the small words left out (default the app's): `sv`, `en`, `da`, `nb`, `nn`, `fi`, `is`, `de`.
- `leave_out` (text, may be left out): more words to leave out, with commas.
- `within` (whole number, may be left out): how many words apart; 0 is the same paragraph (default).
- `top` (whole number, may be left out): how many pairs (default 100).

### analysis.graph_summary

Counts a graph's nodes, edges, density, degree and components (Summary).

For the kinds: `graph`.

No arguments.

### analysis.degrees

Counts the edges out of and into each node (Degree).

For the kinds: `graph`.

No arguments.

### analysis.components

Reckons the parts of a graph that hang together (Components).

For the kinds: `graph`.

No arguments.

### analysis.pagerank

Reckons PageRank per node: how much others point at it (PageRank).

For the kinds: `graph`.

No arguments.

### analysis.communities

Reckons dense groups of nodes (Communities).

For the kinds: `graph`.

No arguments.

### analysis.centrality

Reckons how near and how between each node is (Centrality).

For the kinds: `graph`.

No arguments.

### analysis.shortest_path

Reckons the shortest path between two nodes (Shortest path).

For the kinds: `graph`.

- `start` (text): a node by its id or name.
- `end` (text): a node by its id or name.
- `both_ways` (yes or no, may be left out): follow the edges against their direction too (default true).

### analysis.graph_pattern

Finds nodes with a relation between them (Pattern).

For the kinds: `graph`.

- `first` (text, may be left out): the label of the first node; left out, any.
- `relation` (text, may be left out): the type of the relation; left out, any.
- `second` (text, may be left out): the label of the second node; left out, any.
- `direction` (text, may be left out): which way the relation goes from the first: `out`, `in`, `both`.
- `property` (text, may be left out): a property of the first node to choose by, such as name.
- `operator` (text, may be left out): how the property is compared (default =): `=`, `<>`, `<`, `<=`, `>`, `>=`, `CONTAINS`, `STARTS WITH`.
- `value` (text, may be left out): what it is compared with.
- `most` (whole number, may be left out): the most rows found (default 200).

### analysis.subgraph

Takes out the nodes with some labels and the edges between them (Subgraph).

For the kinds: `graph`.

- `labels` (list, may be left out): the nodes' labels; left out, all.
- `types` (list, may be left out): the edges' types; left out, all.

### analysis.graph_layout

Reckons where the nodes stand in a drawing of the graph (Layout).

For the kinds: `graph`.

- `rounds` (whole number, may be left out): how many rounds (default 60).

### analysis.graph_table

Gives a graph's nodes or edges as a table (Tables).

For the kinds: `graph`.

- `part` (text, may be left out): which of them (default nodes): `nodes`, `edges`.

### analysis.image_overview

Counts the pictures per type, camera, year or month (Overview).

For the kinds: `images`.

- `by` (text, may be left out): what they are counted by (default type): `type`, `camera`, `year`, `month`.

### analysis.image_duplicates

Finds pictures that are alike (Duplicates).

For the kinds: `images`.

- `distance` (whole number, may be left out): how much they may differ, in bits of 64 (default 5).

### analysis.measure

Reckons area, length, centre and extent per object on the map (Measures).

For the kinds: `table`, `images`, `plan`.

No arguments.

### analysis.points_in_areas

Counts points per area, or gives each point its area (Points in areas).

For the kinds: `table`, `images`, `plan`.

- `areas` (text): a dataset with areas by id or name, or boundary:<id> of the app's own, such as boundary:kommuner.
- `each_point` (yes or no, may be left out): a row per point with its area instead of a row per area.
- `sum` (text, may be left out): a column of numbers to add up per area.

### analysis.nearest

Reckons the nearest object of another dataset, and how far it is (Nearest).

For the kinds: `table`, `images`, `plan`.

- `to` (text): the other dataset, by id or name.

### analysis.buffer

Reckons the area within a distance of each object (Buffer).

For the kinds: `table`, `images`, `plan`.

- `radius` (number): the distance (m).

### analysis.overlay

Reckons the areas two datasets have in common, or what only the first has (Overlay).

For the kinds: `table`, `plan`.

- `other` (text): the other dataset, by id or name.
- `keep` (text, may be left out): what they have in common, or what only the first has: `intersect`, `difference`.

### analysis.dissolve

Joins areas with the same value in a column (Dissolve).

For the kinds: `table`, `plan`.

- `by` (text, may be left out): the column; left out, all the areas are joined.

### analysis.simplify

Reckons how many points the shapes keep with a tolerance (Simplify).

For the kinds: `table`, `plan`.

- `tolerance` (number): how far the line may move (m).

### analysis.terrain_model

Reckons contours from the national terrain model over what the dataset covers (Terrain model).

For the kinds: `table`, `images`, `plan`. Needs: the network.

- `cell` (number, may be left out): the distance between the heights (m; default 2).
- `interval` (number, may be left out): between the contours (m); left out, after the ground.

### check.defects

Gathers a model's defects from every check in one list, the gravest first (Defects).

For the kinds: `model`.

No arguments.

### check.quality

Says how each check made of the model went, and which are not made (Quality report).

For the kinds: `model`.

No arguments.

### check.void_provisions

Tries the provisions for void against what goes through them and what they lie in (Provisions for void).

For the kinds: `model`.

No arguments.

### check.fire_penetrations

Lists the pipes, ducts and cables through walls and slabs with a fire rating, and whether the model shows a seal (Fire sealing).

For the kinds: `model`.

No arguments.

### check.bsdd

Looks the model's classes up in bSDD and tries what carries them (Classes and values against bSDD).

For the kinds: `model`. Needs: the network.

- `dictionaries` (list, may be left out): what bSDD calls a system without an address, each as system=address.

### check.class_edition

Tries the model's classes against another edition of the same system, from a table of one's own (A new edition of the classification).

For the kinds: `model`.

- `edition` (text): the table with the other edition, by id or name.
- `system` (text, may be left out): the model's classification system, when it has several.

### check.ventilation

Says whether the building needs the mandatory ventilation control, how often and when the next is due, for each ventilation system (Ventilation control, OVK).

For the kinds: `model`.

- `building` (text, may be left out): what the building is: small (one or two dwellings), care (school, health care), other: `small`, `care`, `other`, `farm`, `industry`, `defence`.
- `system` (text, may be left out): how it is ventilated: `S`, `F`, `FX`, `FT`, `FTX`.
- `last` (text, may be left out): the day of the last control, YYYY-MM-DD.
- `due` (text, may be left out): the day it was to be made by, YYYY-MM-DD.
- `later` (text, may be left out): the later day the municipality has decided, YYYY-MM-DD.
- `named` (text, may be left out): one of the model's ventilation systems, by name or GlobalId; left out, each of them.

### check.plan_fit

Tries the building against a detailed plan: use, heights, areas, land not to be built on and distances (Check against the detailed plan).

For the kinds: `model`.

- `plan` (text, may be left out): the plan, by id or name; left out, the one that holds the place.
- `complement` (yes or no, may be left out): also as a complementary building without a permit (false).

### check.site_trial

Tries the building on a spot against the plan, the map layers and the buildings around (Try a place).

For the kinds: `model`.

- `east` (number): east in SWEREF 99 TM (m).
- `north` (number): north in SWEREF 99 TM (m).
- `turn` (number, may be left out): turned so many degrees (0).

### check.rules

Tries the model against the building rules: access, safety and fire, rule by rule (Rules with their section).

For the kinds: `model`. Needs: the app's Python.

No arguments.

### check.permit

Tries whether the model has what a building permit needs (Ready for a building permit).

For the kinds: `model`.

No arguments.

### check.received_package

Tries the files of a received application's package against its list of contents (Review the permit model).

For the kinds: `model`.

No arguments.

### check.control_plan

Tries what the control plan lacks: who, method, requirement, documents, organisation and certificates (Control plan).

For the kinds: `model`.

No arguments.

### check.as_built

Compares what was built with the version the permit was granted for: place, areas, heights and elements (Built as permitted).

For the kinds: `model`.

- `approved` (text): the model the permit was granted for, by id or name.

### check.norway

Tries the building against Norwegian rules: height, the plan's heights, the distance to the boundary and what may be built without an application (Check against plan- og bygningsloven).

For the kinds: `model`.

- `fetch` (yes or no, may be left out): also fetch the property boundaries, with the consent for the net (false).

### check.germany

Tries the building against the Bebauungsplan, BauNVO and the state's distances (Check against the Bebauungsplan and the Bauordnung).

For the kinds: `model`.

- `plot` (number, may be left out): the plot's area (m²).
- `side` (number, may be left out): garages, parking and other side areas (m²).
- `zone` (text, may be left out): the kind of area: trade (Gewerbe- or Industriegebiet) or other: `other`, `trade`.
- `law` (text, may be left out): 34 when no Bebauungsplan rules the distances and the place lies in a built-up part (BauGB § 34): `34`.
- `day` (text, may be left out): the day of the case (YYYY-MM-DD); else the one kept with the model, or today.
- `fetch` (yes or no, may be left out): also fetch the parcels, and with law 34 the buildings round it, with the consent for the net (false).

### check.floor_area

Tries the building's floor area against the building right in Denmark, Finland, Åland, the Faroe Islands or Greenland (Floor area).

For the kinds: `model`.

- `country` (text, may be left out): whose rules, when the workspace shows several: `DK`, `FI`, `AX`, `FO`, `GL`.
- `kind` (text, may be left out): what is built (Denmark, Faroe Islands; etage or other in Greenland): `etage`, `row`, `semi`, `detached`, `summer`, `other`.
- `plot` (number, may be left out): the plot's area (m²).
- `allowed` (number, may be left out): what the plan allows: percent in Denmark and the Faroe Islands, else m².
- `others` (number, may be left out): other buildings on the plot (m²).
- `homes` (whole number, may be left out): the number of dwellings.

### check.bridge_list

Tries whether each object has the bridge list's 19 facts and whether they can be right (The Swedish Transport Administration's bridge list).

For the kinds: `model`.

No arguments.

### analysis.model_board

Gathers a model's key figures: elements, areas, checks, issues, climate, cost and time (Dashboard).

For the kinds: `model`.

No arguments.

### analysis.road_quantities

Divides a road's quantities by stretches along its line (Quantities along the road).

For the kinds: `model`.

- `step` (whole number, may be left out): metres to a stretch, 0 for the road's own parts (20): `20`, `50`, `100`, `0`.
- `by` (text, may be left out): what the rows are divided by: namn (name), typnamn (type) or material: `namn`, `typnamn`, `material`.
- `measured` (yes or no, may be left out): measure the shapes instead of taking the file's quantities (false).

### analysis.areas

Sums the areas of the rooms and storeys (Areas).

For the kinds: `model`.

- `by` (text, may be left out): storeys or rooms by what the file says, measured or measured_rooms on the shapes, summary (Sweden: building area BYA, gross area BTA and open area OPA, the numbers of the site plan), or living (the German living area): `storeys`, `rooms`, `measured`, `measured_rooms`, `summary`, `living`.
- `unheated` (yes or no, may be left out): when measured, count a room without a temperature as unheated (false).

### analysis.energy_difference

Works out the difference between measured and simulated energy by the month and the year (Consumption in the Logbook).

For the kinds: `model`.

No arguments.

### analysis.energy

Reckons the envelope's U-values and the energy against the country's rules (Energy).

For the kinds: `model`.

- `by` (text, may be left out): what is reckoned: Um by building part or element, the energy performance number, or a view of another country's rules (parts): `parts`, `elements`, `number`, `frame`, `windows`, `loss`, `change`, `summer`, `transmission`, `measures`, `supply`.
- `edition` (text, may be left out): the Swedish rules; left out, those that hold on the case's day: `bfs2026`, `bbr29`.
- `building` (text, may be left out): the kind of building Um is held to (multi): `house1`, `house2`, `multi`, `premises`, `small`.
- `bridges` (number, may be left out): the loss of the thermal bridges (W/K).
- `heated_area` (number, may be left out): the heated area for number (m²); left out, measured.
- `category` (text, may be left out): the use of the building, for number: `house`, `multi`, `office`, `education`, `hospital`, `lodging`, `sport`, `retail`, `other`.
- `table` (whole number, may be left out): the table of limits, for number: 1 a new building, 2 a new zero-emission building, 3 an altered or existing one, 7 an existing building of premises from 2030: `1`, `2`, `3`, `7`.
- `publicly_owned` (yes or no, may be left out): whether a public body owns the building, for number.
- `municipality` (text, may be left out): the municipality, for number.
- `electricity` (number, may be left out): electricity bought in a year (kWh), for number.
- `district_heating` (number, may be left out): district heating in a year (kWh), for number.
- `district_cooling` (number, may be left out): district cooling in a year (kWh), for number.
- `biofuel` (number, may be left out): renewable fuels in a year (kWh), for number.
- `fossil` (number, may be left out): fossil fuels in a year (kWh), for number.

### analysis.building

Reckons daylight, distances for escape, ventilation, reverberation, heating, cooling, solar cells or hours of sun (Building analysis).

For the kinds: `model`.

- `kind` (text): which analysis: `daylight`, `escape`, `air`, `reverberation`, `heat`, `cooling`, `solar`, `sun`.
- `place` (text, may be left out): the place of the winter temperature or the sun, for heat and solar.
- `day` (text, may be left out): the day, YYYY-MM-DD, for sun and cooling.
- `start` (text, may be left out): the hours of sun from this time, HH:MM.
- `end` (text, may be left out): the hours of sun to this time, HH:MM.
- `use` (text, may be left out): what the rooms are used for, for air: `dwelling`, `work`.
- `occupancy` (text, may be left out): the occupancy class of the rules, for escape.
- `sprinklers` (yes or no, may be left out): whether there are sprinklers, for escape.
- `room_height` (number, may be left out): the height of the rooms (m), for escape.
- `transmittance` (number, may be left out): the light the glass lets through, for daylight.
- `target` (number, may be left out): the reverberation time aimed at (s).
- `indoor` (number, may be left out): the temperature indoors (°C), for heat.
- `airflow` (number, may be left out): the air exchanged (l/s), for heat.
- `recovery` (number, may be left out): the heat recovered from the air (%), for heat.

### analysis.way

Measures the shortest walk between two places, by stairs or lift, and its narrowest point (Walking routes).

For the kinds: `model`.

- `start` (list): where the way begins in the model, [x, y, z] with z the floor's height (m).
- `end` (list): where the way ends, in the same way.
- `width` (number, may be left out): the least free width looked for (0.6 m, the app's own value).
- `lift` (yes or no, may be left out): false keeps to the stairs (true).

### analysis.quantity_list

Lists every quantity the file states, summed by class (Quantity list).

For the kinds: `model`.

No arguments.

### analysis.schedule

Makes a schedule, such as doors, windows or rooms (Schedule).

For the kinds: `model`.

- `template` (text, may be left out): one of the app's schedules (doors): `doors`, `windows`, `rooms`, `walls`, `materials`, `finishes`, `finishbuy`, `members`, `cutting`, `bars`, `pipes`, `ducts`, `installations`, `installorder`, `pipecut`, `ductcut`, `strata`, `alongline`, `roadequipment`, `provisions`.
- `definition` (text, may be left out): a definition of your own as JSON, in place of a template.

### analysis.waste_inventory

Counts what can be reused, waste by fraction and hazardous substances (Material inventory).

For the kinds: `model`.

- `view` (text, may be left out): what is shown: products to reuse, waste by fraction or by layer, hazardous substances, before and after, or every element (reuse): `reuse`, `fractions`, `layers`, `hazards`, `flow`, `elements`.
- `measure` (text, may be left out): what flow counts (mass): `mass`, `volume`, `per_area`.

### analysis.service_life

Counts when the elements are replaced, by their service lives (Service life and replacements).

For the kinds: `model`.

- `start` (whole number, may be left out): the first year; left out, this year or the one kept.
- `years` (whole number, may be left out): how many years are counted (50).

### analysis.air_flow

Reckons the flow and the velocity in the ducts by the terminals' flows (Air flow).

For the kinds: `model`.

- `velocity` (number, may be left out): the highest velocity allowed (m/s); left out, the model's.
- `source` (text, may be left out): where the highest velocity is from.

### analysis.pressure_drop

Reckons the pressure drop through ducts or pipes, part by part (Pressure drop).

For the kinds: `model`.

- `medium` (text, may be left out): what flows; left out, air when the model has ducts: `air`, `water`.
- `temperature` (number, may be left out): its temperature (°C).
- `density` (number, may be left out): its density (kg/m³), with the viscosity in place of the temperature.
- `viscosity` (number, may be left out): its kinematic viscosity (mm²/s).
- `roughness` (number, may be left out): the roughness of the inside (mm).

### analysis.duct_sound

Reckons the sound of the ventilation in each room (Sound).

For the kinds: `model`.

- `reverberation` (number, may be left out): the rooms' reverberation time (s).
- `distance` (number, may be left out): how far from the terminal the listener is (m).
- `highest` (number, may be left out): the highest level allowed, dB(A).
- `source` (text, may be left out): where the figures are from.

### analysis.electrical_load

Reckons the load, the current and the voltage drop of each circuit (Circuits).

For the kinds: `model`.

- `voltage` (number, may be left out): the phase voltage (V).
- `phases` (whole number, may be left out): the phases of the circuits that do not say: `1`, `3`.
- `outlet` (number, may be left out): the load of an outlet (W).
- `temperature` (number, may be left out): the temperature of the conductors (°C).
- `highest_drop` (number, may be left out): the highest voltage drop allowed (%).
- `source` (text, may be left out): where the figures are from.

### analysis.water_way

Shows where the water runs on the ground, from a place or for the whole surface (The water's way).

For the kinds: `model`.

- `ground` (text, may be left out): the ground's name or id; left out, the first.
- `fill` (number, may be left out): the depth of a hollow that is filled (m).
- `x` (number, may be left out): x of the place in the model (m).
- `y` (number, may be left out): y of the place in the model (m).

### analysis.properties

Counts the values of a property, or how far all are filled in (Properties).

For the kinds: `model`.

- `set` (text, may be left out): the property set, when several have the property.
- `property` (text, may be left out): the property; left out, the fill rate of all.

### analysis.entity_types

Counts the file's objects of each class (Entities).

For the kinds: `model`.

No arguments.

### analysis.drawing_quantities

Counts the number, length and area in a drawing (Quantities).

For the kinds: `model`.

- `by` (text, may be left out): what the rows are divided by (layer): `layer`, `type`.
- `then` (text, may be left out): what they are divided by after that: `layer`, `type`.

### analysis.issue_summary

Counts the project's saved issues by status, type or element (Issues).

For the kinds: `model`.

- `table` (text, may be left out): the saved table of issues; left out, the model's own.
- `by` (text, may be left out): what they are counted by (status): `status`, `type`, `priority`, `assigned_to`, `element_type`, `storey`.
- `then` (text, may be left out): and by after that: `status`, `type`, `priority`, `assigned_to`, `element_type`, `storey`.

### analysis.spatial_structure

Shows the site, the building, the storeys and the rooms as a tree (Spatial structure).

For the kinds: `model`. Needs: the app's Python.

No arguments.

### analysis.property_sets

Makes a table of the properties of all elements of a class (Property sets).

For the kinds: `model`. Needs: the app's Python.

- `ifc_class` (text, may be left out): the class, with its subclasses (IfcElement).
- `quantities` (yes or no, may be left out): also the quantity sets (false).

### analysis.ifc_selection

Selects elements by an expression in IfcOpenShell's selector language (IFC selection).

For the kinds: `model`. Needs: the app's Python.

- `query` (text): the expression.

### analysis.geometry

Measures the volume, surface and extents of the elements on their shapes (Geometry measures).

For the kinds: `model`. Needs: the app's Python.

- `ifc_class` (text, may be left out): the class, with its subclasses (IfcElement).

### analysis.ifc_graph

Reads the file as a graph of objects and relationships (IFC graph).

For the kinds: `model`.

- `part` (text, may be left out): which table (nodes): `nodes`, `edges`.

### analysis.plan_summary

Summarises the plan: its facts, the number of provisions and the catalogue's answer (Summary).

For the kinds: `plan`.

No arguments.

### analysis.plan_provisions

Lists the plan's provisions with their standing in the catalogue (Provisions).

For the kinds: `plan`.

No arguments.

### analysis.plan_areas

Sums the plan's areas by use (Areas).

For the kinds: `plan`.

No arguments.

### analysis.plan_catalog

Tries every provision against Boverket's catalogue (Catalogue check).

For the kinds: `plan`.

No arguments.

### analysis.plan_search

Searches Boverket's catalogue of plan provisions (Search the catalogue).

For the kinds: `plan`.

- `query` (text): words of the provision, or its designation.
- `type` (text, may be left out): the type of provision: `anvandning`, `egenskap`, `administrativ`, `overgang`.
- `land` (text, may be left out): the kind of land: `Kvartersmark`, `Allmän plats`, `Vattenområde`, `Planområdet`.
- `expired` (yes or no, may be left out): also provisions no longer in force (false).
