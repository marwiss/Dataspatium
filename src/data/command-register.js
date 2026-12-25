// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The register of commands (B-402, B-404): what every way into the app is written from. One post per command: its name (English
 * snake_case, verb first; `cde_` before the verb for the server), group, tier, whether it writes, may have to ask (`attended`) or
 * lets words leave the app (`sends`), its old names (`replaces`: understood, never listed), the arguments that are JSON as text and
 * also take the object or list itself (`json`), a summary in Swedish and English, the description for an AI, its arguments and its
 * answer as JSON Schema, an example, and the app's own functions it stands for (`covers`, "list:id", see tools/check_ways.py).
 * data/commands adds what each one does. tools/commands.py, tools/check_ways.py and tools/dataspatium.py read the JSON between the
 * two marker lines, so it stays strict JSON. After a change: `python -I tools/commands.py` and `python -I tools/wrap_local.py`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/command-register', [], () => {
    /** @type {any} */
    const REGISTER =
// register:begin
{
  "form": "dataspatium-commands/1",
  "version": "1.0.0",
  "model_reads": ["get_model_overview", "list_storeys", "query_elements", "get_element", "get_view_context", "get_site_rules", "check_plan", "check_rules", "get_topology", "get_parameters", "search_ifc_class", "get_class_report", "get_class_suspects"],
  "plan_reads": ["get_plan_overview", "list_areas", "get_area", "list_sections", "get_section", "list_links", "list_provisions", "get_provision", "search_catalogue"],
  "layer_reads": ["get_layer_overview", "list_features", "get_feature"],
  "commands": [
    {
      "name": "list_datasets",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Listar arbetsytans datamängder.", "en": "Lists the datasets of the workspace."},
      "description": "The datasets in the workspace: id, name, kind (table, graph, document, images, model, plan …), rows and columns.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"datasets": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string"}, "rows": {"type": "integer"}, "columns": {"type": "integer"}}, "required": ["id", "name", "kind", "rows", "columns"], "additionalProperties": false}}}, "required": ["datasets"], "additionalProperties": false},
      "example": {}
    },
    {
      "name": "describe_dataset",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Beskriver en datamängd: slag, kolumner med typer, antal rader och receptets steg.", "en": "Describes a dataset: kind, columns with types, rows and the recipe so far."},
      "description": "One dataset: its kind and facts, the columns with their types and labels, the number of rows, and the recipe steps done so far.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}}, "required": ["dataset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string"}, "rows": {"type": "integer"}, "columns": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "type": {"type": "string"}, "label": {"type": ["string", "null"]}}, "required": ["name", "type", "label"], "additionalProperties": false}}, "facts": {"type": "array", "items": {"type": "object", "properties": {"label": {"type": "string"}, "value": {"type": "string"}}, "required": ["label", "value"], "additionalProperties": false}}, "recipe": {"type": "array", "items": {"type": "object", "properties": {"operation": {"type": "string"}, "description": {"type": "string"}}, "required": ["operation", "description"], "additionalProperties": false}}}, "required": ["id", "name", "kind", "rows", "columns", "facts", "recipe"], "additionalProperties": false},
      "example": {"dataset": "Befolkning"},
      "covers": ["analysis-drawing:summary"]
    },
    {
      "name": "read_rows",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Läser rader, med filter och ordning.", "en": "Reads rows, filtered and in order."},
      "description": "Rows of a dataset that match every filter, in the order asked for. columns null gives all columns; limit at most 200 (default 50). Answers columns, rows (each a list in the order of the columns), total (rows that match) and truncated.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "columns": {"type": ["array", "null"], "items": {"type": "string"}, "description": "column names, or null for all"}, "filters": {"type": ["array", "null"], "items": {"type": "object", "properties": {"column": {"type": "string", "description": "column name"}, "op": {"type": "string", "enum": ["=", "!=", "<", "<=", ">", ">=", "contains", "starts_with", "is_null", "not_null"], "description": "comparison"}, "value": {"type": ["string", "number", "boolean", "null"], "description": "value to compare with; null for is_null and not_null"}}, "required": ["column", "op", "value"], "additionalProperties": false}, "description": "conditions that must all hold, or null"}, "order_by": {"type": ["string", "null"], "description": "column to sort by"}, "descending": {"type": ["boolean", "null"], "description": "sort from the largest"}, "limit": {"type": ["integer", "null"], "description": "rows to return, 1–200"}, "offset": {"type": ["integer", "null"], "description": "rows to skip"}}, "required": ["dataset", "columns", "filters", "order_by", "descending", "limit", "offset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"columns": {"type": "array", "items": {"type": "string"}}, "rows": {"type": "array", "items": {"type": "array", "items": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}}}, "truncated": {"type": "boolean"}, "total": {"type": "integer"}}, "required": ["columns", "rows", "truncated", "total"], "additionalProperties": false},
      "example": {"dataset": "Befolkning", "columns": ["kommun", "antal"], "filters": [{"column": "antal", "op": ">", "value": 1000}], "limit": 10},
      "covers": ["search:sok"]
    },
    {
      "name": "summarize_column",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "replaces": ["column_stats"],
      "summary": {"sv": "Sammanfattar en kolumn: saknade värden, minsta, största, medel, summa och de vanligaste värdena.", "en": "Summarises a column: missing values, min, max, mean, sum and the most common values."},
      "description": "Summary of one column: rows, values, missing, distinct values, min, max, mean, sum and the most common values.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "column": {"type": "string", "description": "column name"}}, "required": ["dataset", "column"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"column": {"type": "string"}, "type": {"type": "string"}, "rows": {"type": "integer"}, "values": {"type": "integer"}, "missing": {"type": "integer"}, "distinct": {"type": "integer"}, "min": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}, "max": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}, "mean": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}, "sum": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}, "top": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"], "description": "the most common values with their counts"}}, "required": ["column", "type", "rows", "values", "missing", "distinct", "min", "max", "mean", "sum", "top"], "additionalProperties": false},
      "example": {"dataset": "Befolkning", "column": "antal"},
      "covers": ["analysis-stats:describe"]
    },
    {
      "name": "run_sql",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Kör en SQL-fråga som bara läser.", "en": "Runs an SQL statement that only reads."},
      "description": "One SQLite statement that only reads (SELECT, WITH … SELECT or VALUES) on a dataset's table \"data\"; other datasets can be named by their short names. Anything that would change data is refused. At most 200 rows come back.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "sql": {"type": "string", "description": "the statement"}}, "required": ["dataset", "sql"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"columns": {"type": "array", "items": {"type": "string"}}, "rows": {"type": "array", "items": {"type": "array", "items": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}}}, "truncated": {"type": "boolean"}}, "required": ["columns", "rows", "truncated"], "additionalProperties": false},
      "example": {"dataset": "Befolkning", "sql": "select kommun, sum(antal) as summa from data group by kommun"},
      "covers": ["search:fraga"]
    },
    {
      "name": "list_items",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Listar det sparade: flöden, diagram, dashboards, mallar, skript eller listor.", "en": "Lists saved things: flows, charts, dashboards, templates, scripts or lists."},
      "description": "Saved things by type: flows, charts, dashboards, documents (templates), scripts (R and Python) or lists (from Söka), with id and name.",
      "parameters": {"type": "object", "properties": {"type": {"type": "string", "enum": ["flows", "charts", "dashboards", "documents", "scripts", "lists"], "description": "what to list"}}, "required": ["type"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"items": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "language": {"type": "string"}, "dataset": {"type": "string"}}, "required": ["id", "name"], "additionalProperties": false}}}, "required": ["items"], "additionalProperties": false},
      "example": {"type": "flows"}
    },
    {
      "name": "run_list",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "replaces": ["list_to_dataset"],
      "summary": {"sv": "Kör en sparad lista eller fråga och sparar träffarna som en datamängd.", "en": "Runs a saved list or question and keeps its hits as a dataset."},
      "description": "Runs a saved list or question from Söka and keeps its hits as a dataset.",
      "parameters": {"type": "object", "properties": {"list": {"type": "string", "description": "list id or name"}, "name": {"type": ["string", "null"], "description": "the new dataset's name, or null for the list's"}}, "required": ["list", "name"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"list": "Stora kommuner", "name": null},
      "covers": ["flow:list", "search:listor"]
    },
    {
      "name": "refresh_dataset",
      "group": "datasets",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Hämtar en datamängd på nytt från sin källa och gör om receptet.", "en": "Fetches a dataset again from its source and replays its recipe."},
      "description": "Fetches a dataset again from its source and replays its recipe, as the button Uppdatera; dataset null fetches every dataset from an API. Asks for consent to the network.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": ["string", "null"], "description": "dataset id or name, or null for all"}}, "required": ["dataset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"dataset": "Befolkning"},
      "covers": ["flow:refresh"]
    },
    {
      "name": "list_operations",
      "group": "operations",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Listar åtgärderna på tabeller, geometri och grafer, eller operationerna på modeller, planer, kartlager och ritningar.", "en": "Lists the operations on tables, geometry and graphs, or the operations on models, plans, map layers and drawings."},
      "description": "The operations by address: of Bearbeta on tables, geometry, graphs and plans (group table), or the operations and read tools of a building model (group model), of plans (plan), map layers (layer) and DXF drawings (drawing). An address such as model.create_wall is also a command of its own on the command line and in flows: its arguments are dataset and the operation's.",
      "parameters": {"type": "object", "properties": {"group": {"type": ["string", "null"], "description": "table (also null): everything apply_operation runs; check: the checks run_check runs; analysis: the analyses run_analysis runs; model: the modelling operations of ifc-model-ops and the model's read tools; plan, layer, drawing: those of plans, map layers and DXF drawings; or one part of table (column, values, rows, structure, calc, timeseries, regex, geo, graph, model_file, plan, code)"}}, "required": ["group"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"operations": {"type": "array", "items": {"type": "object", "properties": {"address": {"type": "string"}, "id": {"type": "string"}, "group": {"type": ["string", "null"]}, "for": {"type": "string"}, "title": {"type": "string"}, "writes": {"type": "boolean"}}, "required": ["address", "id", "group", "for", "title", "writes"], "additionalProperties": false}}, "groups": {"type": "array", "items": {"type": "string"}, "description": "the groups to ask for"}, "form": {"type": "string"}, "version": {"type": "string"}}, "required": ["operations", "groups"], "additionalProperties": false},
      "example": {"group": "model"},
      "replaces": ["model_operations"]
    },
    {
      "name": "describe_operation",
      "group": "operations",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Beskriver en åtgärd eller operation med dess argument.", "en": "Describes an operation with its arguments."},
      "description": "One operation, by its address: what it does and its arguments as JSON Schema. For a modelling operation lengths are metres, angles degrees, and elements are named by STEP id, GlobalId or a ref (new-1) of an earlier step.",
      "parameters": {"type": "object", "properties": {"operation": {"type": "string", "description": "an address, such as table.rename_column, model.create_wall, layer.add_feature, check.health or analysis.trend; without a group, table's comes first"}}, "required": ["operation"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"address": {"type": "string"}, "id": {"type": "string"}, "group": {"type": ["string", "null"]}, "for": {"type": "string"}, "title": {"type": "string"}, "help": {"type": ["string", "null"]}, "parameters": {"type": "object"}, "writes": {"type": "boolean"}}, "required": ["address", "id", "group", "for", "title", "help", "parameters", "writes"], "additionalProperties": false},
      "example": {"operation": "check.rooms"}
    },
    {
      "name": "list_checks",
      "group": "checks",
      "tier": "documents",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Listar kontrollerna i Kontrollera, för en datamängd eller alla.", "en": "Lists the checks there are, for a dataset or all of them."},
      "description": "The checks by address, such as check.health, each with the kinds of dataset it is for and what it needs (net, file, python). describe_operation gives a check's arguments. An address is also a command of its own.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": ["string", "null"], "description": "dataset id or exact name: only those for its kind; null for all"}}, "required": ["dataset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"checks": {"type": "array", "items": {"type": "object", "properties": {"address": {"type": "string"}, "id": {"type": "string"}, "group": {"type": "string"}, "for": {"type": "string"}, "title": {"type": "string"}, "writes": {"type": "boolean"}, "needs": {"type": "array", "items": {"type": "string"}}}, "required": ["address", "id", "group", "for", "title", "writes", "needs"], "additionalProperties": false}}}, "required": ["checks"], "additionalProperties": false},
      "example": {"dataset": "Huset"}
    },
    {
      "name": "run_check",
      "group": "checks",
      "tier": "documents",
      "since": "0.3.0",
      "writes": false,
      "json": ["arguments"],
      "summary": {"sv": "Kör en kontroll på en datamängd och ger fynden, och det som inte är prövat.", "en": "Runs a check on a dataset and gives the findings, and what was not tried."},
      "description": "Runs one check of list_checks and answers its rows as the card's table has them. status: findings; none, nothing found and everything tried; partly, nothing found but untried names what was not tried; untried, nothing could be tried. Never read partly or untried as no findings. Changes nothing.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "check": {"type": "string", "description": "a check from list_checks, such as check.health"}, "arguments": {"type": ["string", "null"], "description": "the check's arguments as JSON (describe_operation), or null for its own defaults"}, "limit": {"type": ["integer", "null"], "minimum": 1, "maximum": 200, "description": "how many rows to answer, at most 200 (default 50)"}}, "required": ["dataset", "check", "arguments", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"status": {"type": "string", "enum": ["findings", "none", "partly", "untried"]}, "address": {"type": "string"}, "dataset": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}}, "required": ["id", "name"], "additionalProperties": false}, "summary": {"type": "string"}, "columns": {"type": "array", "items": {"type": "string"}}, "rows": {"type": "array", "items": {"type": "array", "items": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}}}, "total": {"type": "integer"}, "truncated": {"type": "boolean"}, "untried": {"type": "array", "items": {"type": "object", "properties": {"why": {"type": "string"}, "reason": {"type": "string"}, "checks": {"type": "array", "items": {"type": "string"}}}, "required": ["why", "reason", "checks"], "additionalProperties": false}, "description": "what was not tried, with the reason; empty only when everything was"}, "notes": {"type": "array", "items": {"type": "string"}}, "checks": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "title": {"type": "string"}, "severity": {"type": "string"}, "status": {"type": "string", "enum": ["fail", "warn", "info", "pass", "unread", "off", "elsewhere"]}, "count": {"type": "integer"}}, "required": ["id", "title", "severity", "status", "count"], "additionalProperties": false}}}, "required": ["status", "address", "dataset", "summary", "columns", "rows", "total", "truncated", "untried", "notes", "checks"], "additionalProperties": false},
      "example": {"dataset": "Huset", "check": "check.rooms", "arguments": {"least": 7}}
    },
    {
      "name": "list_analyses",
      "group": "checks",
      "tier": "documents",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Listar analyserna i Analysera, för en datamängd eller alla.", "en": "Lists the analyses there are, for a dataset or all of them."},
      "description": "The analyses by address, such as analysis.trend, each with the kinds of dataset it is for and what it needs (net, file, python). describe_operation gives an analysis's arguments. An address is also a command of its own.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": ["string", "null"], "description": "dataset id or exact name: only those for its kind; null for all"}}, "required": ["dataset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"analyses": {"type": "array", "items": {"type": "object", "properties": {"address": {"type": "string"}, "id": {"type": "string"}, "group": {"type": "string"}, "for": {"type": "string"}, "title": {"type": "string"}, "writes": {"type": "boolean"}, "needs": {"type": "array", "items": {"type": "string"}}}, "required": ["address", "id", "group", "for", "title", "writes", "needs"], "additionalProperties": false}}}, "required": ["analyses"], "additionalProperties": false},
      "example": {"dataset": "Huset"}
    },
    {
      "name": "run_analysis",
      "group": "checks",
      "tier": "documents",
      "since": "0.3.0",
      "writes": false,
      "json": ["arguments"],
      "summary": {"sv": "Kör en analys på en datamängd och ger tabellen, och det som inte gick att räkna.", "en": "Runs an analysis on a dataset and gives its table, and what could not be reckoned."},
      "description": "Runs one analysis of list_analyses and answers its rows and facts (single figures). status: done; partly, untried names what is not in the figures; untried, nothing could be reckoned. Changes nothing.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "analysis": {"type": "string", "description": "an analysis from list_analyses, such as analysis.trend"}, "arguments": {"type": ["string", "null"], "description": "the analysis's arguments as JSON (describe_operation), or null for its own defaults"}, "limit": {"type": ["integer", "null"], "minimum": 1, "maximum": 200, "description": "how many rows to answer, at most 200 (default 50)"}}, "required": ["dataset", "analysis", "arguments", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"status": {"type": "string", "enum": ["done", "partly", "untried"]}, "address": {"type": "string"}, "dataset": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}}, "required": ["id", "name"], "additionalProperties": false}, "summary": {"type": "string"}, "columns": {"type": "array", "items": {"type": "string"}}, "rows": {"type": "array", "items": {"type": "array", "items": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}}}, "total": {"type": "integer"}, "truncated": {"type": "boolean"}, "untried": {"type": "array", "items": {"type": "object", "properties": {"why": {"type": "string"}, "reason": {"type": "string"}, "checks": {"type": "array", "items": {"type": "string"}}}, "required": ["why", "reason", "checks"], "additionalProperties": false}, "description": "what was not tried, with the reason; empty only when everything was"}, "notes": {"type": "array", "items": {"type": "string"}}, "facts": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "value": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}}, "required": ["name", "value"], "additionalProperties": false}}}, "required": ["status", "address", "dataset", "summary", "columns", "rows", "total", "truncated", "untried", "notes", "facts"], "additionalProperties": false},
      "example": {"dataset": "Befolkning", "analysis": "analysis.trend", "arguments": {"period": "år", "value": "antal"}}
    },
    {
      "name": "apply_operation",
      "group": "operations",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "json": ["params"],
      "summary": {"sv": "Gör en åtgärd på en datamängd, som ett steg i receptet som går att ångra.", "en": "Runs an operation on a dataset, as a recipe step that can be undone."},
      "description": "Runs one operation of Bearbeta on a dataset, as a recipe step that can be undone. params is a JSON object as text, with the parameters describe_operation gives; what is left out gets its default. remove_duplicates with columns leaves rows where a chosen column is empty (leaveBlank true), since two empty cells are not the same value: give leaveBlank false only when the person wants them removed too.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "operation": {"type": "string", "description": "operation id from list_operations"}, "params": {"type": "string", "description": "the parameters as a JSON object, e.g. {\"column\": \"a\", \"name\": \"b\"}"}}, "required": ["dataset", "operation", "params"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "rows": {"type": ["integer", "null"]}, "columns": {"type": ["integer", "null"]}, "changed": {"type": ["number", "null"]}}, "required": ["done", "rows", "columns", "changed"], "additionalProperties": false},
      "example": {"dataset": "Befolkning", "operation": "rename_column", "params": {"column": "antal", "name": "invånare"}}
    },
    {
      "name": "undo",
      "group": "operations",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Ångrar det senaste steget i en datamängds recept.", "en": "Undoes the last step of a dataset's recipe."},
      "description": "Undoes the last recipe step on a dataset in this session.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}}, "required": ["dataset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"undone": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}}, "required": ["undone"], "additionalProperties": false},
      "example": {"dataset": "Befolkning"}
    },
    {
      "name": "replay_recipe",
      "group": "operations",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Gör om en datamängds recept på en annan.", "en": "Does the recipe of one dataset again on another."},
      "description": "Does the recipe of one dataset again on another.",
      "parameters": {"type": "object", "properties": {"from": {"type": "string", "description": "dataset whose recipe is used"}, "to": {"type": "string", "description": "dataset it is done on"}}, "required": ["from", "to"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"from": "Befolkning 2024", "to": "Befolkning 2025"},
      "covers": ["flow:recipe"]
    },
    {
      "name": "query_model",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "json": ["arguments"],
      "summary": {"sv": "Läser en byggnadsmodell med ett av läsverktygen.", "en": "Reads a building model with one of the read tools."},
      "description": "Runs one of the model's read tools (list_operations with group model lists them with writes false) on an IFC model dataset and answers its data. arguments is a JSON object as text. Tools that need the app's Python say so when it is not running.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "tool": {"type": "string", "description": "a read tool, such as get_model_overview or query_elements"}, "arguments": {"type": ["string", "null"], "description": "its arguments as a JSON object, or null"}}, "required": ["dataset", "tool", "arguments"], "additionalProperties": false},
      "returns": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"], "description": "the read tool's own answer"},
      "example": {"dataset": "Huset", "tool": "list_storeys", "arguments": {}},
      "covers": ["analysis-model:summary"]
    },
    {
      "name": "check_ids",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Prövar en modell mot en IDS.", "en": "Tries a model against an IDS."},
      "description": "Tries an IFC model against the requirements of an IDS file (buildingSMART) and answers first one row per specification with its status, then one row per element and requirement that fails, with the reason. A specification that is optional and matches nothing, or is for another IFC version than the model's, is not_applicable; one that is required and matches nothing fails; one that is prohibited and matches nothing passes. The whole fails when any specification fails, passes when at least one was tried and none failed, and is otherwise not_applicable. What cannot be read or tried at all is an error, never a pass. It changes nothing and approves nothing.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "the model: dataset id or exact name"}, "ids": {"type": "string", "description": "the IDS: in the app a dataset id or name, on the server a document id"}, "limit": {"type": ["integer", "null"], "description": "at most this many rows in the answer, the specifications counted in, null for 200", "minimum": 1, "maximum": 1000}}, "required": ["dataset", "ids", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"title": {"type": ["string", "null"]}, "status": {"type": "string", "enum": ["pass", "fail", "not_applicable"], "description": "fail when any specification fails, else pass when at least one was tried, else not_applicable"}, "specifications": {"type": "integer"}, "failed": {"type": "integer", "description": "specifications that fail"}, "not_applicable": {"type": "integer", "description": "specifications that tried nothing"}, "results": {"type": "array", "items": {"type": "object", "properties": {"specification": {"type": "string"}, "requirement": {"type": ["string", "null"]}, "status": {"type": "string", "enum": ["pass", "fail", "not_applicable"]}, "guid": {"type": ["string", "null"]}, "ifc_class": {"type": ["string", "null"]}, "reason": {"type": ["string", "null"], "description": "why it fails or does not apply, such as the IFC version the specification is for"}}, "required": ["specification", "requirement", "status", "guid", "ifc_class", "reason"], "additionalProperties": false}, "description": "first one row per specification, whatever its status (requirement, guid and ifc_class null), then one row per element and requirement that fails"}, "truncated": {"type": "boolean", "description": "true when rows were left out"}}, "required": ["title", "status", "specifications", "failed", "not_applicable", "results", "truncated"], "additionalProperties": false},
      "example": {"dataset": "Huset", "ids": "Leveranskrav", "limit": 100},
      "covers": ["analysis-model:ids"]
    },
    {
      "name": "check_schema",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Prövar en modell mot IFC-schemat.", "en": "Tries a model against the IFC schema."},
      "description": "Tries an IFC model against its schema: the attributes' types, what must be given and the relationships, and with express_rules also the schema's own rules (slower). It changes nothing and approves nothing.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "the model: dataset id or exact name"}, "express_rules": {"type": ["boolean", "null"], "description": "also the schema's EXPRESS rules, null for no"}, "limit": {"type": ["integer", "null"], "description": "at most this many findings in the answer, null for 200", "minimum": 1, "maximum": 1000}}, "required": ["dataset", "express_rules", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"errors": {"type": "integer"}, "warnings": {"type": "integer"}, "findings": {"type": "array", "items": {"type": "object", "properties": {"level": {"type": "string", "enum": ["error", "warning"]}, "category": {"type": ["string", "null"]}, "rule": {"type": ["string", "null"]}, "ifc_class": {"type": ["string", "null"]}, "id": {"type": ["integer", "null"]}, "guid": {"type": ["string", "null"]}, "attribute": {"type": ["string", "null"]}, "message": {"type": "string"}}, "required": ["level", "category", "rule", "ifc_class", "id", "guid", "attribute", "message"], "additionalProperties": false}}, "truncated": {"type": "boolean"}}, "required": ["errors", "warnings", "findings", "truncated"], "additionalProperties": false},
      "example": {"dataset": "Huset", "express_rules": false},
      "covers": ["check:validation", "analysis-model:validate"]
    },
    {
      "name": "find_clashes",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Söker krockar mellan element i en eller två modeller.", "en": "Finds clashes between elements in one or two models."},
      "description": "Finds where elements of set a meet elements of set b, within a model or between two: mode intersection for elements that go into each other, clearance for elements closer than the clearance. Lengths are metres. No clashes says nothing of the objects in untried. It changes nothing and approves nothing.",
      "parameters": {"type": "object", "properties": {"a": {"type": "object", "description": "the first set", "properties": {"dataset": {"type": "string", "description": "the model: dataset id or exact name"}, "types": {"type": ["array", "null"], "description": "IFC classes, null for every element", "items": {"type": "string"}}}, "required": ["dataset", "types"], "additionalProperties": false}, "b": {"type": "object", "description": "the second set", "properties": {"dataset": {"type": "string", "description": "the model: dataset id or exact name"}, "types": {"type": ["array", "null"], "description": "IFC classes, null for every element", "items": {"type": "string"}}}, "required": ["dataset", "types"], "additionalProperties": false}, "mode": {"type": "string", "description": "what counts as a clash", "enum": ["intersection", "clearance"]}, "tolerance": {"type": ["number", "null"], "description": "how deep elements may go into each other, in metres, null for 0.002, the default that the app and the server share", "minimum": 0}, "clearance": {"type": ["number", "null"], "description": "the distance asked for in mode clearance, null for 0.05", "minimum": 0}, "limit": {"type": ["integer", "null"], "description": "at most this many findings in the answer, null for 200", "minimum": 1, "maximum": 1000}}, "required": ["a", "b", "mode", "tolerance", "clearance", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"count": {"type": "integer"}, "set_a": {"type": "integer"}, "set_b": {"type": "integer"}, "untried": {"type": "integer", "description": "objects without a drawn shape, not tried"}, "clashes": {"type": "array", "items": {"type": "object", "properties": {"a": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name"], "additionalProperties": false}, "b": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name"], "additionalProperties": false}, "kind": {"type": "string"}, "depth": {"type": ["number", "null"]}, "distance": {"type": ["number", "null"]}, "point": {"type": ["array", "null"], "items": {"type": "number"}}}, "required": ["a", "b", "kind", "depth", "distance", "point"], "additionalProperties": false}}, "truncated": {"type": "boolean"}}, "required": ["count", "set_a", "set_b", "untried", "clashes", "truncated"], "additionalProperties": false},
      "example": {"a": {"dataset": "Huset", "types": ["IfcWall"]}, "b": {"dataset": "Installationer", "types": ["IfcDuctSegment"]}, "mode": "intersection"},
      "covers": ["check:clash", "analysis-model:clash"]
    },
    {
      "name": "find_elements",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Hittar byggdelar efter klass, namn, våning och typ.", "en": "Finds elements by class, name, storey and type."},
      "description": "Find the elements of a model by class with its subclasses (IfcElement without the openings when null; IfcSpace, IfcWallType or any other class with a GlobalId when asked for), by a part of the name, by storey and by a part of the type's name: all that are given at once, with no regard to capitals. Answers how many there are, how many of each class, and the first of them in the file's order; limit and offset give the next. Nothing is changed. Needs the app's Python running.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "ifc_class": {"type": ["string", "null"], "description": "An IFC class, such as IfcDoor"}, "name": {"type": ["string", "null"], "description": "A part of the name"}, "storey": {"type": ["string", "null"], "description": "The whole name of a storey, with no regard to capitals"}, "type_name": {"type": ["string", "null"], "description": "A part of the type's name"}, "limit": {"type": ["integer", "null"], "minimum": 0, "maximum": 200, "description": "The most listed (50)"}, "offset": {"type": ["integer", "null"], "minimum": 0, "description": "How many to pass over first (0)"}}, "required": ["dataset", "ifc_class", "name", "storey", "type_name", "limit", "offset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"count": {"type": "integer", "description": "How many were found in all."}, "classes": {"type": "object", "additionalProperties": {"type": "integer"}, "description": "How many of each class."}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "predefined_type": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "type": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name", "predefined_type", "storey", "type"], "additionalProperties": false}, "maxItems": 200}, "more": {"type": "integer", "description": "How many follow after those listed."}}, "required": ["count", "classes", "elements", "more"], "additionalProperties": false},
      "example": {"dataset": "Huset", "ifc_class": "IfcDoor", "name": null, "storey": "Plan 1", "type_name": null, "limit": null, "offset": null}
    },
    {
      "name": "read_element",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Läser vad filen säger om ett objekt.", "en": "Reads what the file says of one object."},
      "description": "Read one element, type, room, storey or other object with a GlobalId: its attributes in the file's units, its storey, type, materials and classifications, its own and its type's property sets and its quantities in metres, and its relationships. Long texts and lists are cut, and at most 40 sets with 40 values each are given; cut says so. Nothing is changed. Needs the app's Python running.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "id": {"type": ["integer", "string"], "description": "Its STEP id or GlobalId"}}, "required": ["dataset", "id"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "predefined_type": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "type": {"type": ["string", "null"]}, "attributes": {"type": "object", "additionalProperties": {"type": ["string", "number", "boolean", "array", "object", "null"]}, "description": "Those with a plain value, by name."}, "properties": {"type": "object", "additionalProperties": {"type": "object", "additionalProperties": {"type": ["string", "number", "boolean", "array", "object", "null"]}}, "description": "Each set by its name, with its values by theirs."}, "quantities": {"type": "object", "additionalProperties": {"type": "object", "additionalProperties": {"type": ["string", "number", "boolean", "array", "object", "null"]}}, "description": "Each set by its name, with its values by theirs."}, "type_properties": {"type": "object", "additionalProperties": {"type": "object", "additionalProperties": {"type": ["string", "number", "boolean", "array", "object", "null"]}}, "description": "Each set by its name, with its values by theirs."}, "cut": {"type": "boolean", "description": "Whether there are more sets or values than are given."}, "materials": {"type": "array", "items": {"type": "string"}, "maxItems": 20}, "classifications": {"type": "array", "items": {"type": "object", "properties": {"system": {"type": ["string", "null"]}, "code": {"type": ["string", "null"]}, "name": {"type": ["string", "null"]}}, "required": ["system", "code", "name"], "additionalProperties": false}, "maxItems": 20}, "relations": {"type": "object", "description": "Those there are: one object, or how many and the first 20 of them.", "properties": {"inside": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "part_of": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "type": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "parts": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "contents": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "openings": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "voids": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "fills": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "filled_by": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "occurrences": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "groups": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "connected": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "bounds": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "bounded_by": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}}, "required": [], "additionalProperties": false}}, "required": ["id", "global_id", "ifc_class", "name", "predefined_type", "storey", "type", "attributes", "properties", "quantities", "type_properties", "cut", "materials", "classifications", "relations"], "additionalProperties": false},
      "example": {"dataset": "Huset", "id": "2URDdD0Ek1X8xPSrd8IFjh"}
    },
    {
      "name": "list_rooms",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Listar rummen med area och höjd, och vad som finns i dem.", "en": "Lists the rooms with their area and height, and what lies in them."},
      "description": "List the rooms (IfcSpace) of a model or of one storey, by storey and name: name, long name, area in square metres (the quantity, else measured on the shape) and height in metres. contents true also reads the shapes, which takes longer, and says by class what lies in each room: what the file places there, and what else has the middle of its shape there; what bounds the rooms is only among it when the file places it in the room. Nothing is changed. Needs the app's Python running.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "storey": {"type": ["string", "null"], "description": "The whole name of a storey, with no regard to capitals"}, "contents": {"type": ["boolean", "null"], "description": "Whether to say what lies in each room (false)"}, "limit": {"type": ["integer", "null"], "minimum": 0, "maximum": 200, "description": "The most listed (50)"}, "offset": {"type": ["integer", "null"], "minimum": 0, "description": "How many to pass over first (0)"}}, "required": ["dataset", "storey", "contents", "limit", "offset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"count": {"type": "integer", "description": "How many rooms there are in all."}, "rooms": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "long_name": {"type": ["string", "null"]}, "predefined_type": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "area": {"type": ["number", "null"], "description": "In square metres."}, "height": {"type": ["number", "null"], "description": "In metres."}, "contents": {"type": "object", "additionalProperties": {"type": "object", "properties": {"count": {"type": "integer"}, "elements": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "integer"}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}}, "required": ["id", "global_id", "ifc_class", "name"], "additionalProperties": false}, "maxItems": 20}}, "required": ["count", "elements"], "additionalProperties": false}, "description": "By class; only there when contents was asked for."}}, "required": ["id", "global_id", "ifc_class", "name", "long_name", "predefined_type", "storey", "area", "height"], "additionalProperties": false}, "maxItems": 200}, "more": {"type": "integer", "description": "How many follow after those listed."}, "unread": {"type": "integer", "description": "How many shapes could not be read."}}, "required": ["count", "rooms", "more", "unread"], "additionalProperties": false},
      "example": {"dataset": "Huset", "storey": null, "contents": true, "limit": null, "offset": null}
    },
    {
      "name": "suspect_classes",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Listar det som verkar ha fel klass, och stegen som ändrar det.", "en": "Lists what seems to have the wrong class, and the steps that would change it."},
      "description": "List the elements and places of a model whose IFC class looks wrong from their shape, place, relationships and names, such as a door leaf drawn as a proxy, a slab that stands or walls that close round no IfcSpace. Each finding is a suspicion for a person to look at, with its reason, its certainty and the class proposed. steps are the change_class steps and room_steps the create_spaces steps that would make the changes, each to take or leave: drop the ids that are right. Nothing is changed. Needs the app's Python running.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "rules": {"type": ["array", "null"], "items": {"type": "string", "enum": ["fills_opening", "leaf_in_wall", "door_or_window", "slab_stands", "wall_lies", "beam_or_column", "solid_room", "room_missing", "space_misplaced", "name_says"]}, "description": "Only these rules (all)"}, "limit": {"type": ["integer", "null"], "minimum": 0, "maximum": 1000, "description": "The most findings given (200)"}}, "required": ["dataset", "rules", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"schema": {"type": "string"}, "rules": {"type": "object", "additionalProperties": {"type": "object", "properties": {"title": {"type": "string"}, "count": {"type": "integer"}, "tried": {"type": ["boolean", "string"], "description": "true, or why the rule could not be tried."}}, "required": ["title", "count", "tried"], "additionalProperties": false}, "description": "Each rule tried, by its name."}, "findings": {"type": "array", "items": {"type": "object", "description": "A finding; what was measured is there when it was, in metres.", "properties": {"rule": {"type": "string", "enum": ["fills_opening", "leaf_in_wall", "door_or_window", "slab_stands", "wall_lies", "beam_or_column", "solid_room", "room_missing", "space_misplaced", "name_says"]}, "id": {"type": ["integer", "null"], "description": "The STEP id; null for a place."}, "global_id": {"type": ["string", "null"]}, "ifc_class": {"type": ["string", "null"]}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "reason": {"type": "string"}, "certainty": {"type": "string", "enum": ["high", "likely", "uncertain"]}, "proposed_class": {"type": ["string", "null"], "description": "null when no class is to be changed."}, "proposed_predefined_type": {"type": ["string", "null"]}, "width": {"type": ["number", "null"]}, "height": {"type": ["number", "null"]}, "thickness": {"type": ["number", "null"]}, "length": {"type": ["number", "null"]}, "sill": {"type": ["number", "null"]}, "area": {"type": ["number", "null"], "description": "In square metres."}, "share": {"type": ["number", "null"]}, "at": {"type": "array", "items": {"type": "number"}, "minItems": 3, "maxItems": 3, "description": "x, y and z in the world's axes, in metres."}, "others": {"type": "array", "items": {"type": "integer"}, "description": "The STEP ids it was seen against."}}, "required": ["rule", "id", "global_id", "ifc_class", "name", "storey", "reason", "certainty", "proposed_class", "proposed_predefined_type"], "additionalProperties": false}}, "more": {"type": "integer", "description": "How many follow after those listed."}, "steps": {"type": "array", "items": {"type": "object"}, "description": "Steps of change_class."}, "room_steps": {"type": "array", "items": {"type": "object"}, "description": "Steps of create_spaces."}, "bodies": {"type": "integer", "description": "How many bodies were read."}, "unread": {"type": "array", "items": {"type": ["string", "null"]}, "description": "The GlobalIds of elements whose body could not be read."}}, "required": ["schema", "rules", "findings", "more", "steps", "room_steps", "bodies", "unread"], "additionalProperties": false},
      "example": {"dataset": "Huset", "rules": null, "limit": null},
      "covers": []
    },
    {
      "name": "compare_versions",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Jämför två versioner av en modell, del för del.", "en": "Compares two versions of a model, element by element."},
      "description": "Compare two IFC model datasets, two versions of a model, by GlobalId: the elements only b has (added), only a has (removed) and those that differ (changed), with what differs, how far in metres and degrees an element moved, and the wall that an opening, a door or a window is in. replaced names the elements that were removed and added again under another GlobalId, by class, place and shape, and by Tag where several stand so; they are in added and removed all the same. When every GlobalId both have has the same STEP id (by is step), the rows that say each change are named too. Nothing is changed in either file. Needs the app's Python running.",
      "parameters": {"type": "object", "properties": {"a": {"type": "string", "description": "The earlier version: dataset id or exact name, from list_datasets"}, "b": {"type": "string", "description": "The later version, in the same way"}, "by_guid": {"type": ["boolean", "null"], "description": "Compare by GlobalId alone, without STEP ids (false)"}, "whole": {"type": ["boolean", "null"], "description": "true always reads the whole files and false only what the changed rows concern; null chooses, and the answer is the same"}, "entries": {"type": ["integer", "null"], "minimum": 0, "maximum": 10000, "description": "The most elements each list names (200); truncated says when there are more"}}, "required": ["a", "b", "by_guid", "whole", "entries"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"by": {"type": "string", "enum": ["step", "guid"]}, "unit_scale": {"type": "object", "properties": {"a": {"type": ["number", "null"], "description": "How many metres the file's unit of length is; null when it cannot be read."}, "b": {"type": ["number", "null"], "description": "How many metres the file's unit of length is; null when it cannot be read."}}, "required": ["a", "b"], "additionalProperties": false}, "added": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": ["string", "null"], "description": "Its GlobalId."}, "type": {"type": "string", "description": "Its class."}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "host": {"type": ["string", "null"], "description": "The GlobalId of the element an opening, a door or a window is in; only there when there is one."}, "step_ids": {"type": "array", "items": {"type": "integer"}, "description": "The STEP ids in b that say the change, when by is step."}, "step_ids_count": {"type": "integer"}, "step_ids_removed": {"type": "array", "items": {"type": "integer"}, "description": "The STEP ids of a that b has not."}, "step_ids_removed_count": {"type": "integer"}}, "required": ["guid", "type", "name", "storey"], "additionalProperties": false}}, "removed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": ["string", "null"], "description": "Its GlobalId."}, "type": {"type": "string", "description": "Its class."}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "host": {"type": ["string", "null"], "description": "The GlobalId of the element an opening, a door or a window is in; only there when there is one."}, "step_ids": {"type": "array", "items": {"type": "integer"}, "description": "The STEP ids in b that say the change, when by is step."}, "step_ids_count": {"type": "integer"}, "step_ids_removed": {"type": "array", "items": {"type": "integer"}, "description": "The STEP ids of a that b has not."}, "step_ids_removed_count": {"type": "integer"}}, "required": ["guid", "type", "name", "storey"], "additionalProperties": false}}, "changed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": ["string", "null"], "description": "Its GlobalId."}, "type": {"type": "string", "description": "Its class."}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "host": {"type": ["string", "null"], "description": "The GlobalId of the element an opening, a door or a window is in; only there when there is one."}, "attributes": {"type": "array", "items": {"type": "object", "properties": {"path": {"type": "string"}, "old": {"type": ["string", "number", "boolean", "array", "object", "null"]}, "new": {"type": ["string", "number", "boolean", "array", "object", "null"]}}, "required": ["path", "old", "new"], "additionalProperties": false}, "description": "What differs: an attribute by its name, a property as Pset.Property, ObjectPlacement (a 4 by 4 matrix in the file's unit), Representation (a print of the shape), Container and Type."}, "moved": {"type": "object", "description": "How it went; only there when it did.", "properties": {"vector": {"type": "array", "items": {"type": "number"}, "minItems": 3, "maxItems": 3, "description": "x, y and z in the project's coordinates, in metres."}, "distance": {"type": "number", "description": "In metres."}, "turned": {"type": "number", "description": "In degrees."}}, "required": ["vector", "distance", "turned"], "additionalProperties": false}, "step_ids": {"type": "array", "items": {"type": "integer"}, "description": "The STEP ids in b that say the change, when by is step."}, "step_ids_count": {"type": "integer"}, "step_ids_removed": {"type": "array", "items": {"type": "integer"}, "description": "The STEP ids of a that b has not."}, "step_ids_removed_count": {"type": "integer"}}, "required": ["guid", "type", "name", "storey", "attributes"], "additionalProperties": false}}, "replaced": {"type": "array", "items": {"type": "object", "properties": {"old": {"type": "string"}, "new": {"type": "string"}}, "required": ["old", "new"], "additionalProperties": false}, "description": "GlobalIds."}, "replaced_count": {"type": "integer"}, "truncated": {"type": "boolean", "description": "Whether a list was cut."}, "unplaced": {"type": "array", "items": {"type": "object", "properties": {"step_id": {"type": "integer"}, "type": {"type": ["string", "null"]}, "side": {"type": "string", "enum": ["a", "b"]}, "change": {"type": "string", "enum": ["added", "removed", "changed"]}}, "required": ["step_id", "type", "side", "change"], "additionalProperties": false}, "description": "Rows that changed and that no element reaches."}, "unplaced_count": {"type": "integer"}, "shared": {"type": "array", "items": {"type": "object", "properties": {"step_id": {"type": "integer"}, "type": {"type": ["string", "null"]}, "side": {"type": "string", "enum": ["a", "b"]}, "change": {"type": "string", "enum": ["added", "removed", "changed"]}, "objects": {"type": "integer"}}, "required": ["step_id", "type", "side", "change", "objects"], "additionalProperties": false}, "description": "Rows that changed and that very many elements reach."}, "shared_count": {"type": "integer"}, "same": {"type": "integer", "description": "How many elements are the same in both."}, "dangling": {"type": "array", "items": {"type": "object", "properties": {"side": {"type": "string"}, "step_id": {"type": "integer"}, "entity": {"type": "string"}, "guid": {"type": ["string", "null"]}, "attribute": {"type": ["string", "null"]}, "missing": {"type": "integer"}}, "required": ["side", "step_id", "entity", "guid", "attribute", "missing"], "additionalProperties": false}, "description": "References to rows the file has not."}, "dangling_count": {"type": "integer"}, "nameless": {"type": "array", "items": {"type": "object", "properties": {"side": {"type": "string"}, "step_id": {"type": "integer"}, "type": {"type": "string"}}, "required": ["side", "step_id", "type"], "additionalProperties": false}, "description": "Objects without a GlobalId that can be read, which are not compared; only there when there are any."}, "nameless_count": {"type": "integer"}, "unread": {"type": "array", "items": {"type": "object", "properties": {"side": {"type": "string", "enum": ["a", "b"]}, "guid": {"type": ["string", "null"]}, "type": {"type": "string"}, "what": {"type": "array", "items": {"type": "string", "enum": ["host", "placement", "properties", "shape", "storey", "type"]}}}, "required": ["side", "guid", "type", "what"], "additionalProperties": false}, "description": "What of the elements compared could not be read, so that a difference may be missed or be the reading's; only there when there is any."}, "unread_count": {"type": "integer"}, "read": {"type": "string", "enum": ["part", "whole"]}, "why": {"type": ["string", "null"], "description": "Why the whole files were read."}}, "required": ["by", "unit_scale", "added", "removed", "changed", "replaced", "truncated", "unplaced", "shared", "same", "dangling", "read", "why"], "additionalProperties": false},
      "example": {"a": "Huset", "b": "Huset ny", "by_guid": null, "whole": null, "entries": null},
      "covers": ["check:compare"]
    },
    {
      "name": "compare_saved_version",
      "group": "datasets",
      "tier": "documents",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Jämför en datamängd med en sparad version av den.", "en": "Compares a dataset with a saved version of it."},
      "description": "What has changed in a dataset since one of its saved versions: the rows and the columns, and by the dataset's kind the documents, pictures, nodes or edges that came and went. Of an IFC model the elements, groups, property set templates, schedules and costs that were added, removed or changed, with each field then and now; new_guids are the same parts with another GlobalId. not_compared names what could not be compared or never is, and shapes_unsure the elements whose shape could not be told; neither means that nothing differs. The changed rows of a table are not named. Two model datasets are compared by compare_versions. Does not need Python.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "version": {"type": ["integer", "null"], "minimum": 1, "description": "the number of the saved version, or null for the latest; the answer lists them all"}, "limit": {"type": ["integer", "null"], "minimum": 1, "maximum": 2000, "description": "the most rows of each list (200)"}}, "required": ["dataset", "version", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"dataset": {"type": "string"}, "kind": {"type": "string"}, "version": {"type": "object", "properties": {"number": {"type": "integer"}, "label": {"type": "string"}, "saved_at": {"type": ["string", "null"]}}, "required": ["number", "label", "saved_at"], "additionalProperties": false}, "versions": {"type": "array", "items": {"type": "object", "properties": {"number": {"type": "integer"}, "label": {"type": "string"}, "saved_at": {"type": ["string", "null"]}}, "required": ["number", "label", "saved_at"], "additionalProperties": false}}, "rows": {"type": "object", "properties": {"then": {"type": "integer"}, "now": {"type": "integer"}}, "required": ["then", "now"], "additionalProperties": false}, "columns": {"type": "object", "properties": {"added": {"type": "array", "items": {"type": "string"}}, "removed": {"type": "array", "items": {"type": "string"}}, "retyped": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "then": {"type": "string"}, "now": {"type": "string"}}, "required": ["name", "then", "now"], "additionalProperties": false}}}, "required": ["added", "removed", "retyped"], "additionalProperties": false}, "parts": {"type": "array", "items": {"type": "object", "properties": {"what": {"type": "string"}, "then": {"type": "integer"}, "now": {"type": "integer"}, "added": {"type": "array", "items": {"type": "string"}}, "removed": {"type": "array", "items": {"type": "string"}}, "more_added": {"type": "integer"}, "more_removed": {"type": "integer"}}, "required": ["what", "then", "now", "added", "removed", "more_added", "more_removed"], "additionalProperties": false}}, "elements": {"type": "object", "properties": {"counts": {"type": "object", "properties": {"added": {"type": "integer"}, "removed": {"type": "integer"}, "changed": {"type": "integer"}}, "required": ["added", "removed", "changed"], "additionalProperties": false}, "added": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "removed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "changed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "fields": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "then": {"type": ["string", "null"]}, "now": {"type": ["string", "null"]}}, "required": ["name", "then", "now"], "additionalProperties": false}}}, "required": ["guid", "ifc_class", "name", "storey", "fields"], "additionalProperties": false}}, "truncated": {"type": "boolean"}}, "required": ["counts", "added", "removed", "changed", "truncated"], "additionalProperties": false}, "new_guids": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "was": {"type": "string"}, "sure": {"type": "boolean"}}, "required": ["guid", "ifc_class", "name", "storey", "was", "sure"], "additionalProperties": false}}, "groups": {"type": "object", "properties": {"counts": {"type": "object", "properties": {"added": {"type": "integer"}, "removed": {"type": "integer"}, "changed": {"type": "integer"}}, "required": ["added", "removed", "changed"], "additionalProperties": false}, "added": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "removed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "changed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "fields": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "then": {"type": ["string", "null"]}, "now": {"type": ["string", "null"]}}, "required": ["name", "then", "now"], "additionalProperties": false}}}, "required": ["guid", "ifc_class", "name", "storey", "fields"], "additionalProperties": false}}, "truncated": {"type": "boolean"}}, "required": ["counts", "added", "removed", "changed", "truncated"], "additionalProperties": false}, "templates": {"type": "object", "properties": {"counts": {"type": "object", "properties": {"added": {"type": "integer"}, "removed": {"type": "integer"}, "changed": {"type": "integer"}}, "required": ["added", "removed", "changed"], "additionalProperties": false}, "added": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "removed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "changed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "fields": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "then": {"type": ["string", "null"]}, "now": {"type": ["string", "null"]}}, "required": ["name", "then", "now"], "additionalProperties": false}}}, "required": ["guid", "ifc_class", "name", "storey", "fields"], "additionalProperties": false}}, "truncated": {"type": "boolean"}}, "required": ["counts", "added", "removed", "changed", "truncated"], "additionalProperties": false}, "schedules": {"type": "object", "properties": {"counts": {"type": "object", "properties": {"added": {"type": "integer"}, "removed": {"type": "integer"}, "changed": {"type": "integer"}}, "required": ["added", "removed", "changed"], "additionalProperties": false}, "added": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "removed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "changed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "fields": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "then": {"type": ["string", "null"]}, "now": {"type": ["string", "null"]}}, "required": ["name", "then", "now"], "additionalProperties": false}}}, "required": ["guid", "ifc_class", "name", "storey", "fields"], "additionalProperties": false}}, "truncated": {"type": "boolean"}}, "required": ["counts", "added", "removed", "changed", "truncated"], "additionalProperties": false}, "costs": {"type": "object", "properties": {"counts": {"type": "object", "properties": {"added": {"type": "integer"}, "removed": {"type": "integer"}, "changed": {"type": "integer"}}, "required": ["added", "removed", "changed"], "additionalProperties": false}, "added": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "removed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}}, "required": ["guid", "ifc_class", "name", "storey"], "additionalProperties": false}}, "changed": {"type": "array", "items": {"type": "object", "properties": {"guid": {"type": "string"}, "ifc_class": {"type": "string"}, "name": {"type": ["string", "null"]}, "storey": {"type": ["string", "null"]}, "fields": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "then": {"type": ["string", "null"]}, "now": {"type": ["string", "null"]}}, "required": ["name", "then", "now"], "additionalProperties": false}}}, "required": ["guid", "ifc_class", "name", "storey", "fields"], "additionalProperties": false}}, "truncated": {"type": "boolean"}}, "required": ["counts", "added", "removed", "changed", "truncated"], "additionalProperties": false}, "shapes_unsure": {"type": ["integer", "null"]}, "not_compared": {"type": "array", "items": {"type": "string"}}}, "required": ["dataset", "kind", "version", "versions", "rows", "columns"], "additionalProperties": false},
      "example": {"dataset": "Huset", "version": null, "limit": null}
    },
    {
      "name": "list_quantities",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Listar mängderna i en modell, per typ, våning eller material.", "en": "Lists a model's quantities, by type, storey or material."},
      "description": "The quantity take-off of an IFC model: the number, length, area, net and gross volume and weight of its elements, by one or two groups, in metres and kilograms. A cell is null when no element of the row has the quantity; without says how many elements lack one, measured how many were measured on the geometry, and coverage says in words what the list holds and leaves out. With against, only what differs from another model or a saved version: a version is read from its file's quantities, and source then says file.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "an IFC model: dataset id or exact name, from list_datasets"}, "groups": {"type": ["array", "null"], "items": {"type": "string", "enum": ["type", "storey", "material", "type_name", "classification"]}, "description": "what the rows are of, at most two (type, the IFC class)"}, "category": {"type": ["string", "null"], "description": "only this category of the model's table, such as byggdel (building elements), or null for all"}, "source": {"type": ["string", "null"], "enum": ["file", "mixed", "geometry", null], "description": "the file's quantity sets, the file and the geometry for what it lacks, or the geometry (file)"}, "against": {"type": ["string", "null"], "description": "another model (dataset id or exact name), or the number of a saved version of this one, to list what differs from it"}, "limit": {"type": ["integer", "null"], "minimum": 1, "maximum": 2000, "description": "the most rows of each list (200)"}}, "required": ["dataset", "groups", "category", "source", "against", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"dataset": {"type": "string"}, "source": {"type": "string"}, "columns": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "type": {"type": "string"}}, "required": ["name", "type"], "additionalProperties": false}}, "rows": {"type": "array", "items": {"type": "array"}}, "more": {"type": "integer"}, "elements": {"type": "integer"}, "measured": {"type": "integer"}, "without": {"type": "integer"}, "coverage": {"type": "array", "items": {"type": "string"}}, "differences": {"type": "object", "properties": {"added": {"type": "integer"}, "gone": {"type": "integer"}, "changed": {"type": "integer"}}, "required": ["added", "gone", "changed"], "additionalProperties": false}}, "required": ["dataset", "source", "columns", "rows", "more"], "additionalProperties": false},
      "example": {"dataset": "Huset", "groups": ["type", "storey"], "category": "byggdel", "source": null, "against": null, "limit": null},
      "covers": ["analysis-model:quantities"]
    },
    {
      "name": "create_quantity_list",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": true,
      "summary": {"sv": "Sparar en modells mängder som en mängdlista.", "en": "Saves a model's quantities as a quantity list."},
      "description": "Makes a dataset of the take-off that list_quantities gives. It remembers the model's version and its settings, so that the person can count it again when the model has changed.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "an IFC model: dataset id or exact name, from list_datasets"}, "groups": {"type": ["array", "null"], "items": {"type": "string", "enum": ["type", "storey", "material", "type_name", "classification"]}, "description": "what the rows are of, at most two (type, the IFC class)"}, "category": {"type": ["string", "null"], "description": "only this category of the model's table, such as byggdel (building elements), or null for all"}, "source": {"type": ["string", "null"], "enum": ["file", "mixed", "geometry", null], "description": "the file's quantity sets, the file and the geometry for what it lacks, or the geometry (file)"}, "name": {"type": ["string", "null"], "description": "the new dataset's name, or null for a name after the model's"}}, "required": ["dataset", "groups", "category", "source", "name"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "rows": {"type": "integer"}, "without": {"type": "integer"}, "coverage": {"type": "array", "items": {"type": "string"}}}, "required": ["id", "name", "rows", "without", "coverage"], "additionalProperties": false},
      "example": {"dataset": "Huset", "groups": ["material"], "category": "byggdel", "source": null, "name": null}
    },
    {
      "name": "compute_climate",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "summary": {"sv": "Räknar ut en modells klimatpåverkan i byggskedet.", "en": "Computes a model's climate impact in the construction stage."},
      "description": "The preliminary climate calculation of an IFC model (A1-A3, A4 and the waste of A5) in kg CO2e, with the database, the choices, the declarations and the settlements that the person has made for the model. source says whose values, their version, year or day of fetching and the indicator. total_kg is of the rows that have a figure (counted of rows) and null when none has; lacking names the materials without one and why (none_chosen, no_resource, no_quantity, no_value, strength_class, thermal_conductivity, count), without_a4 and without_a5 the counted rows that lack that module, and complete is true only when nothing is lacking. Nothing without a figure is taken for nought. proposed rows rest on the app's proposal of a resource, undecided and uncertain are elements whose category the person has not settled, and left_out what stands already or is to be demolished. Nothing is fetched: the person fetches the database in Analyse. A support, not a declaration; the whole life cycle is not in it.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "an IFC model: dataset id or exact name, from list_datasets"}, "by": {"type": ["string", "null"], "enum": ["category", "layer", null], "description": "the categories of the Swedish declaration or the layers of the building; null for what the country's rules use"}, "value": {"type": ["string", "null"], "enum": ["conservative", "typical", null], "description": "which of Boverket's two A1-A3 values (conservative); other databases have one"}, "limit": {"type": ["integer", "null"], "minimum": 1, "maximum": 2000, "description": "the most materials named in lacking (200)"}}, "required": ["dataset", "by", "value", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"dataset": {"type": "string"}, "by": {"type": "string"}, "source": {"type": "object", "properties": {"text": {"type": "string"}, "indicator": {"type": "string"}, "version": {"type": ["string", "null"]}, "year": {"type": ["integer", "null"]}, "fetched_at": {"type": ["string", "null"]}}, "required": ["text", "indicator", "version", "year", "fetched_at"], "additionalProperties": false}, "value": {"type": "string"}, "total_kg": {"type": ["number", "null"]}, "complete": {"type": "boolean"}, "area_m2": {"type": ["number", "null"]}, "per_m2_kg": {"type": ["number", "null"]}, "groups": {"type": "array", "items": {"type": "object", "properties": {"group": {"type": "string"}, "label": {"type": "string"}, "in_total": {"type": "boolean"}, "elements": {"type": "integer"}, "total_kg": {"type": ["number", "null"]}, "a1_a3_kg": {"type": ["number", "null"]}, "a4_kg": {"type": ["number", "null"]}, "a5_kg": {"type": ["number", "null"]}, "rows": {"type": "integer"}, "counted": {"type": "integer"}}, "required": ["group", "label", "in_total", "elements", "total_kg", "a1_a3_kg", "a4_kg", "a5_kg", "rows", "counted"], "additionalProperties": false}}, "site_energy": {"type": ["object", "null"], "properties": {"total_kg": {"type": ["number", "null"]}, "rows": {"type": "integer"}, "counted": {"type": "integer"}}, "required": ["total_kg", "rows", "counted"], "additionalProperties": false}, "rows": {"type": "integer"}, "counted": {"type": "integer"}, "lacking": {"type": "array", "items": {"type": "object", "properties": {"material": {"type": "string"}, "reason": {"type": "string"}, "elements": {"type": "integer"}}, "required": ["material", "reason", "elements"], "additionalProperties": false}}, "lacking_more": {"type": "integer"}, "without_a4": {"type": "integer"}, "without_a5": {"type": "integer"}, "proposed": {"type": "integer"}, "undecided": {"type": "integer"}, "uncertain": {"type": "integer"}, "left_out": {"type": ["string", "null"]}}, "required": ["dataset", "by", "source", "value", "total_kg", "complete", "area_m2", "per_m2_kg", "groups", "site_energy", "rows", "counted", "lacking", "lacking_more", "without_a4", "without_a5", "proposed", "undecided", "uncertain", "left_out"], "additionalProperties": false},
      "example": {"dataset": "Huset", "by": null, "value": null, "limit": null},
      "covers": ["analysis-model:climate"]
    },
    {
      "name": "check_model_changes",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "json": ["steps"],
      "summary": {"sv": "Prövar steg i en modell utan att ändra den.", "en": "Tries modelling steps without changing the model."},
      "description": "Checks modelling steps as change_model would take them, without changing anything: per step its description in words and the ref it gets, or what is wrong with it. With preview true, and the app's Python already running, the steps are also applied to a copy of the model and the schema's findings and what they create, change and delete are answered.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made"}, "preview": {"type": ["boolean", "null"], "description": "also try the steps on a copy of the model (needs the app's Python running)"}}, "required": ["dataset", "steps", "preview"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"steps": {"type": "array", "items": {"type": "object"}}, "wrong": {"type": "integer"}, "preview": {"type": "object"}}, "required": ["steps", "wrong"], "additionalProperties": false},
      "example": {"dataset": "Huset", "steps": [{"tool": "delete_elements", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "contents": null}], "preview": false}
    },
    {
      "name": "change_model",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "attended": true,
      "json": ["steps"],
      "summary": {"sv": "Ändrar en byggnadsmodell med ett eller flera steg som ett ändringsset.", "en": "Changes a building model with one or more steps as one change set."},
      "description": "Changes an IFC model dataset with modelling steps, as the AI panel's approved change set does: the steps are checked, tried on a copy, and applied only when nothing is wrong and the schema check finds no errors; the result is a recipe step that can be undone (undo) and a new version of the model. Answers what was created, changed and deleted with their GlobalIds, and the findings. Check the steps with check_model_changes first.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made"}, "note": {"type": ["string", "null"], "description": "why, in a sentence, kept with the step"}}, "required": ["dataset", "steps", "note"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "boolean"}, "steps": {"type": "array", "items": {"type": "object"}}, "errors": {"type": "integer"}, "findings": {"type": "array", "items": {"type": "object"}}, "created": {"type": "array", "items": {"type": "object"}}, "changed": {"type": "array", "items": {"type": "object"}}, "deleted": {"type": "array", "items": {"type": "object"}}, "notes": {"type": "array", "items": {"type": "string"}}, "losses": {"type": ["object", "null"]}, "changeset_id": {"type": "string"}, "wrong": {"type": "integer"}, "preview": {"type": "object"}}, "required": ["done", "steps"], "additionalProperties": false},
      "example": {"dataset": "Huset", "steps": [{"tool": "set_status", "ids": ["2O2Fr$t4X7Zf8NOew3FLOH"], "status": "EXISTING"}], "note": "Befintlig vägg"}
    },
    {
      "name": "query_plan",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "json": ["arguments"],
      "summary": {"sv": "Läser en plan med ett av läsverktygen.", "en": "Reads a plan with one of the read tools."},
      "description": "Runs one of the plan's read tools (list_operations with group plan lists them with writes false; for says which kind of plan) on a comprehensive or a Swedish detailed plan and answers its data: its facts, areas, sections and links, or its provisions and the catalogue they come from. arguments is a JSON object as text.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "tool": {"type": "string", "description": "a read tool, such as get_plan_overview or list_provisions"}, "arguments": {"type": ["string", "null"], "description": "its arguments as a JSON object, or null"}}, "required": ["dataset", "tool", "arguments"], "additionalProperties": false},
      "returns": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"], "description": "the read tool's own answer"},
      "example": {"dataset": "Detaljplanen", "tool": "list_provisions", "arguments": {"kind": "anvandning"}},
      "covers": ["ai:dp-tools.get_plan_overview", "ai:dp-tools.get_provision", "ai:dp-tools.list_provisions", "ai:dp-tools.search_catalogue", "ai:plan-tools.get_area", "ai:plan-tools.get_plan_overview", "ai:plan-tools.get_section", "ai:plan-tools.list_areas", "ai:plan-tools.list_links", "ai:plan-tools.list_sections"]
    },
    {
      "name": "check_plan_changes",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "json": ["steps"],
      "summary": {"sv": "Prövar steg i en plan utan att ändra den.", "en": "Tries steps in a plan without changing it."},
      "description": "Checks steps as change_plan would take them and tries them on a copy, without changing the plan: per step its description and what it makes, or what is wrong with it; preview has the errors of the trial and, for a detailed plan, provisions outside the plan area, uses that overlap and the hectares.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made"}}, "required": ["dataset", "steps"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"steps": {"type": "array", "items": {"type": "object"}}, "wrong": {"type": "integer"}, "preview": {"type": "object"}}, "required": ["steps", "wrong"], "additionalProperties": false},
      "example": {"dataset": "Detaljplanen", "steps": [{"tool": "edit_provision", "objektid": "4b1c", "upper": 12}]}
    },
    {
      "name": "change_plan",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "json": ["steps"],
      "summary": {"sv": "Ändrar en plan med ett eller flera steg som ett ändringsset.", "en": "Changes a plan with one or more steps as one change set."},
      "description": "Changes a comprehensive plan (areas, sections and links) or a Swedish detailed plan (provisions, uses, shapes and links) as the AI panel's approved change set does: the steps are checked, tried on a copy, and made one step that can be undone (undo), or nothing is changed. What is removed needs confirm true. copy_from also takes a feature of another dataset, as <dataset id or name>#<its row id>. Check the steps with check_plan_changes first.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made"}, "note": {"type": ["string", "null"], "description": "why, in a sentence, kept with the step"}}, "required": ["dataset", "steps", "note"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "boolean"}, "steps": {"type": "array", "items": {"type": "object"}}, "wrong": {"type": "integer"}, "preview": {"type": "object"}}, "required": ["done", "steps"], "additionalProperties": false},
      "example": {"dataset": "Översiktsplanen", "steps": [{"tool": "edit_area", "objektid": "a12", "name": "Norra ängen"}], "note": "Nytt namn efter samrådet"},
      "covers": ["ai:dp-tools.add_provision", "ai:dp-tools.add_use", "ai:dp-tools.delete_provision", "ai:dp-tools.edit_provision", "ai:dp-tools.set_links", "ai:dp-tools.set_provision_geometry", "ai:plan-tools.add_area", "ai:plan-tools.add_section", "ai:plan-tools.delete_area", "ai:plan-tools.delete_section", "ai:plan-tools.edit_area", "ai:plan-tools.edit_section", "ai:plan-tools.link_areas", "ai:plan-tools.set_area_geometry", "ai:plan-tools.unlink_areas"]
    },
    {
      "name": "query_layer",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "json": ["arguments"],
      "summary": {"sv": "Läser ett kartlager med ett av läsverktygen.", "en": "Reads a map layer with one of the read tools."},
      "description": "Runs one of the read tools of a map layer or a table with places (get_layer_overview, list_features, get_feature) and answers its data, with places as WKT in the grid get_layer_overview names. arguments is a JSON object as text.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "tool": {"type": "string", "description": "a read tool, such as get_layer_overview or list_features"}, "arguments": {"type": ["string", "null"], "description": "its arguments as a JSON object, or null"}}, "required": ["dataset", "tool", "arguments"], "additionalProperties": false},
      "returns": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"], "description": "the read tool's own answer"},
      "example": {"dataset": "Vägar", "tool": "list_features", "arguments": {"contains": "Storgatan", "limit": 20}},
      "covers": ["ai:map-tools.get_feature", "ai:map-tools.get_layer_overview", "ai:map-tools.list_features"]
    },
    {
      "name": "check_layer_changes",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "json": ["steps"],
      "summary": {"sv": "Prövar steg i ett kartlager utan att ändra det.", "en": "Tries steps in a map layer without changing it."},
      "description": "Checks steps as change_layer would take them and tries them on a copy, without changing the layer: per step its description and what it makes, or what is wrong with it.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made"}}, "required": ["dataset", "steps"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"steps": {"type": "array", "items": {"type": "object"}}, "wrong": {"type": "integer"}, "preview": {"type": "object"}}, "required": ["steps", "wrong"], "additionalProperties": false},
      "example": {"dataset": "Vägar", "steps": [{"tool": "set_values", "id": "3", "values": [{"field": "namn", "value": "Storgatan"}]}]}
    },
    {
      "name": "change_layer",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "json": ["steps"],
      "summary": {"sv": "Ändrar ett kartlager med ett eller flera steg som ett ändringsset.", "en": "Changes a map layer with one or more steps as one change set."},
      "description": "Changes a map layer or a table with places (add_feature, set_values, set_geometry, delete_feature): the steps are checked, tried on a copy, and made one step that can be undone (undo), or nothing is changed. delete_feature needs confirm true. copy_from also takes a feature of another dataset, as <dataset id or name>#<its row id>. Check the steps with check_layer_changes first.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; refs new-1, new-2 … name what earlier steps made"}, "note": {"type": ["string", "null"], "description": "why, in a sentence, kept with the step"}}, "required": ["dataset", "steps", "note"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "boolean"}, "steps": {"type": "array", "items": {"type": "object"}}, "wrong": {"type": "integer"}, "preview": {"type": "object"}}, "required": ["done", "steps"], "additionalProperties": false},
      "example": {"dataset": "Vägar", "steps": [{"tool": "set_values", "id": "3", "values": [{"field": "namn", "value": "Storgatan"}]}], "note": "Namnet rättat"},
      "covers": ["ai:map-tools.add_feature", "ai:map-tools.delete_feature", "ai:map-tools.set_geometry", "ai:map-tools.set_values", "internal:map_changeset"]
    },
    {
      "name": "check_drawing_changes",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "json": ["steps"],
      "summary": {"sv": "Prövar steg i en DXF-ritning utan att ändra den.", "en": "Tries steps in a DXF drawing without changing it."},
      "description": "Checks steps as change_drawing would take them and tries them on the drawing's file, without keeping what they make: per step its description, or what is wrong with it. query_rows reads the drawing's objects.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; ids are the column id as it was before the first step"}}, "required": ["dataset", "steps"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"steps": {"type": "array", "items": {"type": "object"}}, "wrong": {"type": "integer"}}, "required": ["steps", "wrong"], "additionalProperties": false},
      "example": {"dataset": "Plan 1", "steps": [{"tool": "move_objects", "ids": [4, 5], "dx": 100, "dy": 0}]}
    },
    {
      "name": "change_drawing",
      "group": "places",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "json": ["steps"],
      "summary": {"sv": "Ändrar en DXF-ritning med ett eller flera steg.", "en": "Changes a DXF drawing with one or more steps."},
      "description": "Changes a DXF drawing's own file (list_operations with group drawing: move, copy, remove, layer, words, and new lines, polylines, circles and texts), with everything else in the file kept as it is. The steps are made together as one step that can be undone (undo), or nothing is changed. Lengths are in the drawing's units. The objects and their numbers (the column id) are read with query_rows; the numbers may change when the step is done.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "steps": {"type": "string", "description": "the steps as a JSON array of {\"tool\": operation name, its arguments beside it}; ids are the column id as it was before the first step"}, "note": {"type": ["string", "null"], "description": "why, in a sentence, kept with the step"}}, "required": ["dataset", "steps", "note"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "boolean"}, "steps": {"type": "array", "items": {"type": "object"}}, "wrong": {"type": "integer"}, "objects": {"type": "integer", "description": "how many objects the drawing has now; the new are the last"}, "added": {"type": "integer"}}, "required": ["done", "steps"], "additionalProperties": false},
      "example": {"dataset": "Plan 1", "steps": [{"tool": "add_text", "at": [1000, 2000], "text": "Kök", "height": 200, "layer": "Text"}], "note": "Rummens namn"},
      "covers": ["internal:dxf_edit"]
    },
    {
      "name": "create_chart",
      "group": "charts",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Skapar och sparar ett diagram.", "en": "Makes and saves a chart."},
      "description": "Makes and saves a chart of a dataset in the chart builder (Vega-Lite): type one of bar, barh, line, timeseries, area, point, histogram, heatmap, boxplot, pie; x and y are column names (y null counts the rows for bar, barh, histogram and pie), color a column that gives one series per value or null, aggregate sum, mean, median, min, max, count, distinct or none for y (null: the type's own). Answers the chart's id; the person finds it under Visualisera.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "name": {"type": "string", "description": "the chart's name"}, "type": {"type": "string", "enum": ["bar", "barh", "line", "timeseries", "area", "point", "histogram", "heatmap", "boxplot", "pie"], "description": "the chart type"}, "x": {"type": "string", "description": "the column on the x axis"}, "y": {"type": ["string", "null"], "description": "the column on the y axis, or null to count rows"}, "color": {"type": ["string", "null"], "description": "the column that colours the series, or null"}, "aggregate": {"type": ["string", "null"], "description": "the aggregate for y, or null"}}, "required": ["dataset", "name", "type", "x", "y", "color", "aggregate"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "type": {"type": "string"}}, "required": ["id", "name", "type"], "additionalProperties": false},
      "example": {"dataset": "Befolkning", "name": "Per kommun", "type": "bar", "x": "kommun", "y": "antal"}
    },
    {
      "name": "create_map",
      "group": "charts",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Skapar och sparar en karta.", "en": "Makes and saves a map."},
      "description": "Makes and saves a map chart with one layer from a dataset that has geometry or coordinates; basemap none or osm (OpenStreetMap, drawn after the person's consent). Answers the chart's id.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "name": {"type": "string", "description": "the map's name"}, "basemap": {"type": ["string", "null"], "description": "none (also null) or osm"}}, "required": ["dataset", "name", "basemap"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "layers": {"type": "integer"}}, "required": ["id", "name", "layers"], "additionalProperties": false},
      "example": {"dataset": "Skolor", "name": "Skolorna", "basemap": "none"}
    },
    {
      "name": "add_map_layer",
      "group": "charts",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Lägger ett lager i en sparad karta.", "en": "Adds a layer to a saved map."},
      "description": "Adds a layer from a dataset with geometry or coordinates to a saved map chart (by id or exact name). Answers the number of layers.",
      "parameters": {"type": "object", "properties": {"chart": {"type": "string", "description": "the map chart's id or exact name"}, "dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}}, "required": ["chart", "dataset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "layers": {"type": "integer"}}, "required": ["id", "layers"], "additionalProperties": false},
      "example": {"chart": "Skolorna", "dataset": "Vägar"}
    },
    {
      "name": "render_chart",
      "group": "charts",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Ritar ett sparat diagram som en fil.", "en": "Draws a saved chart as a file."},
      "description": "Draws a saved chart with today's data as a file; with group_column one chart per value, in a ZIP.",
      "parameters": {"type": "object", "properties": {"chart": {"type": "string", "description": "chart id or name"}, "format": {"type": "string", "enum": ["png", "svg", "pdf"], "description": "file format"}, "group_column": {"type": ["string", "null"], "description": "column to make one chart per value of"}}, "required": ["chart", "format", "group_column"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"chart": "Per kommun", "format": "png"},
      "covers": ["flow:chart"]
    },
    {
      "name": "render_dashboard",
      "group": "charts",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "replaces": ["dashboard_html"],
      "summary": {"sv": "Skriver en sparad dashboard som en HTML-fil.", "en": "Writes a saved dashboard as an HTML file."},
      "description": "Writes a saved dashboard as a standalone HTML file.",
      "parameters": {"type": "object", "properties": {"dashboard": {"type": "string", "description": "dashboard id or name"}}, "required": ["dashboard"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"dashboard": "Månaden"},
      "covers": ["flow:dashboard"]
    },
    {
      "name": "create_document",
      "group": "documents",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Sparar en dokumentmall.", "en": "Saves a document template."},
      "description": "Saves a document template (Markdown with the app's tags, such as {{tabell}}, {{diagram:namn}} or {{antal}}) under Dokument; generate_document fills it with a dataset. Answers the template's id.",
      "parameters": {"type": "object", "properties": {"name": {"type": "string", "description": "the template's name"}, "body": {"type": "string", "description": "the template: Markdown with tags"}}, "required": ["name", "body"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}}, "required": ["id", "name"], "additionalProperties": false},
      "example": {"name": "Rapport", "body": "# {{datamangd}}\n\n{{tabell}}"}
    },
    {
      "name": "generate_document",
      "group": "documents",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Fyller en dokumentmall med en datamängds data.", "en": "Fills a document template with a dataset's data."},
      "description": "Fills a document template (by id or exact name) with a dataset's data and makes a file: format docx, pdf, html, md, or tex (LaTeX with its pictures, in a ZIP); with group_column one document per value, in a ZIP. The file stays in the app until the person fetches it (list_files).",
      "parameters": {"type": "object", "properties": {"document": {"type": "string", "description": "template id or name"}, "dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "format": {"type": "string", "enum": ["docx", "pdf", "html", "md", "tex"], "description": "file format"}, "group_column": {"type": ["string", "null"], "description": "column to make one document per value of"}}, "required": ["document", "dataset", "format", "group_column"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"document": "Rapport", "dataset": "Befolkning", "format": "docx"},
      "replaces": ["make_document"],
      "covers": ["flow:document"]
    },
    {
      "name": "export_dataset",
      "group": "files",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Skriver en datamängd som en fil.", "en": "Writes a dataset as a file."},
      "description": "Writes a dataset as a file.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "format": {"type": "string", "enum": ["csv", "xlsx", "ods", "json", "geojson", "xml", "sqlite", "original"], "description": "file format; original: the file as it was read in, unchanged (models, plans, rasters, documents)"}}, "required": ["dataset", "format"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"dataset": "Befolkning", "format": "xlsx"},
      "covers": ["export:csv", "export:xlsx", "export:ods", "export:json", "export:geojson", "export:xml", "export:sqlite", "flow:export"]
    },
    {
      "name": "list_files",
      "group": "files",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "summary": {"sv": "Listar filerna som kommandona har gjort.", "en": "Lists the files the commands have made."},
      "description": "The files the commands have made in this session (exports, charts, documents), which the person fetches from the app.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"files": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "size": {"type": "integer"}, "type": {"type": "string"}}, "required": ["name", "size", "type"], "additionalProperties": false}}}, "required": ["files"], "additionalProperties": false},
      "example": {}
    },
    {
      "name": "run_flow",
      "group": "flows",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Kör ett sparat flöde.", "en": "Runs a saved flow."},
      "description": "Runs a saved flow from start to end; answers how each step went and the files it made.",
      "parameters": {"type": "object", "properties": {"flow": {"type": "string", "description": "flow id or name"}}, "required": ["flow"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"ok": {"type": "boolean"}, "steps": {"type": "array", "items": {"type": "object"}}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}}, "required": ["ok", "steps", "files"], "additionalProperties": false},
      "example": {"flow": "Månadsrapport"}
    },
    {
      "name": "run_plan",
      "group": "flows",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "json": ["steps"],
      "summary": {"sv": "Kör steg en gång utan att spara dem som ett flöde.", "en": "Runs steps once without saving them as a flow."},
      "description": "Runs a plan once without saving it: steps as flows store them (command, if, each over a list or a dataset, repeat, stop, ask) as a JSON array in text. Answers how each step went and the files it made. The person approves the whole plan once.",
      "parameters": {"type": "object", "properties": {"name": {"type": "string", "description": "what the plan is called"}, "steps": {"type": "string", "description": "the steps as a JSON array"}}, "required": ["name", "steps"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"ok": {"type": "boolean"}, "steps": {"type": "array", "items": {"type": "object"}}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "stopped": {"type": ["string", "null"]}}, "required": ["ok", "steps", "files", "stopped"], "additionalProperties": false},
      "example": {"name": "Två läsningar", "steps": [{"type": "command", "params": {"command": "list_datasets", "args": {}}}]},
      "covers": ["flow:command", "flow:if", "flow:each", "flow:repeat", "flow:stop", "flow:ask"]
    },
    {
      "name": "run_script",
      "group": "code",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Kör ett sparat R- eller Pythonskript.", "en": "Runs a saved R or Python script."},
      "description": "Runs a saved R or Python script from Analysera; datasets it writes with dm_write() become datasets.",
      "parameters": {"type": "object", "properties": {"script": {"type": "string", "description": "script id or name, from list_items scripts"}}, "required": ["script"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"done": {"type": "string"}, "files": {"type": "array", "items": {"type": "string"}, "description": "names of files kept in the app, which the person fetches (list_files)"}, "problems": {"type": "array", "items": {"type": "string"}, "description": "what could not be done as asked"}}, "required": ["done"], "additionalProperties": false},
      "example": {"script": "Rensa"},
      "covers": ["flow:code"]
    },
    {
      "name": "run_r",
      "group": "code",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Kör R-kod i appens R.", "en": "Runs R code in the app's R."},
      "description": "Runs R code in the app's R (WebR) with the datasets under /data, as the R console in Analyse; tables written with dm_write() become datasets. Answers the printed output, new datasets and the number of plots.",
      "parameters": {"type": "object", "properties": {"code": {"type": "string", "description": "R code"}}, "required": ["code"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"output": {"type": "string"}, "cut": {"type": "boolean"}, "datasets": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}}, "required": ["id", "name"], "additionalProperties": false}}, "plots": {"type": "integer"}}, "required": ["output", "cut", "datasets", "plots"], "additionalProperties": false},
      "example": {"code": "nrow(dm_read(\"Befolkning\"))"}
    },
    {
      "name": "run_python",
      "group": "code",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "summary": {"sv": "Kör Pythonkod i appens Python.", "en": "Runs Python code in the app's Python."},
      "description": "Runs Python code in the app's Python (Pyodide) with the datasets under /data, as the Python console in Analyse; tables written with dm_write() become datasets. Python starts when the person approves. Answers the printed output, new datasets and the number of plots.",
      "parameters": {"type": "object", "properties": {"code": {"type": "string", "description": "Python code"}}, "required": ["code"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"output": {"type": "string"}, "cut": {"type": "boolean"}, "datasets": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}}, "required": ["id", "name"], "additionalProperties": false}}, "plots": {"type": "integer"}}, "required": ["output", "cut", "datasets", "plots"], "additionalProperties": false},
      "example": {"code": "print(len(dm_read(\"Befolkning\")))"}
    },
    {
      "name": "cde_list_sources",
      "group": "server",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "replaces": ["list_cde_sources"],
      "summary": {"sv": "Listar OpenCDE-källorna och om de är inloggade.", "en": "Lists the OpenCDE sources and whether they are signed in."},
      "description": "The OpenCDE sources the app knows (Dataregium and other servers): id, name, host, and whether each is signed in. Signing in happens under Import, never here.",
      "parameters": {"type": "object", "properties": {}, "required": [], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"sources": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "host": {"type": "string"}, "signed_in": {"type": "boolean"}}, "required": ["id", "name", "host", "signed_in"], "additionalProperties": false}}}, "required": ["sources"], "additionalProperties": false},
      "example": {}
    },
    {
      "name": "cde_list_projects",
      "group": "server",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "attended": true,
      "replaces": ["cde_projects"],
      "summary": {"sv": "Listar en servers projekt.", "en": "Lists a server's projects."},
      "description": "The projects of a signed-in OpenCDE source: id and name.",
      "parameters": {"type": "object", "properties": {"source": {"type": "string", "description": "the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import"}}, "required": ["source"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"projects": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}}, "required": ["id", "name"], "additionalProperties": false}}}, "required": ["projects"], "additionalProperties": false},
      "example": {"source": "Dataregium"}
    },
    {
      "name": "cde_list_topics",
      "group": "server",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": false,
      "attended": true,
      "replaces": ["cde_topics"],
      "summary": {"sv": "Listar ett projekts ärenden.", "en": "Lists a project's issues."},
      "description": "The BCF topics (issues) of a project as a table: number, guid, title, type, status, priority, assigned to and dates; at most 200 rows.",
      "parameters": {"type": "object", "properties": {"source": {"type": "string", "description": "the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import"}, "project": {"type": "string", "description": "the project's id or exact name (cde_list_projects)"}}, "required": ["source", "project"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"columns": {"type": "array", "items": {"type": "string"}}, "rows": {"type": "array", "items": {"type": "array", "items": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}}}, "truncated": {"type": "boolean"}, "total": {"type": "integer"}}, "required": ["columns", "rows", "truncated", "total"], "additionalProperties": false},
      "example": {"source": "Dataregium", "project": "Bygglov"}
    },
    {
      "name": "cde_list_files",
      "group": "server",
      "tier": "documents",
      "since": "0.1.0",
      "writes": false,
      "attended": true,
      "replaces": ["cde_files"],
      "summary": {"sv": "Listar ett projekts filer.", "en": "Lists a project's files."},
      "description": "The files of a project on the server: name, whether it is a model, its version, date and document id.",
      "parameters": {"type": "object", "properties": {"source": {"type": "string", "description": "the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import"}, "project": {"type": "string", "description": "the project's id or exact name (cde_list_projects)"}}, "required": ["source", "project"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"files": {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "model": {"type": "boolean"}, "version": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}, "date": {"type": ["string", "null"]}, "document_id": {"type": ["string", "null"]}}, "required": ["name", "model", "version", "date", "document_id"], "additionalProperties": false}}}, "required": ["files"], "additionalProperties": false},
      "example": {"source": "Dataregium", "project": "Bygglov"}
    },
    {
      "name": "cde_fetch_file",
      "group": "server",
      "tier": "documents",
      "since": "0.1.0",
      "writes": true,
      "attended": true,
      "summary": {"sv": "Hämtar en fil från servern till en datamängd.", "en": "Fetches a file from the server as a dataset."},
      "description": "Fetches a project file (by exact name or document id) into the app as a dataset of its kind: a model, a document, a table. Answers the dataset's id and name.",
      "parameters": {"type": "object", "properties": {"source": {"type": "string", "description": "the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import"}, "project": {"type": "string", "description": "the project's id or exact name (cde_list_projects)"}, "file": {"type": "string", "description": "the file's exact name or document id"}}, "required": ["source", "project", "file"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string"}}, "required": ["id", "name", "kind"], "additionalProperties": false},
      "example": {"source": "Dataregium", "project": "Bygglov", "file": "hus.ifc"},
      "covers": ["source:opencde"]
    },
    {
      "name": "cde_create_topic",
      "group": "server",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "attended": true,
      "sends": true,
      "summary": {"sv": "Skapar ett ärende på servern, efter granskningen före delning.", "en": "Creates an issue on the server, after the review before sharing."},
      "description": "Creates a BCF topic (issue) in a project: a title, and optionally a description, a status, a priority and a type among the values the server allows. Answers the topic's guid and number. The texts go through the review of personal data first: the person may have e-mail addresses, phone and identity numbers masked, and changed_in_review then names the fields.",
      "parameters": {"type": "object", "properties": {"source": {"type": "string", "description": "the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import"}, "project": {"type": "string", "description": "the project's id or exact name (cde_list_projects)"}, "title": {"type": "string", "description": "the title"}, "description": {"type": ["string", "null"], "description": "the description"}, "status": {"type": ["string", "null"], "description": "topic_status"}, "priority": {"type": ["string", "null"], "description": "priority"}, "type": {"type": ["string", "null"], "description": "topic_type"}}, "required": ["source", "project", "title", "description", "status", "priority", "type"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"guid": {"type": "string"}, "number": {"type": ["string", "number", "integer", "boolean", "null", "array", "object"]}, "title": {"type": "string"}, "changed_in_review": {"type": "array", "items": {"type": "string"}}}, "required": ["guid", "number", "title"], "additionalProperties": false},
      "example": {"source": "Dataregium", "project": "Bygglov", "title": "Fukt i källaren", "description": "Mätt 80 %", "status": "Open"},
      "covers": ["share:issues"]
    },
    {
      "name": "cde_add_comment",
      "group": "server",
      "tier": "bim-gis",
      "since": "0.1.0",
      "writes": true,
      "attended": true,
      "sends": true,
      "replaces": ["cde_comment"],
      "summary": {"sv": "Kommenterar ett ärende på servern, efter granskningen före delning.", "en": "Comments on an issue on the server, after the review before sharing."},
      "description": "Adds a comment to a BCF topic (by guid or exact title) in a project. Answers the comment's guid. The texts go through the review of personal data first: the person may have e-mail addresses, phone and identity numbers masked, and changed_in_review then names the fields.",
      "parameters": {"type": "object", "properties": {"source": {"type": "string", "description": "the OpenCDE source's id or name (cde_list_sources); it must be signed in under Import"}, "project": {"type": "string", "description": "the project's id or exact name (cde_list_projects)"}, "topic": {"type": "string", "description": "the topic's guid or exact title"}, "comment": {"type": "string", "description": "the comment"}}, "required": ["source", "project", "topic", "comment"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"guid": {"type": "string"}, "topic": {"type": "string"}, "changed_in_review": {"type": "array", "items": {"type": "string"}}}, "required": ["guid", "topic"], "additionalProperties": false},
      "example": {"source": "Dataregium", "project": "Bygglov", "topic": "Fukt i källaren", "comment": "Åtgärdat"}
    },
    {
      "name": "list_sources",
      "group": "datasets",
      "tier": "documents",
      "since": "0.3.0",
      "writes": false,
      "attended": true,
      "summary": {"sv": "Listar källorna som går att hämta från.", "en": "Lists the sources that can be fetched from."},
      "description": "Lists the sources of Import that fetch_source fetches from: services on the net (api: statistics, geodata, open data), databases opened through the bridge, the example datasets, the boundaries for maps and the sample models. With source, that source and its endpoints with their parameters. ready is false when the person first has to sign in, give a key or start the bridge, in Import. The servers for models and issues are listed by cde_list_sources.",
      "parameters": {"type": "object", "properties": {"kind": {"type": ["string", "null"], "enum": ["api", "database", "example", "boundaries", "sample_model", null], "description": "only this kind, or null for all"}, "text": {"type": ["string", "null"], "description": "words that the name or description must have"}, "source": {"type": ["string", "null"], "description": "one source's id or exact name, to get its endpoints"}}, "required": ["kind", "text", "source"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"sources": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string"}, "description": {"type": ["string", "null"]}, "ready": {"type": "boolean"}}, "required": ["id", "name", "kind", "description", "ready"], "additionalProperties": false}}, "more": {"type": "integer"}, "endpoints": {"type": "array", "items": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "description": {"type": ["string", "null"]}, "parameters": {"type": "array", "items": {"type": "object"}}}, "required": ["id", "name", "description", "parameters"], "additionalProperties": false}}, "endpoints_more": {"type": "integer"}}, "required": ["sources", "more"], "additionalProperties": false},
      "example": {"kind": null, "text": "befolkning", "source": null}
    },
    {
      "name": "fetch_source",
      "group": "datasets",
      "tier": "documents",
      "since": "0.3.0",
      "writes": true,
      "attended": true,
      "json": ["values"],
      "summary": {"sv": "Hämtar ur en källa till en ny datamängd.", "en": "Fetches from a source into a new dataset."},
      "description": "Fetches one endpoint of a source (list_sources) into a new dataset, with its licence and where it came from: a service on the net, a table of a database opened through the bridge, an example dataset, a set of boundaries or a sample model. The person consents to the call and gives any key in the app; nothing is sent but the values given. The sources that are browsed table by table (PxWeb and the like) have no endpoint and are fetched in Import. truncated says that there was more than was fetched.",
      "parameters": {"type": "object", "properties": {"source": {"type": "string", "description": "the source's id or exact name, from list_sources"}, "endpoint": {"type": ["string", "null"], "description": "the endpoint's id or exact name, or the database's table; null when there is only one"}, "values": {"type": ["string", "null"], "description": "the endpoint's parameters as a JSON object, e.g. {\"q\": \"detaljplan\"}"}, "name": {"type": ["string", "null"], "description": "the new dataset's name, or null for the source's own"}, "max_pages": {"type": ["integer", "null"], "minimum": 1, "maximum": 1000, "description": "the most pages to fetch, or null for the source's own limit"}}, "required": ["source", "endpoint", "values", "name", "max_pages"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string"}, "rows": {"type": "integer"}, "truncated": {"type": "boolean"}}, "required": ["id", "name", "kind", "rows"], "additionalProperties": false},
      "example": {"source": "geodataportalen", "endpoint": "search", "values": {"q": "detaljplan"}, "name": null, "max_pages": null},
      "covers": ["source:catalog", "source:geodata", "source:geoportal", "source:boundaries", "source:examples", "source:samplemodels", "source:bridge"]
    },
    {
      "name": "create_dataset",
      "group": "datasets",
      "tier": "documents",
      "since": "0.3.0",
      "writes": true,
      "json": ["values"],
      "summary": {"sv": "Skapar en ny, tom modell, plan, karta eller tabell.", "en": "Creates a new, empty model, plan, map layer or table."},
      "description": "Makes a new, empty dataset as New dataset does. values by kind: model: schema (IFC2X3, IFC4, IFC4X3), project, site, building, storey, elevation (m); plan (a comprehensive plan): municipality_code, crs, boundary (true or false), description; detailed_plan: municipality_code, crs, designation, purpose; layer: geometry (point, line, polygon), crs, columns; table: columns. columns is a list of {name, type}, type text, integer, real, date and so on; crs as EPSG:3006.",
      "parameters": {"type": "object", "properties": {"kind": {"type": "string", "enum": ["model", "plan", "detailed_plan", "layer", "table"], "description": "what to make"}, "name": {"type": ["string", "null"], "description": "the new dataset's name, or null for the kind's own"}, "values": {"type": ["string", "null"], "description": "the kind's fields as a JSON object, or null for the defaults"}}, "required": ["kind", "name", "values"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string"}, "rows": {"type": "integer"}}, "required": ["id", "name", "kind", "rows"], "additionalProperties": false},
      "example": {"kind": "table", "name": "Inventering", "values": {"columns": [{"name": "rum", "type": "text"}, {"name": "antal", "type": "integer"}]}},
      "covers": ["new:newmodel", "new:newplan", "new:newdetailplan", "new:newlayer", "new:newtable"]
    },
    {
      "name": "update_dataset",
      "group": "datasets",
      "tier": "documents",
      "since": "0.3.0",
      "writes": true,
      "summary": {"sv": "Ändrar en datamängds namn, mapp, taggar eller beskrivning.", "en": "Changes a dataset's name, folder, tags or description."},
      "description": "Changes what a dataset is called and where it lies; its rows are not touched. What is null stays as it is; an empty text clears the folder or the description, and an empty list the tags.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "name": {"type": ["string", "null"], "description": "the new name, or null to keep it"}, "folder": {"type": ["string", "null"], "description": "the folder, with / between folders, or null to keep it"}, "tags": {"type": ["array", "null"], "items": {"type": "string"}, "description": "all its tags, or null to keep them"}, "description": {"type": ["string", "null"], "description": "the new description, or null to keep it"}}, "required": ["dataset", "name", "folder", "tags", "description"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "folder": {"type": "string"}, "tags": {"type": "array", "items": {"type": "string"}}, "description": {"type": "string"}}, "required": ["id", "name", "folder", "tags", "description"], "additionalProperties": false},
      "example": {"dataset": "Huset", "name": null, "folder": "Bygglov/2026", "tags": ["ritningar"], "description": null}
    },
    {
      "name": "copy_dataset",
      "group": "datasets",
      "tier": "documents",
      "since": "0.3.0",
      "writes": true,
      "summary": {"sv": "Kopierar en datamängd.", "en": "Copies a dataset."},
      "description": "Makes a copy of a dataset in the same folder, with its rows, files and recipe.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}, "name": {"type": ["string", "null"], "description": "the copy's name, or null for a name after the original's"}}, "required": ["dataset", "name"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "kind": {"type": "string"}, "rows": {"type": "integer"}}, "required": ["id", "name", "kind", "rows"], "additionalProperties": false},
      "example": {"dataset": "Huset", "name": "Huset, förslag 2"}
    },
    {
      "name": "delete_dataset",
      "group": "datasets",
      "tier": "documents",
      "since": "0.3.0",
      "writes": true,
      "summary": {"sv": "Lägger en datamängd i papperskorgen.", "en": "Moves a dataset to the trash."},
      "description": "Moves a dataset to the trash, from which the person can put it back in Manage. Nothing is removed for good.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "dataset id or exact name, from list_datasets"}}, "required": ["dataset"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"id": {"type": "string"}, "name": {"type": "string"}, "in_trash": {"type": "boolean"}}, "required": ["id", "name", "in_trash"], "additionalProperties": false},
      "example": {"dataset": "Gammal kopia"}
    },
    {
      "name": "export_package",
      "group": "files",
      "tier": "documents",
      "since": "0.3.0",
      "writes": true,
      "attended": true,
      "summary": {"sv": "Packar datamängder i ett paket att dela.", "en": "Packs datasets into a package to share."},
      "description": "Makes the package that another person opens in Dataspatium, with the chosen datasets and their charts, dashboards, documents, notebooks, scripts and lists. The person goes through the personal data in it before it is made (the review before sharing). The file stays in the app (list_files) until the person fetches it; nothing is sent.",
      "parameters": {"type": "object", "properties": {"datasets": {"type": ["array", "null"], "items": {"type": "string"}, "description": "dataset ids or exact names, or null for all"}, "name": {"type": ["string", "null"], "description": "the package's name"}, "message": {"type": ["string", "null"], "description": "a message to the one who opens it"}}, "required": ["datasets", "name", "message"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"files": {"type": "array", "items": {"type": "string"}}, "datasets": {"type": "integer"}}, "required": ["files", "datasets"], "additionalProperties": false},
      "example": {"datasets": ["Huset"], "name": "Bygglov", "message": null},
      "covers": ["share:paket"]
    },
    {
      "name": "list_type_libraries",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "attended": true,
      "summary": {"sv": "Listar typbibliotek och typerna i dem.", "en": "Lists the type libraries and the types in them."},
      "description": "The type libraries that append_type and update_type take: the other IFC models of the workspace that hold types, and those of the server the model came from when the person is signed in. With library, its types, and whether the model holds each.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "an IFC model: dataset id or exact name, from list_datasets"}, "library": {"type": ["string", "null"], "description": "a library from this command, to get its types"}}, "required": ["dataset", "library"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"libraries": {"type": "array", "items": {"type": "object"}}, "library": {"type": "string"}, "types": {"type": "array", "items": {"type": "object"}}, "truncated": {"type": "boolean"}}, "required": [], "additionalProperties": false},
      "example": {"dataset": "Huset", "library": null},
      "covers": ["ai:model-tools.list_type_libraries"]
    },
    {
      "name": "read_section",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "attended": true,
      "summary": {"sv": "Läser en paragraf i byggreglerna.", "en": "Reads a section of the building regulations."},
      "description": "The text in force of a section of the building regulations, from Boverket's statute book after the person's consent, or in another country than Sweden the words the app holds: by rule (one of the model tool check_rules' rules), or by regulation and paragraph. changed true means that the words the rule rests on no longer stand there. A support, not a decision.",
      "parameters": {"type": "object", "properties": {"rule": {"type": ["string", "null"], "description": "a rule's id, such as ramp-slope"}, "regulation": {"type": ["string", "null"], "description": "the regulation, such as BFS 2024:12"}, "paragraph": {"type": ["string", "null"], "description": "chapter and section, such as 2-4"}}, "required": ["rule", "regulation", "paragraph"], "additionalProperties": false},
      "returns": {"type": "object", "description": "reference, heading, text, in_force, updated and link, and for a rule its quote; in another country sections"},
      "example": {"rule": null, "regulation": "BFS 2024:12", "paragraph": "2-4"},
      "covers": ["ai:model-tools.read_section"]
    },
    {
      "name": "search_bsdd",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": false,
      "attended": true,
      "summary": {"sv": "Söker klasser i de fria ordböckerna i bSDD.", "en": "Searches for classes in the free dictionaries of bSDD."},
      "description": "Searches the free dictionaries of the buildingSMART Data Dictionary (IFC 4.3, Uniclass 2015 and ETIM) for classes, for set_classification. The words go to api.bsdd.buildingsmart.org after the person's consent; words with personal data are not sent.",
      "parameters": {"type": "object", "properties": {"text": {"type": "string", "description": "the words to search for"}, "limit": {"type": ["integer", "null"], "minimum": 1, "maximum": 50, "description": "the most classes (10)"}}, "required": ["text", "limit"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"classes": {"type": "array", "items": {"type": "object"}}, "truncated": {"type": "boolean"}, "dictionaries": {"type": "array", "items": {"type": "string"}}}, "required": ["classes", "truncated", "dictionaries"], "additionalProperties": false},
      "example": {"text": "fire door", "limit": null},
      "covers": ["ai:model-tools.search_bsdd"]
    },
    {
      "name": "render_view",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": true,
      "summary": {"sv": "Ritar en bild av modellen från en vy.", "en": "Draws a picture of the model from a view."},
      "description": "A picture of the model as the 3D view draws it, 1024 x 768: the whole model, a storey, a class or chosen elements, from a named view or an angle. It stays among the app's files (list_files) until the person fetches it; the answer says what it shows, how many elements and the model's extent.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "an IFC model: dataset id or exact name, from list_datasets"}, "view": {"type": ["string", "null"], "enum": ["iso", "top", "front", "back", "left", "right", "bottom", null], "description": "the named view (iso)"}, "azimuth": {"type": ["number", "null"], "description": "degrees clockwise from the model's north, the side the camera looks from"}, "elevation": {"type": ["number", "null"], "description": "degrees above the horizon (30)"}, "storey": {"type": ["string", "null"], "description": "only this storey"}, "ifc_class": {"type": ["string", "null"], "description": "only this IFC class, such as IfcWall"}, "ids": {"type": ["array", "null"], "items": {"type": ["integer", "string"]}, "description": "STEP ids or GlobalIds to mark, at most 500"}, "isolate": {"type": ["boolean", "null"], "description": "draw only the elements in ids"}, "projection": {"type": ["string", "null"], "enum": ["perspective", "orthographic", null], "description": "how the depth is drawn (perspective)"}}, "required": ["dataset", "view", "azimuth", "elevation", "storey", "ifc_class", "ids", "isolate", "projection"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"files": {"type": "array", "items": {"type": "string"}}, "shows": {"type": "string"}, "count": {"type": "integer"}}, "required": ["files", "shows", "count"]},
      "example": {"dataset": "Huset", "view": "front", "azimuth": null, "elevation": null, "storey": null, "ifc_class": null, "ids": null, "isolate": null, "projection": null},
      "covers": ["ai:view-tools.render_view"]
    },
    {
      "name": "render_section",
      "group": "model",
      "tier": "bim-gis",
      "since": "0.3.0",
      "writes": true,
      "summary": {"sv": "Ritar en bild av en våningsplan eller en sektion.", "en": "Draws a picture of a storey's plan or a section."},
      "description": "An orthographic picture of the model cut by a plane, 1024 x 768: a storey's plan with north up, or a vertical section along axis x (looking north) or y (looking west), or along the line from start to end. It stays among the app's files (list_files) until the person fetches it; the answer says where the cut lies and how many metres the picture spans.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "an IFC model: dataset id or exact name, from list_datasets"}, "kind": {"type": "string", "enum": ["plan", "section"], "description": "a storey's plan or a vertical section"}, "storey": {"type": ["string", "null"], "description": "the storey; a plan needs it"}, "cut_height": {"type": ["number", "null"], "description": "metres above the floor where the plan is cut (1.2)"}, "axis": {"type": ["string", "null"], "enum": ["x", "y", null], "description": "the axis the section runs along (x)"}, "at": {"type": ["number", "null"], "description": "where the section lies on the other axis, in metres (the middle)"}, "start": {"type": ["array", "null"], "items": {"type": "number"}, "description": "where the section's line begins, [x, y] in metres"}, "end": {"type": ["array", "null"], "items": {"type": "number"}, "description": "where the section's line ends, [x, y] in metres"}}, "required": ["dataset", "kind", "storey", "cut_height", "axis", "at", "start", "end"], "additionalProperties": false},
      "returns": {"type": "object", "properties": {"files": {"type": "array", "items": {"type": "string"}}, "shows": {"type": "string"}, "count": {"type": "integer"}}, "required": ["files", "shows", "count"]},
      "example": {"dataset": "Huset", "kind": "plan", "storey": "Plan 1", "cut_height": null, "axis": null, "at": null, "start": null, "end": null},
      "covers": ["ai:view-tools.plan_or_section"]
    },
    {
      "name": "cde_query_graph",
      "group": "server",
      "tier": "experimental",
      "since": "0.3.0",
      "writes": false,
      "attended": true,
      "summary": {"sv": "Ställer en färdig fråga till modellens graf på servern.", "en": "Asks the server's graph of the model a ready-made query."},
      "description": "Asks the server a model was fetched from one of its named graph queries: element-classes, elements (class), storeys, spaces, areas, materials, property (pset, property), entity (global_id), changed-since (since). query null lists those the server offers. The person is signed in to the server in Import.",
      "parameters": {"type": "object", "properties": {"dataset": {"type": "string", "description": "an IFC model: dataset id or exact name, from list_datasets"}, "query": {"type": ["string", "null"], "description": "the query's name, or null to list them"}, "class": {"type": ["string", "null"], "description": "an IFC class, such as IfcWall"}, "pset": {"type": ["string", "null"], "description": "the property set's name"}, "property": {"type": ["string", "null"], "description": "the property's name"}, "global_id": {"type": ["string", "null"], "description": "an object's GlobalId"}, "since": {"type": ["string", "null"], "description": "a version index"}}, "required": ["dataset", "query", "class", "pset", "property", "global_id", "since"], "additionalProperties": false},
      "returns": {"type": "object", "description": "queries, or name, columns, rows, count and truncated"},
      "example": {"dataset": "Huset", "query": "storeys", "class": null, "pset": null, "property": null, "global_id": null, "since": null},
      "covers": ["ai:model-tools.server_query"]
    }
  ]
}
// register:end
    ;
    /** @type {Map<string, any>} */ const ENTRIES = new Map(REGISTER.commands.map((/** @type {any} */ c) => [c.name, c]));
    /** @type {Map<string, string>} */ const OLD = new Map(REGISTER.commands.flatMap((/** @type {any} */ c) => (c.replaces || []).map((/** @type {string} */ o) => [o, c.name])));
    /** The read tools of a model that stay in the app: none asks a service or draws a picture. @type {string[]} */
    const MODEL_READS = REGISTER.model_reads;
    /** The read tools by the group of their address; a drawing's objects are read as rows. @type {Record<string, string[]>} */
    const READS = { model: MODEL_READS, plan: REGISTER.plan_reads, layer: REGISTER.layer_reads };

    /** A command's post, by its name of today. @param {string} name @returns {any} */
    const entry = (name) => ENTRIES.get(name) || null;
    /**
     * What a caller asked for, as the command that does it: an old name is the new one, and an address (`table.rename_column`,
     * `model.create_wall`) is apply_operation, query_model or change_model with one step,
     * `plan.`, `layer.` and `drawing.` go the same way to their own,
     * and `check.health` or `analysis.trend` is run_check or run_analysis, with `limit` beside the arguments. Nothing is checked here.
     * @param {string} name @param {any} [args]
     * @returns {{name: string, args: any, old?: string, address?: string, form?: string}} form: the old answer that name gave
     */
    function resolve(name, args) {
      const asked = String(name); const a = args === undefined || args === null ? {} : args;
      const plain = typeof a === 'object' && !Array.isArray(a);
      const at = plain ? /^(table|model|plan|layer|drawing|check|analysis)\.([a-z][a-z0-9_]*)$/.exec(asked) : null;
      if (at) {
        const rest = Object.assign({}, a); delete rest.dataset;
        const to = 'dataset' in a ? { dataset: a.dataset } : {};
        if (at[1] === 'check' || at[1] === 'analysis') { const { limit = null, ...own } = rest; return { name: 'run_' + at[1], args: Object.assign(to, { [at[1]]: at[2], arguments: JSON.stringify(own), limit }), address: asked }; }
        if (at[1] === 'table') return { name: 'apply_operation', args: Object.assign(to, { operation: at[2], params: JSON.stringify(rest) }), address: asked };
        if ((READS[at[1]] || []).includes(at[2])) return { name: 'query_' + at[1], args: Object.assign(to, { tool: at[2], arguments: JSON.stringify(rest) }), address: asked };
        const note = rest.note === undefined ? null : rest.note; delete rest.note;
        return { name: 'change_' + at[1], args: Object.assign(to, { steps: JSON.stringify([Object.assign({}, rest, { tool: at[2] })]), note }), address: asked };
      }
      if (asked === 'model_operations') return Object.assign(plain && a.name ? { name: 'describe_operation', args: { operation: 'model.' + a.name } } : { name: 'list_operations', args: { group: 'model' } }, { old: asked, form: asked });
      const now = OLD.get(asked);
      return now ? { name: now, args: a, old: asked } : { name: asked, args: a };
    }
    return { COMMANDS: REGISTER.commands, MODEL_READS, READS, entry, resolve };
  });
})();
