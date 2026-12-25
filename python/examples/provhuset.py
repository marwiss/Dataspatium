# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
# Provhuset, the reference house of ifc-model-ops (its conformance case conformance/provhuset.json), built with dm_changeset:
# two storeys of 10 x 8 metres with typed walls, floor slabs, a gable roof, doors, windows, rooms, classification in two systems,
# the site on a made-up lot near Lund and the concrete's climate resource. Make an empty building model named Provhuset first
# (Hantera, Ny datamängd), then run this and choose Förhandsvisa i Bearbeta under the output: the steps are checked, previewed in
# 3D and approved there.
cs = dm_changeset("Provhuset")
cs.create_storeys_and_grid(
    storeys=[{"name": "Plan 1", "elevation": 0, "description": "Plan 1 (Entrance)", "long_name": None},
             {"name": "Plan 2", "elevation": 3, "description": None, "long_name": None}],
    grid={"x_spacing": 5, "x_count": 2, "y_spacing": 4, "y_count": 2})

# The types: an outer wall of three layers (outside first), an inner wall and a floor slab.
yv1 = cs.define_type(kind="wall", name="YV1", predefined_type="SOLIDWALL", layers=[
    {"material": "Render", "thickness": 0.02, "category": None, "role": "outer_finish"},
    {"material": "Mineral wool", "thickness": 0.17, "category": None, "role": "insulation"},
    {"material": "Concrete", "thickness": 0.15, "category": "concrete", "role": "load_bearing"}])
iv1 = cs.define_type(kind="wall", name="IV1", predefined_type="PARTITIONING", layers=[
    {"material": "Gypsum board", "thickness": 0.013, "category": "gypsum", "role": "inner_finish"},
    {"material": "Timber stud", "thickness": 0.07, "category": "wood", "role": None},
    {"material": "Gypsum board", "thickness": 0.013, "category": "gypsum", "role": "inner_finish"}])
bj1 = cs.define_type(kind="slab", name="BJ1", predefined_type="FLOOR", layers=[
    {"material": "Concrete", "thickness": 0.25, "category": "concrete", "role": "load_bearing"}])

# The walls of each storey, counter-clockwise, and an inner wall; 2.75 m high, so that the slab above rests on them.
corners = [[0, 0], [10, 0], [10, 8], [0, 8]]
walls = {}
for storey in ("Plan 1", "Plan 2"):
    for side, a, b in zip("SENW", corners, corners[1:] + corners[:1]):
        walls[storey, side] = cs.create_wall(storey=storey, start=a, end=b, height=2.75, name=f"{storey} {side}", type=yv1,
                                             load_bearing=True, status="NEW")
    walls[storey, "inner"] = cs.create_wall(storey=storey, start=[6, 0], end=[6, 8], height=2.75, name=f"{storey} inner",
                                            type=iv1, partition=True, status="NEW")
for storey in ("Plan 1", "Plan 2"):
    cs.create_slab(storey=storey, outline=corners, name=f"Floor {storey}", type=bj1, load_bearing=True)
cs.create_roof(storey="Plan 2", shape="gable", outline=None, pitch=30, overhang=0.4, thickness=0.25, ridge="x", name="Roof",
               status="NEW")

# Doors and windows: the wall, metres from its start, and the size.
DOOR, WINDOW = {"fill": "door", "height": 2.1, "sill": 0}, {"fill": "window", "width": 1.2, "height": 1.2, "sill": 0.9}
openings = [("Plan 1", "S", 2, "Entrance door", dict(DOOR, width=1.0)), ("Plan 1", "S", 7, "Window 1 S", WINDOW),
            ("Plan 1", "E", 3, "Window 1 E", WINDOW), ("Plan 1", "N", 2, "Window 1 N1", WINDOW),
            ("Plan 1", "N", 6.8, "Window 1 N2", WINDOW), ("Plan 1", "W", 3, "Window 1 W", WINDOW),
            ("Plan 1", "inner", 5, "Inner door 1", dict(DOOR, width=0.9)), ("Plan 2", "S", 3, "Window 2 S", WINDOW),
            ("Plan 2", "E", 4, "Window 2 E", WINDOW), ("Plan 2", "N", 3, "Window 2 N", WINDOW),
            ("Plan 2", "inner", 5, "Inner door 2", dict(DOOR, width=0.9))]
for storey, side, offset, name, size in openings:
    cs.create_opening(wall_id=walls[storey, side], offset=offset, name=name, **size)

# The rooms the walls enclose, by a point inside each.
def room(at, name, number, room_type, long_name=None):
    return {"at": at, "index": None, "name": name, "long_name": long_name, "number": number, "room_type": room_type}
cs.create_spaces(storey="Plan 1", height=None, rooms=[room([3, 4], "Living room", "101", "Living room"),
                                                      room([8, 4], "Kitchen", "102", "Kitchen", "Kitchen and dining")])
cs.create_spaces(storey="Plan 2", height=None, rooms=[room([3, 4], "Bedroom 1", "201", "Bedroom"),
                                                      room([8, 4], "Bedroom 2", "202", "Bedroom")])

# Classification in an example system, the outer walls' properties, and the site in SWEREF 99 TM with RH 2000 heights.
outer = [walls[s, side] for s in ("Plan 1", "Plan 2") for side in "SENW"]
inner = [walls[s, "inner"] for s in ("Plan 1", "Plan 2")]
for ids, code, name in ((outer, "21.10", "Outer walls"), (inner, "22.10", "Inner walls")):
    cs.set_classification(ids=ids, system="Example system", code=code, name=name, uri="https://example.org/classes/" + code,
                          edition="2024", source="Example publisher", dictionary_uri="https://example.org/classes")
cs.set_properties(ids=outer, pset="Pset_WallCommon", properties=[{"name": "FireRating", "value": "EI 60"},
                                                                  {"name": "ThermalTransmittance", "value": 0.18}])
cs.set_site(latitude=55.7, longitude=13.2, elevation=40, crs="EPSG:5845", eastings=386876.654, northings=6174159.341,
            rotation=0, site_name="Provtomten")

# The concrete's density and its building product in an example climate database (the climate tool writes Boverket's so).
cs.set_material(material="Concrete", category=None, density=2400,
                resource={"library": "Example climate database", "version": "2.0", "date": "2026-01-15",
                          "library_uri": "https://example.org/climate/2.0", "code": "R-011", "name": "Concrete, building, C30/37", "uri": None})

# The inner walls as bearing in a second system, under its class of bearing walls; the upper one is not, so its class is taken
# off again.
cs.set_classification(ids=inner, system="Second example system", code="B2", name="Bearing inner walls", uri=None,
                      edition="1.0", source="Example publisher", dictionary_uri="https://example.org/second",
                      parents=[{"code": "B", "name": "Bearing walls", "uri": None}])
cs.remove_classification(ids=inner[1:], system="Second example system", code="B2", name=None)

# The concrete and the render as mineral materials in the first system (a material's class, catalogue 1.4.0); the render is not,
# so its class is taken off again.
cs.set_classification(materials=["Concrete", "Render"], system="Example system", code="M1", name="Mineral materials", uri=None)
cs.remove_classification(materials=["Render"], system="Example system", code="M1", name=None)

# The outer wall type refers to its detail drawing, a document outside the model (core 1.9.0).
cs.set_document(ids=[yv1], name="Outer wall detail", identification="A-50-001", location="https://example.org/details/A-50-001",
                description="Detail of the outer wall", remove=None)
cs.preview()
