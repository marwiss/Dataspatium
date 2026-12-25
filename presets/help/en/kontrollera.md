# Checking

In *Check* you test what you have against requirements: tables against rules, models against IDS and legal requirements, plans against the
country's catalogue. You get a list of findings, and every finding can be shown where it is.

## How to start

1. Choose a dataset and go to *Check*. For a building model there are three questions at the top. Press *Is the file whole?* first.
2. Open *All checks* and choose yourself, for example *Model health*, which shows what is missing or wrong in the file.
3. Choose a finding and show it in the model or the table.
4. Correct it in *Draw* or *Process* and run the check again.

## Checks for models

| Check | Answers |
|---|---|
| *Validate the model* | Does the file follow the IFC schema and the requirements in an IDS file? |
| *Basic requirements* | Are there names, storeys, a position and other things the receiver needs? |
| *IFC classes* | Do the elements have the right class? See [the guide](ifc-klasser.md) |
| *Clashes* | Do two elements run into each other? |
| *Defects* | What is wrong, all together, and what can the app correct? |
| *Compare versions* | What is new, changed and removed since the last version? |

## Checks for permits and laws

Which checks there are depends on the country you have chosen, see [Country and rules](anvandarguide.md#country-and-rules). With Sweden
chosen there are for example *Ready for a building permit* and *Rules with their section*. Denmark, Norway, Finland, Iceland and Germany have
their own, and the German ones are shown only to those who have chosen Germany. Every answer says which section of the law it builds on.

## IDS

An IDS file is a list of information requirements that the computer can check. Use the client's file, one of the app's templates or make one
of your own. Choose the file under *Validate the model*. The result shows which elements do not meet the requirement and why.

## Good to know

- No findings does not mean that everything is right. It means that these checks found nothing.
- If a fact is missing in the model the app says that the requirement cannot be judged. It does not guess.
- A check does not replace an expert or a decision by an authority.
- A finding can become an issue for the person who is to correct it.

## More help

[Issues and control plan](arenden.md), [Plans](planer.md) and [Processing tables](bearbeta.md#rules).
