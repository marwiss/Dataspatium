# Maps

A dataset with geometry or coordinates is shown as a map. The app reads common geodata files, open map services, QGIS projects and
pictures with a position, such as orthophotos.

## How to start

1. Drop for example a GeoPackage or GeoJSON in *Import*, or choose *Geodata source* and fetch a layer.
2. Go to *Process*. Drag to move the map and scroll to zoom. Click an object to see its facts.
3. Choose *Background map* if you want to see where you are. It is fetched from the internet, after you have said yes.
4. Press *Add layer* to see several datasets together.
5. Press *Save as map view* to use the map in a dashboard or a report.

## Draw a layer of your own

Choose *New map layer* under *New dataset* in *Manage*. Decide whether it is to hold points, lines or areas. In *Draw* you click out the
objects and fill in their facts. Every object can be undone.

## Orthophotos and other pictures

A GeoTIFF is shown in its place, with its resolution and year. Orthophotos from open services can be chosen as the background, and some of
them can be saved. Those of Lantmäteriet need an account of your own. The picture lies under the layers on the map, in the plan and in
the model's 3D view.

## Calculate on the map

Under *Geo* in *Analyse* you measure areas and distances, find points in areas and compare layers without code.

## Good to know

- If the map lands in the wrong place, the file often has a wrong coordinate system or none. Choose the right one in the facts of the map.
  The most common in Sweden is SWEREF 99 TM.
- The map shows WGS 84, but data is calculated in its own system. Your files are not changed.
- A large layer is simplified when it is shown. Measurements are made on the real shape.
- Show the name of the source when you publish a map. The app writes it by itself.

## More help

[Plans](planer.md), [Visualising](visualisera.md) and [Fetching data](kallor.md).
