# Ask the model with AI

Here you ask questions about a building model in plain words and check the answer in the model. The AI reads the model but changes nothing.
What else the panel can do is told in [Ask AI about the model](cad-bim.md#ask-ai-about-the-model).

## What you need

The app has no AI of its own. You need a key to a cloud service or a model that runs on your own computer, with Ollama for example. A cloud
service usually charges per question, and your question and the parts of the model that the AI reads are sent there. Choose *Local only*
under *Policy* if nothing may leave the computer.

## 1. Open the example

Go to *Import*, choose *Sample models* and press *Import* at AC20-FZK-Haus (KIT). Then go to *Process*.

## 2. Add a provider

1. Open *Ask AI* at the top of the panel to the right and press *Providers*. In a narrow window the panel is closed: open it with
   *Show or hide the properties panel* at the top right.
2. Press *Add provider*. Choose the service in *Start from*, fill in the *API key* and press *Try the key*.
3. Press *Save*. Where the key ends up is told in [The key and the model](cad-bim.md#the-key-and-the-model).

## 3. Ask and check

1. Leave *Mode* on *Ask*, write the question and press *Ask*. The app asks for your consent the first time.
2. Read the answer and the lines under it. They show what the AI looked up in the model. An answer without a lookup is a guess.
3. Press *Mark 5 elements* (the number follows the answer), and the 3D view shows what the answer is about. If it is not there, do not
   trust the answer.

Questions to begin with, and the right answers for the example:

| Question | Right answer |
|---|---|
| How many doors does the model have? | 5 |
| How many windows does the model have? | 11 |
| How many rooms does the model have? | 7 |
| Which fire rating do the doors have? | The model does not say: the field FireRating is there but empty |

## Measure how often the answers are right

In *Providers*, each provider has the button *Question suite*. It asks questions with known answers about the same example house, several
times, and counts right, wrong and declined. It first says how many calls there will be.

## What the app cannot do

- It cannot guarantee that the answer is right. Ask important questions again in other words, and count for yourself in *Table*.
- The AI knows only what is in the model. If something is missing it should say so, but it can still guess.
- Large answers are cut. Ask about one storey or one class at a time instead.
- Not every AI model sees pictures. One that does not answers from the model's data only.
- A question does not test the model against law or requirements. [The checks](cad-bim.md#validate-the-model) do.
