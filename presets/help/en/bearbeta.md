# Processing tables

In *Process* you correct, clean and join tables with buttons. Every change becomes a step that can be undone, saved and repeated on new
data.

## How to start

1. Choose a table and go to *Process*. Click a column heading to sort and to see its statistics on the right.
2. Press *Data quality*. The app looks for common faults, such as numbers stored as text and duplicates, and suggests an action.
3. Press *Actions* to choose yourself: clean, change type, calculate a new column, group or join two tables.
4. Look at the preview and press *Run*.
5. If it went wrong, press *Undo*.

A single cell is changed by double-clicking it.

## Recipe and versions

*Recipe* shows all the steps you have made. You can run them on another table or save them as R code or SQL. *Versions* shows earlier
states of the table. A new one is saved when you import and before large changes, and you can compare them and go back.

## Rules

Under *Rules* you write what must hold for a column: that it is filled in, unique, within limits or follows a pattern. Rows that break a
rule can be saved as a table of their own. The rules follow the table.

## Good to know

- Joining two tables gives a new table. The old ones remain.
- *Pseudonymise* replaces personal identity numbers and the like with codes. Other columns can still reveal who the row is about, so read
  through the table before you share it.
- Municipality and region can be found from coordinates, in the group *Geodata* among the actions.
- A filter changes only what is shown. The rows are still there. Each word must occur somewhere in the row, as in *Search*; quotation
  marks keep a phrase together.

## More help

[Checking](kontrollera.md), [Analysing](analysera.md) and [Flows](floden.md).
