# Try out and evaluate the app

For anyone who wants to try what Dataspatium can do, in research or teaching for example, and tell us what works and what does not.
The app is in beta. It runs in the browser and needs no installation, see [Get started](kom-igang.md).

## What there is to try

- **The classes of a model**: [Are the IFC classes right?](ifc-klasser.md)
- **An AI that reads a model**: [Ask the model with AI](fraga-modellen.md)
- **A model from photos, old drawings and a description**: [A model from incomplete material](ofullstandigt-underlag.md)
- **A model against requirements**: [IDS and schema](cad-bim.md#validate-the-model), [basic
  requirements](cad-bim.md#basic-requirements) and [clashes](cad-bim.md#clash-check)
- **Tables, maps and statistics**: [the modes](lagen.md), [maps](kartor.md) and [R](r-guide.md)

Some functions show only in a higher tier, see [Tiers](anvandarguide.md#tiers).

## Example files

All of them are in *Import*, under *Other sources*. The button *Import* makes a dataset of the example.

| Example | Found under | Good for |
|---|---|---|
| House in Björreds vångar | *Example data* | a small house with three elements that have no class of their own |
| AC20-FZK-Haus (KIT) | *Sample models* | a house with types, rooms and quantities, and questions with known answers |
| IfcOpenHouse | *Sample models* | a house without types and rooms |
| Chesapeake Bay Bridge-Tunnel | *Sample models* | a large model with deliberate faults in its data |

The first two come with the app. The other two are fetched from GitHub, after your consent. Your own files stay on your computer.

### Share an example file with a link

Put `#/inhamta?hamta=<https address>` after the app's address. The link opens a card in *Import* with the file's host and name, and its size
and licence when they are known. Nothing is fetched until you press "Fetch the file" and allow the host. Give the file's direct https
address, encoded with `encodeURIComponent`: redirects are not followed, and the host must allow fetching from the browser (CORS).

## How to make a trial easy to repeat

Write down the version (it stands at the bottom of the help), the browser, the example or the file, and the steps in order. Try the same
steps in another browser if you can. With an AI, the provider and the name of the model belong there too, and the same question can get
different answers.

## Give feedback

Faults, suggestions and wishes go into the same form:

1. Open the help with **?** or F1 and press *Give feedback* at the bottom.
2. Choose *Fault*, *Suggestion* or *Wish* and write a *Description*. For a fault: what you did, what happened and what you expected.
3. Read the box *This goes along, and nothing else*. The version and the browser are filled in and can be changed.
4. Press *Open the form on GitHub*. It opens filled in in a new tab, where you add files and send it. This needs an account on GitHub.
   If you have none, press *Copy the text* and send it another way.

The app sends nothing itself, and nothing from your datasets goes along. The issue becomes public: write no personal data, and share only
files that you have the right to share. Put IFC files in a ZIP file first, at most 25 MB. A security weakness is reported in private
instead, see [Security](sakerhet.md#reporting-a-vulnerability).

A made-up example of a good description: "I opened AC20-FZK-Haus in Check and pressed Check the IFC classes. The list of elements without a type
was empty. I expected the stair, which has no type."

## What the licence allows

People may use the app freely for noncommercial research, studies and teaching, also at universities and public authorities. What you make
with the app is yours. You may not pass the app on or change it.

More applies to AI:

- Without consent, an AI may not map the app or its code, and no AI model may be trained or evaluated on it.
- If an AI is to build or change models in your study, let it use [ifc-model-ops](https://github.com/marwiss/ifc-model-ops), not the
  app's interface. It is the same modelling core as the app's, used from the command line, in Python or
  through MCP, and it has an open licence of its own (AGPL-3.0-or-later).
- You may use the app's own AI functions, and you may ask an AI for help with the app.

The full terms are in [Licences](licenser.md#the-ai-terms).
