# Analysing

In *Analyse* you do calculations on your data. R and Python run in the browser, so nothing needs to be installed and nothing is sent away.
There are also tools without code.

## How to start

1. Choose a dataset, go to *Analyse* and open the tab *R*, *Python* or *SQL*.
2. Write the code. A dataset is reached by its short name, which stands under its name on the left.
3. Press *Run*. Charts and tables are shown under the code.
4. Save a result as a new dataset with `dm_write`, or with the button under an SQL query.

| Language | Read | Save |
|---|---|---|
| R | `df <- dm_read("population")` | `dm_write(df, "Result")` |
| Python | `df = dm_read("population")` | `dm_write(df, "Result")` |
| SQL | `select * from population` | The button *Save as dataset* |

`dm_list()` shows which datasets there are. In Python `dm_ifc("house")` reads a building model with IfcOpenShell.

## The tools without code

- *Statistics*: comparisons, relationships and models, with the code beside them so that you can check it.
- *Regex*: try a search pattern on a column.
- *Geo*: areas, distances and points in areas.
- *Text* and *Images*: words, keywords and facts about pictures.
- *Model*: quantities and checks of a building model, see [Quantities, cost and climate](mangder.md).
- *Notebook*: text, code and results in the same document, which can be saved as a web page.

## Good to know

- R takes a few seconds to start. Python is downloaded the first time, after you have said yes, and then stays.
- The most common R packages come with the app. Others are downloaded when the code uses them, if they exist for the browser.
- If R hangs, press *Restart R*. The datasets are not affected.
- Run only code that you trust. It reaches all data in the workspace.

## More help

The commands that code can use are in [Commands](kommandon.md), and those of the models in [Model operations](modelloperationer.md).
