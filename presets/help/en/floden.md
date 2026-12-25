# Flows

A flow is a list of steps that the app does for you, for example fetch new figures, draw charts and write the monthly report.

## How to start

1. Go to *Manage*, open *Flows and watches* and press *New flow*.
2. Add steps in the order they are to be done: fetch, process, draw, export.
3. Press *Run* and look at the result of each step on the right.
4. If something goes wrong the flow stops there. Correct the step and run again.

A flow can ask you for a value, for example which year, repeat steps and choose a path by a condition. The step that runs a command
reaches all the app's commands, see [Commands](kommandon.md).

## Watches

A watch tells you when a source has changed, without changing anything of yours. Press *Check now* to ask the source. If you want the new
figures you then fetch them yourself or with a flow.

## Without opening the app

A flow can run when the app starts, or from the computer's task scheduler with the command line. Turn it on in the settings of the flow. A
flow that runs at the start never changes a building model and sends nothing that needs a review.

## Good to know

- A flow that you start yourself does not ask before every step. Read through a flow that someone else has made before you run it.
- Put charts and documents after the steps that fetch data, otherwise they get the old figures.
- What a flow changes can be undone, just as when you do it by hand.

## More help

[Fetching data](kallor.md) and [Documents](dokument.md).
