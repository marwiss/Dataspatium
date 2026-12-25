# A model from incomplete material

For older houses there are often only some photos, an old drawing and what someone remembers. Here you let an AI make a first draft of a
model from that, and you decide what is accepted. You need an AI provider, see [Ask the model with AI](fraga-modellen.md#2-add-a-provider).
Every choice is explained in [A new building from a brief](cad-bim.md#a-new-building-from-a-brief).

## 1. Gather what you have

Write a list with two columns: what you know (measured or read on a drawing) and what you believe. It becomes both material and answer key. A
drawing with dimensions is worth the most. A photo shows materials, the number of storeys and the shape, but no certain measures.

## 2. Create the model

1. Go to *Import* and choose *New building model*.
2. Write what you know in *Describe the building (optional)*, for example "a brick house from the 1920s with a gable roof".
3. Press *Create the model* and then *Build from the brief with AI*.

## 3. Give the AI the material

1. Fill in what you know under *The building's facts*. Leave the rest empty or on *Don't know*, and the AI asks.
2. Choose *Purpose* and *Stage*, here *Existing building*. Begin with *Sketch* under *Level of detail* when the material is thin.
3. Choose under *Attach as* what the picture is, *Drawing* or *North façade* for example, and press *Attach pictures or drawings*. JPEG, PNG and
   PDF will do, at most sixteen pictures. They are sent to the AI provider.
4. Press *Plan and build*.

## 4. Answer and review

- The AI asks when something important is missing. Answer what you know, and write "don't know" rather than guess.
- Read the AI's answer at the end: it also says what is uncertain. Copy that to your list, because the model itself does not tell measured
  from assumed.
- Press *Preview* and compare with the photos and the drawing. Remove steps that are wrong, or ask for a correction.
- Press *Approve* when you are satisfied. Only then does the model change.

Then build on by hand (see [Modelling with the mouse](cad-bim.md#modelling-with-the-mouse)) or with *Change* in the AI panel.

## What the app cannot do

- It does not measure in photos. Measures that are not in the material are the AI's assumptions or your answers.
- A scanned drawing is read as a picture. Always check the length and width against the drawing's dimensions.
- It does not see what is hidden: the frame, the insulation and the foundation behind the surface.
- It makes no model from many photos (photogrammetry). If you have a [point cloud](cad-bim.md#point-clouds), the app can show it.
- Two attempts with the same material can give different models. Keep the material and the answers if you are going to compare.
