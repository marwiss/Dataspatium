# Modelling

In *Draw* you build and change models. The model is IFC all the way, so it can be opened in other programs. Nothing changes until you have
approved it.

## How to start

1. Go to *Manage*, press *New dataset* and choose *New building model*. Or open a model you already have.
2. Go to *Draw* and choose *2D*.
3. Press *Add* in the toolbar, choose *Wall* and click where the wall begins and ends. Go on around the house. Esc ends.
4. Add doors and windows by clicking in the wall, and then slabs and a roof.
5. Look at the steps under *Changes* on the right. Press *Preview* and then *Approve*.

The preview says so when what is new stands in the way of a door or a window, or goes into something else, such as a duct through a beam.

## Change what is there

Choose an element and press *Change* on the right for its name, measures, material and class. The toolbar has move, copy, turn, extend and
delete. If you move a wall the app asks whether the roof and the slab are to follow.

*Object* shows one part by itself, for example a door with its handle and lock. If you change a type, all elements of that type change.

## Exact measures

Write the measure in figures while you draw, or open *Exact input*. *Snapping* puts the point in corners and on lines.

## From a drawing

1. Bring the drawing in as a PDF in *Import* and open the model in *Draw*, *2D*.
2. Open *Underlays* and choose the page under *Add underlay*. If the file has a plan for each storey, choose the line with a storey per page: the pages
   are laid on each other by their grid lines, and the levels are read from section and elevation.
3. Press *Build parts*. The app proposes walls, doors, windows, columns and rooms. What is uncertain is marked, with the reason.
4. Put the proposals in *Changes*, preview and approve. Once the walls are in the model, floors and the roof can be built under
   *From section and elevation*.

The heights are taken from the sections and elevations of the same PDF, and each height says which page it comes from. What no drawing
shows is assumed: check it. Openings in floors, floors at different levels, ramps, railings and roof terraces are read from the plan's words, levels and
crosses, and the openings are compared with the section. For the stairs, openings in the floor above are proposed.

A sheet with several drawings is read drawing by drawing, in the scale written at each. If a storey is divided on two sheets, lay both on the storey: the
app joins them by grid lines and match line, and says so if they do not agree.

## Good to know

- Steps that wait are still there when you close the app. *Reject* removes them.
- An approved step can be undone.
- Choose types rather than draw every element by itself. Then you can change them all at once.
- Give the model its position with *Place on the map* early, before you draw much.
- Roads, railways and bridges are drawn along a line. They are in the same menu.
- If the app cannot make a step it says why. The other steps remain.
- The model can also be changed with code or with AI. The steps then come in the same list, see [AI in the app](ai.md).

## More help

[Viewing a model](cad-bim.md), [Are the IFC classes right?](ifc-klasser.md) and the list of [model operations](modelloperationer.md).
