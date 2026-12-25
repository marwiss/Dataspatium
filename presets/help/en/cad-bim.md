# Viewing a model

The app opens building models in IFC and drawings in DXF. You see them in 3D, in plan and as a table, and can measure, filter and read
everything in the file. The file is not changed by looking at it.

## How to start

1. Drop an IFC file in *Import* and press *Import*. If you have none, choose *Sample models*.
2. Go to *Process*. Drag to turn, scroll to zoom and drag with the right mouse button to move.
3. Click an element. On the right are its class, material, properties and quantities.
4. Choose *2D* to see a storey in plan, or *3D + 2D* for both.
5. Under *View and filters* you choose storey, class or system. *See-through* shows the rest faintly in the background.

## What you can do

- **Find in the model**: *Structure* on the left shows building, storeys and spaces. Search by name or class.
- **Measure**: choose the ruler in the toolbar and click two points.
- **Cut**: place a section to look into the house.
- **Make drawings**: *Drawings* gives plans, sections and elevations as PDF, SVG or DXF.
- **Put models together**: show several files at once, for example the architect's and the structural engineer's.
- **See the place**: a model with coordinates can be shown on the map, with the ground and other layers around it.

Changes are made in *Draw*. The button *Draw* at the top of the view opens the model there, with the same thing marked.

## Good to know

- If nothing is shown, press the button that fits the view. A single part can lie far from the house.
- If the house is in the wrong place on the map, the file usually lacks a position. *Place on the map* in *Draw* corrects it.
- What an element is called in the file decides what you find. See [Are the IFC classes right?](ifc-klasser.md).
- A drawing in DXF often has no unit. Measure something you know before you trust the figures.
- Very large models take time to open and need a lot of memory.
- 3D meshes and point clouds are shown, but they have no elements to ask about.

## More help

[Modelling](modellera.md), [Checking](kontrollera.md) and [Quantities, cost and climate](mangder.md).
