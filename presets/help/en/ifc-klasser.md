# Are the IFC classes right?

In an IFC model the class says what an element is: IfcWall is a wall and IfcDoor a door. A wrong class makes quantities, checks and searches
wrong. Here you check the classes of an example house and correct one of them. The background is in
[The right IFC class](cad-bim.md#the-right-ifc-class).

## 1. Open the example

Go to *Import*, choose *Example data* and press *Import* at House in Björreds vångar. A house of your own works as well: put the IFC file in
*Files*.

## 2. Run the check

Go to *Check*, choose *IFC classes* in the list of checks and press *Check the IFC classes*. The first time, the app asks whether it may fetch Python, which reads the model. The card
counts five things and shows examples of each:

| Finding | What it means |
|---|---|
| *Proxy elements (IfcBuildingElementProxy)* | The element has been given a class that means "something else" |
| *USERDEFINED without a name* | A kind of element of its own that nobody has named |
| *Elements without a type* | The element belongs to no type, such as a door type |
| *PredefinedType on both type and element* | The kind is stated in two places and may say different things |
| *Outside the spatial structure* | The element belongs to no storey |

## 3. Judge the findings

A finding is a question, not always a fault. The example has three proxy elements:

- `sand bedding` is the sand under the floor, a real part of the floor. It can have a class that says so. The file is in IFC4, where
  IfcBuildingElementPart fits, a part of an element. IFC 4.3 has more classes for ground and fill.
- `origin` and `geo-reference` are marks that show the model's origin. They are no building elements and can stay.

## 4. Change a class

1. Go to *Draw*, where the model can be changed. Open *Structure* to the left, write `sand bedding` in *Search the structure* and choose the element.
2. Press *Change* to the right and find *Find an IFC class*. Write a word, here `element part`.
3. Choose IfcBuildingElementPart in *Change class* and USERDEFINED in *Predefined type*, because IFC4 has no kind for sand. Write
   `Sand bedding` in *Object type*.
4. Press *Add to Changes*. Nothing has changed yet.
5. Press *Preview*. The app makes the change on a copy and says what happened. Then press *Approve*.

Run the check again: now the proxy elements are two. What goes along in a change of class is told in
[Changing an element](cad-bim.md#changing-an-element).

## What the app cannot do

- The check sees only what the file says about the classes. A floor slab that has the class IfcWall is not counted as a fault, even if its
  shape, place and name say something else. So look at the model in *3D* and compare class and name in *Table*.
- The app never changes a class by itself and does not say which class is right. You can [ask an AI](fraga-modellen.md), but it can be
  wrong.
- The card shows at most five examples of each finding.
- The check says nothing about properties and requirements. Test them against an [IDS file](cad-bim.md#the-apps-ids-files).

Does a finding not agree with your own judgement? Tell us with [Give feedback](testa.md#give-feedback).
