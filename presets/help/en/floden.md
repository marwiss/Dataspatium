# Flows and watches

A **flow** is a saved chain of steps that runs with one click or when the app starts: fetch new data, process, draw charts,
write documents and export. It is the monthly report on one button. A **watch** keeps track of whether the source of a
dataset has changed and says so in the status bar. Both are under *Flows and watches* in the object panel in Manage.

## Creating a flow

Press *New flow*, give it a name and add steps. The steps run from the top down, and you move them with the arrows.

| Step | What it does |
|---|---|
| Fetch new data | Reads the source again and replays the dataset's recipe, for one dataset or all fetched ones |
| Replay a recipe | Applies the same processing to another dataset |
| Run an R or Python script | Runs a saved script from Analyse; what it writes with `dm_write` becomes datasets |
| Save a list as a dataset | Runs a saved list or query from Search; the next run updates the same dataset, so charts on it keep working |
| Export a chart | Draws a saved chart as PNG, SVG or PDF; with a grouping column, one chart per value |
| Export a dashboard | Writes the dashboard as a standalone HTML file |
| Create a document | Fills a document template; with a grouping column, one document per value |
| Export a dataset | Writes the dataset as a file |
| Run a command | Runs one of the app's commands with arguments as JSON; the answer is the command's data |

A chart or document that builds on a dataset is drawn with the data there when the step runs, so put them after the steps
that fetch and process.

## Conditions, loops and questions

A flow can choose its way by what earlier steps gave. Give a step a *Name of the answer*, and later steps reach the answer as
`{{name.field}}` in arguments, questions and messages, and as `name.field` in conditions. *Run a command* runs one of the
commands the AI in the app uses too, with the arguments as JSON. If the step is called `count` and runs `run_sql` with
`{"dataset": "Population", "sql": "select count(*) from data"}`, the number is `count.rows[0][0]`.

The commands that only read are `list_datasets`, `describe_dataset`, `read_rows`, `column_stats`, `run_sql`, `list_operations`, `describe_operation`, `list_items`, `list_files`. The ones that change something or make files are `apply_operation`, `undo`, `refresh_dataset`, `replay_recipe`, `run_script`, `list_to_dataset`, `render_chart`, `dashboard_html`, `generate_document`, `export_dataset`, `run_flow`, `run_r`, `run_python`. `run_sql` runs only
one statement that reads.

More commands (F42 b): `create_chart`, `create_map`, `add_map_layer`, `create_document` and `make_document` make charts, maps and
documents from scratch (the document becomes a file fetched like the others); `list_cde_sources`, `cde_projects`, `cde_topics` and
`cde_files` read from an OpenCDE source signed in under Import, and `cde_create_topic`, `cde_comment` and `cde_fetch_file` write topics
and comments and fetch files. What `cde_create_topic` and `cde_comment` write goes through the
[review before sharing](dela.md#review-before-sharing) first: when it holds e-mail addresses, phone or identity numbers the app asks whether to
mask them, also in a flow you run by hand, and Cancel sends nothing. Graphs are edited with `apply_operation` and the operations `graph_add_node`,
`graph_set_node`, `graph_add_edge`, `graph_set_edge`, `graph_delete_nodes`, `graph_delete_edges` and `graph_merge_nodes`.
Building models are read with `model_operations`, `query_model` and `check_model_changes` and changed with `change_model`, with the
modelling operations (see [Controlling the app from outside](kallor.md#controlling-the-app-from-outside)); a flow at start never changes a model.

| Step | How it works |
|---|---|
| If a condition holds | Runs the steps under *Then* if the condition holds, otherwise the steps under *Otherwise* |
| For each value in a list | Runs the steps once for every value of an earlier answer, for example `municipalities.rows`; the value is reached as `{{item}}`, and a number n gives the rounds 1 to n; a dataset instead of the list gives one row per round, with the columns as fields (`{{item.municipality}}`) |
| Repeat until a condition holds | Runs the steps and tries the condition after every round, with a pause between rounds; the round is reached as `{{round}}` |
| Ask me | Shows a question with answers to choose from, one per line, and waits for the answer, which is reached as `{{name.answer}}` |
| End the flow | Ends the flow with a message in the log; it does not count as an error |

A condition is written with the comparisons `=`, `!=`, `<`, `<=`, `>`, `>=` and `contains`, the words `and`, `or` and `not`,
parentheses, numbers, text in quotes and references to answers, for example `count.rows[0][0] > 0 and name = 'Ale'`. The app
reads the condition itself and never runs it as code. A missing answer counts as empty, and a condition that cannot be read
shows at once in the editor.

Both loops have a limit, *At most this many rounds* (default 100, at most 1,000) and *At most this many seconds*, and the limit
reached first holds. The loop's answer says how many rounds it went (`rounds`) and why it ended (`reason`: `done`, `until`,
`rounds` or `time`), so that a later condition can choose by it.

*Stop*, in the flow view and in the status bar, stops the flow before its next step and after every round, and a pause ends at
once. A step that has already begun runs to its end. The log says where the flow stopped, for example *Stopped by you in round
37 of 250*, and what was done can be undone as usual.

## Running a flow

*Run* starts the flow. The status bar shows which step is running, and the log gets one line per step. *Stop* stops the
flow before the next step. A flow stops at the first error unless you have turned on *Go on with the next step after an
error*. The run still counts as failed then. The inspector shows the latest run step by step, with the error where it happened.

If a document could not draw a chart or a picture, for example because the consent is missing at start, the document is
made all the same, with the error in the chart's place. The log and the inspector then get a remark under the step that says
which chart it is and why, so you need not open the file to see it.

The files from a run stay until you fetch them with *Download the result* or close the app. One file comes as it is, and
several become a ZIP file. The files from a run at start, or on a schedule without a window, are kept in the browser's
profile instead, since nobody can fetch them before the page closes. They stay until the flow runs again.

A flow never sends anything out of the app. What you want to share with others goes through the mode Share, where personal
data is reviewed first.

## Running at start

With *Run when the app starts* the flow runs shortly after the app opens. It only runs if it need not ask anything:

- Steps that fetch from the net need the consent already given, also height steps in a recipe that is replayed.
- Steps that read through the database bridge or from an OpenCDE server do not run at start, since they are connected and
  signed in by hand. The same goes for the OpenCDE commands.
- A step that reads a linked file needs the browser still to let the app read the file.
- Python code needs Python already fetched, with the packages Python loads when it starts. That covers scripts, charts,
  documents that draw charts, code steps in recipes and steps on models.
- Packages the code uses, R packages that do not come with the app, IfcOpenShell and plotly.js must already be in the
  cache, unless you have allowed Components for good.
- Python charts also need the consent their plotly maps and pictures need already given.
- Command steps are checked as the step or the code they run.
- A flow that asks you (*Ask me*) never runs at start.

Otherwise the flow is skipped. The log and the flow in Flows say why and what you can do: run the flow by hand once, or
allow what is missing under Manage, Workspace, Internet access. You need not wait for the next start to see it: when you
select a flow that runs at start, the inspector already says whether the next start will skip it and why, with a button to
run it by hand.

At start no step asks. The whole run carries with it that nobody is at the keyboard. Fetches, recipes, commands, the
database bridge, OpenCDE servers, linked files and the code in R and Python, with Python's own fetches (packages, `pyfetch`),
get only what is already allowed for good. Whatever is still missing is left out of the chart, or the step fails with a
text that says how to allow it. What you do yourself while the flow runs asks as usual. Nothing runs while the app is closed.

## Running on a schedule without a window

When the flows are to run every morning although nobody opens the app, the computer's scheduler can start it without a window.
The app keeps its datasets and flows in the browser's profile, so the run needs a profile that you also open the app in:

1. Open the app in a profile of its own with `python tools/dataspatium.py open`. By default the profile is `Dataspatium\profil`
   under `%LOCALAPPDATA%` (Windows) or `~/.local/share/dataspatium/profil`. Use it for the app from then on, for example
   through a shortcut.
2. Mark the flows that are to run at start, and turn on *Check when the app starts* if the watches are to be checked.
3. `python tools/dataspatium.py headless` opens the same profile without a window. The app then does exactly what it does at
   every start, without asking anything, writes one line with the number of flows, how many went well and were skipped and how
   many watched sources have new data, and is closed. The line is also printed as JSON. In a profile where no language has been
   chosen, the browser's is used.
4. `python tools/dataspatium.py schedule --at 06:00` prints the command that adds the run to Task Scheduler (Windows) or to
   `crontab` (Linux and macOS). The tool changes nothing itself; you run the command if you want to.

Close the app's window with that profile before the run, since the browser keeps its profile locked. What the flows did is in
Flows the next time you open the app, with the files under *Download the result*. The run uses Edge or Chrome (`--browser chrome`).

## Watching a source

Watching applies to datasets fetched from an API or a database, and to linked files. Turn it on with *Watch the source* on
the dataset's page in Manage, or on the tab *Watches*.

*Check now* reads all watched sources. The app compares the rows with how they looked when the dataset was last updated. The
same rows in another order are no news. If something has changed, the status bar shows *New data*, and the tab tells how
many rows the source has now, how many are new or changed, and which columns have come or gone.

A changed row counts both as new and as gone, since the app does not know which columns identify a row.

An API that gives everything on one page is first asked whether the source has changed: the app sends the answer's ETag (or its
date, Last-Modified) from last time, and when the server answers 304 the rows are not read again. What the last check found then
still holds, and the tab says that the server answered that the source has not changed. When the server does not allow the
question from another site, the source is read as usual, and the question is not asked again.

The dataset does not change until you press *Update*. The new data is then fetched and the recipe replayed, and the watch
then compares with the new version. That also applies when you update in another way, for example in a flow.

With *Check when the app starts* the check happens at start, but only for sources you have already consented to for good,
and it never asks anything: every read carries with it that nobody is at the keyboard. Linked files are then checked only if
the browser still holds your permission; otherwise it says *Not checked*. Sources through the database bridge and from
OpenCDE servers are not checked at start.

## Backups

Flows follow backups and the portable folder, but not bundles to others, since they point at datasets in your workspace. A
flow from a backup never starts by itself until you have turned that on again.

## Limitations

- The check fetches the whole answer from the source. Large sources take as long as an ordinary fetch.
- Only one flow runs at a time.
- Only steps with a name give answers that later steps can read: a command gives its data, a loop `rounds` and `reason`, a
  question `answer`, and other steps their message and files.
- Updating several datasets in one step is not cancelled in the middle of a fetch.
