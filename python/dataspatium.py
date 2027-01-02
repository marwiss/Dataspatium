# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
# Dataspatium Python helpers, imported into every Python session (``from dataspatium import *``).
# User documentation (Swedish): presets/help/sv/python.md.
#
# Datasets are exchanged with the app as SQLite files in /data (see presets/help/sv/format.md for the schema):
#   dm_list()                 datasets available in this session (a pandas DataFrame)
#   dm_read("Namn")           read a dataset as a pandas DataFrame with restored types
#   dm_write(df, "Namn")      hand a DataFrame back to the app as a new dataset
#   dm_value_labels(df, "kolumn", {1: "Man", 2: "Kvinna"}, to="labels")   value labels
#   await dm_run("list_datasets")   one of the app's commands; await dm_commands() lists them, await dm_help("read_rows") tells of one
#   theme_dataspatium()       matplotlib style and palette shared with the rest of the app
# Code comments are in English; messages shown to the user follow the app's language (dm_setup(lang)).
import base64
import bisect
import contextlib
import csv
import datetime as _dt
import functools
import gc
import inspect
import io
import json
import keyword
import math
import os
import random
import re
import sqlite3
import sys
import time
from array import array

# The core (python/ifc-model-ops/ifc_model_ops.py, an unchanged copy of ifc-model-ops, https://github.com/marwiss/IFC-Model-Ops):
# the change set, the topology and the guard of the STEP ids. Every name of it is imported, so that dataspatium.<name> works as
# before for the app's code and the tests.
from ifc_model_ops import (
    _ChangeSet as _CoreChangeSet, _cs_angle, _cs_at, _cs_axes, _cs_compose, _cs_crs_description, _cs_crs_facts, _cs_crs_height,
    _cs_crs_plan, _cs_crs_vertical, _cs_dot, _cs_invert, _cs_item_points, _cs_label, _cs_num, _cs_placement, _cs_profile_points,
    _cs_pset_templates, _cs_qto_names, _cs_rectangle, _cs_roof_faces, _cs_turn, _cs_type_values, _cs_unit, _cs_unit_in,
    _CS_UNITS, _cs_xy, _FACINGS, _ifc_concrete, _ifc_declaration, _ifc_enum_items, _ifc_guards, _ifc_hold_ids, _ifc_ids,
    _ifc_is_guard, _ifc_keep_guard, _ifc_new_guard, _ifc_rules_broken, _ifc_schema, _ifc_text, _ifc_topology, _ifc_value,
    _ifc_where_rules, _is_na, _PSET_TEMPLATES, broken_rules,
    _QTO_NAMES, _topo_axis, _topo_cross, _topo_curtain, _topo_curve, _topo_elevation, _topo_facing, _topo_footprint, _topo_north,
    _topo_outward, _topo_pairs, _topo_plan, _topo_point, _topo_settings, _topo_snap, _topo_thickness, CS_COMPOUND,
    CS_RH2000, CS_SWEREF_ZONES, DEPRECATED_VALUES, IFC_NEW_SCHEMAS, STEP_ID_GUARD, TOPOLOGY_MAX_WALLS, TOPOLOGY_MIN_ROOM,
    TOPOLOGY_MIN_WIDTH, ModelOpsError, FACT_CLASSES, __version__ as _CORE_VERSION, facts, georeference_report, named_in, new_model, _kernel_scale, header_facts, migrate_schema, set_header, to_view,
    _csg_copy, _kernel_mesh, _mesh_volume, _solids_along, compare_versions, find_elements, list_rooms, read_element, read_flat_sources, read_library_information, suspect_classes, volumes_along, _read_place,
    Known, Touched, _packed_value as _ifc_packed, _there as _ifc_there, _named_by as _ifc_named_by,
)


# ---- closed rings for shapely ----------------------------------------------------------------------

def _close_rings(shapely):
    """Let shapely get every ring closed. A ring whose last point is not its first is closed by shapely's compiled code, one ordinate at a
    time, and Safari has given such rings wrong points now and then ("Points of LinearRing do not form a closed linestring", or a rectangle
    said to cross itself). A closed ring in one piece of memory is copied whole, another way through the same code, with the same result."""
    from shapely import creation
    own = creation.linearrings
    if hasattr(own, "dm_own"):
        return

    @functools.wraps(own)
    def linearrings(coords, y=None, z=None, *args, **kwargs):
        if y is None and z is None and not args and not kwargs:
            import numpy as np
            try:
                a = np.asarray(coords, dtype=np.float64)
            except (TypeError, ValueError):
                a = None  # shapely tells what is wrong
            if a is not None and a.ndim >= 2 and a.shape[-2] >= 3 and a.shape[-1] in (2, 3):
                # As shapely has it: three points are always given a fourth.
                if a.shape[-2] == 3 or (a[..., 0, :] != a[..., -1, :]).any(axis=-1).all():
                    a = np.concatenate((a, a[..., :1, :]), axis=-2)
                return own(np.ascontiguousarray(a))
        return own(coords, y, z, *args, **kwargs)

    linearrings.dm_own = own
    creation.linearrings = shapely.linearrings = linearrings


# ---- shapes drawn twice in Safari --------------------------------------------------------------------

SHAPE_DRAWS = 4  # the most times a shape is drawn for two drawings to agree


def _in_webkit():
    """Whether Python runs in Safari's engine, which every browser on an iPhone or iPad has too."""
    try:
        from js import navigator
        agent = str(navigator.userAgent)
    except (ImportError, AttributeError):
        return False
    return "AppleWebKit/" in agent and re.search(r"Chrom(e|ium)/", agent) is None


def _shape_same(a, b, rough=False):
    """Whether two drawings of a shape are the same: point by point and face by face, or (rough) in their numbers and their volume."""
    import numpy as np
    a, b = (getattr(x, "geometry", x) for x in (a, b))
    sizes = [(len(g.verts), len(g.faces), len(g.material_ids)) for g in (a, b)]
    if sizes[0] != sizes[1]:
        return False
    va, vb = (np.asarray(g.verts, dtype=np.float64).reshape(-1, 3) for g in (a, b))
    fa, fb = (np.asarray(g.faces, dtype=np.int64).reshape(-1, 3) for g in (a, b))
    if not rough:
        return bool((fa == fb).all() and tuple(a.material_ids) == tuple(b.material_ids) and (np.abs(va - vb) <= 1e-9 * np.maximum(1.0, np.abs(va))).all())
    if not len(fa):
        return True
    at = va.mean(axis=0)
    one, two = (float(np.einsum("ij,ij->i", c[:, 0], np.cross(c[:, 1], c[:, 2])).sum()) / 6.0 for c in ((va - at)[fa], (vb - at)[fb]))
    return abs(one - two) <= 1e-6 * max(1.0, abs(one))


def _draw_twice(geom):
    """Let every shape of IfcOpenShell's be drawn twice, and until two drawings agree. The compiled code has now and then given one shape wrong in
    Safari and the next drawing of it right: an opening left standing in its wall (5.1 m3 of 4.8), a cylinder added to its block and not cut out
    of it, a wall with no body (P-3063, P-2927, P-3318). In thousands of drawings with nothing else going on it did not happen, so the reason is not known.
    A shape of which no two drawings agree is an error, as one that cannot be drawn is. `dm_odd` on the function counts the drawings left out."""
    own = geom.create_shape
    if hasattr(own, "dm_own"):
        return

    @functools.wraps(own)
    def create_shape(*args, **kwargs):
        made, failed = [], None
        for _ in range(SHAPE_DRAWS):
            try:
                one = own(*args, **kwargs)
            except RuntimeError as err:
                if failed is not None:
                    raise  # twice: it cannot be drawn
                failed = err
                continue
            body = getattr(one, "geometry", one)
            if not all(hasattr(body, k) for k in ("verts", "faces", "material_ids")):
                return one  # a shape of another kind, or none
            if any(_shape_same(x, one) for x in made):
                create_shape.dm_odd += len(made) - 1 + (failed is not None)
                return one
            made.append(one)
        for i, x in enumerate(made):
            if any(_shape_same(x, y, True) for y in made[i + 1:]):
                create_shape.dm_odd += 1
                return x
        raise RuntimeError("no two drawings of the shape agree")

    create_shape.dm_own, create_shape.dm_odd = own, 0
    geom.create_shape = create_shape
    if not hasattr(geom, "iterator"):
        return

    class iterator(geom.iterator):
        """IfcOpenShell's iterator, which ifc5d measures with: each shape it gives is the one create_shape above gives (P-3318)."""

        def __init__(self, settings, file_or_filename, *args, **kwargs):
            super().__init__(settings, file_or_filename, *args, **kwargs)
            # Its own `file` is the opened file only when it was given a path: given a file, 0.9.0 keeps the class there.
            self.dm_from = (settings, self.file if isinstance(file_or_filename, str) else file_or_filename)

        def get(self):
            one = super().get()
            if not all(hasattr(getattr(one, "geometry", None), k) for k in ("verts", "faces", "material_ids")):
                return one  # a shape of another kind
            settings, model = self.dm_from
            held = create_shape(settings, model.by_id(one.id))
            create_shape.dm_odd += not _shape_same(one, held)
            return held

    geom.iterator = iterator


_AT_IMPORT = {"shapely": _close_rings, **({"ifcopenshell.geom": _draw_twice} if _in_webkit() else {})}


class _RingsAtImport:
    """_close_rings as soon as shapely is imported, by the core, by the app or by the person's own code: it is fetched long after this module.
    In Safari _draw_twice for IfcOpenShell's shapes in the same way."""

    def find_spec(self, name, path=None, target=None):
        if name not in _AT_IMPORT:
            return None
        spec = next((s for s in (f.find_spec(name, path, target) for f in sys.meta_path if f is not self and hasattr(f, "find_spec")) if s is not None), None)
        if spec is None or spec.loader is None:
            return spec
        run = spec.loader.exec_module

        def exec_module(module):
            run(module)
            _AT_IMPORT[name](module)

        spec.loader.exec_module = exec_module
        return spec


if sys.platform == "emscripten" and not any(type(f).__name__ == "_RingsAtImport" for f in sys.meta_path):
    sys.meta_path.insert(0, _RingsAtImport())

__all__ = ["dm_list", "dm_read", "dm_read_nodes", "dm_read_edges", "dm_read_properties", "dm_read_quantities", "dm_write", "dm_find", "dm_index", "dm_value_labels", "dm_palette", "dm_period",
           "theme_dataspatium", "dm_setup", "DataspatiumError", "dm_ifc", "dm_ifc_write", "dm_ifc_elements", "dm_ifc_psets", "dm_ifc_tree", "dm_ifc_validate",
           "dm_ifc_select", "dm_ifc_set", "dm_ifc_geometry", "dm_ifc_ids", "dm_changeset", "dm_run", "dm_commands", "dm_help", "ModelOpsError"]

DATA_DIR = "/data"
OUT_DIR = "/data/out"
PALETTE = ["#0072B2", "#E69F00", "#009E73", "#D55E00", "#56B4E9", "#CC79A7", "#F0E442", "#7F7F7F"]
_state = {"lang": "sv", "figures": {}, "plot_seq": 0, "mpl_setup": False}


class DataspatiumError(ModelOpsError):
    """An error with a message in the app's language; a kind of the core's ModelOpsError, which one except catches both by."""


# ---- user-facing messages in the seven UI languages (sv is the fallback) -------------------------

MESSAGES = {
    "sv": {
        "list.empty": "Inga datamängder är tillgängliga i Python-sessionen ännu. Importera i läget Inhämta.",
        "find.none": "Inga datamängder finns i Python-sessionen. Kör dm_list() för att se vad som finns.",
        "find.many": "Flera datamängder matchar \"%s\": %s",
        "find.missing": "Hittar ingen datamängd som heter \"%s\". Kör dm_list() för att se vad som finns.",
        "read.notmirrored": "Datamängden \"%s\" är inte speglad till Python ännu. Prova igen om en stund.",
        "read.waiting": "Steg i Rita som inte är godkända och inte finns med här: %d.",
        "write.df": "dm_write() behöver en pandas DataFrame.",
        "write.nocols": "Datamängden saknar kolumner.",
        "write.sent": "Datamängden \"%s\" skickas till appen (%d rader, %d kolumner).",
        "write.log": "Skapad med dm_write() i Python",
        "write.default": "Från Python",
        "plot.gone": "Diagrammet finns inte längre i Python-sessionen.",
        "labels.named": "Värdeetiketterna ska vara en dict från kod till etikett, till exempel {1: \"Man\", 2: \"Kvinna\"}.",
        "labels.column": "Kolumnen \"%s\" finns inte i tabellen.",
        "step.nofunction": "Koden måste definiera en funktion step(df).",
        "step.notframe": "step(df) måste returnera en pandas DataFrame.",
        "plot.plotly": "Ett plotly-diagram exporteras av appen, inte av Python.",
        "ifc.notmodel": "Datamängden är ingen IFC-modell (saknar originalfil).",
        "ifc.nofile": "Modellens originalfil saknas i datamängden.",
        "ifc.needs": "Hjälparen behöver en modell från dm_ifc().",
        "run.none": "Appens kommandon nås inte härifrån.",
        "run.await": "Kommandot har inte körts. Skriv await framför: await %s",
        "run.args": "Ge kommandots argument med namn, till exempel await dm_run(\"read_rows\", dataset=\"Namn\", limit=10).",
        "cs.tool": "Ändringssetet har inget steg som heter %s. Stegen är %s.",
        "cs.after": "inget nummer: lägg append_flat sist, eller hämta lägenheten i ett eget ändringsset först",
        "cs.args": "Ge stegets argument med namn, till exempel cs.create_wall(storey=\"Plan 1\", start=[0, 0], end=[5, 0]).",
        "cs.empty": "Ändringssetet har inga steg att förhandsvisa.",
        "cs.many": "Ändringssetet har %d steg; som mest %d kan förhandsvisas och godkännas på en gång.",
        "cs.preview": "%d steg för \"%s\" lämnade till appen: förhandsvisa och godkänn dem i Bearbeta.",
        "ifc.written": "Modellen \"%s\" skickas till appen som ny datamängd.",
        "ifc.changed": "ändrad",
        "ifc.default": "Modell",
        "ifc.step.nofunction": "Koden måste definiera en funktion step(model).",
        "ifc.step.notmodel": "step(model) måste returnera modellen (eller None).",
        "ifc.key.missing": "Tabellen saknar nyckelkolumnen \"%s\".",
        "ifc.select.at": "Urvalet kan inte läsas från \"%s\". Skriv en IFC-klass först och sedan villkor med komma emellan, till exempel IfcWall, Pset_WallCommon.FireRating=EI60.",
        "ifc.select.end": "Urvalet slutar för tidigt, efter \"%s\". Skriv en IFC-klass först och sedan villkor med komma emellan, till exempel IfcWall, Pset_WallCommon.FireRating=EI60.",
        "ids.invalid": "IDS-filen kunde inte läsas: %s",
        "ids.missing": "IDS-filen hittades inte: %s",
    },
    "en": {
        "list.empty": "No datasets are available in the Python session yet. Import one in Import.",
        "find.none": "There are no datasets in the Python session. Run dm_list() to see what exists.",
        "find.many": "Several datasets match \"%s\": %s",
        "find.missing": "No dataset called \"%s\" was found. Run dm_list() to see what exists.",
        "read.notmirrored": "The dataset \"%s\" has not been mirrored to Python yet. Try again in a moment.",
        "read.waiting": "Steps in Draw that are not approved and not in this: %d.",
        "write.df": "dm_write() needs a pandas DataFrame.",
        "write.nocols": "The dataset has no columns.",
        "write.sent": "The dataset \"%s\" is being sent to the app (%d rows, %d columns).",
        "write.log": "Created with dm_write() in Python",
        "write.default": "From Python",
        "plot.gone": "The plot no longer exists in the Python session.",
        "labels.named": "Value labels must be a dict from code to label, for example {1: \"Man\", 2: \"Woman\"}.",
        "labels.column": "The column \"%s\" is not in the table.",
        "step.nofunction": "The code must define a function step(df).",
        "step.notframe": "step(df) must return a pandas DataFrame.",
        "plot.plotly": "A plotly chart is exported by the app, not by Python.",
        "ifc.notmodel": "The dataset is not an IFC model (no original file).",
        "ifc.nofile": "The model's original file is missing from the dataset.",
        "ifc.needs": "The helper needs a model from dm_ifc().",
        "run.none": "The app's commands are out of reach from here.",
        "run.await": "The command has not been run. Write await before it: await %s",
        "run.args": "Give the command's arguments by name, for example await dm_run(\"read_rows\", dataset=\"Name\", limit=10).",
        "cs.tool": "The change set has no step called %s. The steps are %s.",
        "cs.after": "no number: put append_flat last, or fetch the flat in a change set of its own first",
        "cs.args": "Give the step's arguments by name, for example cs.create_wall(storey=\"Plan 1\", start=[0, 0], end=[5, 0]).",
        "cs.empty": "The change set has no steps to preview.",
        "cs.many": "The change set has %d steps; at most %d can be previewed and approved at once.",
        "cs.preview": "%d steps for \"%s\" handed to the app: preview and approve them in Process.",
        "ifc.written": "The model \"%s\" is sent to the app as a new dataset.",
        "ifc.changed": "changed",
        "ifc.default": "Model",
        "ifc.step.nofunction": "The code must define a function step(model).",
        "ifc.step.notmodel": "step(model) must return the model (or None).",
        "ifc.key.missing": "The table has no key column \"%s\".",
        "ifc.select.at": "The selection cannot be read from \"%s\". Write an IFC class first and then conditions with commas between them, for example IfcWall, Pset_WallCommon.FireRating=EI60.",
        "ifc.select.end": "The selection ends too early, after \"%s\". Write an IFC class first and then conditions with commas between them, for example IfcWall, Pset_WallCommon.FireRating=EI60.",
        "ids.invalid": "The IDS file could not be read: %s",
        "ids.missing": "The IDS file was not found: %s",
    },
}


def _msg(key, *args):
    """Message in the session language, formatted with % when arguments are given."""
    table = MESSAGES.get(_state["lang"]) or MESSAGES["en"]
    # A text only in Swedish and English (F49 a) is shown in English in the other languages.
    text = table.get(key) or MESSAGES["en"].get(key) or MESSAGES["sv"].get(key) or key
    return text % args if args else text


# ---- index of datasets mirrored by the app ---------------------------------------------------

def dm_index():
    """The datasets the app has mirrored, as a list of dicts (id, name, shortName, folder, file, rowCount, ...)."""
    path = os.path.join(DATA_DIR, "index.tsv")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8", newline="") as fh:
        rows = list(csv.DictReader(fh, delimiter="\t", quoting=csv.QUOTE_NONE))
    for r in rows:
        r.setdefault("shortName", "")
        r.setdefault("folder", "")
        for k in ("rowCount", "columnCount", "waiting"):
            try:
                r[k] = int(r.get(k) or 0)
            except ValueError:
                r[k] = 0
    return rows


def dm_list():
    """List the datasets available to Python (same column names in every language, as in R)."""
    import pandas as pd
    idx = dm_index()
    columns = ["namn", "kortnamn", "mapp", "rader", "kolumner", "ändrad", "id"]
    if not idx:
        print(_msg("list.empty"))
        return pd.DataFrame(columns=columns)
    return pd.DataFrame([[r["name"], r["shortName"], r["folder"], r["rowCount"], r["columnCount"], r.get("updatedAt", ""), r["id"]] for r in idx], columns=columns)


def dm_find(x):
    """Resolve a dataset reference (id, short name, exact name, case-insensitive name or unique prefix) to an id."""
    idx = dm_index()
    if not idx:
        raise DataspatiumError(_msg("find.none"))
    x = str(x)
    low = x.lower()

    def qualified(r):
        return (r["folder"] + "/" + r["name"]) if r["folder"] else r["name"]

    def qshort(r):
        return (r["folder"] + "/" + r["shortName"]) if r["folder"] else r["shortName"]

    for pick in (lambda r: r["id"] == x, lambda r: r["name"] == x, lambda r: r["shortName"] == low,
                 lambda r: r["name"].lower() == low, lambda r: qualified(r).lower() == low,
                 lambda r: qshort(r).lower() == low, lambda r: r["name"].lower().startswith(low)):
        hits = [r for r in idx if pick(r)]
        if len(hits) == 1:
            return hits[0]["id"]
        if len(hits) > 1:
            raise DataspatiumError(_msg("find.many", x, ", ".join(r["name"] for r in hits)))
    raise DataspatiumError(_msg("find.missing", x))


def _say_waiting(did):
    """Says when a model has steps in Rita that are not approved: they are not in what is read (P-3182)."""
    n = next((r["waiting"] for r in dm_index() if r["id"] == did), 0)
    if n:
        print(_msg("read.waiting", n), file=sys.stderr)


def _quote(name):
    return '"' + str(name).replace('"', '""') + '"'


def dm_read(x, columns=None, where=None, n=None):
    """Read a dataset into a pandas DataFrame, restoring Dataspatium's column types.

    x: name, short name or id. columns: optional list of columns. where: optional SQL condition, e.g. "lan = 'Skåne län'".
    n: maximum number of rows. Column labels, descriptions, units and value labels are kept in df.attrs["dataspatium"].
    """
    did = dm_find(x)
    file = os.path.join(DATA_DIR, did + ".sqlite")
    if not os.path.exists(file):
        raise DataspatiumError(_msg("read.notmirrored", x))
    _say_waiting(did)
    return _read_file(file, columns=columns, where=where, n=n, did=did)


_offered = {}


def _offer_df(did, names):
    """The dataset chosen in the app as df in the session, for code that uses df without making it (data/selected-frame).

    A df that the person made, or changed, stays as it is. Gives "given" when df is the dataset now, "own" when it is the person's.
    """
    key = [did] + [r.get("updatedAt") for r in dm_index() if r["id"] == did]
    if "df" in names:
        if names["df"] is not _offered.get("df") or not names["df"].equals(_offered["copy"]):
            return json.dumps("own")
        if _offered["key"] == key:
            return json.dumps("given")
    df = dm_read(did)
    _offered.update(df=df, copy=df.copy(), key=key)
    names["df"] = df
    return json.dumps("given")


def _read_file(file, columns=None, where=None, n=None, did=None):
    """A Dataspatium SQLite file as a DataFrame (dm_read() and the code steps in recipes)."""
    import pandas as pd
    con = sqlite3.connect(file)
    con.row_factory = sqlite3.Row
    try:
        cols = [dict(r) for r in con.execute("select * from _columns order by position")]
        select = "*" if columns is None else ", ".join(_quote(c) for c in columns)
        sql = "select %s from data" % select
        if where:
            sql += " where " + str(where)
        if n is not None:
            sql += " limit %d" % int(n)
        df = pd.read_sql_query(sql, con)
        if columns is None:
            # The order the columns have in the app, which the file's own table does not follow when they have been moved.
            known = [c["name"] for c in cols if c["name"] in df.columns]
            df = df[known + [c for c in df.columns if c not in known]]
        meta = {r["key"]: r["value"] for r in con.execute("select key, value from _meta")}
    finally:
        con.close()
    types, labels, descriptions, units, value_labels = {}, {}, {}, {}, {}
    for c in cols:
        name = c["name"]
        if name not in df.columns:
            continue
        t = c.get("type") or "text"
        types[name] = t
        s = df[name]
        if t == "date":
            df[name] = pd.to_datetime(s, errors="coerce", format="ISO8601")
        elif t == "datetime":
            df[name] = pd.to_datetime(s, errors="coerce", format="ISO8601")
        elif t == "boolean":
            df[name] = s.map({0: False, 1: True, "0": False, "1": True, True: True, False: False, "true": True, "false": False}).astype("boolean")
        elif t == "integer":
            num = pd.to_numeric(s, errors="coerce")
            df[name] = num.astype("Int64") if num.isna().any() else num.astype("int64")
        elif t == "number":
            df[name] = pd.to_numeric(s, errors="coerce")
        if c.get("label") and c["label"] != name:
            labels[name] = c["label"]
        if c.get("description"):
            descriptions[name] = c["description"]
        if c.get("unit"):
            units[name] = c["unit"]
        if c.get("value_labels"):
            try:
                value_labels[name] = json.loads(c["value_labels"])
            except ValueError:
                pass
    df.attrs["dataspatium"] = {"id": did or meta.get("id"), "name": meta.get("name"), "types": types, "labels": labels,
                               "descriptions": descriptions, "units": units, "value_labels": value_labels}
    return df


# ---- value labels ------------------------------------------------------------------------------

def _norm(v):
    """Codes compare as text; 1 and 1.0 are the same code."""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)


def dm_value_labels(df, column, labels=None, to=None):
    """Value labels for one column, as a dict from code to label ({1: "Man", 2: "Kvinna"}).

    to="labels" replaces the codes with their labels, to="codes" turns labels back into codes, None only records
    the labels (dm_write() keeps them) and labels=None removes them. The DataFrame is changed in place and returned.
    """
    import pandas as pd
    if not isinstance(df, pd.DataFrame) or column not in df.columns:
        raise DataspatiumError(_msg("labels.column", column))
    meta = df.attrs.setdefault("dataspatium", {})
    store = meta.setdefault("value_labels", {})
    if not labels:
        store.pop(column, None)
        return df
    if not isinstance(labels, dict):
        raise DataspatiumError(_msg("labels.named"))
    old = store.get(column) or {}
    s = df[column]
    if to == "labels":
        by_code = {_norm(k): v for k, v in labels.items()}
        df[column] = s.map(lambda v: v if _is_na(v) else by_code.get(_norm(v), v))
        mode = "labels"
    elif to == "codes":
        by_label = {str(v): k for k, v in labels.items()}
        values = s.map(lambda v: v if _is_na(v) else by_label.get(str(v), v))
        if all(isinstance(k, (int, float)) and not isinstance(k, bool) for k in labels):
            try:
                values = pd.to_numeric(values)
            except (ValueError, TypeError):
                pass
        df[column] = values
        mode = "codes"
    else:
        mode = "labels" if old.get("values") == "labels" else "codes"
    store[column] = {"values": mode, "labels": [[k, str(v)] for k, v in labels.items()]}
    return df


# ---- writing -----------------------------------------------------------------------------------

def _type_of(s, previous=None):
    """Dataspatium column type for a pandas Series."""
    import pandas as pd
    from pandas.api import types as pt
    dt = s.dtype
    if pt.is_bool_dtype(dt):
        return "boolean"
    if pt.is_datetime64_any_dtype(dt):
        if previous == "datetime":
            return "datetime"
        nn = s.dropna()
        if len(nn) == 0:
            return previous or "date"
        return "date" if bool((nn.dt.normalize() == nn).all()) else "datetime"
    if pt.is_integer_dtype(dt):
        return "integer"
    if pt.is_float_dtype(dt):
        nn = s.dropna()
        if previous == "integer" and len(nn) and bool((nn == nn.round()).all()):
            return "integer"
        return "number"
    if pt.is_numeric_dtype(dt):
        return "number"
    values = [v for v in s.tolist() if not _is_na(v)]
    if values and all(isinstance(v, bool) for v in values):
        return "boolean"
    if values and all(isinstance(v, int) and not isinstance(v, bool) for v in values):
        return "integer"
    if values and all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in values):
        return "number"
    if values and all(isinstance(v, _dt.datetime) for v in values):
        return "date" if all(v.hour == v.minute == v.second == 0 for v in values) else "datetime"
    if values and all(isinstance(v, _dt.date) for v in values):
        return "date"
    return "text"


def _cell(v, t):
    """One value as SQLite stores it for the type."""
    if _is_na(v):
        return None
    if t == "boolean":
        return 1 if bool(v) else 0
    if t == "integer":
        return int(v)
    if t == "number":
        return float(v)
    if t == "date":
        return v.strftime("%Y-%m-%d") if hasattr(v, "strftime") else str(v)[:10]
    if t == "datetime":
        if hasattr(v, "tzinfo") and v.tzinfo is not None:
            v = v.astimezone(_dt.timezone.utc).replace(tzinfo=None)
        return v.strftime("%Y-%m-%d %H:%M:%S") if hasattr(v, "strftime") else str(v)[:19]
    return str(v)


def _caller_name(df):
    """The variable name the caller used for the frame, as R's deparse(substitute(df)) would give."""
    try:
        frame = inspect.currentframe().f_back.f_back
        for scope in (frame.f_locals, frame.f_globals):
            for k, v in scope.items():
                if v is df and not k.startswith("_"):
                    return k
    except Exception:
        pass
    return None


def dm_write(df, name=None, description="", labels=None, descriptions=None, units=None, value_labels=None):
    """Hand a DataFrame to the app as a new dataset. The app picks up the file after the command ends.

    labels, descriptions, units: dicts column -> text (defaults come from df.attrs["dataspatium"] set by dm_read()).
    value_labels: dict column -> {code: label}. Returns the new dataset id.
    """
    import pandas as pd
    if not isinstance(df, pd.DataFrame):
        raise DataspatiumError(_msg("write.df"))
    if name is None:
        name = _caller_name(df) or _msg("write.default")
    os.makedirs(OUT_DIR, exist_ok=True)
    did = "ds_py%s%d" % (_dt.datetime.now(_dt.timezone.utc).strftime("%Y%m%d%H%M%S"), random.randint(1000, 9999))
    file = os.path.join(OUT_DIR, did + ".sqlite")
    rows, cols = _write_file(df, file, did, name, description=description, labels=labels, descriptions=descriptions,
                             units=units, value_labels=value_labels, source={"kind": "python", "expression": str(name)})
    print("[dataspatium:write] %s" % file)
    print(_msg("write.sent", name, rows, cols), file=sys.stderr)
    return did


def _write_file(df, file, did, name, description="", labels=None, descriptions=None, units=None, value_labels=None, source=None):
    """Write a DataFrame as a Dataspatium SQLite file (dm_write() and the code steps). Returns (rows, columns)."""
    import pandas as pd
    if df.shape[1] == 0:
        raise DataspatiumError(_msg("write.nocols"))
    meta = df.attrs.get("dataspatium") or {}
    labels = dict(meta.get("labels") or {}, **(labels or {}))
    descriptions = dict(meta.get("descriptions") or {}, **(descriptions or {}))
    units = dict(meta.get("units") or {}, **(units or {}))
    stored_labels = dict(meta.get("value_labels") or {})
    for col, mapping in (value_labels or {}).items():
        if isinstance(mapping, dict):
            stored_labels[col] = {"values": "codes", "labels": [[k, str(v)] for k, v in mapping.items()]}
    names = [str(c) for c in df.columns]
    types = {}
    columns = []
    for c, n in zip(df.columns, names):
        s = df[c]
        if isinstance(s.dtype, pd.CategoricalDtype):
            s = s.astype(object)
        t = _type_of(s, (meta.get("types") or {}).get(n))
        types[n] = t
        columns.append([_cell(v, t) for v in s.tolist()])
    rows = list(zip(*columns)) if columns else []
    if os.path.exists(file):
        os.remove(file)
    sql_types = {"text": "TEXT", "integer": "INTEGER", "number": "REAL", "date": "TEXT", "datetime": "TEXT", "boolean": "INTEGER"}
    now = _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    con = sqlite3.connect(file)
    try:
        con.execute("create table data (%s)" % ", ".join("%s %s" % (_quote(n), sql_types[types[n]]) for n in names))
        if rows:
            con.executemany("insert into data values (%s)" % ", ".join("?" for _ in names), rows)
        con.execute("create table _columns (position integer, name text, type text, label text, format text, source_name text, description text, unit text, value_labels text)")
        con.executemany("insert into _columns values (?,?,?,?,?,?,?,?,?)", [
            (i, n, types[n], labels.get(n) or n, None, n, descriptions.get(n), units.get(n),
             json.dumps(stored_labels[n], ensure_ascii=False) if stored_labels.get(n) else None)
            for i, n in enumerate(names)])
        con.execute("create table _meta (key text primary key, value text)")
        con.executemany("insert into _meta values (?, ?)", [
            ("id", did), ("name", str(name)), ("description", str(description or "")), ("createdAt", now), ("updatedAt", now),
            ("rowCount", str(len(rows))), ("columnCount", str(len(names))),
            ("source", json.dumps(source or {"kind": "python"}, ensure_ascii=False))])
        con.execute("create table _log (ts text, action text, details text)")
        con.execute("insert into _log values (?, ?, ?)", (now, "python", json.dumps({"message": _msg("write.log")}, ensure_ascii=False)))
        con.commit()
    finally:
        con.close()
    return len(rows), len(names)


def _run_step(code, in_file, out_file, limit=None, name=""):
    """A code step in a recipe: the code defines step(df); the result replaces the dataset's table.

    Called by the app with the dataset as a SQLite file. With `limit`, only the first rows are used (preview).
    """
    import pandas as pd
    import numpy as np
    df = _read_file(in_file)
    if limit:
        df = df.head(int(limit))
    ns = {"__name__": "__dataspatium_step__", "pd": pd, "np": np, "dm_palette": dm_palette}
    exec(compile(str(code), "<steg>", "exec"), ns)
    fn = ns.get("step")
    if not callable(fn):
        raise DataspatiumError(_msg("step.nofunction"))
    out = fn(df)
    if out is None:
        out = df
    if not isinstance(out, pd.DataFrame):
        raise DataspatiumError(_msg("step.notframe"))
    if "dataspatium" not in out.attrs and "dataspatium" in df.attrs:
        out.attrs["dataspatium"] = df.attrs["dataspatium"]
    rows, cols = _write_file(out.reset_index(drop=True) if not isinstance(out.index, pd.RangeIndex) else out, out_file, "step",
                             name or (df.attrs.get("dataspatium") or {}).get("name") or "step", source={"kind": "python_step"})
    return json.dumps({"rows": rows, "columns": [str(c) for c in out.columns]})


# ---- plots -------------------------------------------------------------------------------------

def dm_period(x, frequency="auto"):
    """Periods as the recipes write them: 2024-03, 2024-Q1 and 2024, from 2024M03, 2024K1, 2024-Q1, Q1 2024, 202403, 2024 or a date. None for what is no period."""
    def one(v):
        if v is None or v != v:
            return None
        s = str(int(v)) if isinstance(v, float) and v == int(v) else str(v).strip()
        y, m, q = None, None, None
        if re.fullmatch(r"[0-9]{4}", s):
            y = s
        elif re.fullmatch(r"[0-9]{4}[-/ ]?[KkQqT][1-4]", s):
            y, q = s[:4], int(s[-1])
        elif re.fullmatch(r"[KkQq][1-4][-/ ][0-9]{4}", s):
            y, q = s[-4:], int(s[1])
        else:
            hit = re.fullmatch(r"([0-9]{4})[-/ ]?[Mm]?([0-9]{1,2})(-[0-9]{1,2}.*)?", s)
            if not hit or not 1 <= int(hit.group(2)) <= 12:
                return None
            y, m = hit.group(1), int(hit.group(2))
            q = (m + 2) // 3
        if frequency == "year":
            return y
        if frequency == "quarter":
            return f"{y}-Q{q}" if q else None
        if frequency == "month":
            return f"{y}-{m:02d}" if m else None
        return f"{y}-{m:02d}" if m else f"{y}-Q{q}" if q else y
    return one(x) if x is None or isinstance(x, (str, int, float)) else [one(v) for v in x]


def dm_palette(n=None):
    """Colour palette shared with the app (Okabe-Ito)."""
    if n is None:
        return list(PALETTE)
    return [PALETTE[i % len(PALETTE)] for i in range(int(n))]


def theme_dataspatium():
    """matplotlib style matching the app's look (applied automatically when matplotlib is first used)."""
    import matplotlib as mpl
    from cycler import cycler
    mpl.rcParams.update({
        "axes.prop_cycle": cycler(color=PALETTE),
        "figure.facecolor": "white", "axes.facecolor": "white", "savefig.facecolor": "white",
        "axes.grid": True, "grid.color": "#e1e4e9", "axes.axisbelow": True,
        "axes.spines.top": False, "axes.spines.right": False, "axes.spines.left": False, "axes.spines.bottom": False,
        "axes.edgecolor": "#e1e4e9", "axes.titleweight": "bold", "axes.titlelocation": "left",
        "axes.labelcolor": "#545c69", "xtick.color": "#545c69", "ytick.color": "#545c69",
        "legend.frameon": False, "figure.figsize": (7, 5), "figure.dpi": 96, "savefig.dpi": 150, "font.size": 11,
        # Room for long names on the axes: they were cut at the picture's edge.
        "figure.autolayout": True,
    })


def _matplotlib_setup():
    """Called by the app before code that uses matplotlib runs for the first time: Agg backend and the theme."""
    import matplotlib
    matplotlib.use("Agg")
    theme_dataspatium()
    _state["mpl_setup"] = True
    return "ok"


def _plotly_setup():
    """Called by the app before code that uses plotly runs for the first time: fig.show() hands the figure to the app
    (rendered with plotly.js and the app's theme) instead of trying to open a browser renderer."""
    import plotly.basedatatypes as _pb
    import plotly.io as pio

    def _show(self, *args, **kwargs):
        _state.setdefault("plotly", []).append(json.loads(self.to_json()))
    _pb.BaseFigure.show = _show
    pio.templates.default = "none"
    _state["plotly_setup"] = True
    return "ok"


def _format_result(value):
    """The console's representation of a command's last value: figures go to the plot area, the rest is repr()."""
    if value is None:
        return None
    try:
        import plotly.basedatatypes as _pb
        if isinstance(value, _pb.BaseFigure):
            _state.setdefault("plotly", []).append(json.loads(value.to_json()))
            return None
    except ImportError:
        pass
    try:
        import matplotlib.figure as _mf
        if isinstance(value, _mf.Figure):
            return None
    except ImportError:
        pass
    return repr(value)


def _plot_collect():
    """Called by the app after each run: every open matplotlib figure becomes SVG and PNG and every shown plotly
    figure its JSON; figures are kept for export."""
    out = []
    if "matplotlib" in sys.modules:
        import matplotlib.pyplot as plt
        for num in list(plt.get_fignums()):
            fig = plt.figure(num)
            _state["plot_seq"] += 1
            key = _state["plot_seq"]
            w, h = fig.get_size_inches()
            svg = io.StringIO()
            fig.savefig(svg, format="svg")
            png = io.BytesIO()
            fig.savefig(png, format="png", dpi=96)
            _state["figures"][key] = fig
            out.append({"key": key, "width": int(round(w * 96)), "height": int(round(h * 96)),
                        "svg": svg.getvalue(), "png": base64.b64encode(png.getvalue()).decode("ascii")})
            plt.close(fig)
    for fig_json in _state.get("plotly") or []:
        _state["plot_seq"] += 1
        key = _state["plot_seq"]
        _state["figures"][key] = {"plotly": fig_json}
        layout = fig_json.get("layout") or {}
        out.append({"key": key, "plotly": fig_json, "width": int(layout.get("width") or 672), "height": int(layout.get("height") or 480)})
    _state["plotly"] = []
    while len(_state["figures"]) > 30:
        del _state["figures"][min(_state["figures"])]
    return json.dumps(out)


def _plot_export(key, fmt, path, width=7, height=5, dpi=150):
    """Export a kept matplotlib figure to SVG, PNG or PDF at the given size in inches."""
    fig = _state["figures"].get(int(key))
    if fig is None:
        raise DataspatiumError(_msg("plot.gone"))
    if isinstance(fig, dict):
        raise DataspatiumError(_msg("plot.plotly"))
    old = fig.get_size_inches()
    fig.set_size_inches(float(width), float(height))
    try:
        fig.savefig(path, format=fmt, dpi=int(dpi))
    finally:
        fig.set_size_inches(*old)
    return json.dumps(path)


# ---- session setup -----------------------------------------------------------------------------

def _ifcopenshell_version():
    """IfcOpenShell's version: the WebAssembly wheel's module says 0.0.0, as it is built without one, so the installed wheel's
    metadata (0.9.1+a963c38, from its name) is read then; empty when neither knows."""
    import ifcopenshell
    v = str(getattr(ifcopenshell, "version", "") or "")
    if v and v != "0.0.0":
        return v
    try:
        import importlib.metadata as _md
        v = _md.version("ifcopenshell")
    except Exception:
        return ""
    return "" if v == "0.0.0" else v


def dm_setup(lang="sv", version=None):
    """Called once by the app after Python has started. lang: sv, da, nb, fi, is or en; version: the app's (src/platform/registry.js),
    which the IFC files the app writes name in their header (_app_header)."""
    if isinstance(lang, str) and lang in MESSAGES:
        _state["lang"] = lang
    if isinstance(version, str) and version.strip():
        _state["version"] = version.strip()
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    # Importing pandas takes a moment in WebAssembly; do it now, while the user is still typing.
    import pandas  # noqa: F401
    return True


def _expand_json(df, column):
    """Expand a column of JSON objects into columns (graph node and edge properties)."""
    import json as _json
    if column not in df.columns:
        return df
    parsed = []
    for s in df[column]:
        try:
            parsed.append(_json.loads(s) if isinstance(s, str) and s else {})
        except ValueError:
            parsed.append({})
    keys = []
    for p in parsed:
        for k in p:
            if k not in keys and k not in df.columns:
                keys.append(k)
    for k in keys:
        df[k] = [p.get(k) if not isinstance(p.get(k), (list, dict)) else _json.dumps(p.get(k), ensure_ascii=False) for p in parsed]
    return df.drop(columns=[column])


def dm_read_edges(x):
    """Edges of a graph dataset (kind "graph") as a DataFrame: id, kalla (source), mal (target), typ and the properties as columns."""
    import pandas as pd
    did = dm_find(x)
    file = os.path.join(DATA_DIR, did + ".sqlite")
    if not os.path.exists(file):
        raise DataspatiumError(_msg("read.notmirrored", x))
    con = sqlite3.connect(file)
    try:
        names = [r[0] for r in con.execute("select name from sqlite_master where type = 'table'")]
        if "_edges" not in names:
            raise DataspatiumError("not a graph dataset")
        df = pd.read_sql_query("select id, kalla, mal, typ, egenskaper from _edges", con)
    finally:
        con.close()
    return _expand_json(df, "egenskaper")


def _read_model_table(x, table):
    import pandas as pd
    did = dm_find(x)
    file = os.path.join(DATA_DIR, did + ".sqlite")
    if not os.path.exists(file):
        raise DataspatiumError(_msg("read.notmirrored", x))
    con = sqlite3.connect(file)
    try:
        names = [r[0] for r in con.execute("select name from sqlite_master where type = 'table'")]
        if table not in names:
            raise DataspatiumError("not an IFC model")
        _say_waiting(did)
        return pd.read_sql_query("select * from " + table, con)
    finally:
        con.close()


def dm_read_properties(x):
    """Properties of a building model (dataset kind "model") as a DataFrame: id, uppsattning, namn, varde, tal, enhet, kalla."""
    return _read_model_table(x, "_properties")


def dm_read_quantities(x):
    """Quantities of a building model in SI units as a DataFrame: id, uppsattning, namn, varde, slag, enhet."""
    return _read_model_table(x, "_quantities")


def dm_read_nodes(x):
    """Nodes of a graph dataset with their properties as columns (id, etikett, namn, ...)."""
    return _expand_json(dm_read(x), "egenskaper")


# ---- building models with IfcOpenShell (dataset kind "model", 2.4.0) ------------------------------
#
# IfcOpenShell (LGPL-3.0) comes as pinned WebAssembly wheels fetched by the app on the first `import ifcopenshell`
# or dm_ifc() (see src/engines/python/catalog.js). The original IFC file travels inside the mirrored dataset
# (table _files, kind original), so a model opens straight from the mirror.

IFC_DIR = "/data/ifc"
_ifc_info = {}  # id(model) -> {"id": dataset id, "name": dataset name, "file": original file name, "path": copy in IFC_DIR}
_IFC_ATTRIBUTES = {"namn": "Name", "name": "Name", "beskrivning": "Description", "description": "Description",
                   "objekttyp": "ObjectType", "objecttype": "ObjectType", "tagg": "Tag", "tag": "Tag"}


def _ifc_original_from(file):
    """The original IFC file kept in a Dataspatium SQLite file (table _files, kind original): (name, bytes)."""
    con = sqlite3.connect(file)
    try:
        names = [r[0] for r in con.execute("select name from sqlite_master where type = 'table'")]
        if "_files" not in names:
            raise DataspatiumError(_msg("ifc.notmodel"))
        row = con.execute("select name, bytes from _files where kind = 'original' order by name limit 1").fetchone()
    finally:
        con.close()
    if not row or not row[1]:
        raise DataspatiumError(_msg("ifc.nofile"))
    return str(row[0]), bytes(row[1])


def _ifc_given(in_file, work):
    """The model the app gives: (file name, path of its IFC file, the highest STEP id kept for it). in_file is the IFC file itself, whose name and
    highest id stand beside it in in_file + ".json" ({"name", "maxId"}), so that nothing else of the dataset takes memory (P-2040); or
    a whole Dataspatium SQLite file, whose original is written to work."""
    os.makedirs(os.path.dirname(work), exist_ok=True)
    if _is_sqlite(in_file):
        name, data = _ifc_original_from(in_file)
        with open(work, "wb") as fh:
            fh.write(data)
        return name, work, _ifc_known_id(in_file)
    try:
        with open(in_file + ".json", encoding="utf-8") as fh:
            facts = json.load(fh)
    except (OSError, ValueError):
        facts = {}
    return str(facts.get("name") or "model.ifc"), in_file, int(facts.get("maxId") or 0)


def _is_sqlite(path):
    with open(path, "rb") as fh:
        return fh.read(16) == b"SQLite format 3\x00"


def _ifc_given_model(in_file, work, hold=False):
    """(file name, model) of what the app gives (_ifc_given); hold: no new instance gets an id the dataset's model has had."""
    name, path, known = _ifc_given(in_file, work)
    model = _ifc_open(path)
    return name, _ifc_hold_ids(model, known) if hold else model


def _ifc_libraries(given, folder):
    """The libraries a change set's steps name, opened for ifc-model-ops (ChangeSet's libraries): {key: {file, uri, name,
    version, date, terms}}, from {key: {path, name, uri, version, date, terms}} where path is the library's IFC file, or its dataset as a SQLite file;
    None without any."""
    if not isinstance(given, dict) or not given:
        return None
    out = {}
    for n, (key, lib) in enumerate(sorted(given.items())):
        if not isinstance(lib, dict) or not lib.get("path"):
            continue
        entry = {"file": _ifc_given_model(lib["path"], os.path.join(folder, "library-%d.ifc" % n))[1]}
        for k in ("name", "uri", "version", "date", "terms"):
            if lib.get(k) not in (None, ""):
                entry[k] = str(lib[k])
        out[str(key)] = entry
    return out or None


_SPF_HEADER_FIXED = [False]
_SPF_LAZILY = [""]  # how the file opened last by _ifc_open_lazily was opened: "" row by row, else why it was read whole
_SPF_OPENING = {}  # how long each part of that took, for the measurements
_SPF_RECODED = [False]  # whether the file opened last had characters that were written otherwise for IfcOpenShell to read them


# A surrogate pair in \X2\ (an emoji in UTF-16), and what a search for one must step over: a doubled backslash, \S\ with its
# character, \P with its page and \X4\.
_IFC_SPF_PAIR = rb"\\X2\\(?:[0-9A-Fa-f]{4})*?[Dd][89ABab][0-9A-Fa-f]{2}[Dd][C-Fc-f][0-9A-Fa-f]{2}"
_IFC_SPF_STEP = rb"\\\\|\\S\\.|\\P[A-I]\\|\\X4\\[0-9A-Fa-f]*\\X0\\|\\X2\\((?:[0-9A-Fa-f]{4})*)\\X0\\"


def _ifc_spf_coded(text):
    """Characters as ISO 10303-21 writes them: \\X2\\ in UTF-16, or \\X4\\ with eight digits each when one is outside the first plane."""
    if any(ord(c) > 0xFFFF for c in text):
        return b"\\X4\\" + text.encode("utf-32-be").hex().upper().encode("ascii") + b"\\X0\\"
    return b"\\X2\\" + text.encode("utf-16-be").hex().upper().encode("ascii") + b"\\X0\\"


def _ifc_spf_pairs(data):
    """The bytes with every \\X2\\ that holds a surrogate pair as \\X4\\, which IfcOpenShell reads where it leaves the pair out without
    a word; the same bytes, looked through once, when there is none."""
    if b"\\X2\\" not in data or not re.search(_IFC_SPF_PAIR, data):
        return data

    def wide(m):
        try:
            text = bytes.fromhex((m.group(1) or b"").decode("ascii")).decode("utf-16-be")
        except UnicodeDecodeError:
            return m.group()  # half a pair: no character, left as it is
        return _ifc_spf_coded(text) if any(ord(c) > 0xFFFF for c in text) else m.group()

    return re.sub(_IFC_SPF_STEP, wide, data, flags=re.S)


def _ifc_spf_ascii(data):
    """A STEP file's bytes with every character written straight into it, in UTF-8 or Windows-1252, as ISO 10303-21 writes it
    (\\X2\\...\\X0\\, \\X4\\...\\X0\\): IfcOpenShell leaves such characters out without a word, so that an a with a ring was gone from every
    name once the model was changed. An emoji the file has as a surrogate pair in \\X2\\ goes in \\X4\\ (_ifc_spf_pairs). A file that
    needs neither comes back as it is."""
    if data.isascii():
        return _ifc_spf_pairs(data)

    def coded(m):
        try:
            text = m.group().decode("utf-8")
        except UnicodeDecodeError:
            text = "".join(bytes([b]).decode("cp1252", "ignore") or chr(b) for b in m.group())
        return _ifc_spf_coded(text)

    if data.startswith(b"\xef\xbb\xbf"):
        data = data[3:]
    return re.sub(rb"[\x80-\xff]+", coded, _ifc_spf_pairs(data))


# IFC 4.3 under the names it had before the one that is approved, IFC4X3_ADD2: IfcOpenShell has that one alone and refuses the others, and
# Revit's export for one writes IFC4X3. The drafts (IFC4X3_RC1 to RC4) have other classes and are not read as it.
_IFC_NAMED = re.compile(rb"(FILE_SCHEMA\s*\(\s*\(\s*')(IFC4X3(?:_TC1|_ADD1)?)('\s*\))", re.I)
# The rows that these earlier editions write in a way that IFC4X3_ADD2 has not (its schema compared with theirs): a map conversion with
# three scales, a kerb's Mountable, the order of an interference's values, a geographic system's one unit, the type of what is assigned, and
# values of enumerations that got other names.
_IFC_EARLIER = re.compile(
    rb"=\s*(?:IFCMAPCONVERSION\s*\((?:[^,()]*,){9}[^,()]*\)"
    rb"|IFC(?:KERB(?:TYPE)?|RELINTERFERESELEMENTS)\s*\([^;]*,\s*\.[TFU]\.\s*\)\s*;"
    rb"|IFCGEOGRAPHICCRS\s*\((?:[^,()']*(?:'(?:[^']|'')*')?[^,()']*,){4}[^,()]*\)"
    rb"|IFCRELASSIGNS\w+\s*\([^;]*?\)\s*,\s*\.\w+\."
    rb"|IFCDOORTYPE\s*\([^;]*\.(?:DOUBLE_PANEL_\w+|REVOLVING_HORIZONTAL)\."
    rb"|IFCANNOTATION\s*\([^;]*\.(?:ASBUILT\w+|ASSUMED\w+|WIDTHEVENT|SUPERELEVATIONEVENT|NON_PHYSICAL_SIGNAL)\."
    rb"|IFCRAILWAYPART\s*\([^;]*\.(?:SUPERSTRUCTURE|TRACKSTRUCTURE(?:PART)?|LINESIDESTRUCTURE(?:PART)?|(?:TURNOUT|PLAINTRACK|DILATATION)SUPERSTRUCTURE)\."
    rb"|IFCBUILDINGSYSTEM\s*\([^;]*\.(?:REINFORCING|PRESTRESSING|EROSIONPREVENTION)\.)", re.I)


def _ifc_spf_name(data):
    """(the file's own name of its schema, where its value begins, where it ends) when it is IFC 4.3 under an earlier name (_IFC_NAMED), else None."""
    end = data.find(b"DATA;", 0, 1 << 20)
    m = _IFC_NAMED.search(data, 0, end if end >= 0 else 1 << 16)
    return m and (m[2].decode("ascii"), m.start(2), m.end(2))


def _ifc_schema_changed(source, path):
    """[the name of the schema in source, the one in path] when a change gave the file another (_ifc_spf_named), else None."""
    def name(p):
        with open(p, "rb") as fh:
            m = re.search(rb"FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'", fh.read(1 << 16))
        return m[1].decode("ascii", "replace") if m else ""
    was, now = name(source), name(path)
    return [was, now] if was and now and was.upper() != now.upper() else None


def _ifc_open(path):
    """Open an IFC file with what _ifc_spf_fix puts right."""
    import ifcopenshell
    _ifc_spf_fix()
    return ifcopenshell.open(path)


def _ifc_open_lazily(path, known=False):
    """_ifc_open for a model that is to be changed, with each row's values read first when they are asked for: a third of the time and less than half
    of the memory (P-3199). The model goes on reading the file, which may be removed or replaced but never written over. IfcOpenShell would tell of a
    row it cannot read first when it comes to it, and takes the last of two rows with the same id where it otherwise takes the first. The app's
    worker therefore looks through every row first (engines/python/row-check: how many there are, below 0 when some characters must be written
    otherwise, 0 when one is out of the ordinary), and a file that is not plainly sound is opened whole, as ever; so is every file outside the app.
    known: it notes then what _ifc_known is to say of the model too."""
    import ifcopenshell
    _ifc_spf_fix()
    clock = [time.perf_counter()]

    def lap(name):
        clock.append(time.perf_counter())
        _SPF_OPENING[name] = round(clock[-1] - clock[-2], 2)
    _SPF_OPENING.clear()
    try:
        from js import dataspatiumRows
        rows = int(dataspatiumRows(str(path), True) if known else dataspatiumRows(str(path)))
        _SPF_LAZILY[0] = "" if rows else "a row is out of the ordinary"
        with open(path, "rb") as fh:
            if rows > 0 and _ifc_spf_name(fh.read(1 << 16)):
                rows = -rows  # the schema's name is written otherwise for IfcOpenShell to know it (_ifc_spf_named)
    except Exception as err:
        rows, _SPF_LAZILY[0] = 0, type(err).__name__
    lap("rows")
    if rows:
        try:
            _SPF_RECODED[0] = False
            model = (ifcopenshell.open.as_it_is if rows > 0 else ifcopenshell.open)(path, lazy=True)
            lap("parse")
            same = len(model.entity_names()) == abs(rows)
            lap("count")
            if same:
                return model
            _SPF_LAZILY[0] = "%d rows, %d read" % (abs(rows), len(model.entity_names()))
        except Exception as err:  # opened whole, it says what is wrong
            _SPF_LAZILY[0] = ("%s: %s" % (type(err).__name__, err))[:200]
        model = None
    return _ifc_open(path)


def _ifc_spf_header(text):
    """The text with its HEADER section's entities as ISO 10303-21 writes them: without the '#0=' that IfcOpenShell 0.9.1 in
    Pyodide puts before FILE_DESCRIPTION, FILE_NAME and FILE_SCHEMA once a shape has failed in the session (the message names the
    product with its id, and the writer keeps doing so), which no reader takes. The DATA section is left as it is."""
    end = text.find("\nDATA;")
    head = text if end < 0 else text[:end]
    if "#0=" not in head:
        return text
    import re
    return re.sub(r"(?m)^#0=", "", head) + ("" if end < 0 else text[end:])


def _ifc_spf_twice(path):
    """The first STEP id that stands on two rows of a file, or 0. IfcOpenShell refuses such a file with the same words as one it has
    no memory for. Read in blocks, with a bit for each id."""
    import re
    row, seen, kept = re.compile(rb"^[ \t]*#(\d{1,9})[ \t]*=", re.M), bytearray(), b"\n"
    with open(path, "rb") as fh:
        while True:
            block = fh.read(1 << 23)
            text = kept + block
            cut = text.rfind(b"\n") if block else len(text)
            for m in row.finditer(text, 0, max(cut, 0)):
                n = int(m[1])
                at, bit = n >> 3, 1 << (n & 7)
                if at >= len(seen):
                    seen.extend(bytes(at + 1 - len(seen) + (1 << 16)))
                if seen[at] & bit:
                    return n
                seen[at] |= bit
            if not block:
                return 0
            kept = text[max(cut, 0):]


def _ifc_spf_named(data):
    """(the file's bytes with its schema named as IfcOpenShell knows it, its own name or None, whether it keeps that) for IFC 4.3 under an earlier
    name (_IFC_NAMED); the same bytes for any other. The name the standard has for IFC 4.3 since it was approved, IFC4X3_ADD2, is what the
    changed file then says, as buildingSMART and IfcOpenShell ask for, and the report tells it (_ifc_schema_changed). A file with a row that
    only the earlier edition writes so (_IFC_EARLIER) would not be what that name says: it keeps its own."""
    named = _ifc_spf_name(data)
    if not named:
        return data, None, False
    name, at, end = named
    return data[:at] + b"IFC4X3_ADD2" + data[end:], name, bool(_IFC_EARLIER.search(data, end))


def _ifc_spf_fix():
    """Wraps ifcopenshell.file's write and to_string once per session so that every file the app or a person's code writes has a
    header that can be read again (_ifc_spf_header), and its open and from_string so that every character of a file is read
    (_ifc_spf_ascii) and IFC 4.3 under an earlier name is known (_ifc_spf_named); an ifcZIP or ifcXML is left as it is. Called where the app opens or makes a model, and at load when
    IfcOpenShell is there already."""
    if _SPF_HEADER_FIXED[0]:
        return
    import ifcopenshell
    cls = ifcopenshell.file
    to_string, write, from_string, opened = cls.to_string, cls.write, cls.from_string, ifcopenshell.open

    def fixed_to_string(self, *args, **kwargs):
        return _ifc_spf_header(to_string(self, *args, **kwargs))

    def fixed_write(self, path, *args, **kwargs):
        out = write(self, path, *args, **kwargs)
        try:
            with open(path, "rb") as fh:
                start = fh.read(1 << 16)
            cut = start.find(b"\nDATA;")
            if start.startswith(b"ISO-10303-21") and b"#0=" in (start if cut < 0 else start[:cut]):
                with open(path, "rb") as fh:
                    data = fh.read()
                with open(path, "wb") as fh:
                    fh.write(_ifc_spf_header(data.decode("utf-8", "surrogateescape")).encode("utf-8", "surrogateescape"))
        except (OSError, TypeError):
            pass  # not a path of this file system (a stream), or nothing written
        return out

    def fixed_from_string(text, *args, **kwargs):
        if isinstance(text, str) and (not text.isascii() or ("\\X2\\" in text and re.search(_IFC_SPF_PAIR.decode("ascii"), text))):
            text = _ifc_spf_ascii(text.encode("utf-8", "surrogateescape")).decode("ascii")
        own, keep = None, False
        if isinstance(text, str) and _ifc_spf_name(text[:1 << 16].encode("utf-8", "replace")):
            data, own, keep = _ifc_spf_named(text.encode("utf-8", "surrogateescape"))
            text = data.decode("utf-8", "surrogateescape")
        return own_name(from_string(text, *args, **kwargs), own, keep)

    def own_name(model, own, keep):
        if own:
            model.own_schema_name = own
        if keep:
            model.header.file_schema.schema_identifiers = (own,)
        return model

    def fixed_open(path, *args, **kwargs):
        plain, own, keep = None, None, False
        try:
            with open(path, "rb") as fh:
                data = fh.read() if b"ISO-10303-21" in fh.read(1 << 10) and not fh.seek(0) else b""
            ready = _ifc_spf_ascii(data)
            _SPF_RECODED[0] = ready is not data
            ready, own, keep = _ifc_spf_named(ready)
            if ready is not data:
                plain = str(path) + ".ascii.ifc"
                with open(plain, "wb") as fh:
                    fh.write(ready)
            data = ready = None  # the text is let go before the model takes its place (P-2040)
        except (OSError, TypeError):
            plain = None  # not a path of this file system: IfcOpenShell says what is wrong
        try:
            return own_name(opened(plain or path, *args, **kwargs), own, keep)
        except Exception as err:
            try:
                twice = _ifc_spf_twice(plain or path)
            except (OSError, TypeError, MemoryError):
                twice = 0
            if twice:
                # data/model-size.js reads these words.
                raise ValueError(f"The STEP id #{twice} stands on more than one row of the file") from err
            raise
        finally:
            if plain:
                try:
                    os.remove(plain)
                except OSError:
                    pass  # still read as a stream

    fixed_to_string.__doc__, fixed_write.__doc__ = to_string.__doc__, write.__doc__
    fixed_from_string.__doc__, fixed_open.__doc__ = from_string.__doc__, opened.__doc__
    cls.to_string, cls.write, cls.from_string = fixed_to_string, fixed_write, staticmethod(fixed_from_string)
    fixed_open.as_it_is = opened
    ifcopenshell.open = fixed_open
    _SPF_HEADER_FIXED[0] = True


if "ifcopenshell" in sys.modules:
    _ifc_spf_fix()


def _ifc_open_bytes(path, data):
    with open(path, "wb") as fh:
        fh.write(data)
    return _ifc_open(path)


# One instance in the text of an IFC file: its id, class and attributes with the last parenthesis, strings kept whole. Possessive, so
# that a file cut off in the middle of a string ends the search instead of being tried again and again.
_IFC_INSTANCE = re.compile(rb"#(\d++)\s*+=\s*+([A-Za-z0-9_]++)\s*+\(((?:[^;']++|'[^']*+')*+);")
_IFC_COMMENT = re.compile(rb"('[^']*+')|/\*.*?\*/", re.S)
_IFC_PART = re.compile(rb"[^,()']++|'[^']*+'|[,()]")


def _ifc_text_found(data):
    """(the text without comments, a match for each of its instances: id, class and attributes)."""
    if b"/*" in data:
        data = _IFC_COMMENT.sub(lambda m: m.group(1) or b" ", data)
    return data, _IFC_INSTANCE.finditer(data, max(data.find(b"DATA;"), 0))


def _ifc_text_instances(data):
    """(id, class, attributes) of each instance in an IFC file's text, in its order; the header and comments are left out."""
    return ((int(m.group(1)), m.group(2), m.group(3)) for m in _ifc_text_found(data)[1])


class _IfcIds:
    """A set of STEP ids in a byte each instead of an object each, which a large model's millions need (P-2040)."""

    SPARSE = 1 << 27

    def __init__(self):
        self.flags, self.far = bytearray(1 << 16), set()

    def add(self, i):
        try:
            self.flags[i] = 1
        except IndexError:
            if i >= self.SPARSE:
                self.far.add(i)
            else:
                self.flags.extend(bytes(max(i + 1 - len(self.flags), min(len(self.flags), self.SPARSE - len(self.flags)))))
                self.flags[i] = 1

    def update(self, ids):
        for i in ids:
            self.add(i)

    def __contains__(self, i):
        return self.flags[i] == 1 if i < len(self.flags) else i in self.far

    def __iter__(self):
        at = self.flags.find(1)
        while at >= 0:
            yield at
            at = self.flags.find(1, at + 1)
        yield from sorted(self.far)


class _IfcTextIndex:
    """{id: attributes} of an IFC file's text, of which only the places are kept: a dict of the attributes took several times the
    file's size (P-2040). `classes` gives an instance's class; after release() only the ids are left, and the text's memory is free."""

    SPARSE = 1 << 25

    def __init__(self, data):
        self.text, found = _ifc_text_found(data)
        self.at, self.far = array("i", bytes(4 << 16)), {}
        self.begin, self.end, self.kind, self.names, self.count = array("I"), array("I"), array("H"), [], 0
        known = {}
        for m in found:
            sid, cls = int(m.group(1)), m.group(2)
            if cls not in known:
                known[cls] = len(self.names)
                self.names.append(cls.upper())
            self.begin.append(m.start(3))
            self.end.append(m.end(3))
            self.kind.append(known[cls])
            if self._place(sid) == 0:
                self.count += 1
            if sid < self.SPARSE:
                if sid >= len(self.at):
                    self.at.frombytes(bytes(4 * max(sid + 1 - len(self.at), min(len(self.at), self.SPARSE - len(self.at)))))
                self.at[sid] = len(self.begin)
            else:
                self.far[sid] = len(self.begin)

    def _place(self, sid):
        return self.at[sid] if sid < len(self.at) else self.far.get(sid, 0)

    def __len__(self):
        return self.count

    def __contains__(self, sid):
        return self._place(sid) != 0

    def __getitem__(self, sid):
        n = self._place(sid)
        if not n:
            raise KeyError(sid)
        return self.text[self.begin[n - 1]:self.end[n - 1]]

    def get(self, sid, default=None):
        return self[sid] if sid in self else default

    def items(self):
        for sid, n in enumerate(self.at):
            if n:
                yield sid, self.text[self.begin[n - 1]:self.end[n - 1]]
        for sid in self.far:
            yield sid, self[sid]

    @property
    def classes(self):
        return _IfcTextClasses(self)

    def release(self):
        self.text = b""


class _IfcTextClasses:
    """{id: class in capitals} of an _IfcTextIndex."""

    def __init__(self, index):
        self.index = index

    def get(self, sid, default=None):
        n = self.index._place(sid)
        return self.index.names[self.index.kind[n - 1]] if n else default


def _ifc_text_attributes(body):
    """The attributes of an instance's text (what follows its first parenthesis), split at the commas outside lists and strings."""
    out, depth, part = [], 0, []
    for token in _IFC_PART.findall(body):
        if token == b"," and depth == 0:
            out.append(b"".join(part).strip())
            part = []
            continue
        if token == b"(":
            depth += 1
        elif token == b")":
            depth -= 1
            if depth < 0:
                break
        part.append(token)
    out.append(b"".join(part).strip())
    return out


_IFC_REFERENCE = re.compile(rb"#(\d+)")
_IFC_QUOTED = re.compile(rb"'(?:[^']|'')*'")


def _ifc_text_loss(before, after, read, limit=20, kept=None):
    """What the IFC text `before` has that `after`, written by a program that read it and changed it, lacks because it was never read:
    read(id) gives the instance as it was read, or None, so that what the change took away does not count. {"instances", "types"
    (class: count), "values" (attributes that had a value and are empty), "fields" (Class.attribute number: count), "examples"
    [{"id", "ifc_class", "attribute"}] with attribute null for a whole instance, "references" (members of lists that name a record the
    file does not have, which a reader leaves out: count), "broken" (Class.attribute number: count), "cut": the file ends before
    END-ISO-10303-21}. `kept`: `after` read already, {id: attributes}."""
    if kept is None:
        kept = _IfcTextIndex(after)
    return _ifc_text_told(_ifc_text_suspects(before, kept), lambda: before, kept, read, limit)


def _ifc_text_suspects(before, kept):
    """What _ifc_text_loss asks read about, found in the texts alone, so that they need not be in memory beside the model that answers
    (P-2040): {"found": [(id, class, attribute number or None, whether it is lost whatever the answer)], "gone": the ids that `kept`
    lacks, "lacking": the ids named that the file has no instance of, "asked": those of "gone" that something names, "cut"}."""
    seen, found, gone = _IfcIds(), [], set()
    for sid, cls, body in _ifc_text_instances(before):
        # The same id once more: a reader keeps one of them.
        twice = sid in seen
        if twice or sid not in kept:
            found.append((sid, cls.decode("ascii", "replace").upper(), None, twice))
            if not twice:
                gone.add(sid)
                seen.add(sid)
            continue
        seen.add(sid)
        now = kept[sid]
        if now.count(b"$") <= body.count(b"$"):
            continue
        for i, (a, b) in enumerate(zip(_ifc_text_attributes(body), _ifc_text_attributes(now))):
            if b == b"$" and a not in (b"$", b"*", b"''", b"()"):
                found.append((sid, cls.decode("ascii", "replace").upper(), i, False))
    # Most files refer to nothing they lack, which one pass over the text tells; a text in quotes with a # is sorted out after it.
    lacking, asked = set(), set()
    for m in _IFC_REFERENCE.finditer(before):
        i = int(m.group(1))
        if i not in seen:
            lacking.add(i)
        elif i in gone:
            asked.add(i)
    return {"found": found, "gone": gone, "lacking": lacking, "asked": asked, "cut": b"END-ISO-10303-21" not in before[-4096:]}


def _ifc_text_told(suspects, before, kept, read, limit=20):
    """The answer of _ifc_text_loss from its suspects; before() gives the text again, which only a file with broken references needs."""
    types, fields, examples, missing, emptied = {}, {}, [], 0, 0
    unread = {sid for sid in suspects["gone"] if read(sid) is None}

    def lost(sid, name, attribute=None):
        if len(examples) < limit:
            examples.append({"id": sid, "ifc_class": name, "attribute": attribute})
    for sid, name, i, sure in suspects["found"]:
        if i is None:
            if sure or sid in unread:
                missing += 1
                types[name] = types.get(name, 0) + 1
                lost(sid, name)
        elif read(sid)[i] is None:
            emptied += 1
            key = "%s.%d" % (name, i + 1)
            fields[key] = fields.get(key, 0) + 1
            lost(sid, name, i + 1)
    broken, references = {}, 0
    lacking = suspects["lacking"] | (suspects["asked"] & unread)
    if lacking:
        for sid, cls, body in _ifc_text_instances(before()):
            if sid not in kept or lacking.isdisjoint(int(m.group(1)) for m in _IFC_REFERENCE.finditer(body)):
                continue
            name = cls.decode("ascii", "replace").upper()
            for i, a in enumerate(_ifc_text_attributes(body)):
                # One that stands alone is a value that becomes empty, told above.
                n = 0 if not a.startswith(b"(") else sum(int(m.group(1)) in lacking for m in _IFC_REFERENCE.finditer(_IFC_QUOTED.sub(b"''", a)))
                if n:
                    references += n
                    key = "%s.%d" % (name, i + 1)
                    broken[key] = broken.get(key, 0) + n
                    lost(sid, name, i + 1)
    top = lambda d: dict(sorted(d.items(), key=lambda x: -x[1])[:20])
    return {"references": references, "broken": top(broken), "instances": missing, "types": top(types), "values": emptied, "fields": top(fields), "examples": examples,
            "cut": suspects["cut"]}


def _ifc_text_changed(before, kept, classes=None):
    """The ids whose schema check a change can have altered (P-1845), from the text `before` and the written one, `kept` as {id: attributes}:
    what is new or reads otherwise, and all that it names or named, whose inverse attributes count it. An instance written in another
    way than before with the same values is among them, which only makes the check a little longer. With `classes`, {id: class} of the
    written one, one that got another class under its number counts as changed whatever its attributes say, and those that name it are
    there too, since what they may name is told by the class (P-1872)."""
    same, out, turned = _IfcIds(), _IfcIds(), set()
    names = lambda body: (int(m.group(1)) for m in _IFC_REFERENCE.finditer(body))
    for sid, cls, body in _ifc_text_instances(before):
        now = kept.get(sid)
        if classes is not None and now is not None and classes.get(sid) != cls.upper():
            turned.add(sid)
        elif now == body:
            same.add(sid)
            continue
        out.update(names(body))
    for sid, body in kept.items():
        if sid not in same:
            out.add(sid)
            out.update(names(body))
        elif turned and not turned.isdisjoint(names(body)):
            out.add(sid)
    return sorted(i for i in out if i in kept)


def _ifc_read_loss(suspects, base, before, kept):
    """What IfcOpenShell did not read of a model's file, and its new version therefore lacks (_ifc_text_loss; T-06). `suspects` is
    _ifc_text_suspects of the two texts, or the error that stopped it, `base` the file opened and not changed, before() its text.
    {"error"} when it could not be told."""
    def read(sid):
        try:
            return base.by_id(sid)
        except RuntimeError:
            return None
    try:
        if isinstance(suspects, Exception):
            raise suspects
        return _ifc_text_told(suspects, before, kept, read)
    except Exception as exc:
        return {"error": str(exc) or type(exc).__name__}


def _ifc_header(model):
    """The instances of a model's header."""
    return [getattr(model.header, n) for n in ("file_description", "file_name", "file_schema")]


#: The model of the last preview, open for the next change of the same file (P-2312, P-2979): `key` tells the file, `base` is it as it was read,
#: the changes of the preview taken back, or None when they could not be, `recoded` what reading it said (_SPF_RECODED) and `facts` what is the same
#: for every change of it. None once anything else is done (_ifc_let_go).
_ifc_open_kept = {}


def _ifc_known(model, source):
    """What is known of the whole of a model that was just opened from source to be changed (the core's Known; P-3166), kept with it."""
    return Known(model) if _SPF_RECODED[0] else Known(model, path=source, told=_ifc_roots(model, source))


def _ifc_roots(model, source):
    """What Known asks, of what the app's worker saw when it looked through the file (_ifc_open_lazily, engines/python/row-check), or None."""
    try:
        from js import dataspatiumRoots
        names = None if _SPF_LAZILY[0] else dataspatiumRoots(str(source))
        if names is None:
            return None
        schema = _ifc_schema(str(model.schema_identifier))
        got = dataspatiumRoots(str(source), json.dumps([n for n in json.loads(names) if _ifc_is_rooted(schema, n)]))
        if got is None:
            return None
        guids = array("Q")
        guids.frombytes(got.guids.to_bytes())
        sets = (model.by_id(int(i)) for i in got.lacking)
        return {"count": int(got.rows), "guids": guids, "unowned": model.schema == "IFC2X3" and bool(got.unowned), "void": {r.id() for r in sets if r.RelatingPropertyDefinition is None}}
    except Exception:  # outside the app; or whatever it is, the core reads it itself
        return None


def _ifc_is_rooted(schema, cls):
    d = _ifc_declaration(schema, cls)
    while d is not None and d.name() != "IfcRoot":
        d = d.supertype()
    return d is not None


def _ifc_touched_rows(rows, touched):
    """A sum of what a change wrote anew, row by row, and of what it took away."""
    import hashlib
    total = hashlib.sha256()
    for i in sorted(touched.old | touched.made):
        total.update(b"#%d " % i + (rows.row(i) or b"-") + b"\n")
    return total.hexdigest()


def _ifc_carry_on():
    """The model kept open changed as the last preview changed it, when that change was approved: it is then the new version, and need not be read
    (P-3166). The steps are done once more on it, and every row they write must be the one that stands in the file; else the model goes."""
    kept = dict(_ifc_open_kept)
    _ifc_open_kept.clear()
    again, model = kept.get("next"), kept.get("base")
    if again is None or model is None or not kept.get("facts", {}).get("known"):
        return False
    known = kept["facts"]["known"]
    _SPF_RECODED[0] = kept["recoded"]
    try:
        touched = _IfcTouched(model, known)
        _ifc_hold_ids(model, again["known"])
        cs = _ChangeSet(model, defer=True, libraries={}, known=known, touched=touched, **again["given"])
        cs.apply(json.loads(again["steps"]))
        _ifc_keep_guard(model)
        _app_header(model, again["file"])
        touched.let_go()
        rows = _IfcRows(model, touched, getattr(cs, "_loose", None))
        if touched.whole or _ifc_touched_rows(rows, touched) != again["rows"]:
            return False
        cs.clear_loose()
        if not known.advance(touched):
            return False
    except Exception:
        return False
    # What was found of the schema's rules before the change, for _ifc_rules_later: a run that was finished, or else the one that came furthest.
    before = max([kept["facts"].get(k) or {"ids": (), "at": 0, "broken": set(), "done": False} for k in ("rules", "ruled")], key=lambda x: (x["done"], x["at"]))
    _ifc_open_kept.update(base=model, recoded=kept["recoded"], facts={"known": known, "ruled": before, "places": again.get("places")}, carried=again["token"], size=again["size"])
    return True


def _ifc_rules_later(token=None, seconds=0.2, changed=False):
    """The schema's EXPRESS rules on every instance of the model that is kept open, a slice of so many seconds at a time, for when nobody waits (P-3166):
    an approval waits only for the rules near what the change wrote (_ifc_express_judge), and this is the whole file's. token: the approved change's
    (`kept.token`), which is made on the open model first when it has not been; without it the model is tried as it is, and changed says that it was
    changed though it was read anew since. A run goes on where it was as
    long as the model is the same, for a preview is always taken back whole, and a new approved change begins another. Returns {"gone"} when the model
    is not there, or {"at", "of", "done"}; the slice that ends the run after an approved change also has what it found that was not there before
    (`new`, `n`: the quick check should have seen it) and what may have been there before, where the run on the model before the change
    had not come that far (`unsure`)."""
    if token and _ifc_open_kept.get("carried") != token and ((_ifc_open_kept.get("next") or {}).get("token") != token or not _ifc_carry_on()):
        return json.dumps({"gone": True})
    model, facts = _ifc_open_kept.get("base"), _ifc_open_kept.get("facts")
    if model is None or not facts:
        return json.dumps({"gone": True})
    rules, run = _ifc_where_rules(model.schema_identifier), facts.get("rules")
    if run is None:
        ids = array("q", sorted(model.entity_names()))
        run = facts["rules"] = {"ids": ids if rules and len(ids) <= EXPRESS_MAX_ENTITIES else array("q"), "at": 0, "broken": set(), "done": False}
    if changed and "ruled" not in facts and not run["done"]:
        facts["ruled"] = {"ids": (), "at": 0, "broken": set(), "done": False}
    ids, end = run["ids"], time.perf_counter() + float(seconds)
    while run["at"] < len(ids) and time.perf_counter() < end:
        some = [model.by_id(i) for i in ids[run["at"]:run["at"] + 50]]
        run["broken"] |= _ifc_rules_broken(model, rules, some, values_of=some, unread=set())
        run["at"] += len(some)
    out = {"at": run["at"], "of": len(ids), "done": run["done"]}
    if run["done"] or run["at"] < len(ids) or time.perf_counter() >= end:
        return json.dumps(out)
    if ids:
        run["broken"] |= _ifc_rules_broken(model, rules, [], files=True)
    run["done"] = out["done"] = True
    before = facts.pop("ruled", None)
    if before is not None:
        tried, had = set(before["ids"][:before["at"]]), set(before["ids"])
        new, unsure = [], []
        for rule, i in sorted(run["broken"] - before["broken"], key=lambda x: (x[0], x[1] or 0)):
            known = before["done"] or (i is not None and had and (i in tried or i not in had))
            inst = model.by_id(i) if i is not None else None
            (new if known else unsure).append({"rule": rule, "id": i, "ifc_class": inst.is_a() if inst is not None else None, "guid": getattr(inst, "GlobalId", None)})
        out.update(n=len(new), new=new[:20], unsure=len(unsure), rules=sorted({f["rule"] for f in unsure})[:5])
    return json.dumps(out, ensure_ascii=False)


PART_MAX = 2000  # elements: a change that reaches more of them has all the tables made anew
#: The relationships that the tables read, with the places of the one and of the many (data/ifc-step tablesOf).
_PART_RELS = {"IfcRelAggregates": (4, 5), "IfcRelNests": (4, 5), "IfcRelVoidsElement": (4, 5), "IfcRelFillsElement": (4, 5), "IfcRelContainedInSpatialStructure": (5, 4),
              "IfcRelDefinesByType": (5, 4), "IfcRelDefinesByProperties": (5, 4), "IfcRelAssociatesMaterial": (5, 4), "IfcRelAssociatesClassification": (5, 4)}
#: What an element's rows are read from, to be followed to the elements; and what they are not read from.
_PART_FOLLOWED = ("IfcProperty", "IfcPhysicalQuantity", "IfcPropertySetDefinition", "IfcMaterial", "IfcMaterialDefinition", "IfcMaterialUsageDefinition", "IfcMaterialList", "IfcMaterialLayer",
                  "IfcMaterialLayerSet", "IfcMaterialLayerSetUsage", "IfcMaterialProfile", "IfcMaterialProfileSet", "IfcMaterialConstituent", "IfcMaterialConstituentSet", "IfcClassificationReference")
_PART_STILL = ("IfcRepresentationItem", "IfcRepresentation", "IfcProductRepresentation", "IfcObjectPlacement", "IfcProfileDef", "IfcPresentationStyle", "IfcPresentationStyleAssignment",
               "IfcPresentationLayerAssignment", "IfcRepresentationMap", "IfcShapeAspect", "IfcRepresentationContext", "IfcPresentationItem", "IfcColourSpecification", "IfcSurfaceStyleShading", "IfcConnectionGeometry", "IfcOwnerHistory", "IfcApplication", "IfcProcess", "IfcControl", "IfcResource", "IfcRelationship")


def _ifc_part_guard(now, old):
    """Whether an instance is what holds the highest STEP id (ifc-model-ops's step id guard), and was so."""
    said = [x for x in (now.to_string() if now is not None else None, old[1] if old else None) if x]
    return bool(said) and all("IFCDOCUMENTREFERENCE" in x.upper() and STEP_ID_GUARD in x for x in said)


def _ifc_part_kind(e, names):
    return any(_ifc_is(e, n) for n in names)


def _ifc_is(e, name):
    try:
        return e.is_a(name)
    except RuntimeError:  # the schema has no such class
        return False


def _ifc_part_reach(model, touched, void):
    """The STEP ids of the elements whose rows in the app's tables a change may have altered, those that went among them, and why it cannot be told
    (P-3179): (ids, None) or (None, why). void are
    those that the steps left loose, which the file does not have. A change of what the tables say of the whole file (units, storeys, groups, parties) is not told."""
    if touched.was is None or touched.whole:
        return None, "rows"
    found, turn = set(), []
    there = {i: _ifc_there(model, i) if i not in void else None for i in sorted(touched.old | touched.made)}
    if model.by_type("IfcRelReferencedInSpatialStructure") and model.by_type("IfcBuildingStorey"):  # an element's storey then depends on where it stands
        return None, "IfcRelReferencedInSpatialStructure"
    homes = [e for name in ("IfcSpatialStructureElement", "IfcFacility") if name in _ifc_classes(model) for e in model.by_type(name) if not e.is_a("IfcSpace")]
    if len(homes) > 2000:
        return None, "storeys"
    fixed = {x.id() for e in homes for part in (e.ObjectPlacement, e.Representation if e.is_a("IfcSite") else None) if part for x in model.traverse(part)}
    fixed |= {x.id() for p in model.by_type("IfcContext" if "IfcContext" in _ifc_classes(model) else "IfcProject") if p.UnitsInContext for x in model.traverse(p.UnitsInContext)}
    if fixed & set(there):
        return None, "storeys or units"

    def members(e, some):
        """What one end of a relationship gives: elements, the occurrences of types."""
        for x in some:
            if _ifc_is(x, "IfcTypeObject"):
                turn.append(x)
            elif _ifc_is(x, "IfcProduct"):
                found.add(x.id())

    def refs(row):
        return [int(x) for x in re.findall(r"#(\d+)", re.sub(r"'(?:[^']|'')*'", "", row.split("=", 1)[1]))]
    for i, now in there.items():
        old = touched.was.get(i)
        cls = now.is_a() if now is not None else old[3] if old else None
        if cls is None:
            continue
        if _ifc_part_guard(now, old):
            continue  # what holds the highest STEP id is no part of the model, and no table has it
        if cls in ("IfcRelAssignsToGroup", "IfcRelAssignsToActor", "IfcRelAssignsToGroupByFactor"):
            return None, cls
        if cls in _PART_RELS:
            one, many = _PART_RELS[cls]
            had, has = set(refs(old[1])) if old else set(), {x.id() for end in (one, many) for x in _ifc_named_by(now[end])} if now is not None else set()
            whole = now is None or old is None or _ifc_packed(now[one]) != old[0][one]
            for k in sorted(had | has if whole else had ^ has):
                x = there[k] if k in there else _ifc_there(model, k)
                if x is not None:
                    members(now, [x])
                elif k in touched.was and k not in found:
                    found.add(k)  # gone: whatever it was, no row is to be left of it
        elif now is None:
            if old:
                found.add(i)
                if not any(_ifc_part_was(model, old[3], n) for n in _PART_STILL + _PART_FOLLOWED + ("IfcProduct", "IfcTypeObject")) or _ifc_part_was(model, old[3], "IfcSpatialStructureElement") and old[3] != "IfcSpace":
                    return None, cls
        else:
            turn.append(now)
    seen = set()
    while turn:
        e = turn.pop()
        if e.id() in seen:
            continue
        seen.add(e.id())
        if len(found) > PART_MAX or len(seen) > 20 * PART_MAX:
            return None, "many"
        if _ifc_is(e, "IfcTypeObject"):
            for r in _ifc_part_named_in(model, e, void):
                if r.is_a("IfcRelDefinesByType"):
                    members(r, r.RelatedObjects)
                elif r.is_a("IfcRelAggregates") or r.is_a("IfcRelNests"):
                    return None, "parts of a type"
        elif _ifc_is(e, "IfcProduct"):
            if _ifc_is(e, "IfcSpatialElement" if model.schema != "IFC2X3" else "IfcSpatialStructureElement") and not e.is_a("IfcSpace"):
                return None, e.is_a()
            found.add(e.id())
        elif _ifc_part_kind(e, _PART_FOLLOWED):
            for r in _ifc_part_named_in(model, e, void):
                if r.is_a() in _PART_RELS:
                    members(r, _ifc_named_by(r[_PART_RELS[r.is_a()][1]]))
                elif _ifc_part_kind(r, _PART_FOLLOWED) or _ifc_is(r, "IfcTypeObject"):
                    turn.append(r)
        elif not _ifc_part_kind(e, _PART_STILL) and not (e.id() in touched.made and _ifc_part_kind(e, ("IfcPerson", "IfcOrganization", "IfcPersonAndOrganization", "IfcActorRole", "IfcAddress"))):
            return None, e.is_a()
    # The storey of a part is its whole's.
    turn = [x for x in (_ifc_there(model, i) for i in sorted(found - void)) if x is not None]
    while turn:
        e = turn.pop()
        for r in _ifc_part_named_in(model, e, void):
            if r.is_a() in ("IfcRelAggregates", "IfcRelNests", "IfcRelVoidsElement", "IfcRelFillsElement", "IfcRelContainedInSpatialStructure"):
                one, many = _PART_RELS[r.is_a()]
                if r[one] == e:
                    for x in _ifc_named_by(r[many]):
                        if x.id() not in found:
                            found.add(x.id())
                            turn.append(x)
                elif _ifc_is(r[one], "IfcTypeObject"):
                    return None, "parts of a type"
        if len(found) > PART_MAX:
            return None, "many"
    return found, None


def _ifc_part_named_in(model, e, void):
    # In the order of their ids: IfcOpenShell gives a set, whose order is another each time a file is opened.
    return sorted((r for r in model.get_inverse(e) if r.id() not in void), key=lambda r: r.id())


@functools.lru_cache(maxsize=None)
def _ifc_part_classes(identifier):
    return frozenset(d.name() for d in _ifc_schema(identifier).declarations())


def _ifc_classes(model):
    """The names of a model's schema."""
    return _ifc_part_classes(str(model.schema_identifier))


def _ifc_part_was(model, cls, name):
    """Whether a class is another's subclass, of one that is no longer there."""
    d = _ifc_declaration(_ifc_schema(str(model.schema_identifier)), cls)
    while d is not None and d.name() != name:
        d = d.supertype()
    return d is not None


def _ifc_part_text(model, ids, void=()):
    """The rows that the app's tables read of some elements, as the DATA of a small file: their own, their wholes' up to the project, the types', the sets',
    the materials' and the classes', and the units. A relationship has only those of its members that are asked about."""
    rows, rels, up = {}, {}, []

    def whole(e):
        for x in model.traverse(e):
            if x.id() and x.id() not in rows and not x.is_a("IfcOwnerHistory"):
                rows[x.id()] = x.to_string(True)

    def bind(e, names):
        for r in _ifc_part_named_in(model, e, void):
            if r.is_a() not in names:
                continue
            one, many = _PART_RELS[r.is_a()]
            to = r[one]
            if not hasattr(to, "id") or to == e or not to.id():
                continue
            rels.setdefault(r.id(), (r, to, set()))[2].add(e.id())
            if _ifc_is(to, "IfcTypeObject"):
                if to.id() not in rows:
                    rows[to.id()] = to.to_string(True)
                    for s in to.HasPropertySets or ():
                        whole(s)
                    bind(to, ("IfcRelDefinesByProperties", "IfcRelAssociatesMaterial", "IfcRelAssociatesClassification"))
            elif _ifc_is(to, "IfcObjectDefinition"):
                if to.id() not in rows:
                    up.append(to)
            elif _ifc_is(to, "IfcPropertyDefinition") or not _ifc_is(to, "IfcRoot"):
                whole(to)
    for i in sorted(ids):
        e = _ifc_there(model, i) if i not in void else None
        if e is not None:
            rows[i] = e.to_string(True)
            bind(e, _PART_RELS)
    while up:
        e = up.pop()
        if e.id() not in rows:
            rows[e.id()] = e.to_string(True)
            bind(e, ("IfcRelAggregates", "IfcRelNests", "IfcRelVoidsElement", "IfcRelFillsElement", "IfcRelContainedInSpatialStructure"))
    for p in model.by_type("IfcProject"):
        rows.setdefault(p.id(), p.to_string(True))
        if p.UnitsInContext:
            whole(p.UnitsInContext)
    for i, (r, to, some) in rels.items():
        many = ",".join("#%d" % x for x in sorted(some))
        single = r.is_a() in ("IfcRelVoidsElement", "IfcRelFillsElement")
        ends = {_PART_RELS[r.is_a()][0]: "#%d" % to.id(), _PART_RELS[r.is_a()][1]: many if single else "(%s)" % many}
        rows[i] = "#%d=%s('%s',$,$,$,%s,%s)" % (i, r.is_a().upper(), str(r[0]).ljust(22, "0")[:22], ends[4], ends[5])
    return ";\n".join(rows[i] for i in sorted(rows)) + ";\n"


def _ifc_part(model, touched, rows):
    """What the app's tables need of an approved change (P-3179), before it is taken back: (what is told, the elements), or ({"whole": why}, None)."""
    void = {i for i in touched.old | touched.made if rows.loose is not None and i < len(rows.loose) and rows.loose[i]}
    found, why = _ifc_part_reach(model, touched, void)
    if found is None:
        return {"whole": why}, None
    kinds = {}
    for i in touched.old | touched.made:
        now = _ifc_there(model, i) if i not in void else None
        if _ifc_part_guard(now, touched.was.get(i)):
            continue
        for cls, n in ((touched.was[i][3] if i in touched.was else None, -1), (now.is_a() if now is not None else None, 1)):
            if cls:
                kinds[cls] = kinds.get(cls, 0) + n
    return {"ids": sorted(found), "guards": len(_ifc_guards(model)), "touched": sorted(touched.old | touched.made), "after": _ifc_part_text(model, found, void), "rows": b"\n".join(rows.after).decode("latin-1") + "\n",
            "kinds": {k: n for k, n in kinds.items() if n}, "splices": [(at, gone, new.decode("latin-1")) for at, gone, new in rows.splices]}, found


#: What an element's drawn form is read from beside its own row: a relationship's one end and its many, by their places.
_SHAPE_RELS = {"IfcRelAggregates": (4, 5), "IfcRelNests": (4, 5), "IfcRelVoidsElement": (4, 5), "IfcRelProjectsElement": (4, 5), "IfcRelDefinesByType": (5, 4), "IfcRelAssociatesMaterial": (5, 4)}
#: What says something of another instance's form or colour without that one naming it: the places of the attributes that lead there.
_SHAPE_TOLD = {"IfcStyledItem": (0,), "IfcMaterialDefinitionRepresentation": (3,), "IfcIndexedColourMap": (0,), "IfcTextureCoordinate": (0, 1, 2), "IfcShapeAspect": (4,), "IfcPresentationLayerWithStyle": (2,)}
#: What the whole model's places and measures rest on.
_SHAPE_ALL = ("IfcRepresentationContext", "IfcCoordinateOperation", "IfcCoordinateReferenceSystem", "IfcUnitAssignment", "IfcNamedUnit", "IfcDerivedUnit", "IfcDerivedUnitElement", "IfcDimensionalExponents", "IfcMeasureWithUnit")
SHAPE_MAX = 2000  # elements: a change that reaches more of them is drawn from the whole file


def _ifc_shape_reach(model, touched, void):
    """The STEP ids of the products whose drawn form or place a change may have altered, those that went among them, and why it cannot be told (P-3178):
    (ids, None) or (None, why). From each instance the change touched the way goes back through what names it, as far as the products; from an
    opening on to its element and from a whole to its parts, which its openings cut too. void are those that the file does not have."""
    if touched.was is None:
        return None, "rows"
    found, turn, seen = set(), [], set()

    def add(i):
        x = _ifc_there(model, i) if i not in void else None
        if x is not None:
            turn.append(x)

    def of_all(cls):
        return any(_ifc_part_was(model, cls, n) for n in _SHAPE_ALL)

    def leads(cls):
        return next((places for n, places in _SHAPE_TOLD.items() if _ifc_part_was(model, cls, n)), ())
    for i in sorted(touched.old | touched.made):
        old, now = touched.was.get(i), _ifc_there(model, i) if i not in void else None
        if now is None and old is None or _ifc_part_guard(now, old):
            continue
        cls = now.is_a() if now is not None else old[3]
        if old and of_all(old[3]) or now is not None and (_ifc_is(now, "IfcCoordinateOperation") or _ifc_is(now, "IfcCoordinateReferenceSystem")):
            return None, cls
        if of_all(cls):  # a new context or unit: what is there already does not name it, or has been changed itself
            continue
        if _ifc_part_was(model, cls, "IfcContext") or cls == "IfcProject":
            if now is None or old is None or [_ifc_packed(getattr(now, n)) for n in ("RepresentationContexts", "UnitsInContext")] != [old[0][k] for k in (7, 8)]:
                return None, cls
            continue
        if cls in _SHAPE_RELS:
            one, many = _SHAPE_RELS[cls]
            had = [_ifc_shape_named(old[0][k]) if old else set() for k in (one, many)]
            has = [{x.id() for x in _ifc_named_by(now[k])} if now is not None else set() for k in (one, many)]
            for k in sorted((had[0] | has[0] | had[1] | has[1]) if had[0] != has[0] else had[1] ^ has[1]):
                add(k)
                if k in touched.was and k not in void and _ifc_there(model, k) is None:
                    found.add(k)
            continue
        if old:
            if _ifc_part_was(model, old[3], "IfcProduct"):
                found.add(i)
            for n in leads(old[3]):
                for k in sorted(_ifc_shape_named(old[0][n])) if n < len(old[0]) else ():
                    add(k)
        if now is not None:
            turn.append(now)
    while turn:
        e = turn.pop()
        if e.id() in seen:
            continue
        seen.add(e.id())
        if len(found) > SHAPE_MAX or len(seen) > 50 * SHAPE_MAX:
            return None, "many"
        if _ifc_is(e, "IfcRoot"):
            if _ifc_is(e, "IfcProduct"):
                found.add(e.id())
                for r in _ifc_part_named_in(model, e, void):
                    if r.is_a() in ("IfcRelVoidsElement", "IfcRelProjectsElement") and r[5] == e:
                        turn.append(r[4])
                    elif r.is_a() in ("IfcRelAggregates", "IfcRelNests") and r[4] == e:
                        turn.extend(_ifc_named_by(r[5]))
            elif _ifc_is(e, "IfcTypeObject"):
                for r in _ifc_part_named_in(model, e, void):
                    if r.is_a("IfcRelDefinesByType"):
                        turn.extend(_ifc_named_by(r[4]))
            elif e.is_a("IfcRelAssociatesMaterial"):
                turn.extend(_ifc_named_by(e[4]))
            continue
        if _ifc_is(e, "IfcOwnerHistory"):  # names nothing of a form, and is named by all
            continue
        for n in leads(e.is_a()):
            if n < len(e):
                turn.extend(_ifc_named_by(e[n]))
        for r in _ifc_part_named_in(model, e, void):
            if not _ifc_is(r, "IfcPresentationLayerAssignment") and not (_ifc_is(r, "IfcTypeObject") or _ifc_is(r, "IfcProject")):
                turn.append(r)
    return found, None


def _ifc_shape_named(value):
    """The STEP ids that an attribute's value kept without its model (_ifc_packed) refers to."""
    if not isinstance(value, tuple):
        return set()
    if value[0] == "#":
        return {value[1]}
    return set().union(*map(_ifc_shape_named, value[1:])) if value[0] == "(" else set()


def _ifc_shape_text(model, ids, void=()):
    """The DATA rows that some products are drawn from (P-3178): their own with all they name, what colours it, the openings and the materials of theirs, of their
    types and of the wholes they are parts of, and the project with its units and contexts. A relationship has only those of its members that are there."""
    rows, rels, turn, done = {}, {}, [], set()
    tellers = [r for name in ("IfcMaterialDefinitionRepresentation", "IfcCoordinateOperation") if name in _ifc_classes(model) for r in model.by_type(name) if r.id() not in void]

    def whole(e):
        some = [e]
        while some:
            x = some.pop()
            if not x.id() or x.id() in rows or x.id() in void or x.is_a("IfcOwnerHistory"):
                continue
            rows[x.id()] = x.to_string(True)
            some.extend(_ifc_named_by(tuple(x)))
            if x.is_a("IfcMaterial") or x.is_a("IfcRepresentationContext"):  # named by all there is: what tells of them is few, and read once
                some.extend(r for r in tellers if x in _ifc_named_by(tuple(r)))
            elif x.is_a("IfcRepresentationItem") and not (x.is_a("IfcPoint") or x.is_a("IfcDirection") or x.is_a("IfcLoop") or x.is_a("IfcFaceBound") or x.is_a("IfcStyledItem")):
                some.extend(r for r in _ifc_part_named_in(model, x, void) if any(_ifc_is(r, n) for n in ("IfcStyledItem", "IfcIndexedColourMap", "IfcTextureCoordinate")))

    def bind(r, one, many):
        whole(one)
        rels.setdefault(r.id(), (r, one, set()))[2].add(many.id())
    for i in sorted(ids):
        e = _ifc_there(model, i) if i not in void else None
        if e is not None:
            turn.append(e)
    while turn:
        e = turn.pop()
        if e.id() in done:
            continue
        done.add(e.id())
        whole(e)
        for r in _ifc_part_named_in(model, e, void):
            cls = r.is_a()
            if cls in ("IfcRelVoidsElement", "IfcRelProjectsElement"):
                if r[4] == e and r[5]:
                    whole(r[5])
                    bind(r, e, r[5])
            elif cls in ("IfcRelAggregates", "IfcRelNests"):
                if r[4] != e and _ifc_is(r[4], "IfcElement"):
                    bind(r, r[4], e)
                    turn.append(r[4])
            elif cls in _SHAPE_RELS:
                to = r[_SHAPE_RELS[cls][0]]
                if to and to != e:
                    bind(r, to, e)
                    if cls == "IfcRelDefinesByType":
                        turn.append(to)
    for p in model.by_type("IfcProject"):
        rows.setdefault(p.id(), p.to_string(True))
        for x in (p.UnitsInContext, *(p.RepresentationContexts or ())):
            if x:
                whole(x)
    for i, (r, to, some) in rels.items():
        many = ",".join("#%d" % x for x in sorted(some))
        ends = {_SHAPE_RELS[r.is_a()][0]: "#%d" % to.id(), _SHAPE_RELS[r.is_a()][1]: many if r.is_a() in ("IfcRelVoidsElement", "IfcRelProjectsElement") else "(%s)" % many}
        rows[i] = "#%d=%s('%s',$,$,$,%s,%s)" % (i, r.is_a().upper(), str(r[0]).ljust(22, "0")[:22], ends[4], ends[5])
    return ";\n".join(rows[i] for i in sorted(rows)) + ";\n"


def _ifc_shape(model, touched, void):
    """What the 3D view needs to draw a change without the whole file (P-3178): {ids: the products it reached, file: those that are left as a small file}, or {whole: why}."""
    found, why = _ifc_shape_reach(model, touched, void)
    if found is None:
        return {"whole": why}
    left = [i for i in found if i not in void and _ifc_there(model, i) is not None]
    text = _ifc_shape_text(model, left, void) if left else ""
    return {"ids": sorted(found), "file": "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('%s'));\nENDSEC;\nDATA;\n%sENDSEC;\nEND-ISO-10303-21;\n" % (model.schema_identifier, text) if text else ""}


def _ifc_let_go():
    """The model kept open goes; the app says so before any other job."""
    _ifc_changeset_drop()
    if _ifc_open_kept:
        path = _ifc_open_kept.get("source")
        if path and os.path.exists(path):
            os.remove(path)
        _ifc_open_kept.clear()
        gc.collect()


IFC_AGAIN_MAX = 30000000  # bytes: a larger file takes so long to read that what the person does next would wait for it


def _ifc_open_later(path):
    """Keeps the file of a preview whose changed model could not be taken back, for _ifc_open_again; false when the model is there, or no preview
    was, or the file is large."""
    if _ifc_open_kept.get("key") is None or _ifc_open_kept.get("base") is not None or os.path.getsize(path) > IFC_AGAIN_MAX:
        return "false"
    os.replace(path, path + ".kept")
    _ifc_open_kept["source"] = path + ".kept"
    return "true"


def _ifc_open_again():
    """Reads the file that _ifc_open_later kept once more, while nobody waits, so that the next change of it has its model open (P-2940)."""
    path = _ifc_open_kept.pop("source", None)
    if path is None or not os.path.exists(path):
        return "false"
    try:
        said = _SPF_RECODED[0]
        gc.collect()
        base = _ifc_open_lazily(path, True)
        _ifc_open_kept.update(base=base, facts={"known": _ifc_known(base, path)})
        _SPF_RECODED[0] = said
    finally:
        os.remove(path)
    return "true"


def _ifc_file_key(path, known):
    """What tells a file from every other: its content's sum and length, and the highest STEP id kept for it."""
    import hashlib
    total, size = hashlib.sha256(), 0
    with open(path, "rb") as fh:
        while True:
            block = fh.read(1 << 23)
            if not block:
                return total.hexdigest(), size, known
            total.update(block)
            size += len(block)


class _IfcTouched(Touched):
    """What a change does to an open model, instance by instance (P-2312; the core's Touched, P-3166). `whole` tells why the rows cannot be written
    one by one, None when they can. known: what is known of the whole model that is kept open (Known)."""

    def __init__(self, model, known=None):
        super().__init__(model, known)
        self.whole = "characters" if _SPF_RECODED[0] else None  # written straight into the file: IfcOpenShell's own write puts them right

    def store_edit(self, element, index, value):
        super().store_edit(element, index, value)
        if not element.id() and not str(element.is_a()).upper().startswith("FILE_"):  # the header is written anew in any case
            self.whole = self.whole or "value"  # a value that stands in an instance, which does not say in which

    def let_go(self):
        """The model tells nothing more; when another transaction took the place, what it did is not known here."""
        if not super().let_go():
            self.whole = self.whole or "transaction"
        return self.done

    def back(self):
        return super().back() if self.whole in (None, "characters") else None

    def kinds(self, name):
        """How many more instances of a class, those of its subclasses too, the model has than it had."""
        def is_a(cls):
            if (cls, name) not in self.classes:
                d = _ifc_declaration(_ifc_schema(str(self.file.schema_identifier)), cls)
                while d is not None and d.name() != name:
                    d = d.supertype()
                self.classes[(cls, name)] = d is not None
            return self.classes[(cls, name)]
        there = (self.file.by_id(i) for i in self.old | self.made if _ifc_has(self.file, i))
        return sum(1 for e in there if is_a(e.is_a())) - sum(1 for _, _, _, cls in self.was.values() if is_a(cls))

    def guids(self):
        """{GlobalId: how many more instances have it than in the file} of what the change touched and made."""
        out = {}
        for i, (values, _, _, cls) in self.was.items():
            if self.rooted(cls):
                out[values[0]] = out.get(values[0], 0) - 1
        for i in self.old | self.made:
            e = self.file.by_id(i) if _ifc_has(self.file, i) else None
            if e is not None and e.is_a("IfcRoot"):
                out[e[0]] = out.get(e[0], 0) + 1
        return out


class _IfcValueThen:
    """A value that stands in a row (IfcLabel('x')), of a model that is no longer there (_IfcThen)."""

    def __init__(self, cls, value):
        self.cls, self.wrappedValue = cls, value

    def id(self):
        return 0

    def is_a(self):
        return self.cls


class _IfcInstanceThen:
    """An instance of _IfcThen: its class, its attributes by their place and the inverses that were asked for."""

    def __init__(self, then, i, cls, values):
        self.then, self.i, self.cls, self.values = then, i, cls, values

    def id(self):
        return self.i

    def is_a(self):
        return self.cls

    def __getitem__(self, n):
        return self.then.value(self.values[n] if self.values is not None else _ifc_packed(self.then.base.by_id(self.i)[n]))

    def __getattr__(self, name):
        try:
            return [self.then.by_id(i) for i in self.then.inverses[self.i][name]]
        except KeyError:
            raise AttributeError(name) from None


class _IfcThen:
    """A changed model as it was before its changes were taken back, for _Proposal (P-2979): the instances that the change touched and made with
    their values then, those of `elements` with their `inverses`, and every other as in `base`, which is set once there is one."""

    def __init__(self, model, touched, elements, inverses):
        self.base, self.rows, self.inverses = None, {}, {}
        for i in touched.old | touched.made:
            e = model.by_id(i) if _ifc_has(model, i) else None
            self.rows[i] = None if e is None else (e.is_a(), [_ifc_packed(x) for x in e])
        for i in elements:
            if _ifc_has(model, i):
                e = model.by_id(i)
                self.inverses[i] = {n: [r.id() for r in getattr(e, n, None) or ()] for n in inverses}

    def by_id(self, i):
        if i not in self.rows:
            return _IfcInstanceThen(self, i, self.base.by_id(i).is_a(), None)
        if self.rows[i] is None:
            raise RuntimeError("Instance #%d not found" % i)
        return _IfcInstanceThen(self, i, *self.rows[i])

    def value(self, v):
        if not isinstance(v, tuple):
            return v
        if v[0] == "#":
            return self.by_id(v[1])
        return _IfcValueThen(v[1], self.value(v[2][0])) if v[0] == "=" else tuple(self.value(x) for x in v[1:])


def _ifc_against(judge, base):
    """What a comparison of a changed model with the one it was made from (a generator that first takes what it needs of the changed one, and is then
    given the other) says of two models that are both open. One model that is changed and taken back is enough for it (P-2979)."""
    next(judge)
    return _ifc_told(judge, base)


def _ifc_told(judge, base):
    try:
        judge.send(base)
    except StopIteration as done:
        return done.value
    raise RuntimeError("the comparison asks for more than one model")


class _IfcRows:
    """The file of a changed model written as the file it was read from with only the rows the change touched written anew (P-2312): every
    other row keeps its place and its spelling to the byte, the new rows come last by their ids, and the header is the model's. write() tells
    whether it could; where it could not, `why` tells it and the caller writes the whole model. The rows are found by their ids in one pass
    over the file, or by its places (_IfcPlaces) when a change of it was written before; a file that is not one row for each instance that
    IfcOpenShell read (an instance it left out, one in a comment, two on a line, rows broken so that a line begins with a reference) is not
    for it."""

    BLOCK = 1 << 20

    def __init__(self, model, touched, loose=None, places=None):
        self.model, self.touched, self.loose, self.places = model, touched, loose, places
        self.why, self.scan, self.before, self.after = None, False, [], []  # the touched rows as they were and as they are
        self.splices = []  # what the file has got: (where in the file as it was, how many bytes went, what came), in the order of the file
        i = loose.find(1) if loose is not None else -1
        while i >= 0:
            touched.touch(i)
            i = loose.find(1, i + 1)

    def row(self, i):
        """An instance as the file is to have it, None when it goes."""
        if self.loose is not None and i < len(self.loose) and self.loose[i]:
            return None
        try:
            return self.model.by_id(i).to_string(True).encode("ascii") + b";"
        except RuntimeError:
            return None

    def write(self, source, path=None):
        """The changed file at path; without it only `splices` tells what the file has got."""
        self.why = self.touched.whole
        if self.why is None and self.places is not None and not self._told(source, self._near):
            self.places, self.why = None, None
        for self.scan in (False, True) if self.why is None and self.places is None else ():
            self._told(source, self._all)
            if self.why != "order":
                break
        if self.why is None and path is not None:
            _ifc_splice(source, self.splices, path)
        return self.why is None

    def _told(self, source, find):
        self.before, self.after, self.splices = [], [], []
        try:
            with open(source, "rb") as whole:
                self.why = find(whole)
        except (UnicodeError, ValueError) as exc:
            self.why = "%s: %s" % (type(exc).__name__, exc)
        return self.why is None

    def _head(self, start, end):
        import ifcopenshell
        head = ifcopenshell.file(schema_version=self.model.schema_version)
        head.assign_header_from(self.model)
        head.header.file_schema.schema_identifiers = self.model.header.file_schema.schema_identifiers  # the file's own name of it (_ifc_spf_named)
        head = head.to_string()
        self.splices.append((0, start, head[:head.index("\nDATA;") + 6].encode("ascii").replace(b"\n", end)))

    def _all(self, whole):
        data = whole.read(self.BLOCK)
        start = data.find(b"\nDATA;")
        if start < 0 or not data.startswith(b"ISO-10303-21") or data.count(b"\nDATA;") != 1:
            return "header"
        start += 6
        end = b"\r\n" if data[start:start + 2] == b"\r\n" else b"\n"
        self._head(start, end)
        data, at = data[start:], start
        ids = sorted(self.touched.old | self.touched.made)
        want, rows, blocks = set(self.touched.old), 0, []
        while True:
            more = whole.read(self.BLOCK)
            if more:
                cut = data.rfind(b"\n#") + 1
                if not cut:
                    data += more
                    continue
                block, data = data[:cut], data[cut:] + more
            else:
                block = data
            rows += block.count(b"\n#") + (block[:1] == b"#")
            begins, at = at, at + len(block)
            span = self._span(block)
            if span is not None:
                blocks.append((begins, at, span[1], span[2]))
            if ids and not self._block(block, ids, want, begins):
                return "order"
            if not more:
                break
        last = block.rfind(b"ENDSEC;")
        if last < 0 or b"END-ISO-10303-21;" not in block[last:]:
            return "end"
        if rows != self.touched.count:
            return "rows"
        if want:
            return "order"
        self._new(ids, begins + last, end, block[:last].endswith(b"\n"))
        if all(a[3] < b[2] for a, b in zip(blocks, blocks[1:])):
            self.places = _IfcPlaces(start, end, begins + last, block[:last].endswith(b"\n"), rows, blocks)
        return None

    def _near(self, whole):
        """The rows by the file's places: only the blocks that have a touched one are read."""
        places, want = self.places, set(self.touched.old)
        if places.rows != self.touched.count:
            return "rows"
        self._head(places.start, places.end)
        ids, lows = sorted(want), [b[2] for b in places.blocks]
        for k in sorted({bisect.bisect_right(lows, i) - 1 for i in ids}):
            if k < 0:
                return "order"
            begins, ends = places.blocks[k][:2]
            whole.seek(begins)
            if not self._block(whole.read(ends - begins), ids, want, begins):
                return "order"
        if want:
            return "order"
        self._new(sorted(self.touched.made - self.touched.old), places.last, places.end, places.line)
        return None

    def _new(self, ids, last, end, line):
        """The rows that the file did not have, before the end of its section."""
        new = [row for row in map(self.row, ids) if row is not None]
        self.after.extend(new)
        if new:
            self.splices.append((last, 0, (b"" if line else end) + b"".join(row + end for row in new)))

    def _block(self, block, ids, want, begins):
        """What the touched rows in a block of whole rows, which begins there in the file, are now; the ids that were found leave `ids` and `want`.
        False when a row is not where it should be."""
        found = set()
        for i, k in self._places(block, ids):
            m = _IFC_INSTANCE.match(block, k)
            if not m or i in found:
                return False
            found.add(i)
            self.before.append(m.group())
            stop, row = m.end(), self.row(i)
            if row is None:
                stop += 2 if block[stop:stop + 2] == b"\r\n" else 1 if block[stop:stop + 1] == b"\n" else 0
            else:
                self.after.append(row)
            self.splices.append((begins + k, stop - k, row or b""))
        if found:
            want -= found
            ids[:] = [i for i in ids if i not in found]
        return True

    @staticmethod
    def _span(block):
        """(where a block's first row begins, its id, its last row's id), None without one."""
        first = 0 if block[:1] == b"#" else block.find(b"\n#") + 1
        if block[first:first + 1] != b"#":
            return None
        low, high = (int(re.compile(rb"#(\d+)").match(block, k).group(1)) for k in (first, max(first, block.rfind(b"\n#") + 1)))
        return first, low, high

    def _places(self, block, ids):
        """(id, where its row begins) of the touched rows in a block, in the order of the file: looked for between the block's first id and its
        last, or among all its rows when the file is not in the order of its ids."""
        if self.scan:
            asked = set(ids)
            return [(int(m.group(1)), m.start(1) - 1) for m in re.finditer(rb"^#(\d+)", block, re.M) if int(m.group(1)) in asked]
        span = self._span(block)
        if span is None:
            return []
        first, low, high = span
        out, at = [], 0
        for i in ids[bisect.bisect_left(ids, low):bisect.bisect_right(ids, high)]:
            key = b"\n#%d" % i
            k = first if i == low else block.find(key, at) + 1
            while k > first and block[k + len(key) - 1:k + len(key)] not in (b"=", b" "):
                k = block.find(key, k) + 1
            if k or i == low:
                out.append((i, k))
                at = max(0, k - 1)
        return out

    def checked(self):
        """The ids whose schema check the change can have altered: what is new or was written anew, and all that it names or named
        (_ifc_text_changed, of the touched rows alone)."""
        out = set()
        for row in self.before + self.after:
            out.update(int(m.group(1)) for m in _IFC_REFERENCE.finditer(row))
        there = lambda i: self.row(i) is not None  # noqa: E731
        return sorted(i for i in out if there(i))

    def written(self):
        """The ids of what is new or was written anew."""
        return [int(row[1:row.index(b"=")]) for row in self.after]

    def size(self):
        """How many instances the file has now."""
        return self.touched.count - len(self.before) + len(self.after)


def _ifc_has(model, i):
    """Whether a model has an instance with that STEP id."""
    try:
        model.by_id(i)
        return True
    except RuntimeError:
        return False


class _IfcPlaces:
    """Where the rows of a file stand (_IfcRows), kept with its open model (_ifc_open_kept): the end of its header, its line ends, where its
    data ends and whether that is a line of its own, how many rows it has, and its blocks in the order of their ids, (begins, ends, its lowest id, its highest)."""

    def __init__(self, start, end, last, line, rows, blocks):
        self.start, self.end, self.last, self.line, self.rows, self.blocks = start, end, last, line, rows, blocks

    def after(self, rows, count):
        """The places of the file that a change gave: a block has moved by what came and went before it, and the new rows are in the last one."""
        at, moved, i, blocks = [], 0, 0, []
        splices = rows.splices
        for begins, ends, low, high in self.blocks:
            while i < len(splices) and splices[i][0] < begins:
                moved += len(splices[i][2]) - splices[i][1]
                i += 1
            at.append((begins + moved, low, high))
        size = sum(len(x[2]) - x[1] for x in splices)
        last = self.last + size
        for k, (begins, low, high) in enumerate(at):
            blocks.append((begins, at[k + 1][0] if k + 1 < len(at) else last, low, high if k + 1 < len(at) else max([high, *rows.touched.made])))
        return _IfcPlaces(self.start + len(splices[0][2]) - splices[0][1], self.end, last, self.line or splices[-1][0] == self.last, count, blocks)


def _ifc_splice(source, splices, path):
    """A file with splices (_IfcRows.splices) made in it, written to path."""
    import shutil
    with open(source, "rb") as whole, open(path, "wb") as out:
        out.truncate(os.path.getsize(source) + sum(len(new) - gone for _, gone, new in splices))  # at once: a file that grows is copied over and over
        at = 0
        for begins, gone, new in splices:
            while at < begins:
                at += out.write(whole.read(min(begins - at, 1 << 23)))
            out.write(new)
            at = begins + gone
            whole.seek(at)
        shutil.copyfileobj(whole, out, 1 << 23)


def _ifc_pieces(splices, path):
    """The splices for the page, which puts the file together itself (engines/python readSpliced), at path: a line of JSON, [[where, how many bytes went,
    how many came], ...], and then all that came."""
    with open(path, "wb") as fh:
        fh.write(json.dumps([(at, gone, len(new)) for at, gone, new in splices]).encode("ascii") + b"\n")
        fh.writelines(new for _, _, new in splices)


def _ifc_write_touched(model, touched, source, path, loose=None):
    """The changed model written to path, by rows where it can be (_IfcRows), else whole; returns the _IfcRows, without what is loose only
    in the first case."""
    touched.let_go()
    rows = _IfcRows(model, touched, loose)
    if not rows.write(source, path):
        model.write(path)
    return rows


def _ifc_known_id(file):
    """The highest STEP id kept for the dataset in its SQLite file (`_meta.model` maxId), 0 when none is."""
    try:
        con = sqlite3.connect(file)
        try:
            row = con.execute("select value from _meta where key = 'model'").fetchone()
        finally:
            con.close()
        return int(json.loads(row[0]).get("maxId") or 0) if row else 0
    except Exception:
        return 0


def dm_ifc(x):
    """Open a building model (dataset kind "model", an IFC file) with IfcOpenShell.

    Returns an ifcopenshell.file; keep it in a variable and use the IfcOpenShell API (by_type, by_guid, the api module)
    or the helpers dm_ifc_elements(), dm_ifc_psets(), dm_ifc_tree(), dm_ifc_validate(), dm_ifc_select(), dm_ifc_set(),
    dm_ifc_geometry() and dm_ifc_write(). The dataset itself is never changed by this; dm_ifc_write() hands a copy to the app.
    """
    did = dm_find(x)
    file = os.path.join(DATA_DIR, did + ".sqlite")
    if not os.path.exists(file):
        raise DataspatiumError(_msg("read.notmirrored", x))
    info = next((r for r in dm_index() if r["id"] == did), {})
    name, data = _ifc_original_from(file)
    _say_waiting(did)
    os.makedirs(IFC_DIR, exist_ok=True)
    stamp = "".join(ch for ch in str(info.get("updatedAt", "")) if ch.isalnum()) or "0"
    path = os.path.join(IFC_DIR, "%s-%s.ifc" % (did, stamp))
    same = os.path.exists(path) and os.path.getsize(path) == len(data)
    if same:
        # An edit not yet saved has the same stamp, and can have the same length.
        with open(path, "rb") as f:
            same = f.read() == data
    if not same:
        for old in os.listdir(IFC_DIR):
            if old.startswith(did + "-"):
                os.remove(os.path.join(IFC_DIR, old))
        model = _ifc_open_bytes(path, data)
    else:
        model = _ifc_open(path)
    _ifc_info[id(model)] = {"id": did, "name": info.get("name") or str(x), "file": name, "path": path}
    return model


def _ifc_of(model):
    import ifcopenshell
    if not isinstance(model, ifcopenshell.file):
        raise DataspatiumError(_msg("ifc.needs"))
    return model


def dm_ifc_write(model, name=None, description=""):
    """Hand a model to the app as a new model dataset (the original file is kept, the tables are built from it).

    The dataset the model came from is not changed; use the recipe step "Python på modellen" in Bearbeta for a new version.
    """
    _ifc_of(model)
    info = _ifc_info.get(id(model), {})
    if name is None:
        name = "%s (%s)" % (info.get("name") or _msg("ifc.default"), _msg("ifc.changed"))
    os.makedirs(OUT_DIR, exist_ok=True)
    did = "ds_ifc%s%d" % (_dt.datetime.now(_dt.timezone.utc).strftime("%Y%m%d%H%M%S"), random.randint(1000, 9999))
    path = os.path.join(OUT_DIR, did + ".ifc")
    _app_header(model, info.get("file") or (str(name) + ".ifc"))
    model.write(path)
    with open(path + ".json", "w", encoding="utf-8") as fh:
        json.dump({"name": str(name), "description": str(description or ""), "file": info.get("file") or (str(name) + ".ifc"),
                   "from": info.get("id") or ""}, fh, ensure_ascii=False)
    print("[dataspatium:write] %s" % path)
    print(_msg("ifc.written", name), file=sys.stderr)
    return did


# ---- change sets from Python (ifc-model-ops's operations, previewed and approved in the app) --------------------------------

CHANGESET_MAX_STEPS = 200  # the most steps the app previews and approves at once (ai/write-tools MAX_OPS)
CHANGESET_TOOLS = tuple(m[3:] for m in dir(_CoreChangeSet) if m.startswith("op_"))


def _plain(o):
    """For JSON: numpy's arrays and numbers and pandas's values as Python's, anything else as its text."""
    if hasattr(o, "tolist"):
        return o.tolist()
    return o.item() if hasattr(o, "item") else str(o)


class _DmChangeSet:
    """Steps for one model dataset, built in Python and handed to the app by preview(); see dm_changeset."""

    def __init__(self, did, name):
        self.dataset = did
        self.name = name
        self.steps = []
        self._refs = 0

    def __getattr__(self, tool):
        if tool.startswith("_") or tool not in CHANGESET_TOOLS:
            raise AttributeError(_msg("cs.tool", tool, ", ".join(sorted(CHANGESET_TOOLS))))

        def step(*args, **kwargs):
            if args:
                raise TypeError(_msg("cs.args"))
            return self._add(tool, kwargs)
        step.__name__ = tool
        step.__doc__ = "The operation %s of the catalogue (ifc-model-ops): its AI tool's arguments, by name." % tool
        return step

    def __dir__(self):
        return sorted(set(object.__dir__(self)) | set(CHANGESET_TOOLS))

    def __len__(self):
        return len(self.steps)

    def __repr__(self):
        return "<dm_changeset %r: %d steps>" % (self.name, len(self.steps))

    def _add(self, tool, kwargs):
        """A step as the AI's tools take it; the ref of what it creates, as the app numbers them (new-1, new-2 …), counted from
        this change set's first step."""
        self.steps.append({"tool": tool, "args": kwargs})
        if self._refs is None:
            return _msg("cs.after") if tool in _CoreChangeSet.CREATES else None
        if tool == "append_flat":
            # How many rooms the flat has the app reads from the file: what is made after it has a number that is not known here.
            first, self._refs = self._refs + 1, None
            return "new-%d" % first
        if tool == "create_spaces":
            rooms = kwargs.get("rooms") or []
            refs = ["new-%d" % (self._refs + i + 1) for i in range(len(rooms))]
            self._refs += len(refs)
            return refs
        if tool in _CoreChangeSet.CREATES:
            self._refs += 1
            return "new-%d" % self._refs
        return None

    def preview(self):
        """Hand the steps to the app, which checks them as it checks the AI's and lists them in the model's change set in Bearbeta,
        where the person previews and approves them. The dataset is not changed before that. Returns the number of steps."""
        if not self.steps:
            raise DataspatiumError(_msg("cs.empty"))
        if len(self.steps) > CHANGESET_MAX_STEPS:
            raise DataspatiumError(_msg("cs.many", len(self.steps), CHANGESET_MAX_STEPS))
        os.makedirs(OUT_DIR, exist_ok=True)
        stamp = _dt.datetime.now(_dt.timezone.utc).strftime("%Y%m%d%H%M%S")
        path = os.path.join(OUT_DIR, "cs%s%04d.changeset.json" % (stamp, random.randint(0, 9999)))
        with open(path, "w", encoding="utf-8") as fh:
            json.dump({"dataset": self.dataset, "name": self.name, "steps": self.steps}, fh, ensure_ascii=False, default=_plain)
        print(_msg("cs.preview", len(self.steps), self.name), file=sys.stderr)
        return len(self.steps)


def dm_changeset(x):
    """A change set for a building model (a model dataset), built in Python with the operations of ifc-model-ops's catalogue.

    Each operation is a method that takes its AI tool's arguments by name, such as cs.create_wall(storey="Plan 1", start=[0, 0],
    end=[5, 0], thickness=0.2, height=2.7); an operation that creates something returns its ref (new-1, new-2 …), which later
    steps name it by. cs.preview() hands the steps to the app: Bearbeta checks them as it checks the AI's, lists them in the
    model's change set and previews them, and the person approves them there. Nothing changes the dataset before that.
    """
    did = dm_find(x)
    info = next((r for r in dm_index() if r["id"] == did), {})
    return _DmChangeSet(did, info.get("name") or str(x))


async def _command(name, arguments):
    """Asks the app (data/code-commands) and waits for its answer; the code stands still at the await, the worker does not."""
    try:
        from js import dataspatiumCommand as ask
    except ImportError:
        raise DataspatiumError(_msg("run.none")) from None
    answer = json.loads(await ask(name, json.dumps(arguments, ensure_ascii=False, default=_plain, allow_nan=False)))
    if not answer.get("ok"):
        raise DataspatiumError(answer.get("error") or name)
    return answer.get("result")


class _Awaited:
    """A command that has not been run yet: `await` runs it. Anything else done with it says that the await is missing."""

    def __init__(self, call, start):
        object.__setattr__(self, "_dm", {"call": call, "start": start, "awaited": False})

    def __await__(self):
        own = object.__getattribute__(self, "_dm")
        own["awaited"] = True
        return own["start"]().__await__()

    def _missing(self, *_args, **_kwargs):
        own = object.__getattribute__(self, "_dm")
        own["awaited"] = True
        raise DataspatiumError(_msg("run.await", own["call"]))

    __getitem__ = __iter__ = __len__ = __bool__ = __contains__ = __call__ = __str__ = __format__ = __setattr__ = __setitem__ = _missing

    def __getattr__(self, name):
        if name.startswith("__") or name.startswith("_asyncio") or name.startswith("_repr") or name.startswith("_ipython"):
            raise AttributeError(name)
        return self._missing()

    def __repr__(self):
        own = object.__getattribute__(self, "_dm")
        own["awaited"] = True
        return _msg("run.await", own["call"])

    def __del__(self):
        try:
            own = object.__getattribute__(self, "_dm")
            if not own["awaited"]:
                print(_msg("run.await", own["call"]), file=sys.stderr)
        except Exception:
            pass


def dm_run(command, /, *args, **arguments):
    """Runs one of the app's commands, the same as the command line, the AI assistant and the flows use, and gives its answer:

        rows = await dm_run("read_rows", dataset="Kommuner", limit=10)
        await dm_run("table.rename_column", dataset="Kommuner", column="a", name="b")

    It is run by `await`. A command that changes something is shown in the app, where the person approves it; without that it is not
    done and DataspatiumError is raised, as for any other command that fails. An argument that is a word of Python's gets an underscore
    after it (from_). await dm_commands() lists the commands, and await dm_help("read_rows") tells of one.
    """
    if args or not isinstance(command, str) or not command:
        raise TypeError(_msg("run.args"))
    given = {k[:-1] if k.endswith("_") and keyword.iskeyword(k[:-1]) else k: v for k, v in arguments.items()}
    return _Awaited('dm_run("%s", ...)' % command, lambda: _command(command, given))


def dm_commands():
    """The app's commands as a DataFrame: name, writes (whether it changes something) and what it does. Run by `await`."""
    async def start():
        import pandas as pd
        return pd.DataFrame(await _command("?commands", {}), columns=["name", "writes", "what"])
    return _Awaited("dm_commands()", start)


def dm_help(command=None):
    """Prints what a command does, its arguments and an example; also an operation by its address, such as "model.create_wall". Run by `await`."""
    async def start():
        print(await _command("?help", {"name": command}))
    return _Awaited("dm_help(%s)" % ("" if command is None else '"%s"' % command), start)


def _ifc_material_name(mat):
    if mat is None:
        return None
    for attr in ("Name", "LayerSetName", "ForProfileSet", "ForLayerSet"):
        v = getattr(mat, attr, None)
        if isinstance(v, str) and v:
            return v
        if v is not None and not isinstance(v, str):
            return _ifc_material_name(v)
    return mat.is_a()


def _ifc_items(model, ifc_class, elements):
    if elements is not None:
        return list(elements)
    gone = _ifc_placeholders(model)
    return [e for e in model.by_type(str(ifc_class or "IfcElement")) if e.id() not in gone and (ifc_class or not e.is_a("IfcFeatureElementSubtraction"))]


def _ifc_storey(e):
    """The storey an element stands on, through its room, its whole and the opening it fills, as the dataset's column vaning and the
    core's find_elements say it (P-2806); without a storey what it lies in, such as a part of a road."""
    import ifcopenshell.util.element as el
    try:
        return el.get_container(e, ifc_class="IfcBuildingStorey") or el.get_container(e)
    except Exception:
        return None


def dm_ifc_elements(model, ifc_class=None, elements=None):
    """Elements straight from the model as a DataFrame with the dataset's column names: guid, typ, namn, beskrivning,
    objekttyp, tagg, vaning (the storey), typnamn, material and id (the file's #id). A class is taken with its subclasses; without one
    the building elements are given, without the openings, as find_elements does."""
    import pandas as pd
    import ifcopenshell.util.element as el
    m = _ifc_of(model)
    rows = []
    for e in _ifc_items(m, ifc_class, elements):
        container = _ifc_storey(e)
        try:
            typ = el.get_type(e)
        except Exception:
            typ = None
        try:
            material = _ifc_material_name(el.get_material(e, should_skip_usage=True))
        except Exception:
            material = None
        rows.append([e.GlobalId if hasattr(e, "GlobalId") else None, e.is_a(), _ifc_text(getattr(e, "Name", None)),
                     _ifc_text(getattr(e, "Description", None)), _ifc_text(getattr(e, "ObjectType", None)), _ifc_text(getattr(e, "Tag", None)),
                     _ifc_text(getattr(container, "Name", None)) if container is not None else None,
                     _ifc_text(getattr(typ, "Name", None)) if typ is not None else None, material, e.id()])
    return pd.DataFrame(rows, columns=["guid", "typ", "namn", "beskrivning", "objekttyp", "tagg", "vaning", "typnamn", "material", "id"])


def dm_ifc_psets(model, ifc_class=None, psets=None, qtos=False, elements=None):
    """Property sets as one wide table: guid, typ, namn and one column per "Set.Property" (qtos=True: the quantity sets too).

    psets: optional list of set names to keep. Nested values become JSON text.
    """
    import pandas as pd
    import ifcopenshell.util.element as el
    m = _ifc_of(model)
    wanted = set(psets) if psets else None
    rows = []
    keys = []
    seen = set()
    for e in _ifc_items(m, ifc_class, elements):
        rec = {"guid": getattr(e, "GlobalId", None), "typ": e.is_a(), "namn": _ifc_text(getattr(e, "Name", None))}
        try:
            data = el.get_psets(e, psets_only=not qtos)
        except Exception:
            data = {}
        for set_name, props in data.items():
            if wanted is not None and set_name not in wanted:
                continue
            for k, v in props.items():
                if k == "id":
                    continue
                key = "%s.%s" % (set_name, k)
                if isinstance(v, (list, tuple, dict)):
                    v = json.dumps(v, ensure_ascii=False, default=str)
                rec[key] = v
                if key not in seen:
                    seen.add(key)
                    keys.append(key)
        rows.append(rec)
    return pd.DataFrame(rows, columns=["guid", "typ", "namn"] + keys)


def dm_ifc_tree(model):
    """The spatial structure as a table: niva (depth), guid, typ, namn, foralder (the parent's guid), element (elements contained)."""
    import pandas as pd
    import ifcopenshell.util.element as el
    m = _ifc_of(model)
    rows = []

    def walk(obj, depth, parent):
        try:
            contained = el.get_contained(obj)
        except Exception:
            contained = set()
        rows.append([depth, getattr(obj, "GlobalId", None), obj.is_a(), _ifc_text(getattr(obj, "Name", None)), parent, len(contained)])
        try:
            parts = el.get_parts(obj)
        except Exception:
            parts = []
        for part in sorted(parts, key=lambda p: (str(getattr(p, "Name", "") or ""), p.id())):
            if part.is_a("IfcSpatialElement") or part.is_a("IfcSpatialStructureElement") or part.is_a("IfcProject"):
                walk(part, depth + 1, getattr(obj, "GlobalId", None))

    for project in m.by_type("IfcProject"):
        walk(project, 0, None)
    return pd.DataFrame(rows, columns=["niva", "guid", "typ", "namn", "foralder", "element"])


def _ifc_tell(total=None):
    """tell(done) that says to the app how far a long job has come, at most twice a second; tell(done, all) where the job counts them itself.
    None outside the app."""
    try:
        from js import dataspatiumTell
    except ImportError:
        return None
    last = [time.monotonic()]

    def tell(done, all_of_them=None):
        now, most = time.monotonic(), all_of_them or total
        if most and (now - last[0] > 0.5 or done >= most):
            last[0] = now
            dataspatiumTell(min(done, most), most)
    return tell


def _ifc_told_logger(tell, total):
    """ifcopenshell.validate's logger, which is told of each instance the check begins with: every thousandth, and the last, is told on."""
    import ifcopenshell.validate
    if tell is None:
        return ifcopenshell.validate.json_logger()

    class Told(ifcopenshell.validate.json_logger):
        count = 0

        def set_state(self, key, value):
            super().set_state(key, value)
            if key == "instance":
                self.count += 1
                if self.count % 1000 == 0 or self.count == total:
                    tell(self.count)
    return Told()


def dm_ifc_validate(model, express=False):
    """Check the model against its schema; a table of findings: niva (level), typ, id, guid, attribut, meddelande.

    express=True also runs the schema's rules (slower; the app fetches pytest the first time). A volume that the file states for a
    shape swept along an alignment and that the shape does not have is no error against the schema: those are in df.attrs["volumes"], a
    list of {typ, id, guid, mangd, anges, formen, enhet, omojlig, raknas}, enhet being the file's volume unit or None (P-1876, P-1901).
    omojlig: it is larger than a box round the shape, which no way of measuring gives; the others may be right, measured in another way
    (P-1894). raknas: compute_quantities measures it anew, which it does not with a set that has a method of measurement of its own.
    """
    import pandas as pd
    import ifcopenshell.validate
    m = _ifc_of(model)
    total = len(m.entity_names())
    logger = _ifc_told_logger(_ifc_tell(total), total)
    ifcopenshell.validate.validate(m, logger, express_rules=bool(express))
    rows = []
    for s in logger.statements:
        inst = s.get("instance") if isinstance(s, dict) else None
        rows.append([str(s.get("level", "")) if isinstance(s, dict) else "", inst.is_a() if inst is not None else None,
                     inst.id() if inst is not None else None, getattr(inst, "GlobalId", None) if inst is not None else None,
                     _ifc_text(s.get("attribute")) if isinstance(s, dict) else None, str(s.get("message", s)) if isinstance(s, dict) else str(s)])
    df = pd.DataFrame(rows, columns=["niva", "typ", "id", "guid", "attribut", "meddelande"])
    along = _volumes_told(m)
    unit = _volume_unit(m) if along else None
    df.attrs["volumes"] = [{"typ": v["ifc_class"], "id": v["id"], "guid": v["guid"], "mangd": "%s.%s" % (v["qto"], v["quantity"]),
                            "anges": v["was"], "formen": v["now"], "enhet": unit, "omojlig": v["over"],
                             "raknas": str(v["method"] or "").strip().lower() in ("", "basequantities")} for v in along]
    return df


def _volumes_told(model):
    """The core's volumes_along with `over`: whether the volume stated is larger than a box round the shape. Which program measured it
    cannot be told here: the kernel that measured wrongly was IfcOpenShell 0.9.0's, and the browser's 0.9.1 measures these shapes rightly."""
    import ifcopenshell.geom
    along, boxes, out, drawn = _solids_along(model), {}, [], None
    for v in volumes_along(model):
        if v["id"] not in boxes:
            settings = ifcopenshell.geom.settings()
            settings.set("disable-opening-subtractions", True)
            drawn = drawn or _csg_copy(model)  # a cylinder or a cone cut away is left out of the model's own shape (P-1994)
            try:
                held = ifcopenshell.geom.create_shape(settings, drawn.by_id(v["id"]))  # held while its geometry is read
                verts, faces = _kernel_mesh(held.geometry, along)
                sides = verts.max(axis=0) - verts.min(axis=0)
                boxes[v["id"]] = float(sides[0] * sides[1] * sides[2]) / _mesh_volume(verts, faces)
            except Exception:
                boxes[v["id"]] = None  # without a form nothing is said of it
        box = boxes[v["id"]]  # as many times the shape's volume, whatever the units; with a margin for a net volume's openings
        out.append(dict(v, over=box is not None and v["was"] > 1.01 * box * v["now"]))
    return out


def _volume_unit(model):
    """The symbol of the unit a model states its volumes in, None when it states none."""
    import ifcopenshell.util.unit as units
    unit = units.get_project_unit(model, "VOLUMEUNIT")
    symbol = units.get_unit_symbol(unit) if unit is not None else None
    return symbol.replace("3", "\u00b3") if symbol else None


def dm_ifc_select(model, query):
    """Elements matched by IfcOpenShell's selector syntax, as dm_ifc_elements() lists them.

    Examples: "IfcWall", "IfcWall, Pset_WallCommon.FireRating=EI60", "IfcElement, material=Betong", "IfcSlab, Name=/Bjälklag.*/".
    """
    import ifcopenshell.util.selector as sel
    import lark
    m = _ifc_of(model)
    try:
        found = sel.filter_elements(m, str(query))
    except lark.exceptions.UnexpectedInput as err:
        # The parser's own text ends with the names of its tokens ("* DOT"), which say nothing to the person who wrote the selection.
        at = getattr(err, "column", None)
        text = str(query)
        rest = text[at - 1:at + 19] if isinstance(at, int) and 0 < at <= len(text) else ""
        raise DataspatiumError(_msg("ifc.select.at", rest) if rest else _msg("ifc.select.end", text[-20:])) from None
    except lark.exceptions.LarkError:
        raise DataspatiumError(_msg("ifc.select.at", str(query)[:20])) from None
    gone = _ifc_placeholders(m)
    return dm_ifc_elements(m, elements=[e for e in found if e.id() not in gone])


def dm_ifc_set(model, df, key="guid"):
    """Write a table's values into the model and return the number of elements changed.

    Rows are matched on `key` (GlobalId). Columns Name, Description, ObjectType, Tag (or namn, beskrivning, objekttyp,
    tagg) set the element's attributes; columns named "Set.Property" set properties (the set is created when missing).
    Empty cells leave the model as it is. Other columns are ignored.
    """
    import pandas as pd
    import ifcopenshell.api.attribute
    import ifcopenshell.api.pset
    import ifcopenshell.util.element as el
    m = _ifc_of(model)
    if not isinstance(df, pd.DataFrame):
        raise DataspatiumError(_msg("write.df"))
    if key not in df.columns:
        raise DataspatiumError(_msg("ifc.key.missing", key))
    changed = 0
    for _, row in df.iterrows():
        guid = row[key]
        if not isinstance(guid, str) or not guid:
            continue
        try:
            e = m.by_guid(guid)
        except Exception:
            continue
        attributes = {}
        sets = {}
        for c in df.columns:
            if c == key:
                continue
            v = _ifc_value(row[c])
            if v is None or v == "":
                continue
            low = str(c).lower()
            if low in _IFC_ATTRIBUTES:
                attributes[_IFC_ATTRIBUTES[low]] = str(v)
            elif "." in str(c):
                set_name, prop = str(c).split(".", 1)
                sets.setdefault(set_name, {})[prop] = v
        if attributes:
            ifcopenshell.api.attribute.edit_attributes(m, product=e, attributes=attributes)
        for set_name, props in sets.items():
            existing = el.get_psets(e, psets_only=True).get(set_name)
            pset = m.by_id(existing["id"]) if existing and existing.get("id") else ifcopenshell.api.pset.add_pset(m, product=e, name=set_name)
            ifcopenshell.api.pset.edit_pset(m, pset=pset, properties=props)
        if attributes or sets:
            changed += 1
    return changed


def dm_ifc_geometry(model, ifc_class=None, elements=None):
    """Measured on the geometry (OpenCASCADE, metres): guid, typ, namn, volym_m3, yta_m2 (surface), bredd_m, djup_m, hojd_m
    (the bounding box), hornpunkter; elements without a shape get empty measures. Slow for big models."""
    import pandas as pd
    import ifcopenshell.geom
    import ifcopenshell.util.shape as shape_util
    m = _ifc_of(model)
    settings = ifcopenshell.geom.settings()
    scale = _shape_scale(m)
    drawn = _csg_copy(m)
    rows = []
    for e in _ifc_items(m, ifc_class, elements):
        base = [getattr(e, "GlobalId", None), e.is_a(), _ifc_text(getattr(e, "Name", None))]
        if getattr(e, "Representation", None) is None:
            rows.append(base + [None, None, None, None, None, 0])
            continue
        try:
            geometry = ifcopenshell.geom.create_shape(settings, e if drawn is m else drawn.by_id(e.id())).geometry
            verts = shape_util.get_vertices(geometry) * scale
            lo, hi = shape_util.get_bbox(verts)
            corners, faces = _shape_faces(geometry)
            rows.append(base + [round(_mesh_volume(corners, faces) * scale ** 3, 4), round(_mesh_area(corners, faces) * scale ** 2, 4),
                                round(float(hi[0] - lo[0]), 4), round(float(hi[1] - lo[1]), 4), round(float(hi[2] - lo[2]), 4), int(len(verts))])
        except Exception:
            rows.append(base + [None, None, None, None, None, 0])
    return pd.DataFrame(rows, columns=["guid", "typ", "namn", "volym_m3", "yta_m2", "bredd_m", "djup_m", "hojd_m", "hornpunkter"])


IDS_DIR = "/data/ids"


def _ids_path(source, name=None):
    """The IDS file as a path in Python's file system: a path given, or XML text or bytes written under /data/ids."""
    if isinstance(source, str) and os.path.exists(source):
        return source
    if isinstance(source, str) and "<" not in source:
        raise DataspatiumError(_msg("ids.missing", source))
    os.makedirs(IDS_DIR, exist_ok=True)
    path = os.path.join(IDS_DIR, str(name or "krav") if str(name or "").endswith(".ids") else (str(name or "krav") + ".ids"))
    data = source.encode("utf-8") if isinstance(source, str) else bytes(source)
    with open(path, "wb") as fh:
        fh.write(data)
    return path


def _ids_open(path):
    """ifctester.ids.open with the IDS schema read offline. ids.xsd imports three W3C schemas by their http:// addresses
    (xml.xsd, XMLSchema.xsd, XMLSchema-instance), which xmlschema tries on the network before its own copies; built with
    allow="local" it takes the copies at once, so an IDS check asks for no network at all."""
    import ifctester.ids
    if getattr(ifctester.ids, "schema", None) is None:
        from xmlschema import XMLSchema
        xsd = os.path.join(os.path.dirname(os.path.realpath(ifctester.ids.__file__)), "ids.xsd")
        ifctester.ids.schema = XMLSchema(xsd, allow="local")
    return ifctester.ids.open(path)


def _ids_validate(ids, model):
    """ids.validate with a project's degrees Celsius read as kelvin. IDS gives its values in SI units, a temperature in kelvin, and
    ifctester 0.9.0 converts every measure to them through ifcopenshell.util.unit.convert, which has no offset and leaves 20 °C as
    20 K. The app's own check (src/data/ids-check.js) adds 273.15 the same way, so the two give the same verdict."""
    import ifcopenshell.util.unit as units
    real = units.convert

    def convert(value, from_prefix, from_unit, to_prefix, to_unit):
        if from_unit == "DEGREE_CELSIUS" and to_unit == "KELVIN":
            return value + 273.15
        return real(value, from_prefix, from_unit, to_prefix, to_unit)

    units.convert = convert
    try:
        with _without_placeholders(ids, model):
            ids.validate(model, should_filter_version=True)  # a specification applies only to the IFC versions it names
    finally:
        units.convert = real


def _ifc_placeholders(model):
    """The ids of the parts of types (IfcRelAggregates or IfcRelNests under an IfcTypeObject): such an occurrence only says what each
    occurrence of the type is to have and stands nowhere in the building (P-2634, P-2637)."""
    gone, queue = set(), [x for name in ("IfcRelAggregates", "IfcRelNests") for r in model.by_type(name)
                         if r.RelatingObject.is_a("IfcTypeObject") for x in r.RelatedObjects]
    while queue:
        x = queue.pop()
        if x.id() in gone or not x.is_a("IfcObject"):
            continue
        gone.add(x.id())
        queue += [y for name in ("IsDecomposedBy", "IsNestedBy") for r in getattr(x, name, None) or () for y in r.RelatedObjects]
    return gone


@contextlib.contextmanager
def _without_placeholders(ids, model):
    """The specifications without the parts of types, of which nothing is asked. The app's own check (src/data/ids-check.js) leaves them
    out the same way."""
    gone = _ifc_placeholders(model)
    facets = [s.applicability[0] for s in ids.specifications if s.applicability] if gone else []
    for facet in facets:
        facet.filter = lambda ifc, elements, own=facet.filter: [x for x in own(ifc, elements) if x.id() not in gone]
    try:
        yield
    finally:
        for facet in facets:
            del facet.filter


def dm_ifc_ids(model, source, name=None):
    """Check the model against an IDS file (buildingSMART Information Delivery Specification) with ifctester.

    source: a path in Python's file system, the IDS as XML text, or bytes. Returns a table with one row per requirement and
    element: specifikation, krav, status (godkänd, underkänd or ej tillämpligt), guid, typ, namn, orsak. The summary of the
    check (specifications, requirements, checks, passed and failed, and each specification's name, status, how many elements it
    applied to, whether it was skipped, whether the model's IFC version is one of its own and its cardinality, which also tell a
    specification that asks for at least one element and found none from one that matched nothing) is in df.attrs["ids"]. ifctester is LGPL-3.0 and travels
    with the app without its web app; see docs/sv/licenser.md.
    """
    import pandas as pd
    import ifctester.ids
    import ifctester.reporter
    m = _ifc_of(model)
    path = _ids_path(source, name)
    try:
        ids = _ids_open(path)
    except Exception as e:
        raise DataspatiumError(_msg("ids.invalid", str(e)[:200]))
    _ids_validate(ids, m)

    class Report(ifctester.reporter.Json):
        """The report with the elements as ifctester keeps them: three descriptions of each, one for every requirement, are more than
        the model itself in a large one (P-2142)."""

        def report_applicable_entities(self, specification):
            return []

        def report_passed_entities(self, requirement):
            return requirement.passed_entities

        def report_failed_entities(self, requirement):
            return requirement.failures

    res = Report(ids).report()
    rows = []

    def told(status, e, reason=None):
        rows.append([spec_name, label, status, getattr(e, "GlobalId", None), e.is_a(), getattr(e, "Name", None), reason])
    for spec in res.get("specifications", []):
        spec_name = spec.get("name") or ""
        requirements = spec.get("requirements") or []
        if not requirements:
            rows.append([spec_name, None, "ej tillämpligt", None, None, None, spec.get("description") or None])
        for req in requirements:
            label = (str(req.get("label") or "") + ": " if req.get("label") else "") + str(req.get("value") or "")
            label = label or str(req.get("facet_type") or "")
            failed = req.get("failed_entities") or []
            passed = req.get("passed_entities") or []
            for e in failed:
                told("underkänd", e["element"], e["reason"])
            for e in passed:
                told("godkänd", e)
            if not failed and not passed:
                rows.append([spec_name, label, "ej tillämpligt", None, None, None, req.get("description") or None])
    df = pd.DataFrame(rows, columns=["specifikation", "krav", "status", "guid", "typ", "namn", "orsak"])
    df.attrs["ids"] = {
        "title": res.get("title"), "status": bool(res.get("status")), "specifications": int(res.get("total_specifications") or 0),
        "specifications_pass": int(res.get("total_specifications_pass") or 0), "requirements": int(res.get("total_requirements") or 0),
        "requirements_pass": int(res.get("total_requirements_pass") or 0), "checks": int(res.get("total_checks") or 0),
        "checks_pass": int(res.get("total_checks_pass") or 0), "checks_fail": int(res.get("total_checks_fail") or 0),
        # applicable: the elements its applicability matched; skipped: optional and nothing matched; version: whether the model's
        # IFC version is one it names. A specification that matched nothing is not tested, never passed (data/ifc-validation).
        "specs": [{"name": spec.get("name") or "", "status": bool(spec.get("status")), "applicable": int(spec.get("total_applicable") or 0),
                   "skipped": bool(spec.get("is_skipped")), "version": spec.get("is_ifc_version") is not False,
                   "cardinality": spec.get("cardinality") or None} for spec in res.get("specifications", [])],
    }
    return df


XSD_NS = "{http://www.w3.org/2001/XMLSchema}"
GML_ID = "{http://www.opengis.net/gml/3.2}id"


def _xsd_files(folder):
    """The schema files under a folder: {path: (target namespace, [(sort, namespace, address)])}, and those that are no schema."""
    import xml.etree.ElementTree as ET
    out, bad = {}, []
    for base, _dirs, names in sorted(os.walk(folder)):
        for name in sorted(names):
            path = os.path.join(base, name).replace(os.sep, "/")
            with open(path, "rb") as fh:
                data = fh.read()
            try:
                root = None if b"<!ENTITY" in data else ET.fromstring(data)  # one entity could make the file grow without end
            except ET.ParseError:
                root = None
            if root is None or root.tag != XSD_NS + "schema":
                bad.append(os.path.relpath(path, folder).replace(os.sep, "/"))
                continue
            own = root.get("targetNamespace") or ""
            out[path] = (own, [(e.tag[len(XSD_NS):], e.get("namespace") or ("" if e.tag == XSD_NS + "import" else own), e.get("schemaLocation") or "")
                               for e in root if e.tag in (XSD_NS + "import", XSD_NS + "include", XSD_NS + "redefine", XSD_NS + "override")])
    return out, bad


def _xsd_check(xml_path, folder, limit=500):
    """A file against the schema files a person chose, all under one folder (P-2825). An address in a schema, on the web or beside it, is
    looked for among the files alone: by its place, else by the longest end of the path that it shares with one of the same namespace.
    What is not there is told in `missing`, and the answer is whole only when nothing was missing or left open: a file with no
    deviation in the rest is not a valid one. No address is ever fetched."""
    import posixpath
    import re
    import warnings
    import xml.etree.ElementTree as ET
    from urllib.parse import unquote, urlsplit
    import xmlschema
    root = ET.parse(xml_path).getroot()
    space = root.tag[1:].split("}")[0] if root.tag.startswith("{") else ""
    files, bad = _xsd_files(folder)
    told = {"namespace": space, "main": [], "used": 0, "missing": [], "bad": bad, "open": [], "findings": [], "more": False, "whole": False}
    mine = [p for p, (own, _refs) in files.items() if own == space]
    if not mine:
        return told
    builtin = {"http://www.w3.org/XML/1998/namespace", "http://www.w3.org/2001/XMLSchema", "http://www.w3.org/2001/XMLSchema-instance"}
    places, missing, asked = {}, {}, set()

    def find(path, sort, ns, address):
        """The file an address stands for, its address as the reader will ask for it, or None."""
        far = bool(re.match(r"[a-z][a-z0-9+.-]*:", address, re.I))
        at = address if far else posixpath.normpath(posixpath.join(posixpath.dirname(path), unquote(address)))
        if not far and at in files:
            return at, at
        parts = [x for x in unquote(urlsplit(address).path).split("/") if x not in ("", ".", "..")]
        best, size = None, 0
        for other, (own, _refs) in files.items():
            theirs = other[len(folder):].strip("/").split("/")
            n = 0
            while n < min(len(parts), len(theirs)) and parts[-1 - n] == theirs[-1 - n]:
                n += 1
            if n > size and (own == ns or (sort != "import" and not own)):
                best, size = other, n
        return at, best

    queue, seen = list(mine), set()
    while queue:
        path = queue.pop()
        if path in seen:
            continue
        seen.add(path)
        for sort, ns, address in files[path][1]:
            if sort == "import" and ns in builtin:
                continue
            at, got = find(path, sort, ns, address) if address else ("", next((p for p, (own, _r) in files.items() if own == ns), None))
            if got is None:
                missing[address or ns] = ns
                continue
            if at and at != got:
                places[at] = got
            if sort != "import":
                asked.add(got)
            queue.append(got)

    def place(uri):
        """Where the reader finds an address: a file of the folder, whichever way it was written."""
        if uri in places:
            return places[uri]
        path = unquote(urlsplit(uri).path) if uri.startswith("file:") else uri
        if re.match(r"/[A-Za-z]:/", path):
            path = path[1:]
        return places.get(path, uri)

    main = [p for p in mine if p not in asked] or mine[:1]
    told["main"] = [os.path.relpath(p, folder).replace(os.sep, "/") for p in main]
    told["missing"] = [{"address": a, "namespace": n} for a, n in sorted(missing.items())]
    told["bad"] = [x for x in bad if x.lower().endswith(".xsd")]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        schema = None
        for cls in (xmlschema.XMLSchema10, xmlschema.XMLSchema11):
            made = cls(main if len(main) > 1 else main[0], allow="local", defuse="always", uri_mapper=place, validation="lax")
            if schema is None or len(made.all_errors) < len(schema.all_errors):
                schema = made
            if not schema.all_errors or missing:
                break
        told["used"] = len(seen)
        told["open"] = sorted({" ".join(str(getattr(e, "message", None) or e).split())[:200] for e in schema.all_errors})[:20]
        members = [x for x in root if x.tag.rsplit("}", 1)[-1] in ("featureMember", "member")]
        spot = re.compile(r"/(?:[\w.-]+:)?(?:featureMember|member)(?:\[(\d+)\])?(?:/|$)")
        for e in schema.iter_errors(ET.ElementTree(root)):
            if len(told["findings"]) >= limit:
                told["more"] = True
                break
            path = re.sub(r"\{[^}]*\}", "", str(e.path or ""))
            at = spot.search(path)
            k = int(at.group(1) or 1) - 1 if at else -1
            thing = members[k][0] if 0 <= k < len(members) and len(members[k]) else None
            told["findings"].append({"id": (thing.get(GML_ID) or "") if thing is not None else "", "cls": thing.tag.rsplit("}", 1)[-1] if thing is not None else "",
                                     "path": path.split("/", 3)[-1][:300] if at else path[:300], "reason": re.sub(r"\{[^}]*\}", "", " ".join(str(e.reason or e.message or "").split()))[:400]})
    told["whole"] = not (told["missing"] or told["open"] or told["bad"])
    return told


def _frame_json(df, out_file, limit=None, extra=None):
    """A DataFrame as the table the app's tools show: columns with Dataspatium types, the number of rows and any extra facts as JSON, and
    the rows as plain values in out_file, a list of a few thousand on each line, never all of them as text at once (P-2142)."""
    import pandas as pd
    total = int(len(df))
    if limit:
        df = df.head(int(limit))
    columns = []
    types = {}
    for c in df.columns:
        s = df[c]
        if isinstance(s.dtype, pd.CategoricalDtype):
            s = s.astype(object)
        t = _type_of(s)
        types[str(c)] = t
        columns.append({"name": str(c), "type": t})
    kinds = [types[str(c)] for c in df.columns]
    with open(out_file, "w", encoding="utf-8") as fh:
        for at in range(0, len(df), 2000):
            rows = [[_cell(v, k) for k, v in zip(kinds, rec)] for rec in df.iloc[at:at + 2000].itertuples(index=False, name=None)]
            fh.write(json.dumps(rows, ensure_ascii=False, default=str) + "\n")
    out = {"columns": columns, "total": total}
    if extra:
        out["summary"] = extra
    return json.dumps(out, ensure_ascii=False, default=str)


def _ifc_tool(in_file, tool, params_json, out_file):
    """The model tools of Analysera on the model the app gives (JSON in, a table out as _frame_json writes it): validate, ids, structure,
    psets, select, elements, geometry. The file is let go when IfcOpenShell has read it, and the model when the table is made."""
    _, model = _ifc_given_model(in_file, in_file + ".ifc")
    for path in (in_file, in_file + ".json"):
        if os.path.exists(path):
            os.remove(path)
    try:
        df, extra = _ifc_tool_table(model, tool, json.loads(params_json or "{}"))
    finally:
        # ifctester's cache of property sets holds elements, and by them the whole model, until the next check.
        facet = sys.modules.get("ifctester.facet")
        if facet:
            facet.get_pset.cache_clear()
            facet.get_psets.cache_clear()
        model = None
        gc.collect()
    return _frame_json(df, out_file, limit=json.loads(params_json or "{}").get("limit"), extra=extra)


def _ifc_tool_table(model, tool, p):
    """(DataFrame, extra facts or None) of one of the model tools."""
    ifc_class = p.get("ifc_class") or None
    if tool == "validate":
        df = dm_ifc_validate(model, express=bool(p.get("express")))
        return df, {"volumes": df.attrs["volumes"]} if df.attrs["volumes"] else None
    elif tool == "ids":
        df = dm_ifc_ids(model, p.get("ids") or "")
        return df, df.attrs.get("ids")
    elif tool == "structure":
        df = dm_ifc_tree(model)
    elif tool == "psets":
        df = dm_ifc_psets(model, ifc_class, psets=p.get("psets") or None, qtos=bool(p.get("qtos")))
    elif tool == "select":
        df = dm_ifc_select(model, p.get("query") or "IfcElement")
    elif tool == "elements":
        df = dm_ifc_elements(model, ifc_class)
    elif tool == "geometry":
        df = dm_ifc_geometry(model, ifc_class)
    else:
        raise DataspatiumError("unknown tool: %s" % tool)
    return df, None


def _ifc_step_namespace(model):
    import pandas as pd
    import ifcopenshell
    import ifcopenshell.util.element
    return {"__name__": "__dataspatium_ifc_step__", "pd": pd, "ifcopenshell": ifcopenshell, "model": model,
            "dm_ifc_elements": dm_ifc_elements, "dm_ifc_psets": dm_ifc_psets, "dm_ifc_tree": dm_ifc_tree, "dm_ifc_validate": dm_ifc_validate,
            "dm_ifc_select": dm_ifc_select, "dm_ifc_set": dm_ifc_set, "dm_ifc_geometry": dm_ifc_geometry, "dm_read": dm_read, "dm_palette": dm_palette}


def _ifc_step(code, in_file, out_file, name=""):
    """The recipe step "Python på modellen": the code defines step(model) and may change the model; the result is written as IFC.

    Called by the app with the dataset as a SQLite file. Returns counts for the log.
    """
    import ifcopenshell
    file_name, source, known = _ifc_given(in_file, os.path.join(os.path.dirname(out_file), "step-in.ifc"))
    model = _ifc_open(source)
    touched = _IfcTouched(model)
    _ifc_hold_ids(model, known)
    ns = _ifc_step_namespace(model)
    exec(compile(str(code), "<steg>", "exec"), ns)
    fn = ns.get("step")
    if not callable(fn):
        raise DataspatiumError(_msg("ifc.step.nofunction"))
    out = fn(model)
    if out is None:
        out = model
    if not isinstance(out, ifcopenshell.file):
        raise DataspatiumError(_msg("ifc.step.notmodel"))
    _ifc_keep_guard(out, model)
    _app_header(out, file_name)
    entities = sum(1 for _ in out)
    if out is not model:
        touched.whole = "another model"
    rows = _ifc_write_touched(out, touched, source, out_file)
    if rows.why is None and rows.size() != entities:
        out.write(out_file)  # the code went past what IfcOpenShell tells of
    return json.dumps({"elements": len(out.by_type("IfcElement")), "entities": entities, "file": file_name, "name": name, "schema": _ifc_schema_changed(source, out_file)})


def _ifc_apply(in_file, table_file, key, out_file):
    """The recipe step "Skriv tabell till modellen": a table's values into the model with dm_ifc_set(), written as IFC."""
    file_name, source, known = _ifc_given(in_file, os.path.join(os.path.dirname(out_file), "apply-in.ifc"))
    model = _ifc_open(source)
    touched = _IfcTouched(model)
    _ifc_hold_ids(model, known)
    df = _read_file(table_file)
    changed = dm_ifc_set(model, df, key=key or "guid")
    _ifc_keep_guard(model)
    _app_header(model, file_name)
    _ifc_write_touched(model, touched, source, out_file)
    return json.dumps({"changed": changed, "rows": int(len(df)), "file": file_name, "schema": _ifc_schema_changed(source, out_file)})


class _ChangeSet(_CoreChangeSet):
    """The core's change set with the app's proposal: the changed elements in Dataregium's form of a change proposal."""

    MAX_PROPOSAL = 10000

    def apply(self, ops):
        """The steps; append_flat's planned_refs is the app's own (ai/write-tools toModel) and is taken out before the core reads them."""
        self._planned = [op.get("planned_refs") for op in ops if isinstance(op, dict) and op.get("tool") == "append_flat"] if isinstance(ops, list) else []
        return super().apply([{k: v for k, v in op.items() if k != "planned_refs"} if isinstance(op, dict) else op for op in ops] if isinstance(ops, list) else ops)

    def op_append_flat(self, op):
        """The core's, which gives a ref for the flat and one for each room it finds: another number than the steps after it were counted by is refused."""
        planned, before = (getattr(self, "_planned", None) or [None]).pop(0), self.n_created
        super().op_append_flat(op)
        if planned and self.n_created - before != planned:
            raise DataspatiumError("the flat has %d rooms in the library now and had %d when the step was made; make the step again" % (self.n_created - before - 1, planned - 1))

    def proposal(self, touched):
        """The changed elements against the base, in the form Dataregium takes as a change proposal (see _Proposal). A comparison (_ifc_against);
        `touched` what the steps did (_IfcTouched) when the model is taken back before the base is given, None when it is not."""
        ids = [rec["id"] for rec in self.changed.values()]
        created, deleted = len(self.created), len(self.deleted)
        cand = self.m if touched is None else _IfcThen(self.m, touched, ids, [n for n, _ in _Proposal.MEMBERSHIPS])
        base = yield
        if touched is not None:
            cand.base = base
        p = _Proposal(base, cand)
        for i in ids:
            p.element(i)
        return {"changes": p.changes[:self.MAX_PROPOSAL], "truncated": len(p.changes) > self.MAX_PROPOSAL, "instances": len(p.instances),
                "unexpressed": {"created": created, "deleted": deleted, "relations": p.unexpressed}}


class _Proposal:
    """The attribute-level form of a change, as Dataregium takes it in a BCF topic's snippet (DataregiumIfcChangeSet).

    Compares the instances that exist in both the base and the candidate, each change on one attribute of one instance named
    by the GlobalId of the nearest rooted entity and the path from it in IFC's attribute names with 0-based indexes (no path for
    the rooted entity itself), and by STEP id only when no GlobalId reaches the instance; the collision keys of the server's merge
    are then the same between clients (a project rule). A value is a scalar, a typed value ({"type", "value"}), an enumeration
    ({"enum"}), a reference (named by GlobalId and path the same way, {"step_id"} only when no GlobalId reaches it) or a list of
    them. A sub-instance that the
    candidate replaced with a new one of the same class (a moved placement's point) is told as changes of the old instance, with
    "copy" when others share it. What only new instances carry (created elements, new relationships, property sets and properties)
    cannot be said in this form and is counted as unexpressed.
    """

    DEPTH = 8
    SKIP = ("OwnerHistory", "Representation", "RepresentationMaps", "Items")
    MEMBERSHIPS = (("ContainedInStructure", "RelatedElements"), ("HasAssociations", "RelatedObjects"), ("IsDefinedBy", "RelatedObjects"),
                   ("Decomposes", "RelatedObjects"))

    def __init__(self, base, candidate):
        self.base = base
        self.cand = candidate
        self.changes = []
        self.unexpressed = 0
        self.instances = set()
        self.seen = set()

    @staticmethod
    def instance(v):
        import ifcopenshell
        return isinstance(v, (ifcopenshell.entity_instance, _IfcInstanceThen, _IfcValueThen))

    def in_base(self, e):
        """The base instance with the same id and class, or None for an instance the candidate made."""
        if not self.instance(e) or e.id() == 0:
            return None
        try:
            b = self.base.by_id(e.id())
        except Exception:
            return None
        return b if b is not None and b.is_a() == e.is_a() else None

    def in_cand(self, b):
        try:
            c = self.cand.by_id(b.id())
        except Exception:
            return None
        return c if c is not None and c.is_a() == b.is_a() else None

    def same(self, a, b):
        if self.instance(a) or self.instance(b):
            if not (self.instance(a) and self.instance(b)):
                return False
            if a.id() == 0 or b.id() == 0:
                return a.id() == 0 and b.id() == 0 and a.is_a() == b.is_a() and a.wrappedValue == b.wrappedValue
            return a.id() == b.id()
        if isinstance(a, (tuple, list)) or isinstance(b, (tuple, list)):
            if not (isinstance(a, (tuple, list)) and isinstance(b, (tuple, list))) or len(a) != len(b):
                return False
            return all(self.same(x, y) for x, y in zip(a, b))
        return a == b

    def value(self, v, kind):
        """A value in the change set's form; raises KeyError for a reference to an instance the base does not have."""
        if v is None:
            return None
        if self.instance(v):
            if v.id() == 0:
                return {"type": v.is_a(), "value": _ifc_value(v.wrappedValue)}
            if self.in_base(v) is None:
                raise KeyError(v.id())
            return self.ref(self.in_base(v))
        if isinstance(v, (tuple, list)):
            return [self.value(x, kind) for x in v]
        if isinstance(v, str) and kind == "ENUMERATION":
            return {"enum": v}
        return _ifc_value(v)

    @staticmethod
    def guid_of(inst):
        try:
            return str(inst.GlobalId) if hasattr(inst, "GlobalId") and inst.GlobalId else None
        except Exception:
            return None

    def change(self, inst, attribute, op, old=None, new=None, copy=False, root=None, path=()):
        """A change of `inst`: named by the GlobalId `root` of the rooted entity the `path` leads from, by STEP id without one."""
        own = self.guid_of(inst)
        if own:
            rec = {"guid": own, "attribute": attribute, "op": op}
        elif root and path:
            rec = {"guid": root, "path": ".".join(path), "attribute": attribute, "op": op}
        else:
            rec = {"step_id": inst.id(), "attribute": attribute, "op": op}
            copy = False
        if op in ("set", "remove"):
            rec["old"] = old
        if op in ("set", "add"):
            rec["new"] = new
        if copy:
            rec["copy"] = True
        self.changes.append(rec)
        self.instances.add(inst.id())

    def shared(self, b):
        try:
            return len(self.base.get_inverse(b)) > 1
        except Exception:
            return False

    def diff(self, b, c, depth=0, copy=False, root=None, path=()):
        """The attributes of a base instance against its candidate, into the sub-instances it owns; `path` leads here from the rooted
        entity `root` (a rooted instance starts a path of its own)."""
        if b.id() in self.seen or depth > self.DEPTH:
            return
        self.seen.add(b.id())
        own = self.guid_of(b)
        if own:
            root, path = own, ()
        for i in range(len(b)):
            try:
                name, kind = b.attribute_name(i), b.attribute_type(i)
            except Exception:
                continue
            if kind == "DERIVED" or name in self.SKIP:
                continue
            try:
                bv, cv = b[i], c[i]
            except Exception:
                continue
            if self.instance(bv) and bv.id() != 0 and self.instance(cv) and cv.id() != 0 and bv.is_a() == cv.is_a() and not hasattr(bv, "GlobalId"):
                if cv.id() == bv.id():
                    self.diff(bv, cv, depth + 1, copy, root, path + (name,))
                elif self.in_base(cv) is None:
                    # replaced by a new instance of the same class: the old one's attributes, on a copy when others share it
                    self.diff(bv, cv, depth + 1, copy or self.shared(bv), root, path + (name,))
                else:
                    self.change(b, name, "set", old=self.ref(bv), new=self.ref(cv), copy=copy, root=root, path=path)
                continue
            if kind.startswith("AGGREGATE OF ENTITY INSTANCE") and isinstance(bv, (tuple, list)) and isinstance(cv, (tuple, list)):
                self.members(b, name, bv, cv, depth, copy, root, path)
                continue
            if self.same(bv, cv):
                continue
            try:
                self.change(b, name, "set", old=self.value(bv, kind), new=self.value(cv, kind), copy=copy, root=root, path=path)
            except KeyError:
                self.unexpressed += 1

    def ref(self, inst):
        """A base instance as a value: its own GlobalId, the GlobalId and path of a rooted entity that reaches it, or its STEP id."""
        guid = self.guid_of(inst)
        if guid:
            return {"guid": guid}
        found = self.locate(inst)
        return {"guid": found[0], "path": found[1]} if found else {"step_id": inst.id()}

    LOCATE_DEPTH = 6

    def locate(self, inst, depth=0, seen=None):
        """(GlobalId, path) of a rooted base entity whose forward attributes lead to `inst`, found backwards through the inverses."""
        seen = seen if seen is not None else set()
        if depth > self.LOCATE_DEPTH or inst.id() in seen:
            return None
        seen.add(inst.id())
        try:
            referrers = sorted(self.base.get_inverse(inst), key=lambda r: r.id())  # IfcOpenShell gives them in no order of theirs
        except Exception:
            return None
        steps = []
        for r in referrers:
            segment = None
            for i in range(len(r)):
                try:
                    v = r[i]
                except Exception:
                    continue
                if self.instance(v) and v.id() == inst.id():
                    segment = r.attribute_name(i)
                elif isinstance(v, (tuple, list)):
                    for k, x in enumerate(v):
                        if self.instance(x) and x.id() == inst.id():
                            segment = "%s[%d]" % (r.attribute_name(i), k)
                            break
                if segment:
                    break
            if segment:
                steps.append((r, segment))
        # the rooted owner first (the storey's own ObjectPlacement), the longer way through other instances only without one
        for r, segment in steps:
            guid = self.guid_of(r)
            if guid:
                return guid, segment
        for r, segment in steps:
            up = self.locate(r, depth + 1, seen)
            if up:
                return up[0], up[1] + "." + segment
        return None

    def members(self, b, name, bv, cv, depth, copy, root=None, path=()):
        """An aggregate of instances: the members both have are compared, the others added or removed."""
        bids = {x.id(): x for x in bv if self.instance(x)}
        cids = {y.id(): y for y in cv if self.instance(y)}
        for i, x in enumerate(bv):
            if self.instance(x):
                if x.id() in cids:
                    if not hasattr(x, "GlobalId"):
                        self.diff(x, cids[x.id()], depth + 1, copy, root, path + ("%s[%d]" % (name, i),))
                else:
                    self.change(b, name, "remove", old=self.ref(x), copy=copy, root=root, path=path)
        for y in cv:
            if self.instance(y) and y.id() not in bids:
                if self.in_base(y) is None:
                    self.unexpressed += 1
                else:
                    self.change(b, name, "add", new=self.ref(y), copy=copy, root=root, path=path)

    def memberships(self, b, c):
        """The relationships the element is a member of (container, material, property sets, aggregate): changed membership."""
        for inverse, attribute in self.MEMBERSHIPS:
            brels, crels = (sorted((r for r in (getattr(x, inverse, None) or ()) if self.instance(r)), key=lambda r: r.id()) for x in (b, c))
            bids = {r.id() for r in brels}
            cids = {r.id() for r in crels}
            for i, r in enumerate(brels):
                if r.id() not in cids:
                    self.change(r, attribute, "remove", old=self.ref(b))
                elif inverse == "IsDefinedBy" and getattr(r, "RelatingPropertyDefinition", None) is not None:
                    # a property set both have: its properties' values (the set is rooted, so its own GlobalId names them)
                    pd = r.RelatingPropertyDefinition
                    cpd = self.in_cand(pd)
                    if cpd is not None:
                        self.diff(pd, cpd, 1, False, self.guid_of(b), ("IsDefinedBy[%d]" % i, "RelatingPropertyDefinition"))
            for r in crels:
                if r.id() not in bids:
                    if self.in_base(r) is None:
                        self.unexpressed += 1
                    else:
                        self.change(r, attribute, "add", new=self.ref(b))

    def element(self, step_id):
        """A changed rooted element: its own attributes, its placement and its memberships."""
        try:
            b = self.base.by_id(int(step_id))
        except Exception:
            b = None
        c = self.in_cand(b) if b is not None else None
        if b is None or c is None:
            self.unexpressed += 1
            return
        self.diff(b, c)
        self.memberships(b, c)


def _ifc_placement_depth(e, most=32):
    """How many placements lie under a product's own (its PlacementRelTo chain): the spatial structure before what it contains,
    a host before its openings."""
    n = 0
    p = getattr(e, "ObjectPlacement", None)
    while p is not None and n < most:
        p = getattr(p, "PlacementRelTo", None)
        n += 1
    return n


def _ifc_proposal_between(base, cand, said):
    """The changes from a base version to a changed file of the same model (decision F123 a: a change made in the table or with
    Python, proposed as Dataregium's DataregiumIfcChangeSet), in the form of _ChangeSet.proposal: `changes` (at most
    _ChangeSet.MAX_PROPOSAL), `truncated`, `instances` and `unexpressed`.

    The candidate is written from the base, so the instances both have keep their STEP ids. The rooted entities that both files
    have with the same GlobalId, STEP id and class are compared with _Proposal: the products first, in the order of their placements
    (the spatial structure before what it contains), so that a placement others build on is named from the product that owns it,
    then the relationships, property sets and types by id. `said` is the core's compare_versions of the two files, which says what was
    added, what was removed and whose shape differs, so that a proposal counts what every other comparison does (P-2805). What the form cannot say is counted in `unexpressed`: `created` and
    `deleted` products (also a product whose STEP id or class changed under the same GlobalId), `relations` for the other rooted
    entities only one file has and the new members and properties _Proposal meets, and `geometry`, the products whose shape
    differs (the form leaves the Representation out)."""
    p = _Proposal(base, cand)
    product = lambda model, side: {x["guid"] for x in said[side] if model.by_guid(x["guid"]).is_a("IfcProduct")}
    created, deleted = len(product(cand, "added")), len(product(base, "removed"))
    shaped = {x["guid"] for x in said["changed"] if any(a["path"] == "Representation" for a in x["attributes"])}
    relations = geometry = 0
    pairs = []
    known = set()
    for b in base.by_type("IfcRoot"):
        guid = _Proposal.guid_of(b)
        if not guid:
            continue
        known.add(guid)
        try:
            c = cand.by_guid(guid)
        except Exception:
            c = None
        if c is not None and c.id() == b.id() and c.is_a() == b.is_a():
            pairs.append((b, c))
        elif not b.is_a("IfcProduct"):
            relations += 1
        elif c is not None:  # the same GlobalId on another instance or class: the form names neither the old nor the new
            deleted += 1
            created += 1
    for c in cand.by_type("IfcRoot"):
        guid = _Proposal.guid_of(c)
        if guid and guid not in known and not c.is_a("IfcProduct"):
            relations += 1
    order = lambda pair: (0, _ifc_placement_depth(pair[0]), pair[0].id()) if pair[0].is_a("IfcProduct") else (1, 0, pair[0].id())
    for b, c in sorted(pairs, key=order):
        p.diff(b, c)
        if b.is_a("IfcProduct") and _Proposal.guid_of(b) in shaped:
            geometry += 1
    most = _ChangeSet.MAX_PROPOSAL
    return {"changes": p.changes[:most], "truncated": len(p.changes) > most, "instances": len(p.instances),
            "unexpressed": {"created": created, "deleted": deleted, "relations": relations + p.unexpressed, "geometry": geometry}}


def _ifc_proposal_files(base_path, model_path):
    """_ifc_proposal_between on two IFC files, for the app (data/python-bridge runIfcProposal): the base version as the server
    keeps it and the model's current file. Nothing is written; returns the JSON text."""
    said = _ifc_compare(base_path, model_path, entries=10 ** 9)
    return json.dumps(_ifc_proposal_between(_ifc_open(base_path), _ifc_open(model_path), said), ensure_ascii=False, default=str)


def _ifc_global_judge(model):
    """The schema's global rules (IfcRepresentationContextSameWCS, IfcSingleProjectInstance) that the candidate breaks and the base
    did not, as findings for the preview (F612 a): IfcOpenShell's compiled EXPRESS through the core (_ifc_where_rules), none where
    IfcOpenShell lacks them or they cannot run. Each is an error, which blocks approval. A comparison (_ifc_against)."""
    schema = getattr(model, "schema_identifier", None) or model.schema
    try:
        rules = _ifc_where_rules(schema)
        after = _ifc_rules_broken(model, rules, [], files=True) if rules else set()
    except Exception:
        after = set()
    base = yield
    try:
        before = _ifc_rules_broken(base, rules, [], files=True) if after else set()
    except Exception:
        return []
    return [{"level": "error", "kind": "global_rule", "rule": rule, "ifc_class": None, "id": None, "attribute": rule,
             "message": "the global rule %s of %s is broken" % (rule, schema)}
            for rule, _ in sorted(after - before)]


def _ifc_integrity(model, near=None):
    """What breaks the model's relationships, keyed so that a base and its candidate can be compared: openings without a host,
    doors and windows without an opening, elements outside the spatial structure, and relationships with nothing on one side.
    A door or window outside an opening is a warning: IFC allows it (a door made from a proxy by change_class, one in a frame of its
    own), and it is often a sign that its opening was forgotten. near (STEP ids): only those instances are tried."""
    out = {}
    close = None if near is None else [model.by_id(i) for i in near if _ifc_has(model, i)]

    def of(cls):
        return model.by_type(cls) if close is None else [e for e in close if e.is_a(cls)]

    def add(kind, e, message, level="error"):
        key = "%s:%s" % (kind, getattr(e, "GlobalId", None) or e.id())
        out[key] = {"level": level, "kind": "integrity", "ifc_class": e.is_a(), "id": e.id(), "attribute": None, "message": message}

    for o in of("IfcOpeningElement"):
        if not (getattr(o, "VoidsElements", None) or ()):
            add("opening", o, "opening without a host element")
    for cls in ("IfcDoor", "IfcWindow"):
        for e in of(cls):
            if not (getattr(e, "FillsVoids", None) or ()):
                add("filling", e, "%s without an opening" % cls, "warning")
    for e in of("IfcElement"):
        if e.is_a("IfcFeatureElement"):
            continue
        if (getattr(e, "ContainedInStructure", None) or ()) or (getattr(e, "Decomposes", None) or ()) or (getattr(e, "FillsVoids", None) or ()):
            continue
        if getattr(e, "Nests", None):
            continue
        add("container", e, "element outside the spatial structure")
    for cls, attr in (("IfcRelContainedInSpatialStructure", "RelatedElements"), ("IfcRelAggregates", "RelatedObjects"),
                      ("IfcRelDefinesByProperties", "RelatedObjects"), ("IfcRelAssociatesMaterial", "RelatedObjects"),
                      ("IfcRelDefinesByType", "RelatedObjects")):
        try:
            rels = of(cls)
        except Exception:
            continue
        for r in rels:
            if not (getattr(r, attr, None) or ()):
                add("empty", r, "%s with no %s" % (cls, attr))
    return out


def _ifc_integrity_new(base, model, near=None):
    """_ifc_integrity_judge of two models that are both open."""
    return _ifc_against(_ifc_integrity_judge(model, near), base)


def _ifc_integrity_judge(model, near=None):
    """What a change broke in the model's relationships (_ifc_integrity): the candidate's findings that the base has not. near: the instances
    written anew and what they name or named (_IfcRows.checked), outside which nothing can have altered: when nothing is wrong with those the rest
    of a large model is not gone through (P-2940). A comparison (_ifc_against)."""
    found = _ifc_integrity(model) if near is None or _ifc_integrity(model, near) else {}
    base = yield
    before = _ifc_integrity(base) if found else {}
    return [f for key, f in found.items() if key not in before]


# ---- buildingSMART's normative rules (recommendation 8 of the native IFC study, 2026-11-12) -------------------------
# A selection of the rules of buildingSMART's validation service, ifc-gherkin-rules (https://github.com/buildingSMART/ifc-gherkin-rules,
# read at commit 893f827 of 2026-07-29), ported to the app's own Python without behave, pyproj or rtree: IFC102, GEM111, SWE001,
# PSE001, PSE002, QTY001, GRF001, GRF003, GRF005, SPS005, SPS007, OJT001 and PJS003. The tables of IFC102 are the rule's own. PSE001 and QTY001
# read IfcOpenShell's property set templates instead of the rule's CSV tables, SWE001 asks shapely whether a profile is valid, GRF005
# knows a CRS's unit from the Nordic codes the app writes or from the CRS's MapUnit where the rule asks pyproj, and PJS003 also
# counts a GlobalId used twice. Every finding carries its rule; implementer agreements and informal propositions are errors and
# industry practice warnings, as the validation service grades them. The preview of a change set (_ifc_changeset) tries what the
# change set made or changed and counts only what the base did not have already.
#
# An element nested in another (IfcRelNests) cannot meet both SPS005 and SPS007 in IFC4 and later: SPS007 wants every element that is
# not aggregated contained in a storey, and SPS005 allows one of the relations nesting, aggregation, containment, adherence and
# voiding, no more (https://github.com/buildingSMART/ifc-gherkin-rules/issues/497). The validation service reports the one that is
# left as an error. Here it is said with that explanation, as information (`conflict`), and counts neither as an error nor as a warning.
#
# The ported rules are under the rules' own licence:
#
#   MIT License
#
#   Copyright (c) buildingSMART International Ltd
#
#   Permission is hereby granted, free of charge, to any person obtaining a copy
#   of this software and associated documentation files (the "Software"), to deal
#   in the Software without restriction, including without limitation the rights
#   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
#   copies of the Software, and to permit persons to whom the Software is
#   furnished to do so, subject to the following conditions:
#
#   The above copyright notice and this permission notice shall be included in all
#   copies or substantial portions of the Software.
#
#   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
#   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
#   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
#   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
#   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
#   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
#   SOFTWARE.

RULE_SOURCE = "buildingSMART ifc-gherkin-rules 893f827"
RULE_LEVELS = {"IFC102": "error", "GEM111": "error", "SWE001": "error", "PSE001": "error", "PSE002": "warning", "QTY001": "error",
               "GRF001": "error", "GRF003": "warning", "GRF005": "warning", "SPS005": "error", "SPS007": "error", "OJT001": "error", "PJS003": "error"}
RULE_TITLES = {
    "IFC102": "Absence of deprecated entities", "GEM111": "No duplicated points within a polyloop or polyline",
    "SWE001": "Arbitrary profile boundary no self-intersections", "PSE001": "Standard properties and property sets validation",
    "PSE002": "Custom properties and property sets validation", "QTY001": "Standard quantities and quantity sets validation",
    "GRF001": "Identical coordinate operations", "GRF003": "CRS presence with spatial entities", "GRF005": "CRS unit type differences",
    "SPS005": "Simultaneous spatial relationships", "SPS007": "Spatial containment", "OJT001": "Object predefined type", "PJS003": "Globally unique identifiers"}
_RULE_IFC102_IFC4_ATTRIBUTES = (
    ("IfcDoorLiningProperties", "ShapeAspectStyle"), ("IfcDoorPanelProperties", "ShapeAspectStyle"),
    ("IfcFillAreaStyleHatching", "PointOfReferenceHatchLine"), ("IfcReinforcingElement", "SteelGrade"),
    ("IfcRelAssignsToActor", "RelatedObjectsType"), ("IfcRelAssignsToControl", "RelatedObjectsType"), ("IfcRelAssignsToGroup", "RelatedObjectsType"),
    ("IfcRelAssignsToGroupByFactor", "RelatedObjectsType"), ("IfcRelAssignsToProcess", "RelatedObjectsType"),
    ("IfcRelAssignsToProduct", "RelatedObjectsType"), ("IfcRelAssignsToResource", "RelatedObjectsType"),
    ("IfcStairFlight", "NumberOfRisers"), ("IfcStairFlight", "NumberOfTreads"), ("IfcStairFlight", "RiserHeight"), ("IfcStairFlight", "TreadLength"),
    ("IfcWindowPanelProperties", "ShapeAspectStyle"), ("IfcWindowLiningProperties", "ShapeAspectStyle"),
    ("IfcTendon", "SteelGrade"), ("IfcTendon", "NominalDiameter"), ("IfcTendon", "CrossSectionArea"), ("IfcTendon", "TensionForce"),
    ("IfcTendon", "PreStress"), ("IfcTendon", "FrictionCoefficient"), ("IfcTendon", "AnchorageSlip"), ("IfcTendon", "MinCurvatureRadius"),
    ("IfcTendonAnchor", "SteelGrade"), ("IfcTendonType", "NominalDiameter"), ("IfcTendonType", "CrossSectionArea"), ("IfcTendonType", "SheathDiameter"))
_RULE_IFC102_EXACT = ("IfcFlowFitting", "IfcFlowSegment", "IfcFlowTerminal", "IfcFlowController", "IfcFlowMovingDevice", "IfcFlowStorageDevice",
                      "IfcFlowTreatmentDevice", "IfcEnergyConversionDevice")
# IFC102 by the file's schema family, from the rule's tables: entities never written (excluding subtypes; names that are no entity
# of the schema are kept as the rule has them and skipped), attributes left empty, (entity, attribute, values) never written, and
# entities never instantiated as themselves (only as a subtype).
RULE_IFC102 = {
    "IFC4X3": {
        "entities": ("IfcBuildingSystem", "IfcCivilElement", "IfcCivilElementType", "IfcDoorLiningProperties", "IfcDoorPanelProperties",
                     "IfcElectricDistributionBoard", "IfcElectricDistributionBoardType", "IfcFaceBasedSurfaceModel", "IfcMaterialClassificationRelationship",
                     "IfcMaterialList", "IfcPermeableCoveringProperties", "IfcPostalAddress", "IfcRelConnectsPortToElement", "IfcRelCoversBldgElements",
                     "IfcRelServicesBuildings", "IfcRelCoversSpaces", "IfcTelecomAddress", "IfcTextLiteral", "IfcTrapeziumProfileDef",
                     "IfcWallStandardCase", "IfcWindowLiningProperties", "IfcWindowPanelProperties", "IfcWindowStandardCase"),
        "attributes": (("IfcBuilding", "BuildingAddress"), ("IfcBuilding", "ElevationOfRefHeight"), ("IfcBuilding", "ElevationOfTerrain"),
                       ("IfcBuildingStorey", "Elevation"), ("IfcFillAreaStyleHatching", "PointOfReferenceHatchLine"), ("IfcOrganization", "Addresses"),
                       ("IfcPerson", "Addresses"), ("IfcPile", "ConstructionType"), ("IfcReinforcingElement", "SteelGrade"), ("IfcRelAssigns", "RelatedObjectsType"),
                       ("IfcSite", "LandTitleNumber"), ("IfcSite", "SiteAddress"), ("IfcStairFlight", "NumberOfRisers"), ("IfcStairFlight", "NumberOfTreads"),
                       ("IfcStairFlight", "RiserHeight"), ("IfcStairFlight", "TreadLength"), ("IfcSurfaceStyleRendering", "DiffuseTransmissionColour"),
                       ("IfcSurfaceStyleRendering", "ReflectionColour"), ("IfcSurfaceStyleRendering", "TransmissionColour"), ("IfcSurfaceTexture", "Parameter"),
                       ("IfcTendon", "NominalDiameter"), ("IfcTendon", "CrossSectionArea"), ("IfcTextureCoordinateGenerator", "Parameter")),
        "values": (("IfcBuildingElementProxy", "PredefinedType", ("PROVISIONFORSPACE", "PROVISIONFORVOID")),
                   ("IfcFireSuppressionTerminal", "PredefinedType", ("SPRINKLERDEFLECTOR",)), ("IfcFireSuppressionTerminalType", "PredefinedType", ("SPRINKLERDEFLECTOR",)),
                   ("IfcCableCarrierFitting", "PredefinedType", ("TEE", "CROSS", "REDUCER")), ("IfcCableCarrierFittingType", "PredefinedType", ("TEE", "CROSS", "REDUCER")),
                   ("IfcGeographicElement", "PredefinedType", ("SOIL_BORING_POINT",)), ("IfcGeographicElementType", "PredefinedType", ("SOIL_BORING_POINT",)),
                   ("IfcSpace", "PredefinedType", ("INTERNAL", "EXTERNAL")), ("IfcSpaceType", "PredefinedType", ("INTERNAL", "EXTERNAL")),
                   ("IfcWall", "PredefinedType", ("POLYGONAL", "STANDARD")), ("IfcWallType", "PredefinedType", ("POLYGONAL", "STANDARD")),
                   ("IfcShapeRepresentation", "RepresentationType", ("PointCloud",)), ("IfcPropertySet", "Name", ("Pset_Draughting",))),
        "exact": _RULE_IFC102_EXACT,
    },
    "IFC4": {
        "entities": ("Ifc2DCompositeCurve", "IfcBeamStandardCase", "IfcConnectionPortGeometry", "IfcColumnStandardCase", "IfcDoorStandardCase",
                     "IfcDoorStyle", "IfcDoorStyleOperationEnum", "IfcElectricalElement", "IfcEquipmentElement", "IfcFaceBasedSurfaceModel",
                     "IfcMaterialClassificationRelationship", "IfcMaterialList", "IfcMemberStandardCase", "IfcNullStyle", "IfcObjectTypeEnum",
                     "IfcOpeningStandardCase", "IfcPlateStandardCase", "IfcPresentationStyleAssignment", "IfcProxy", "IfcRelCoversBldgElements",
                     "IfcRelCoversSpaces", "IfcSlabElementedCase", "IfcSlabStandardCase", "IfcTextLiteral", "IfcWallElementedCase", "IfcWallStandardCase",
                     "IfcWindowStandardCase", "IfcWindowStyle", "IfcWindowStyleOperationEnum"),
        "attributes": _RULE_IFC102_IFC4_ATTRIBUTES,
        "values": (("IfcWall", "PredefinedType", ("POLYGONAL", "STANDARD", "ELEMENTEDWALL")), ("IfcWallType", "PredefinedType", ("POLYGONAL", "STANDARD", "ELEMENTEDWALL")),
                   ("IfcPropertySet", "Name", ("Pset_Draughting",))),
        "exact": _RULE_IFC102_EXACT,
    },
    "IFC2X3": {
        "entities": ("Ifc2DCompositeCurve", "IfcConnectionPortGeometry", "IfcElectricalElement", "IfcEquipmentElement", "IfcObjectTypeEnum", "IfcTextLiteral"),
        "attributes": (("IfcFillAreaStyleHatching", "PointOfReferenceHatchLine"),),
        "values": (("IfcOwnerHistory", "ChangeAction", ("MODIFIEDADDED", "MODIFIEDDELETED")), ("IfcPropertySet", "Name", ("Pset_Draughting",))),
        "exact": ("IfcProductRepresentation", "IfcRepresentation", "IfcRepresentationContext", "IfcRelAssociates"),
    },
}
RULE_GUID_CHARS = frozenset("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$")
RULE_PROPERTY_KINDS = {"P_SINGLEVALUE": "IfcPropertySingleValue", "P_ENUMERATEDVALUE": "IfcPropertyEnumeratedValue",
                       "P_BOUNDEDVALUE": "IfcPropertyBoundedValue", "P_LISTVALUE": "IfcPropertyListValue", "P_TABLEVALUE": "IfcPropertyTableValue",
                       "P_REFERENCEVALUE": "IfcPropertyReferenceValue", "Q_LENGTH": "IfcQuantityLength", "Q_AREA": "IfcQuantityArea",
                       "Q_VOLUME": "IfcQuantityVolume", "Q_COUNT": "IfcQuantityCount", "Q_WEIGHT": "IfcQuantityWeight", "Q_TIME": "IfcQuantityTime",
                       "Q_NUMBER": "IfcQuantityNumber"}
RULE_MAX_FINDINGS = 200
EXPRESS_MAX_ENTITIES = 300000  # the schema's rules at approval are left out above this, with a note


class _Rules:
    """The rules above on one model: `of(e)` tries one instance against the rules that concern its class, `model_level()` the rules
    that concern the whole model (GRF001, GRF003, GRF005), and `run(scope)` both, on every instance or on the step ids in scope. A
    finding is {level, kind "rule", rule, ifc_class, id, guid, attribute, message}, keyed so that a base and its candidate compare."""

    def __init__(self, model, guids=None):
        self.m = model
        schema = str(getattr(model, "schema", "") or "").upper()
        self.family = "IFC4X3" if schema.startswith("IFC4X3") else "IFC2X3" if schema.startswith("IFC2X3") else "IFC4"
        table = RULE_IFC102[self.family]
        self.deprecated = set(table["entities"])
        self.exact = set(table["exact"])
        self.attributes = table["attributes"]
        self.values = table["values"]
        self._precision = None
        self._templates = False
        self._guids = guids  # how many instances have each GlobalId, when the caller knows it

    # -- helpers
    @property
    def precision(self):
        """The largest Precision of the model's own contexts, in the file's units; 1e-5 without one, as the rules take it."""
        if self._precision is None:
            values = [float(c.Precision) for c in self.m.by_type("IfcGeometricRepresentationContext") if getattr(c, "Precision", None)]
            self._precision = max(values) if values else 1e-5
        return self._precision

    @property
    def templates(self):
        if self._templates is False:
            try:
                import ifcopenshell.util.pset
                self._templates = ifcopenshell.util.pset.get_template(getattr(self.m, "schema_identifier", None) or self.m.schema)
            except Exception:
                self._templates = None
        return self._templates

    @property
    def guids(self):
        if self._guids is None:
            self._guids = {}
            for e in self.m.by_type("IfcRoot"):
                g = e[0]  # its GlobalId
                self._guids[g] = self._guids.get(g, 0) + 1
        return self._guids

    @staticmethod
    def finding(rule, e, attribute, message, key=None):
        return {"level": RULE_LEVELS[rule], "kind": "rule", "rule": rule, "ifc_class": e.is_a() if e is not None else None,
                "id": e.id() if e is not None else None, "guid": getattr(e, "GlobalId", None) if e is not None else None,
                "attribute": attribute, "message": message,
                "_key": "%s:%s:%s" % (rule, e.id() if e is not None else "model", key if key is not None else attribute)}

    def wanted(self):
        """The classes whose instances a full run tries."""
        names = {"IfcRoot", "IfcPolyline", "IfcPolyLoop", "IfcArbitraryClosedProfileDef", "IfcShapeRepresentation"}
        names |= self.deprecated | self.exact | {a[0] for a in self.attributes} | {v[0] for v in self.values}
        return names

    def run(self, scope=None):
        """{key: finding} of every instance (scope None) or of the step ids in scope, and of the model-level rules."""
        out = {}
        if scope is None:
            seen = set()
            items = []
            for name in sorted(self.wanted()):
                try:
                    found = self.m.by_type(name)
                except Exception:
                    continue  # a name the schema does not have
                for e in found:
                    if e.id() not in seen:
                        seen.add(e.id())
                        items.append(e)
        else:
            items = []
            for i in sorted(scope):
                try:
                    items.append(self.m.by_id(int(i)))
                except Exception:
                    continue
        for e in items:
            for f in self.of(e):
                out.setdefault(f["_key"], f)
        for f in self.model_level():
            out.setdefault(f["_key"], f)
        return out

    def of(self, e):
        """The findings of one instance (none of a STEP id guard, which is no part of the building)."""
        out = []
        cls = e.is_a()
        if cls == "IfcDocumentReference" and _ifc_is_guard(e):
            return out
        try:
            out += self.ifc102(e, cls)
            if e.is_a("IfcPolyline") or e.is_a("IfcPolyLoop"):
                out += self.gem111(e)
            if e.is_a("IfcArbitraryClosedProfileDef"):
                out += self.swe001(e)
            if e.is_a("IfcPropertySet"):
                out += self.pse(e)
            if e.is_a("IfcElementQuantity") and self.family != "IFC2X3":
                out += self.qty001(e)
            if e.is_a("IfcProduct"):
                out += self.sps005(e) + self.sps007(e)
            if self.family != "IFC2X3" and (e.is_a("IfcObject") or e.is_a("IfcTypeObject")):
                out += self.ojt001(e)
            if e.is_a("IfcRoot"):
                out += self.pjs003(e)
        except Exception as exc:  # a rule that cannot read an odd instance says so instead of failing the preview
            out.append({"level": "warning", "kind": "rule", "rule": None, "ifc_class": cls, "id": e.id(), "guid": getattr(e, "GlobalId", None),
                        "attribute": None, "message": "the rules could not read this instance: %s: %s" % (type(exc).__name__, exc), "_key": "read:%s" % e.id()})
        return out

    # -- IFC102 Absence of deprecated entities
    def ifc102(self, e, cls):
        out = []
        if cls in self.deprecated:
            out.append(self.finding("IFC102", e, None, "%s is deprecated in %s; it is never written" % (cls, self.family), "entity"))
        if cls in self.exact:
            out.append(self.finding("IFC102", e, None, "%s is not instantiated as itself in %s; use the specific subtype" % (cls, self.family), "exact"))
        for owner, attr in self.attributes:
            if e.is_a(owner) and getattr(e, attr, None) not in (None, (), []):
                out.append(self.finding("IFC102", e, attr, "%s.%s is deprecated in %s and stays empty" % (owner, attr, self.family)))
        for owner, attr, values in self.values:
            if e.is_a(owner) and getattr(e, attr, None) in values:
                out.append(self.finding("IFC102", e, attr, "%s %s is deprecated for %s in %s" % (attr, getattr(e, attr), owner, self.family)))
        return out

    # -- GEM111 No duplicated points within a polyloop or polyline
    def gem111(self, e):
        points = list((e.Polygon if e.is_a("IfcPolyLoop") else e.Points) or ())
        coords = [tuple(float(c) for c in p.Coordinates) for p in points]
        if len(coords) < 2:
            return []
        out = []
        loop = e.is_a("IfcPolyLoop")
        closed = not loop and math.dist(coords[0], coords[-1]) < self.precision
        pair = _rule_duplicate(coords, self.precision, skip=(0, len(coords) - 1) if closed else None)
        if pair is not None:
            what = "polyloop" if loop else "closed polyline" if closed else "open polyline"
            out.append(self.finding("GEM111", e, "Polygon" if loop else "Points", "the %s repeats a point: %d and %d are %s and %s" % (
                what, pair[0] + 1, pair[1] + 1, list(coords[pair[0]]), list(coords[pair[1]]))))
        if closed and points[0].id() != points[-1].id():
            out.append(self.finding("GEM111", e, "Points", "the closed polyline ends on #%d, a copy of its first point #%d, instead of the first point itself" % (
                points[-1].id(), points[0].id()), "closing"))
        return out

    # -- SWE001 Arbitrary profile boundary no self-intersections
    def swe001(self, e):
        from shapely.geometry import Polygon
        from shapely.validation import explain_validity
        out = []
        curves = [("OuterCurve", e.OuterCurve)]
        if e.is_a("IfcArbitraryProfileDefWithVoids"):
            curves += [("InnerCurves", c) for c in (e.InnerCurves or ())]
        for n, (attr, curve) in enumerate(curves):
            ring = _rule_curve_points(curve)
            if ring is None or len(ring) < 3:
                continue  # a curve the app cannot trace (circles, trimmed curves) is left to the server's check
            polygon = Polygon(ring)
            what = "outer curve" if attr == "OuterCurve" else "inner curve #%d" % curve.id()
            if not polygon.is_valid:
                out.append(self.finding("SWE001", e, attr, "the profile's %s is not a simple closed boundary: %s" % (what, explain_validity(polygon)), "%s:%d" % (attr, n)))
            else:
                near = _rule_near_edges(ring, self.precision)
                if near is not None:
                    out.append(self.finding("SWE001", e, attr, "the profile's %s comes within the precision of itself between edges %d and %d" % (what, near[0] + 1, near[1] + 1), "%s:%d" % (attr, n)))
        return out

    # -- PSE001 Standard property sets, PSE002 custom property sets
    def related(self, pset):
        """(occurrences, types) a property set or quantity set is given to."""
        rels = list(getattr(pset, "DefinesOccurrence", None) or getattr(pset, "PropertyDefinitionOf", None) or ())
        objects = [o for r in rels for o in (r.RelatedObjects or ())]
        types = [o for o in objects if o.is_a("IfcTypeObject")] + list(getattr(pset, "DefinesType", None) or ())
        return [o for o in objects if not o.is_a("IfcTypeObject")], types

    @staticmethod
    def predefined(obj):
        """The object's predefined type as the rules read it: its own, USERDEFINED read as its ObjectType, else its type's."""
        import ifcopenshell.util.element as el
        if not obj.is_a("IfcTypeObject"):
            pt = getattr(obj, "PredefinedType", None)
            if pt:
                return getattr(obj, "ObjectType", None) if pt == "USERDEFINED" else pt
            obj = el.get_type(obj)
        if obj is not None and getattr(obj, "PredefinedType", None):
            return getattr(obj, "ElementType", None) if obj.PredefinedType == "USERDEFINED" else obj.PredefinedType
        return None

    def applies(self, rule, template, sets, obj, kind):
        """The findings when a standard set is given to an object its template does not apply to."""
        import ifcopenshell.util.type as types
        tt = str(template.TemplateType or "")
        if kind == "occurrence" and tt in ("PSET_TYPEDRIVENONLY", "QTO_TYPEDRIVENONLY"):
            return [self.finding(rule, sets, None, "%s is for type objects only, not for %s #%d" % (sets.Name, obj.is_a(), obj.id()), "only:%d" % obj.id())]
        if kind == "type" and tt in ("PSET_OCCURRENCEDRIVEN", "PSET_PERFORMANCEDRIVEN", "QTO_OCCURRENCEDRIVEN"):
            return [self.finding(rule, sets, None, "%s is for occurrences only, not for the type %s #%d" % (sets.Name, obj.is_a(), obj.id()), "only:%d" % obj.id())]
        if tt == "PSET_PERFORMANCEDRIVEN" and obj.is_a("IfcPerformanceHistory"):
            # Such a set stands on the performance history of an object of the class it applies to, never on the object itself.
            return []
        q = self.templates
        try:
            decl = q.schema.declaration_by_name(obj.is_a()).as_entity()
        except Exception:
            return []
        applicable = str(template.ApplicableEntity or "IfcRoot")
        pt = str(self.predefined(obj) or "")
        ok = q.is_applicable(decl, applicable, pt, tt, self.family)
        if not ok and kind == "type":
            try:
                ok = any(q.is_applicable(q.schema.declaration_by_name(c).as_entity(), applicable, pt, "", self.family) for c in (getattr(x, "ifc_class", x) for x in types.get_applicable_entities(obj.is_a(), self.family)))
            except Exception:
                ok = False
        if ok:
            return []
        return [self.finding(rule, sets, None, "%s does not apply to %s #%d%s; it applies to %s" % (sets.Name, obj.is_a(), obj.id(), " (%s)" % pt if pt else "", applicable), "applies:%d" % obj.id())]

    def pse(self, e):
        import re
        name = str(getattr(e, "Name", None) or "")
        if not name.startswith("Pset_"):
            if re.match(r"^[Pp][Ss][Ee][Tt]", name):
                return [self.finding("PSE002", e, "Name", "%r is a property set of its own whose name starts like a standard one; only IFC's own sets start with Pset_" % name)]
            return []
        if self.templates is None:
            return []
        template = self.templates.get_by_name(name)
        if template is None and self.family == "IFC2X3":
            # The app's own deviation from the rule: a set that came with IFC4, written in an IFC2X3 file as IFC4 defines it (such as
            # Pset_Condition in a check of an older model), is a warning, and its properties' names are tried against IFC4's template
            # (not their types: IFC2X3 lacks some of IFC4's, such as IfcDate).
            try:
                import ifcopenshell.util.pset
                later = ifcopenshell.util.pset.get_template("IFC4").get_by_name(name)
            except Exception:
                later = None
            if later is not None:
                warn = dict(self.finding("PSE001", e, "Name", "%s is not a property set of IFC2X3; it is written as IFC4 defines it" % name), level="warning")
                named = [f for f in self.members("PSE001", e, later, list(getattr(e, "HasProperties", None) or ())) if not f["_key"].endswith((":type", ":kind"))]
                return [warn] + named
        if template is None:
            return [self.finding("PSE001", e, "Name", "%s is not a standard property set of %s; a set of your own has a name without Pset_" % (name, self.family))]
        out = self.members("PSE001", e, template, list(getattr(e, "HasProperties", None) or ()))
        occurrences, types = self.related(e)
        for o in occurrences:
            out += self.applies("PSE001", template, e, o, "occurrence")
        for o in types:
            out += self.applies("PSE001", template, e, o, "type")
        return out

    def members(self, rule, sets, template, members):
        """The properties or quantities of a standard set against its template: name, kind and, for single and enumerated values, type."""
        out = []
        known = {t.Name: t for t in (template.HasPropertyTemplates or ())}
        for p in members:
            t = known.get(p.Name)
            if t is None:
                out.append(self.finding(rule, sets, p.Name, "%s is not a %s of %s" % (p.Name, "quantity" if rule == "QTY001" else "property", sets.Name)))
                continue
            kind = RULE_PROPERTY_KINDS.get(str(getattr(t, "TemplateType", None) or ""))
            if kind and not p.is_a(kind):
                out.append(self.finding(rule, sets, p.Name, "%s.%s is an %s; the template has an %s" % (sets.Name, p.Name, p.is_a(), kind), p.Name + ":kind"))
            elif p.is_a("IfcPropertySingleValue") and p.NominalValue is not None and getattr(t, "PrimaryMeasureType", None) and not p.NominalValue.is_a(t.PrimaryMeasureType):
                out.append(self.finding(rule, sets, p.Name, "%s.%s is an %s; the template has an %s" % (sets.Name, p.Name, p.NominalValue.is_a(), t.PrimaryMeasureType), p.Name + ":type"))
            elif p.is_a("IfcPropertyEnumeratedValue") and getattr(t, "Enumerators", None) is not None:
                allowed = {str(getattr(v, "wrappedValue", v)).strip() for v in (t.Enumerators.EnumerationValues or ())}
                wrong = [getattr(v, "wrappedValue", v) for v in (p.EnumerationValues or ()) if str(getattr(v, "wrappedValue", v)).strip() not in allowed]
                if wrong:
                    out.append(self.finding(rule, sets, p.Name, "%s.%s takes %s, not %s" % (sets.Name, p.Name, ", ".join(sorted(map(str, allowed))), ", ".join(map(str, wrong))), p.Name + ":value"))
        return out

    # -- QTY001 Standard quantity sets
    def qty001(self, e):
        name = str(getattr(e, "Name", None) or "")
        if not name.startswith("Qto_") or self.templates is None:
            return []
        template = self.templates.get_by_name(name)
        if template is None:
            return [self.finding("QTY001", e, "Name", "%s is not a standard quantity set of %s; a set of your own has a name without Qto_" % (name, self.family))]
        out = self.members("QTY001", e, template, list(getattr(e, "Quantities", None) or ()))
        if getattr(e, "MethodOfMeasurement", None) != "BaseQuantities":
            out.append(self.finding("QTY001", e, "MethodOfMeasurement", "%s has MethodOfMeasurement %r; a standard quantity set has 'BaseQuantities'" % (name, getattr(e, "MethodOfMeasurement", None))))
        occurrences, types = self.related(e)
        for o in occurrences:
            out += self.applies("QTY001", template, e, o, "occurrence")
        for o in types:
            out += self.applies("QTY001", template, e, o, "type")
        return out

    # -- SPS005 Simultaneous spatial relationships
    def sps005(self, e):
        if not e.is_a("IfcElement"):
            return []
        held = [a for a in ("Nests", "Decomposes", "ContainedInStructure", "AdheresToElement", "VoidsElements") if getattr(e, a, None)]
        if len(held) == 1:
            return []
        if held == ["Nests", "ContainedInStructure"] and not e.is_a("IfcFeatureElement"):
            return [self.conflict("SPS005", e, "is nested in another element and contained in a storey as well")]
        return [self.finding("SPS005", e, "ContainedInStructure", "%s is held by %s; it must have exactly one of the relations nesting, aggregation, containment, adherence and voiding" % (e.is_a(), " and ".join(held) or "nothing"), "relations")]

    def conflict(self, rule, e, what):
        """The finding on a nested element that no model can avoid: SPS005 and SPS007 contradict each other there."""
        return dict(self.finding(rule, e, "Nests", "%s %s. buildingSMART's rules SPS005 and SPS007 contradict each other for a nested element, so no nested element can meet both "
                                 "(ifc-gherkin-rules issue 497). The model is not at fault; the validation service still reports it as an error" % (e.is_a(), what), "nested"), level="info", conflict=True)

    # -- SPS007 Spatial containment
    def sps007(self, e):
        # The containment through the inverse ContainedInStructure, as the rule reads it: a spatial element that a file puts in an
        # IfcRelContainedInSpatialStructure has no such inverse, and the rule does not see it.
        within = [r.RelatingStructure for r in (getattr(e, "ContainedInStructure", None) or ())]
        held = any(s.is_a("IfcSpatialStructureElement") for s in within)
        if e.is_a("IfcGrid") or e.is_a("IfcAnnotation"):
            if e.is_a("IfcAnnotation") and any(r.RelatingObject.is_a("IfcAnnotation") for r in (getattr(e, "Nests", None) or ())):
                return []
            return [] if held else [self.finding("SPS007", e, "ContainedInStructure", "%s is not contained in a spatial structure element (a storey)" % e.is_a())]
        if e.is_a("IfcElement"):
            out = []
            parts = [r for r in (getattr(e, "Decomposes", None) or ())]
            if not e.is_a("IfcFeatureElement") and not parts and not held and getattr(e, "Nests", None) and not within:
                out.append(self.conflict("SPS007", e, "is nested in another element and contained in no storey"))
            elif not e.is_a("IfcFeatureElement") and not parts and not held:
                out.append(self.finding("SPS007", e, "ContainedInStructure", "%s is neither contained in a spatial structure element nor part of another element" % e.is_a()))
            if within and any(r.is_a("IfcRelAggregates") and r.RelatingObject.is_a("IfcElement") for r in parts):
                out.append(self.finding("SPS007", e, "ContainedInStructure", "%s is part of another element and must not be contained in a spatial structure as well" % e.is_a(), "part"))
            return out
        if within:
            return [self.finding("SPS007", e, "ContainedInStructure", "%s is no element and must not be contained in a spatial structure; aggregate it instead" % e.is_a())]
        return []

    # -- OJT001 Object predefined type (IFC4 and IFC4.3)
    def ojt001(self, e):
        out = []
        pt = getattr(e, "PredefinedType", None)
        if e.is_a("IfcTypeObject"):
            if pt == "USERDEFINED" and hasattr(e, "ElementType") and not str(e.ElementType or "").strip():
                out.append(self.finding("OJT001", e, "ElementType", "the type is USERDEFINED without an ElementType to name it"))
            return out
        typed = [r.RelatingType for r in (getattr(e, "IsTypedBy", None) or ())]
        if not typed and pt == "USERDEFINED" and not str(getattr(e, "ObjectType", None) or "").strip():
            out.append(self.finding("OJT001", e, "ObjectType", "the element is USERDEFINED without an ObjectType to name it"))
        for t in typed:
            tpt = getattr(t, "PredefinedType", None)
            if tpt and not str(tpt).startswith("NOTDEFINED") and pt is not None:
                out.append(self.finding("OJT001", e, "PredefinedType", "the element has PredefinedType %s while its type %s #%d has %s; the element's stays empty" % (pt, t.is_a(), t.id(), tpt)))
        return out

    # -- PJS003 Globally unique identifiers
    def pjs003(self, e):
        g = getattr(e, "GlobalId", None)
        if not isinstance(g, str):
            return [self.finding("PJS003", e, "GlobalId", "the GlobalId is missing")]
        out = []
        if len(g) != 22:
            out.append(self.finding("PJS003", e, "GlobalId", "the GlobalId %r has %d characters, not 22" % (g, len(g)), "length"))
        if any(c not in RULE_GUID_CHARS for c in g):
            out.append(self.finding("PJS003", e, "GlobalId", "the GlobalId %r has characters outside 0-9, A-Z, a-z, _ and $" % g, "chars"))
        if not g[:1] or g[0] not in "0123":
            out.append(self.finding("PJS003", e, "GlobalId", "the GlobalId %r starts with %r, not 0, 1, 2 or 3" % (g, g[:1]), "start"))
        if self.guids.get(g, 0) > 1:
            out.append(self.finding("PJS003", e, "GlobalId", "the GlobalId %s is used by %d instances" % (g, self.guids[g]), "unique"))
        return out

    # -- GRF001, GRF003, GRF005: the model's georeferencing
    def model_level(self):
        out = []
        try:
            out += self.grf001()
            out += self.grf003()
            out += self.grf005()
        except Exception as exc:
            out.append({"level": "warning", "kind": "rule", "rule": None, "ifc_class": None, "id": None, "guid": None, "attribute": None,
                        "message": "the georeferencing rules could not run: %s: %s" % (type(exc).__name__, exc), "_key": "read:model"})
        return out

    @staticmethod
    def operation(op):
        """A coordinate operation's values without its SourceCRS, entities by their step id."""
        def plain(v):
            if hasattr(v, "is_a") and hasattr(v, "id"):
                return ("#", v.id()) if v.id() else (v.is_a(), getattr(v, "wrappedValue", None))
            return v
        info = op.get_info(recursive=False)
        return (op.is_a(),) + tuple(sorted((k, plain(v)) for k, v in info.items() if k not in ("id", "type", "SourceCRS")))

    def grf001(self):
        if self.family != "IFC4X3":
            return []
        contexts = list(self.m.by_type("IfcGeometricRepresentationContext", include_subtypes=False))
        if len(contexts) < 2:
            return []
        sigs = [tuple(sorted((self.operation(op) for op in (getattr(c, "HasCoordinateOperation", None) or ())), key=repr)) for c in contexts]
        if all(s == sigs[0] for s in sigs):
            return []
        odd = next(c for c, s in zip(contexts, sigs) if s != sigs[0])
        return [self.finding("GRF001", odd, "HasCoordinateOperation", "the %d geometric representation contexts do not share one coordinate operation: %s" % (
            len(contexts), ", ".join("#%d %s" % (c.id(), "none" if not s else s[0][0]) for c, s in zip(contexts, sigs))), "model")]

    def grf003(self):
        if self.family == "IFC4" and self.m.by_type("IfcBuilding") and not self.m.by_type("IfcProjectedCRS"):
            return [self.finding("GRF003", self.m.by_type("IfcBuilding")[0], None, "the model has a building but no IfcProjectedCRS", "model")]
        if self.family == "IFC4X3" and self.m.by_type("IfcFacility") and not self.m.by_type("IfcCoordinateReferenceSystem"):
            return [self.finding("GRF003", self.m.by_type("IfcFacility")[0], None, "the model has a facility but no coordinate reference system", "model")]
        return []

    def crs_unit(self, crs):
        """The CRS's horizontal unit in metres: metres for the Nordic codes the app knows, else from its MapUnit; None when unknown."""
        name = str(getattr(crs, "Name", None) or "")
        try:
            if name.upper().startswith("EPSG:") and _cs_crs_facts(name)[0] is not None:
                return 1.0
        except Exception:
            pass
        unit = getattr(crs, "MapUnit", None)
        if unit is None:
            return None
        if unit.is_a("IfcSIUnit"):
            import ifcopenshell.util.unit
            return float(ifcopenshell.util.unit.get_prefix_multiplier(unit.Prefix)) if unit.Prefix else 1.0
        if unit.is_a("IfcConversionBasedUnit") and unit.ConversionFactor is not None:
            factor = float(unit.ConversionFactor.ValueComponent.wrappedValue)
            base = unit.ConversionFactor.UnitComponent
            return factor * (self.crs_unit_of_si(base) or 1.0)
        return None

    @staticmethod
    def crs_unit_of_si(unit):
        import ifcopenshell.util.unit
        return float(ifcopenshell.util.unit.get_prefix_multiplier(unit.Prefix)) if getattr(unit, "Prefix", None) else 1.0

    def grf005(self):
        # The project's unit by the CRS's: the rule had it the other way round at the commit read, and was corrected (buildingSMART's issue 522).
        if self.family == "IFC2X3":
            return []
        import ifcopenshell.util.unit
        out = []
        project = float(ifcopenshell.util.unit.calculate_unit_scale(self.m, "LENGTHUNIT") or 1.0)
        for conv in self.m.by_type("IfcMapConversion"):
            crs = self.crs_unit(conv.TargetCRS) if conv.TargetCRS is not None else None
            if crs is None:
                continue
            scale = getattr(conv, "Scale", None)
            if not scale or float(scale) == 1.0:
                if not math.isclose(crs, project, rel_tol=1e-9):
                    out.append(self.finding("GRF005", conv, "Scale", "the map conversion has no scale, but the project's length unit (%g m) differs from the CRS's (%g m); the rule wants Scale %g" % (project, crs, project / crs)))
            elif not math.isclose(project / crs, float(scale), rel_tol=1e-9):
                out.append(self.finding("GRF005", conv, "Scale", "the map conversion's Scale %g is not the project's length unit (%g m) divided by the CRS's (%g m), %g" % (float(scale), project, crs, project / crs)))
        return out


def _rule_duplicate(coords, tolerance, skip=None):
    """The first pair (i, j) of points closer than the tolerance, the pair `skip` (a closed polyline's ends) excepted; None."""
    n = len(coords)
    if n <= 64:
        for i in range(n):
            for j in range(i + 1, n):
                if (i, j) != skip and math.dist(coords[i], coords[j]) < tolerance:
                    return (i, j)
        return None
    cells = {}
    size = max(tolerance, 1e-12)
    for j, c in enumerate(coords):
        key = tuple(int(math.floor(v / size)) for v in c)
        for near in _rule_neighbours(key):
            for i in cells.get(near, ()):
                if (i, j) != skip and math.dist(coords[i], c) < tolerance:
                    return (i, j)
        cells.setdefault(key, []).append(j)
    return None


def _rule_near_edges(ring, tolerance, most=120):
    """Two edges of a closed ring that are not neighbours and come closer than the tolerance (the rule's precision), as their
    indices; None, also for a ring of more than `most` edges, which shapely's validity alone covers."""
    from shapely.geometry import LineString
    pts = [p for i, p in enumerate(ring) if i == 0 or p != ring[i - 1]]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    n = len(pts)
    if n < 4 or n > most:
        return None
    edges = [LineString([pts[i], pts[(i + 1) % n]]) for i in range(n)]
    for i in range(n):
        for j in range(i + 2, n):
            if i == 0 and j == n - 1:
                continue
            if edges[i].distance(edges[j]) < tolerance:
                return (i, j)
    return None


def _rule_neighbours(key):
    out = [()]
    for k in key:
        out = [o + (k + d,) for o in out for d in (-1, 0, 1)]
    return out


def _rule_curve_points(curve):
    """A profile curve as 2D points in order, for the curves the app can trace: polylines, indexed poly curves (arcs sampled) and
    composite curves of those; None for the others."""
    if curve is None:
        return None
    if curve.is_a("IfcPolyline"):
        return [tuple(float(v) for v in p.Coordinates[:2]) for p in (curve.Points or ())]
    if curve.is_a("IfcIndexedPolyCurve"):
        pts = [tuple(float(v) for v in c[:2]) for c in (curve.Points.CoordList or ())]
        segments = getattr(curve, "Segments", None)
        if not segments:
            return pts
        out = []
        for seg in segments:
            idx = [int(i) - 1 for i in (seg.wrappedValue if hasattr(seg, "wrappedValue") else seg[0])]
            if any(i < 0 or i >= len(pts) for i in idx):
                return None
            run = [pts[i] for i in idx]
            if seg.is_a("IfcArcIndex") and len(run) == 3:
                run = _rule_arc(*run)
            out += run if not out else run[1:]
        return out
    if curve.is_a("IfcCompositeCurve"):
        out = []
        for seg in (curve.Segments or ()):
            part = _rule_curve_points(getattr(seg, "ParentCurve", None))
            if part is None:
                return None
            if getattr(seg, "SameSense", True) is False:
                part = part[::-1]
            out += part if not out else part[1:]
        return out
    return None


def _rule_arc(a, b, c, n=8):
    """An arc through three points as n segments, its ends the points given to the last digit, so that a ring that closes on them is
    closed and does not cross itself there; the three points when they are in line."""
    ax, ay = a
    bx, by = b
    cx, cy = c
    d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
    if abs(d) < 1e-12:
        return [a, b, c]
    ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d
    uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d
    r = math.hypot(ax - ux, ay - uy)
    t0, t1, t2 = (math.atan2(p[1] - uy, p[0] - ux) for p in (a, b, c))
    sweep = (t2 - t0) % (2 * math.pi)
    if (t1 - t0) % (2 * math.pi) > sweep:
        sweep -= 2 * math.pi
    return [a] + [(ux + r * math.cos(t0 + sweep * k / n), uy + r * math.sin(t0 + sweep * k / n)) for k in range(1, n)] + [c]


def _ifc_rules(model, scope=None, limit=RULE_MAX_FINDINGS):
    """The rules on a model (every instance, or the step ids in scope): {"findings": [...], "errors", "warnings", "rules": {code:
    {level, title, count}}, "conflicts", "source"}, errors first, then warnings, and last what no model can avoid (_Rules.conflict)."""
    found = _Rules(model).run(scope)
    return _rule_report(list(found.values()), limit)


def _rule_report(findings, limit=RULE_MAX_FINDINGS):
    findings = sorted(findings, key=lambda f: (("error", "warning", "info").index(f["level"]), str(f.get("rule") or "~"), f.get("id") or 0))
    by_rule = {}
    for f in findings:
        code = f.get("rule") or "read"
        r = by_rule.setdefault(code, {"level": f["level"], "title": RULE_TITLES.get(code), "count": 0})
        r["count"] += 1
    return {"findings": [{k: v for k, v in f.items() if k != "_key"} for f in findings[:limit]], "errors": sum(1 for f in findings if f["level"] == "error"),
            "warnings": sum(1 for f in findings if f["level"] == "warning"), "conflicts": sum(1 for f in findings if f["level"] == "info"), "rules": by_rule, "source": RULE_SOURCE}


def _ifc_max_id(model):
    try:
        return int(model.get_max_id())
    except Exception:
        return max((e.id() for e in model), default=0)


class _IfcGuidCounts:
    """How many instances have a GlobalId, asked of what is known of the open model (Known) instead of counted for all of them (P-3166):
    before a change, or after it with `more` (_IfcTouched.guids)."""

    def __init__(self, known, touched, more=None):
        self.known, self.touched, self.more = known, touched, more or {}

    def get(self, guid, default=None):
        n = self.more.get(guid, 0)
        for i in self.known.holders(guid) if isinstance(guid, str) else ():
            was = self.touched.before(i)
            n += (was[0] if was else self.known.file.by_id(i)[0]) == guid
        return n or default

    def __getitem__(self, guid):
        return self.get(guid, 0)


def _ifc_guids_after(model, touched, facts):
    """How many instances have each GlobalId, in the changed model and in the file (None: not known here; P-2940)."""
    if touched.was is None or touched.known is None:
        return None, None
    return _IfcGuidCounts(touched.known, touched, touched.guids()), _IfcGuidCounts(touched.known, touched)


def _ifc_rules_judge(model, top, touched=(), made=None, guids=None, before_guids=None):
    """The rules' findings on a candidate that its base did not have (_ifc_changeset): the instances the change set added (step ids
    above the base's), the ones it touched with their property and quantity sets and their types are tried, a finding on an instance
    the base has counts only when the base's instance lacks it, and the model-level rules count when the base passed them. `made`: the
    ids of what the change set made (_IfcTouched), without which the whole model is gone through for them. guids: how many instances have
    each GlobalId (_ifc_guids_after), before_guids in the base, counted here when they are not given. top: the base's highest STEP id. A comparison
    (_ifc_against)."""
    scope = {e.id() for e in model if e.id() > top} if made is None else {i for i in made if i > top and _ifc_has(model, i)}  # the ids may start far above the base's own (a guard of a long history)
    for i in touched:
        try:
            e = model.by_id(int(i))
        except Exception:
            continue
        scope.add(e.id())
        for rel in (getattr(e, "IsDefinedBy", None) or ()):
            d = getattr(rel, "RelatingPropertyDefinition", None)
            if d is not None and hasattr(d, "id"):
                scope.add(d.id())
        for rel in (getattr(e, "IsTypedBy", None) or ()):
            scope.add(rel.RelatingType.id())
    candidate = _Rules(model, guids).run(scope)
    old = [f for f in candidate.values() if f.get("id") is not None and f["id"] <= top]
    before = {}
    base = yield
    if old:
        rules = _Rules(base, before_guids)
        for i in {f["id"] for f in old}:
            try:
                for f in rules.of(base.by_id(i)):
                    before[f["_key"]] = f
            except Exception:
                continue
    for f in _Rules(base).model_level():
        before[f["_key"]] = f
    return _rule_report([f for key, f in candidate.items() if key not in before])


_UNIQUE_RULES = {"IfcRoot.UR1": ("GlobalId",), "IfcApplication.UR1": ("ApplicationIdentifier",),
                 "IfcApplication.UR2": ("ApplicationFullName", "Version")}


def _ifc_fault_key(inst, attribute, message):
    """What a fault of the schema check is, the same in a base and its candidate (K46). IfcOpenShell writes the whole instance into some
    of its messages, so an instance that was changed otherwise (a new name, its owner history, one element less in a relationship)
    would have a new fault instead of its old one; and the attribute it gives with those is that of the statement before. A value
    that has to be unique is keyed by the value: which of two that share it is named depends on the order they are read in."""
    message = str(message or "")
    iid = inst.id() if inst is not None else None
    if message.lstrip().startswith("On instance:"):
        rule = re.search(r"^\s*(?:Rule (\S+?):|(IfcGloballyUniqueId base64 validation):)", message, re.M)
        if rule and rule.group(1) in _UNIQUE_RULES and inst is not None:
            return ("unique", rule.group(1)) + tuple(getattr(inst, a, None) for a in _UNIQUE_RULES[rule.group(1)])
        if rule:
            return (iid, rule.group(1) or rule.group(2))
    head, found, value = message.partition("Value:")
    if found and (head.lstrip().startswith("With inverse:") or re.search(r"#\d+=", value)):
        message = head
    return (iid, _ifc_text(attribute), " ".join(message.split()))


def _ifc_express(model):
    """The schema's EXPRESS rules (ifcopenshell.validate with express_rules) as {key: finding}; the attribute names the rule."""
    import ifcopenshell.validate
    logger = ifcopenshell.validate.json_logger()
    ifcopenshell.validate.validate(model, logger, express_rules=True)
    out = {}
    for s in logger.statements:
        if not isinstance(s, dict) or str(s.get("level", "")).lower() != "error":
            continue
        inst = s.get("instance")
        rule = _ifc_text(s.get("attribute"))
        message = " ".join(str(s.get("message", "")).split("\n\n")[0].split())[:300]
        if s.get("type") == "schema":  # the schema check's own faults come first, with no rule of their own
            key = _ifc_fault_key(inst, s.get("attribute"), s.get("message"))
        else:
            key = "%s:%s:%s" % (rule, inst.id() if inst is not None else "model", message if rule is None else "")
        out.setdefault(key, {"level": "error", "kind": "express", "rule": rule, "ifc_class": inst.is_a() if inst is not None else None,
                             "id": inst.id() if inst is not None else None, "guid": getattr(inst, "GlobalId", None) if inst is not None else None,
                             "attribute": rule, "message": message})
    return out


def _ifc_schema_new(base, model, findings, errors, limit=50):
    """_ifc_schema_judge of two models that are both open."""
    return _ifc_against(_ifc_schema_judge(model, _ifc_max_id(base), findings, errors, limit), base)


def _ifc_schema_judge(model, top, findings, errors, limit=50):
    """The core's schema check of the candidate (ChangeSet.findings, all of them) less what the base breaks already, so that a file
    brought in with faults of its own (the same IfcApplication in every owner history, IfcApplication.UR1; a GlobalId that is none)
    can still be changed; the base is checked only when the candidate has errors, and only the instances that have them where the core
    takes a part (P-1996): a fault that is not at the same instance, or at one that shares its GlobalId, is no older one. Returns
    (new findings, new errors, before), before the candidate's faults that the base had: {"errors", "findings"}, each named, for the
    preview to tell (K46). top: the base's highest STEP id. A comparison (_ifc_against)."""
    none = {"errors": 0, "findings": []}

    def at(m, f):
        try:
            return m.by_id(int(f["id"])) if f.get("id") is not None else None
        except Exception:
            return None

    # The base's own instances first: of three that share a GlobalId the one the change set made is the new fault.
    keyed = [(f, _ifc_fault_key(at(model, f), f.get("attribute"), f.get("message", ""))) for f in sorted(findings, key=lambda f: (f.get("id") or 0) > top)] if errors else []
    base = yield
    if not errors:
        return findings[:limit], errors, none
    check = _ChangeSet(base).findings
    part = {"ids": sorted({f["id"] for f in findings if f.get("level") == "error" and f.get("id") is not None})}
    own = check(limit=10 ** 9, **(part if "ids" in inspect.signature(check).parameters else {}))[0]
    if any(f.get("id") is None and str(f.get("message", "")).startswith("validation failed") for f in own):
        return findings[:limit], errors, none
    had = {}
    for f in own:
        if f.get("level") == "error":
            key = _ifc_fault_key(at(base, f), f.get("attribute"), f.get("message", ""))
            had[key] = had.get(key, 0) + 1
    new, old = [], []
    for f, key in keyed:
        if f.get("level") != "error" or not had.get(key):
            new.append(f)
            continue
        if key[0] == "unique":
            had[key] -= 1
        old.append(dict(f, name=_ifc_text(getattr(at(base, f), "Name", None))))
    return new[:limit], sum(1 for f in new if f.get("level") == "error"), {"errors": len(old), "findings": old[:10]}


def _ifc_express_new(base, model, limit=20, size=None, ids=None, also=()):
    """_ifc_express_judge of two models that are both open."""
    return _ifc_against(_ifc_express_judge(model, limit, size, ids, also), base)


def _ifc_express_judge(model, limit=20, size=None, ids=None, also=()):
    """The EXPRESS rules at approval: {"ran", "errors", "findings"} with only what the base did not break already (the base is checked
    only when the candidate has findings), or {"ran": false, "note"} for a model above EXPRESS_MAX_ENTITIES or without the rules. In such
    a large model, and in a smaller one that stays open so that the whole file is tried afterwards (P-3166, _ifc_rules_later; the rules of the
    file as a whole then too), the rules are tried on the instances the change set wrote (ids), what refers to them and what they name (also) alone (P-2311, P-2953; the core's broken_rules since
    1.125.0): `partial` {"checked", "instances", "untried"} then says how many that was and which rules, those of the whole file, were not."""
    fault = lambda exc: {"ran": False, "errors": 0, "findings": [], "note": "the schema's rules could not run: %s: %s" % (type(exc).__name__, exc)}  # noqa: E731
    got = found = failed = None
    try:
        size = sum(1 for _ in model) if size is None else size  # the instances, not the highest id, which a guard of a long history raises
        large = size > EXPRESS_MAX_ENTITIES
        if ids or also:
            got = broken_rules(model, ids, also=also, files=not large)
        if got is None and not large:
            found = _ifc_express(model)
        new = []
        for rule, i in got["broken"] if got else ():
            inst = model.by_id(i) if i is not None else None
            new.append({"level": "error", "kind": "express", "rule": rule, "ifc_class": inst.is_a() if inst is not None else None, "id": i, "guid": getattr(inst, "GlobalId", None), "attribute": rule, "message": rule})
    except Exception as exc:
        failed = fault(exc)
    base = yield
    if failed:
        return failed
    try:
        if large or got is not None:
            left = {"ran": False, "errors": 0, "findings": [], "note": "the schema's rules were left out on a model of %d instances" % size}
            if got is None:
                return left
            if new:  # as broken_rules does with the base beside the model
                old = {f["id"]: base.by_id(f["id"]) for f in new if f["id"] is not None and _ifc_has(base, f["id"])}
                broken = _ifc_rules_broken(base, _ifc_where_rules(base.schema_identifier), list(old.values()), values_of=[old[i] for i in sorted(set(old) & {int(i) for i in ids or ()})], files=any(f["id"] is None for f in new), unread=set())
                new = [f for f in new if (f["rule"], f["id"]) not in broken]
            if not large:
                return {"ran": True, "errors": len(new), "findings": new[:limit], "schema": False}
            return {**left, "errors": len(new), "findings": new[:limit], "partial": {"checked": got["checked"], "instances": size, "untried": got["global_rules"]}}
        before = _ifc_express(base) if found else {}
    except Exception as exc:
        return fault(exc)
    new = [f for key, f in found.items() if key not in before]
    return {"ran": True, "errors": len(new), "findings": new[:limit]}


def _ifc_ids_brief(model, path, limit=8):
    """A candidate against an IDS file for the preview: the specifications that fail, each with its name, how many checks fail and
    the first elements with the reason; {"error"} when ifctester cannot read the file or is missing."""
    try:
        import ifctester.reporter
        ids = _ids_open(path)
        _ids_validate(ids, model)
        res = ifctester.reporter.Json(ids).report()
    except Exception as exc:
        return {"file": os.path.basename(str(path)), "error": "%s: %s" % (type(exc).__name__, str(exc)[:200])}
    failed = []
    for spec in res.get("specifications", []):
        bad = [e for req in (spec.get("requirements") or []) for e in (req.get("failed_entities") or [])]
        if spec.get("status") is False or bad:
            failed.append({"name": spec.get("name") or "", "failed": len(bad),
                           "examples": [{"class": e.get("class"), "id": e.get("id"), "name": e.get("name"), "reason": _ifc_clip(e.get("reason"), 160) or None} for e in bad[:3]]})
    return {"file": os.path.basename(str(path)), "specifications": int(res.get("total_specifications") or 0),
            "passed": int(res.get("total_specifications_pass") or 0), "failed": failed[:limit]}


def _ifc_rule_findings(findings, errors, *reports):
    """The schema's findings with the rules' (and the EXPRESS rules') new ones: errors after the schema's, warnings last, and the
    errors counted, so that a rule error blocks approval as a schema error does."""
    head, tail = list(findings), []
    for r in reports:
        if not r:
            continue
        head += [f for f in r.get("findings") or [] if f.get("level") == "error"][:20]
        tail += [f for f in r.get("findings") or [] if f.get("level") != "error"][:10]
        errors += int(r.get("errors") or 0)
    return head + tail, errors


def _ifc_changeset(in_file, changeset_json, out_file, options_json=None):
    """The recipe step "AI-ändring": a change set's operations on the model, checked against the schema and written as IFC.

    Called by the app with the model's IFC file and what the dataset knows of it (`_ifc_given`), or with a whole dataset as a SQLite
    file; also for the preview, which never touches the dataset. Returns the
    report: what was created (with refs), changed and deleted, the schema findings and what the change set broke in the model's
    relationships (new against the base, counted as errors), counts for the log, the changes of
    existing instances in Dataregium's proposal form (`proposal`), `notes` about what an operation could not do in the
    file's schema (the map conversion in IFC2X3), each element the change set made or changed given its own owner history (ADDED
    or MODIFIED by the app, owned by a neutral user), and the candidate's `topology` (_ifc_topology) on the storeys of the walls the
    change set created, changed or deleted, or {"error"} when it could not be computed, and `steps`: what each step, and the work
    after the steps (step 0), did in IFC (ifc-model-ops's step_log: the classes it made, and the elements it created, changed and
    deleted), `guid_changes`, the base's objects that have another GlobalId now or are gone (guid null), and `losses`, what
    IfcOpenShell did not read of the file and the new version therefore lacks (_ifc_read_loss).

    Also `rules`, buildingSMART's rules on what the change set made or changed (_ifc_rules_judge: the new findings carry their rule
    among the findings, errors counted and warnings apart). options_json (optional): {"express": true} runs the schema's EXPRESS rules
    as well, at approval (`express`, _ifc_express_judge; new errors counted), {"ids": path} tries the candidate against an IDS file
    (`ids`, _ifc_ids_brief; not counted as errors), and {"changeset_id": id} derives the GlobalIds the steps make from the change
    set's id (ifc-model-ops's derived_global_id), so that the preview and the approval give the same ones. {"libraries": {key:
    {path, name, uri, version, date}}} opens the libraries the steps name (append_type and update_type, fas 4): each a model
    dataset of the workspace as a SQLite file at path, its original IFC file given to the core under the key the steps use
    (_ifc_libraries). {"written": {core, named, kept}} is a replay (P-1357): what the steps named when they were first applied, by which
    version of the core, and the highest STEP id before the replay's first step; without kept this step is that first one. The report's
    own `written` ({core, named}) is what the recipe step keeps for its next replay, and `top` the highest STEP id before the steps.
    `before` ({errors, findings}) are the schema's faults that what the change set touched had already in the base; they block nothing.
    `wrote` tells how the file was written (P-2312): {"rows": how many rows were written anew}, the others being the file's own, or {"whole": why
    the whole model was}.
    The file is read once (P-2979): what the comparisons need of the changed model is taken from it first, then every change is taken back
    (_IfcTouched.back, which proves it row by row), and the same model is the base they compare with. Only a model that cannot be told to be the
    base again is read anew.
    {"keep": true} (a preview) leaves the model open for the next change of the same file, or of the file that this change gives when it is
    approved ({"follows": token} says that the file is the one that the report with this `kept.token` came with; _ifc_carry_on), and `kept` tells
    whether it was there already (`used`) and is left (`left`); the report and the file are the same either way.
    `times` tells the seconds each part of the work took (P-1845): open and known (only when the file is read; `whole` then says why it was not
    opened row by row, P-3199), read, steps, schema, write, back, reread (only when the file is read anew), losses,
    relations, rules, near, express, proposal and rest.
    `near` is what the page tries for clashes at once (_ifc_near_judge; P-3029, P-3040).
    {"topology": false} leaves the topology out, for who does not show it: it takes as long as all the rest of a change in a large model (P-3167).
    """
    _ifc_changeset_drop()
    return _ifc_changeset_told(_ifc_changeset_run(in_file, changeset_json, out_file, json.loads(options_json or "{}")))


#: The change whose file is written and whose checks are left (_ifc_changeset_first): its `run` and its `token`. Never more than one.
_ifc_changeset_begun = {}


def _ifc_changeset_told(run):
    """A run of _ifc_changeset_run to its end: the report."""
    try:
        while True:
            next(run)
    except StopIteration as done:
        return done.value


def _ifc_changeset_first(in_file, changeset_json, out_file, options_json=None):
    """_ifc_changeset as far as the file and what the picture is drawn by (B-437, P-3167): {"begun": token, created, changed, deleted, steps, notes,
    shape, ...}. The checks are left, and nothing is said of them: _ifc_changeset_rest gives the report, unless another change came before it, which has its own.
    A change whose file had to be written whole is done to its end at once, and answers as _ifc_changeset does."""
    _ifc_changeset_drop()
    run = _ifc_changeset_run(in_file, changeset_json, out_file, dict(json.loads(options_json or "{}"), first=True))
    try:
        said = next(run)
    except StopIteration as done:
        return done.value
    token = os.urandom(16).hex()
    _ifc_changeset_begun.update(run=run, token=token)
    return json.dumps(dict(said, begun=token), ensure_ascii=False, default=str)


def _ifc_changeset_rest(token):
    """The report of the change that _ifc_changeset_first began; "null" when another came in its way."""
    if not token or _ifc_changeset_begun.get("token") != token:
        return "null"
    run = _ifc_changeset_begun["run"]
    _ifc_changeset_begun.clear()
    return _ifc_changeset_told(run)


def _ifc_changeset_drop():
    """The checks that were left are not wanted: the model is taken back, and is there for the next change."""
    run = _ifc_changeset_begun.get("run")
    _ifc_changeset_begun.clear()
    if run is not None:
        run.close()


def _ifc_changeset_run(in_file, changeset_json, out_file, opts):
    """The work of _ifc_changeset. With opts["first"] it stops once, when the file is written and before anything of it is tried."""
    times, clock = {}, [time.perf_counter()]

    def lap(name):
        now = time.perf_counter()
        times[name] = round(times.get(name, 0) + now - clock[0], 2)
        clock[0] = now

    file_name, source, known = _ifc_given(in_file, os.path.join(os.path.dirname(out_file), "changeset-in.ifc"))
    # The model of the preview before, when it was of this very file: taken back to it, it is changed anew (P-2312).
    kept_key = None
    if opts.get("keep") or _ifc_open_kept:  # the page says the file's sum when it has it, which takes a moment of a large one here
        kept_key = (opts["sum"], os.path.getsize(source), known) if opts.get("sum") else _ifc_file_key(source, known)
    model = None
    if _ifc_open_kept.get("key") != kept_key and _ifc_follows(opts.get("follows"), os.path.getsize(source)):
        _ifc_open_kept["key"] = kept_key
    facts = {}  # what is the same for every change of this file
    if _ifc_open_kept.get("key") == kept_key and kept_key is not None:
        facts = _ifc_open_kept.get("facts") or facts
        model, _SPF_RECODED[0] = _ifc_open_kept["base"], _ifc_open_kept["recoded"]
    opened = int(model is not None)
    later = _ifc_open_kept.get("source")
    if later and os.path.exists(later):
        os.remove(later)
    _ifc_open_kept.clear()
    if model is None:
        gc.collect()
        lap("read")
        model = _ifc_open_lazily(source, bool(opts.get("keep")))
        lap("open")
        times["opening"] = dict(_SPF_OPENING)
        if _SPF_LAZILY[0]:
            times["whole"] = _SPF_LAZILY[0]
    if opts.get("keep") and "known" not in facts:
        facts["known"] = _ifc_known(model, source)
        lap("known")
    recoded = _SPF_RECODED[0]
    touched = _IfcTouched(model, facts.get("known"))
    model = _ifc_hold_ids(model, known)

    def text(path=source):
        with open(path, "rb") as fh:
            return fh.read()
    ops = json.loads(changeset_json or "[]")
    # The change set's own owner history (phase 3 e): what it made ADDED and what it changed MODIFIED, by the app at this time, owned
    # by a neutral user that names no person (ifc-model-ops's stamp_history), as the app's new models are (_ifc_new_owner).
    app = {"identifier": "Dataspatium", "name": "Dataspatium", "version": str(_state.get("version") or "0")[:255], "developer": "Dataspatium"}
    libraries = _ifc_libraries(opts.get("libraries"), os.path.dirname(out_file))
    top = int(model.get_max_id() or 0)
    written = opts.get("written")
    if written is not None:
        written = {"core": written.get("core"), "named": written.get("named"), "kept": top if written.get("kept") is None else written["kept"]}
    given = {"changeset_id": opts.get("changeset_id") or None, "history": {"application": app, "time": int(time.time())}, "written": written}
    cs = _ChangeSet(model, libraries=libraries, defer=True, known=facts.get("known"), touched=touched if "known" in facts else None, **given)
    again = {"given": given, "steps": changeset_json, "known": known, "file": file_name}
    days = _ifc_given_days(cs)
    lap("read")
    try:
        cs.apply(ops)
    except Exception:
        # A step that could not be done changes nothing: the model, taken back, is there for the next try (P-2979).
        touched.let_go()
        if opts.get("keep") and touched.back() == "same":
            _ifc_open_kept.update(key=kept_key, base=model, recoded=recoded, facts=facts)
        raise
    _ifc_keep_guard(model)
    lap("steps")
    cs.notes.extend(_ifc_span_notes(cs, days, ops))
    note = _ifc_crs_note(model) if cs.created else None
    if note:
        cs.notes.append(note)
    _app_header(model, file_name)
    # Only the rows that the steps touched are written anew (P-2312); a file that cannot be is written whole. Both without what the steps left
    # loose in the model (defer; P-2125).
    touched.let_go()
    rows = _IfcRows(model, touched, getattr(cs, "_loose", None), facts.get("places"))
    pieces = {}  # with opts["pieces"] the page gets what came and went, and no file as large as the model is written here
    if not rows.write(source, None if opts.get("pieces") else out_file):
        cs.write(out_file)
    elif opts.get("pieces"):
        _ifc_pieces(rows.splices, out_file)
        pieces = {"pieces": source}
    facts["places"] = rows.places if rows.why is None else None
    if rows.why is None and opts.get("keep") and given["changeset_id"] and not opts.get("libraries"):
        again.update(rows=_ifc_touched_rows(rows, touched), size=os.path.getsize(source) + sum(len(new) - gone for _, gone, new in rows.splices), token=os.urandom(16).hex())  # never another change's
        again["places"] = rows.places and rows.places.after(rows, rows.size())
    lap("write")
    shape = None
    if opts.get("shape"):
        # The picture alone rests on it: what goes wrong has the whole file drawn.
        try:
            loose = rows.loose
            shape = _ifc_shape(model, touched, {i for i in touched.old | touched.made if loose is not None and i < len(loose) and loose[i]})
        except Exception as exc:
            shape = {"whole": "%s: %s" % (type(exc).__name__, exc)}
        lap("shape")
    renamed = _ifc_schema_changed(source, out_file)
    if renamed:
        cs.notes.append("the file says %s, which IFC 4.3 was called before it was approved as %s; the changed file says that" % tuple(renamed))
    if opts.get("first") and rows.why is None:
        try:
            yield {"times": dict(times), "file": file_name, "entities": rows.size(), "operations": len(ops), "created": cs.created, "changed": list(cs.changed.values()),
                   "deleted": cs.deleted, "steps": cs.step_log, "notes": cs.notes, "shape": shape, "opened": opened, **pieces}
        except GeneratorExit:
            if opts.get("keep") and touched.back() == "same":
                _ifc_open_kept.update(key=kept_key, base=model, recoded=recoded, facts=facts)
            raise
        clock[0] = time.perf_counter()  # what was done meanwhile is not this change's
    # Only what the steps can have altered is tried, where the core takes a part: what it leaves is as in
    # the base, whose own faults do not count.
    partly = "ids" in inspect.signature(cs.findings).parameters
    if rows.why is None:
        # The rows that were not touched are the file's own: nothing in them is lost, and nothing in them can have altered.
        kept, data, size = _IfcTextIndex(b"DATA;" + b"\n".join(rows.after)), b"DATA;" + b"\n".join(rows.before), rows.size()
        part = {"ids": rows.checked()} if partly else {}
    else:
        kept = _IfcTextIndex(text(out_file))
        data, size = text(), len(kept)
        part = {"ids": _ifc_text_changed(data, kept, kept.classes)} if partly else {}
    try:
        suspects = _ifc_text_suspects(data, kept)
    except Exception as exc:
        suspects = exc
    if rows.why is None and isinstance(suspects, dict):
        suspects["cut"] = False
    data = None
    kept.release()
    lap("losses")
    findings, errors = cs.findings(limit=10 ** 9, **part)
    changed_ids = part.get("ids")
    part = None
    plain = rows.why is None
    failed = {"near": lambda exc: {"error": "%s: %s" % (type(exc).__name__, exc)},
              "rules": lambda exc: {"findings": [], "errors": 0, "warnings": 0, "rules": {}, "error": "%s: %s" % (type(exc).__name__, exc)},
              "relations": lambda exc: [{"level": "error", "kind": "integrity", "ifc_class": None, "id": None, "attribute": None, "message": "integrity check failed: %s" % exc}],
              "proposal": lambda exc: {"changes": [], "truncated": False, "instances": 0, "unexpressed": {"created": len(cs.created), "deleted": len(cs.deleted), "relations": 0}, "error": str(exc)}}
    judges, told = {}, {}

    def ask(name, start):
        """The first half of a comparison: what it takes of the changed model."""
        try:
            judges[name] = start()
            next(judges[name])
        except Exception as exc:
            if name not in failed:
                raise
            told[name] = failed[name](exc)

    def tell(name):
        """The second half: what it says once it has the base."""
        if name in told or name not in judges:
            return told.get(name)
        try:
            return _ifc_told(judges[name], base)
        except Exception as exc:
            if name not in failed:
                raise
            return failed[name](exc)

    ask("schema", lambda: _ifc_schema_judge(model, touched.top, findings, errors))
    lap("schema")
    ask("relations", lambda: _ifc_integrity_judge(model, changed_ids if plain else None))
    ask("global", lambda: _ifc_global_judge(model))
    lap("relations")
    ask("rules", lambda: _ifc_rules_judge(model, touched.top, [r.get("id") for r in cs.created + list(cs.changed.values())], touched.made, *(_ifc_guids_after(model, touched, facts) if plain else ())))
    lap("rules")
    ask("near", lambda: _ifc_near_judge(model, cs))
    lap("near")
    # A model too large for the EXPRESS rules says so in its preview too, which then holds for the approval (data/ifc-ops).
    if opts.get("express") or size > EXPRESS_MAX_ENTITIES:
        ask("express", lambda: _ifc_express_judge(model, size=size, **({} if size <= EXPRESS_MAX_ENTITIES and "token" not in again else {"ids": rows.written(), "also": changed_ids or ()} if plain else {"ids": changed_ids})))
    lap("express")
    ask("proposal", lambda: cs.proposal(touched if touched.was is not None else None))
    lap("proposal")
    # Only the storeys whose walls the change set touched: a preview of other changes on a large model stays quick.
    storeys = {r.get("storey") for r in cs.created + list(cs.changed.values()) + cs.deleted if str(r.get("ifc_class") or "").startswith(("IfcWall", "IfcCurtainWall"))} if opts.get("topology", True) else None
    try:
        topology = cs.topology_after(storeys) if storeys else []  # what the steps have read of it already is not read again
    except Exception as exc:
        topology = {"error": str(exc) or type(exc).__name__}
    ids = _ifc_ids_brief(model, opts["ids"]) if opts.get("ids") else None
    if plain and touched.was is not None and "elements" in facts:
        elements = facts["elements"] + touched.kinds("IfcElement")
    else:
        elements = len(model.by_type("IfcElement"))
        if plain and touched.was is not None:
            facts["elements"] = elements - touched.kinds("IfcElement")
    elements -= sum(model.by_id(x).is_a("IfcElement") for x in _ifc_placeholders(model))
    # At an approval, what the app's tables are to be mended with; the rows as they were are read of the model taken back.
    part, reached = _ifc_part(model, touched, rows) if opts.get("part") and plain else (None, None)
    lap("rest")
    # The base: the old values for the proposal are the file's, and only what the change set broke counts.
    as_was = touched.back()
    base = model if as_was else None
    lap("back")
    if base is None:
        if touched.was is not None:
            model = cs.m = None
        gc.collect()
        base = _ifc_open_lazily(source)
        lap("reread")
    if plain and isinstance(suspects, dict):
        # The rows name others than themselves: only those that the base lacks are lacking.
        suspects["lacking"] = {i for i in suspects["lacking"] if not _ifc_has(base, i)}
        losses = _ifc_read_loss(suspects, base, lambda: b"DATA;" + b"\n".join(rows.before), kept)
    else:
        losses = _ifc_read_loss(suspects, base, text, kept)
    kept = suspects = None
    lap("losses")
    findings, errors, had = tell("schema")
    lap("schema")
    broken = tell("relations") + tell("global")
    findings = broken[:20] + findings
    # Only an error blocks approval; a warning (a door outside an opening) is shown but counted apart.
    errors += sum(1 for f in broken if f.get("level") == "error")
    lap("relations")
    rules = tell("rules")
    lap("rules")
    express = tell("express")
    if express is not None and express.pop("schema", True) is False:  # the schema's own new faults are told among them, as when the whole file is tried
        own = [{**f, "kind": "express", "rule": f.get("attribute")} for f in findings if f.get("level") == "error" and f not in broken]
        express.update(errors=express["errors"] + len(own), findings=(own + express["findings"])[:20])
    findings, errors = _ifc_rule_findings(findings, errors, rules, express)
    lap("express")
    proposal = tell("proposal")
    lap("proposal")
    near = tell("near")
    lap("near")
    extra = {"near": near, "wrote": {"rows": len(rows.after)} if plain else {"whole": rows.why}, "rules": {k: v for k, v in rules.items() if k != "findings"}, "losses": losses, "before": had}
    if express is not None:
        express["later"] = "token" in again and size <= EXPRESS_MAX_ENTITIES  # the whole file's rules are to be tried (_ifc_rules_later)
        extra["express"] = {k: v for k, v in express.items() if k != "findings"}
    if not opts.get("first"):
        extra.update(pieces)
    if ids is not None:
        extra["ids"] = ids
    if part is not None:
        if reached is not None:
            part["before"] = _ifc_part_text(base, reached)
        extra["part"] = part
    if shape is not None:
        extra["shape"] = shape
    if opts.get("keep"):
        _ifc_open_kept.update(key=kept_key, base=None if as_was == "like" else base, recoded=recoded, facts=facts if as_was == "same" else {}, next=again if as_was == "same" and "rows" in again else None)
        extra["kept"] = {"used": opened, "left": int(as_was != "like"), "token": (_ifc_open_kept["next"] or {}).get("token")}
    lap("rest")
    return json.dumps(dict({"times": times, "elements": elements, "entities": size, "file": file_name, "operations": len(ops),
                            "created": cs.created, "changed": list(cs.changed.values()), "deleted": cs.deleted, "findings": findings, "errors": errors,
                            "proposal": proposal, "notes": cs.notes, "topology": topology, "steps": cs.step_log, "top": top,
                            "written": {"core": _CORE_VERSION, "named": cs.named},
                            "guid_changes": [x for x in cs.guid_changes if not x["ifc_class"].startswith("IfcRel")]}, **extra),
                      ensure_ascii=False, default=str)


def _ifc_given_days(cs):
    """The first and last day somebody gave each work schedule, as the core tells them (given_days), before the steps: {id: {attribute: day}}."""
    return {s.id(): {k: cs.when(getattr(s, k))[:10] for k in cs.given_days(s)} for s in cs.m.by_type("IfcWorkSchedule")}


def _ifc_span_notes(cs, before, ops):
    """A note for each work schedule whose given first or last day the change set moved, since a task starts before it or finishes after
    it (P-3049, P-3084): `before` is _ifc_given_days, as the model was; a schedule that the steps made has the days they gave it."""
    out = []
    asked = [op.get("args") if isinstance(op.get("args"), dict) else op for op in ops if isinstance(op, dict) and op.get("tool") == "create_work_schedule"]
    for s in cs.m.by_type("IfcWorkSchedule"):
        name = _ifc_text(s.Name) or ""
        given = before.get(s.id())
        if given is None:
            mine = next((a for a in asked if str(a.get("name") or "").strip() == name), {})
            given = {k: str(mine[x])[:10] for k, x in (("StartTime", "start"), ("FinishTime", "finish")) if mine.get(x)}
        times = [cs.times(t) for t in cs.every_task(s)] if given else []
        for key, day, said in (("StartTime", min((x["start"][:10] for x in times if x["start"]), default=None),
                                "the work schedule %r starts %s now and not %s as given: a schedule spans its tasks, and the first of them starts then"),
                               ("FinishTime", max((x["finish"][:10] for x in times if x["finish"]), default=None),
                                "the work schedule %r finishes %s now and not %s as given: a schedule spans its tasks, and the last of them finishes then")):
            if given.get(key) and day and day != given[key] and (cs.when(getattr(s, key)) or "")[:10] == day:
                out.append(said % (name, day, given[key]))
    return out


def _ifc_near_judge(model, cs):
    """What a change set may have put in the way of something, for the app's clash engine (analysis/change-clashes): `made` and `moved`,
    the elements it created and those whose place or body it changed, together `tried`; `joined`, pairs of a tried element and one it
    belongs with (its opening's host, its whole and parts, what it is connected to, covers or meets in a port); and `openings`, the
    free space before each door and window that a tried wall or column may stand in, or that is itself new or moved: {id, box: eight
    corners in metres, bottom first and round, others: the walls and columns to try}. A comparison (_ifc_told): the base may be the changed
    model taken back, so all that is asked of the changed one, for whatever may turn out to be tried, is read before it is given."""
    import ifcopenshell.util.element
    import ifcopenshell.util.unit

    def solid(e):
        return e.is_a("IfcElement") and not e.is_a("IfcFeatureElement") and not e.is_a("IfcVirtualElement") and bool(e.Representation or getattr(e, "IsDecomposedBy", None))

    def shape(m, e):
        rep = e.Representation
        return hash(tuple(sorted(str(x) for x in m.traverse(rep) if not x.is_a("IfcStyledItem")))) if rep else None

    def by(records):
        for r in records:
            try:
                e = model.by_id(int(r["id"]))
            except (RuntimeError, KeyError, TypeError, ValueError):
                continue
            if solid(e):
                yield e

    def matrix(e):
        """The axes and the origin of an element's placement, a row each (_cs_placement; the page's IfcOpenShell has no get_local_placement)."""
        return _cs_placement(e.ObjectPlacement) or ((1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (0.0, 0.0, 0.0))

    made = {e.id() for e in by(cs.created)}
    may = {e.id(): e for e in [*by(cs.created), *by(cs.changed.values())]}
    now = {k: (matrix(e), shape(model, e)) for k, e in may.items() if k not in made}

    def with_it(e):
        for x in (getattr(e, "HasOpenings", None) or ()):
            for f in x.RelatedOpeningElement.HasFillings or ():
                yield f.RelatedBuildingElement
        for f in getattr(e, "FillsVoids", None) or ():
            for v in f.RelatingOpeningElement.VoidsElements or ():
                yield v.RelatingBuildingElement
        for r in getattr(e, "Decomposes", None) or ():
            yield r.RelatingObject
            yield from r.RelatedObjects
        yield from ifcopenshell.util.element.get_decomposition(e)
        for a, b in (("ConnectedTo", "RelatedElement"), ("ConnectedFrom", "RelatingElement"), ("CoversElements", "RelatingBuildingElement")):
            for r in getattr(e, a, None) or ():
                yield getattr(r, b, None)
        for r in getattr(e, "HasCoverings", None) or ():
            yield from r.RelatedCoverings
        ports = [r.RelatingPort for r in getattr(e, "HasPorts", None) or ()]
        for r in getattr(e, "IsNestedBy", None) or ():
            ports += [x for x in r.RelatedObjects if x.is_a("IfcPort")]
        for p in ports:
            for q in [r.RelatedPort for r in p.ConnectedTo or ()] + [r.RelatingPort for r in p.ConnectedFrom or ()]:
                for r in getattr(q, "ContainedIn", None) or ():
                    yield r.RelatedElement
                for r in getattr(q, "Nests", None) or ():
                    yield r.RelatingObject

    pairs = {(e.id(), x.id()) for e in may.values() for x in with_it(e) if x is not None and x.id() != e.id() and x.is_a("IfcElement")}
    barrier = lambda e: e.is_a("IfcWall") or e.is_a("IfcCurtainWall") or e.is_a("IfcColumn")
    walls, before = [k for k, e in may.items() if barrier(e)], []
    fills = [r for r in model.by_type("IfcRelFillsElement") if r.RelatedBuildingElement.is_a("IfcDoor") or r.RelatedBuildingElement.is_a("IfcWindow")] if may else []
    every, metre = None, float(ifcopenshell.util.unit.calculate_unit_scale(model) or 1.0) if fills else 1.0
    for r in fills:
        e = r.RelatedBuildingElement
        host = next((v.RelatingBuildingElement for v in r.RelatingOpeningElement.VoidsElements or ()), None)
        width, height = getattr(e, "OverallWidth", None), getattr(e, "OverallHeight", None)
        own = {e.id()} | ({host.id()} if host is not None else set())
        if not width or not height or not (walls or any(x in may for x in own)):
            continue
        if every is None and any(x in may for x in own):
            every = [x.id() for x in model.by_type("IfcElement") if barrier(x)]
        thick = 0.0
        material = ifcopenshell.util.element.get_material(host, should_skip_usage=True) if host is not None else None
        if material is not None and material.is_a("IfcMaterialLayerSet"):
            thick = sum(float(x.LayerThickness or 0) for x in material.MaterialLayers) * metre
        # The host's thickness, whose face the door may stand in, and what must be free before it.
        deep = (thick or 0.4) + (0.5 if e.is_a("IfcDoor") else 0.25)
        away = {x.id() for x in ([host, *ifcopenshell.util.element.get_decomposition(host)] if host is not None else [])} | {e.id()}
        m, box = matrix(e), []
        for z in (0.0, float(height)):
            for x, y in ((0.0, -deep / metre), (float(width), -deep / metre), (float(width), deep / metre), (0.0, deep / metre)):
                box += [round(float(m[0][i] * x + m[1][i] * y + m[2][i] * z + m[3][i]) * metre, 6) for i in range(3)]
        before.append((e.id(), own, box, away))
    base = yield
    moved = set()
    for k, (place, form) in now.items():
        was = base.by_id(k) if _ifc_has(base, k) else None
        if was is None or any(abs(x - y) > 1e-6 for p, q in zip(matrix(was), place) for x, y in zip(p, q)) or shape(base, was) != form:
            moved.add(k)
    tried, openings = made | moved, []
    walls = [k for k in walls if k in tried]
    for k, own, box, away in before:
        others = [x for x in (every if own & tried else walls) if x not in away]
        if others:
            openings.append({"id": k, "box": box, "others": others})
    return {"made": sorted(made), "moved": sorted(moved), "tried": sorted(tried), "joined": sorted(x for x in pairs if x[0] in tried), "openings": openings}


def _ifc_named_file(in_file, changesets_json):
    """What change sets applied before the core kept it (1.82.0) named, a list per change set ([[steps], ...]) read from the model as it
    is now in a dataset file (ifc-model-ops's named_in), for the replay of an old recipe."""
    path = os.path.join(os.path.dirname(in_file), "named-in.ifc")
    try:
        _, model = _ifc_given_model(in_file, path)
    finally:
        if os.path.exists(path):
            os.remove(path)
    return json.dumps([named_in(model, steps) for steps in json.loads(changesets_json)], ensure_ascii=False)


def _ifc_topology_file(in_file, out_file):
    """The topology (_ifc_topology) of the model kept in a dataset file, for the read tool get_topology and the card Topologi in
    Kontrollera: the original IFC is read from the SQLite file, and the JSON list is written to out_file and returned."""
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "topology-in.ifc"))
    text = json.dumps(_ifc_topology(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_open_for(source, known, opts=None):
    """The model of a file kept open for the next change of it (_ifc_open_kept), read if it is not. opts: what the app knows of the file, {"sum" (its
    SHA-256), "follows" (the change that gave it)}. The checks of a change that are under way are let go, and that change is taken back."""
    opts = opts or {}
    _ifc_changeset_drop()
    size = os.path.getsize(source)
    key = (opts["sum"], size, known) if opts.get("sum") else _ifc_file_key(source, known)
    if _ifc_open_kept.get("key") != key and _ifc_follows(opts.get("follows"), size):
        _ifc_open_kept["key"] = key
    if _ifc_open_kept.get("key") != key or _ifc_open_kept.get("base") is None:
        _ifc_let_go()
        gc.collect()
        model = _ifc_open_lazily(source, True)
        _ifc_open_kept.update(key=key, base=model, recoded=_SPF_RECODED[0], facts={"known": _ifc_known(model, source)})
    return _ifc_open_kept["base"]


def _ifc_follows(token, size):
    """Whether the model kept open is, or can be made, what the approved change with that token gave, a file of that size."""
    if not token:
        return False
    after = _ifc_open_kept.get("next") or {}
    return [_ifc_open_kept.get(k) for k in ("carried", "size")] == [token, size] or ([after.get(k) for k in ("token", "size")] == [token, size] and _ifc_carry_on())


def _ifc_open_ahead(in_file, options_json=None):
    """The model is opened before it is changed, while the person draws (data/ifc-ops openAhead)."""
    _, source, known = _ifc_given(in_file, in_file + ".work")
    _ifc_open_for(source, known, json.loads(options_json or "{}"))
    return "true"


@contextlib.contextmanager
def _ifc_reading(in_file, work, options_json):
    """The model of a file for something that is only read of it, kept open for the change that often comes next. Whatever the reading did to it is taken back."""
    _, source, known = _ifc_given(in_file, work)
    model = _ifc_open_for(source, known, json.loads(options_json or "{}"))
    touched = _IfcTouched(model, (_ifc_open_kept.get("facts") or {}).get("known"))
    try:
        yield model
    finally:
        touched.let_go()
        if touched.whole not in (None, "characters") or (touched.old or touched.made) and touched.back() != "same":
            _ifc_let_go()


def _ifc_topology_open(in_file):
    """The model kept open for _ifc_topology_storey, as a preview keeps it (P-2312), so that the next preview of the same file need not read it
    again: {"key" (tells the file), "storeys" (STEP ids), "most" (TOPOLOGY_MAX_WALLS)}. A model that is open already is used as it is."""
    _, source, known = _ifc_given(in_file, os.path.join(os.path.dirname(in_file), "topology-in.ifc"))
    _ifc_open_for(source, known)
    return json.dumps({"key": list(_ifc_open_kept["key"]), "storeys": [s.id() for s in _ifc_open_kept["base"].by_type("IfcBuildingStorey")], "most": TOPOLOGY_MAX_WALLS})


def _ifc_topology_storey(key_json, storey):
    """One storey's topology (_ifc_topology) in the model _ifc_topology_open left open; null when another job has let it go."""
    model = _ifc_open_kept.get("base")
    if model is None or list(_ifc_open_kept["key"]) != json.loads(key_json):
        return "null"
    return json.dumps(_ifc_topology(model, places=[model.by_id(int(storey))]), ensure_ascii=False, default=str)


PARAMETERS_MAX = 200


def _ifc_parameters_file(in_file, ids_json, out_file, options_json=None):
    """The measures edit_element reads of elements (_ChangeSet.parameters), for the read tool get_parameters: ids_json is a JSON list of
    STEP ids or GlobalIds, at most PARAMETERS_MAX; an id the model lacks gives {"id", "error"}. The original IFC is read from the SQLite
    file, nothing is written back, and the JSON list is written to out_file and returned."""
    with _ifc_reading(in_file, os.path.join(os.path.dirname(out_file), "parameters-in.ifc"), options_json) as model:
        cs = _ChangeSet(model)
        out = []
        for ref in (json.loads(ids_json or "[]") or [])[:PARAMETERS_MAX]:
            try:
                e = cs.entity(ref)
                place = _read_place(model, e)
                out.append(dict(cs.parameters(e), **({"place": place} if place is not None else {})))
            except ModelOpsError as exc:
                out.append({"id": ref, "error": str(exc)})
        text = json.dumps(out, ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_copy_brief(cs, e):
    """What it takes to make an element anew in another model (P-433, _ifc_copy_file): its measures (_ChangeSet.parameters), its type,
    whether its body is its type's own (mapped from the type's representation maps, so that an occurrence of the type has the same
    shape), where it stands in the project (metres; the turn about the vertical, and whether it is upright), its storey, its names, its
    own material and property sets as set_properties takes them, and a wall's doors, windows and openings, each in the same form."""
    import ifcopenshell.util.element as el
    out = cs.parameters(e)
    typ = el.get_type(e)
    out["type"] = None if typ is None else {"guid": typ.GlobalId, "name": _ifc_text(typ.Name)}
    reps = [r for r in (e.Representation.Representations if getattr(e, "Representation", None) else ()) if r.RepresentationIdentifier == "Body"]
    items = [i for r in reps for i in r.Items]
    maps = {m.id() for m in (getattr(typ, "RepresentationMaps", None) or ())} if typ is not None else set()
    M = _cs_placement(e.ObjectPlacement) if getattr(e, "ObjectPlacement", None) else None
    out["typed_shape"] = bool(items) and all(i.is_a("IfcMappedItem") and i.MappingSource.id() in maps for i in items)
    if out["typed_shape"]:
        # A mapped item moved or turned on its own is another shape than the type's.
        for i in items:
            t = i.MappingTarget
            o = [float(v) for v in t.LocalOrigin.Coordinates]
            axes = [a and [float(v) for v in a.DirectionRatios] for a in (t.Axis1, t.Axis2, getattr(t, "Axis3", None))]
            plain = all(a is None or (a[k] > 0 and all(abs(v) < 1e-9 for j, v in enumerate(a) if j != k)) for k, a in enumerate(axes))
            if any(abs(v) > 1e-9 for v in o) or not plain or abs(float(t.Scale if t.Scale is not None else 1.0) - 1.0) > 1e-9:
                out["typed_shape"] = False
    if M is not None:
        out["place"] = {"at": [round(M[3][k] * cs.scale, 6) + 0.0 for k in range(3)], "angle": round(math.degrees(math.atan2(M[0][1], M[0][0])), 6) + 0.0, "upright": abs(M[2][2] - 1.0) < 1e-9}
    storey = cs.container(e)
    out["storey"] = storey.GlobalId if storey is not None and storey.is_a("IfcBuildingStorey") else None
    out["part_of"] = next((_ifc_text(r.RelatingObject.Name) or r.RelatingObject.is_a() for r in (getattr(e, "Decomposes", None) or ()) if r.is_a("IfcRelAggregates")), None)
    out["whole"] = next((r.RelatingObject.GlobalId for r in (getattr(e, "Decomposes", None) or ()) if r.is_a("IfcRelAggregates")), None)
    # What a door, a window or an opening sits in, which it goes along with.
    hole = next((r.RelatingOpeningElement for r in (getattr(e, "FillsVoids", None) or ())), None) or (e if getattr(e, "VoidsElements", None) else None)
    out["host"] = next((r.RelatingBuildingElement.GlobalId for r in (getattr(hole, "VoidsElements", None) or ())), None) if hole is not None else None
    out["description"], out["tag"] = _ifc_text(getattr(e, "Description", None)), _ifc_text(getattr(e, "Tag", None))
    layers = el.get_material(typ, should_skip_usage=True) if typ is not None else None
    out["layered"] = layers is not None and layers.is_a("IfcMaterialLayerSet")
    own = el.get_material(e, should_inherit=False)
    out["material"] = _ifc_text(own.Name) if own is not None and own.is_a("IfcMaterial") else None
    # Layers of its own, without a layered type: [material, metres] each, for a type the copy makes of them.
    built = el.get_material(e, should_skip_usage=True, should_inherit=False)
    if not out["layered"] and built is not None and built.is_a("IfcMaterialLayerSet") and all(x.Material is not None and x.LayerThickness for x in built.MaterialLayers):
        out["layers"] = {"name": _ifc_text(built.LayerSetName), "of": [[_ifc_text(x.Material.Name), round(float(x.LayerThickness) * cs.scale, 6)] for x in built.MaterialLayers]}
    # Its own classes; its type's come with the type.
    out["classes"] = [{"system": _ifc_text(system.Name), "edition": _ifc_text(getattr(system, "Edition", None)), "name": _ifc_text(ref.Name), "uri": _ifc_text(getattr(ref, "Location", None)),
                       "code": _ifc_text(getattr(ref, "Identification", None) or getattr(ref, "ItemReference", None))}
                      for ref, system in ((r, _ifc_class_system(r)) for r in _ifc_class_refs(e)) if system is not None and system.Name and ref.Name]
    out["sets"] = [{"name": x["name"], "properties": [{"name": q["name"], "value": q["raw"]} for q in x["properties"] if q.get("raw") is not None]}
                   for x in _ifc_sets_brief(cs.m, e, None) if not x.get("qto") and not x.get("predefined")]
    if getattr(e, "OverallWidth", None) and getattr(e, "OverallHeight", None):
        # A door's or window's own size, which its type is made for; the hole's may be larger.
        out["overall"] = [round(float(e.OverallWidth) * cs.scale, 6), round(float(e.OverallHeight) * cs.scale, 6)]
    if e.is_a("IfcDoor"):
        # How it opens, when it says so itself and its type does not.
        said = [str(getattr(x, "OperationType", None) or "NOTDEFINED").upper() for x in (typ, e)]
        if said[0] == "NOTDEFINED" and said[1] not in ("NOTDEFINED", "USERDEFINED"):
            out["operation"] = said[1]
        elif said[0] == "NOTDEFINED" and said[1] == "USERDEFINED":
            out["operation_own"] = _ifc_text(getattr(e, "UserDefinedOperationType", None)) or ""  # in its own words (P-2121)
    if out.get("kind") != "wall":
        # append_element takes the doors and windows in its holes along (core 1.64.0).
        out["fills"] = [_ifc_text(r.RelatedBuildingElement.Name) or r.RelatedBuildingElement.is_a() for v in (getattr(e, "HasOpenings", None) or ()) for r in (getattr(v.RelatedOpeningElement, "HasFillings", None) or ())]
    if out.get("kind") == "wall":
        out["base"] = round(float(cs.wall_form(e)["base"]) * cs.scale, 6) + 0.0  # its underside above its placement
        out["openings"] = []
        for rel in (getattr(e, "HasOpenings", None) or ()):
            hole = rel.RelatedOpeningElement
            fill = next((r.RelatedBuildingElement for r in (getattr(hole, "HasFillings", None) or ())), None)
            out["openings"].append(_ifc_copy_brief(cs, fill if fill is not None else hole))
    return out


def _ifc_copy_file(in_file, ids_json, out_file):
    """The elements (ids_json, a JSON list of STEP ids or GlobalIds, at most PARAMETERS_MAX) as _ifc_copy_brief gives them, and the
    model's storeys with their origins and turns in the project, in metres, so that a place in one model's storey can be told in
    another's: for data/model-copy. Nothing is written back; the JSON is written to out_file and returned."""
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "copy-in.ifc"))
    cs = _ChangeSet(model)
    storeys = []
    for s in sorted(model.by_type("IfcBuildingStorey"), key=lambda x: (_topo_elevation(x, cs.scale), x.id())):
        M = _cs_placement(s.ObjectPlacement) if s.ObjectPlacement else None
        if M is not None:
            storeys.append({"guid": s.GlobalId, "name": _ifc_text(s.Name), "at": [round(M[3][k] * cs.scale, 6) + 0.0 for k in range(3)], "angle": round(math.degrees(math.atan2(M[0][1], M[0][0])), 6) + 0.0})
    elements = []
    for ref in (json.loads(ids_json or "[]") or [])[:PARAMETERS_MAX]:
        try:
            elements.append(_ifc_copy_brief(cs, cs.entity(ref)))
        except ModelOpsError as exc:
            elements.append({"id": ref, "error": str(exc)})
    text = json.dumps({"schema": model.schema, "storeys": storeys, "elements": elements}, ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_material_brief(cs, e):
    """An element's material as the inspector shows it, or None: {"kind": "material", "name", "category"} for one IfcMaterial,
    {"kind": "layers", "name", "layers": [[material, thickness in metres]]} for a layer set (through its usage),
    {"kind": "profiles"|"constituents"|"list", "name", "parts": [material]} for the others, each with "from_type": whether it comes
    from the element's type (a layer set: the type has the set the element's usage uses) and "type": the type's name."""
    import ifcopenshell.util.element as el
    try:
        m = el.get_material(e, should_skip_usage=True)
        own = el.get_material(e, should_skip_usage=True, should_inherit=False)
    except Exception:
        return None
    if m is None:
        return None
    name = lambda x: _ifc_text(getattr(x, "Name", None)) if x is not None else None  # noqa: E731
    try:
        typ = el.get_type(e)
        given = el.get_material(typ, should_skip_usage=True) if typ is not None else None
    except Exception:
        typ, given = None, None
    # A layer set sits on the type and its usage on the element (IFC 4.3): it comes from the type when the type has the same set.
    out = {"from_type": own is None or (given is not None and given.id() == m.id()), "type": name(typ)}
    if m.is_a("IfcMaterial"):
        out.update(kind="material", name=name(m), category=_ifc_text(getattr(m, "Category", None)))
    elif m.is_a("IfcMaterialLayerSet"):
        out.update(kind="layers", name=_ifc_text(m.LayerSetName),
                   layers=[[name(x.Material), round(float(x.LayerThickness or 0) * cs.scale, 4)] for x in (m.MaterialLayers or [])])
    elif m.is_a("IfcMaterialProfileSet"):
        out.update(kind="profiles", name=name(m), parts=[name(x.Material) for x in (m.MaterialProfiles or [])])
    elif m.is_a("IfcMaterialConstituentSet"):
        out.update(kind="constituents", name=name(m), parts=[name(x.Material) for x in (m.MaterialConstituents or [])])
    elif m.is_a("IfcMaterialList"):
        out.update(kind="list", name=None, parts=[name(x) for x in (m.Materials or [])])
    else:
        return None
    return out


def _ifc_class_refs(x):
    """The classification references associated with an object or a type (IfcRelAssociatesClassification), in the file's order."""
    return [r.RelatingClassification for r in (getattr(x, "HasAssociations", None) or ())
            if r.is_a("IfcRelAssociatesClassification") and r.RelatingClassification is not None
            and r.RelatingClassification.is_a("IfcClassificationReference")]


def _ifc_class_system(ref):
    """The IfcClassification of a reference, past the references it may hang under (a hierarchy of the same system)."""
    source = ref.ReferencedSource
    for _ in range(16):
        if source is None or not source.is_a("IfcClassificationReference"):
            break
        source = source.ReferencedSource
    return source if source is not None and source.is_a("IfcClassification") else None


def _ifc_classes_brief(e, typ):
    """An element's classes as the inspector shows them: its own references, then its type's in the systems it has none of its own
    in (IFC 4.3: the type's class holds for its occurrences, and an occurrence's own goes first), each by system and code. Each is
    {"system", "edition", "code", "name", "from_type"}; the code is Identification, ItemReference in IFC2X3."""
    def brief(ref, from_type):
        system = _ifc_class_system(ref)
        code = getattr(ref, "Identification", None) if hasattr(ref, "Identification") else getattr(ref, "ItemReference", None)
        return {"system": _ifc_text(system.Name) if system is not None else None,
                "edition": _ifc_text(getattr(system, "Edition", None)) if system is not None else None,
                "code": _ifc_text(code), "name": _ifc_text(ref.Name), "from_type": from_type}
    own = _ifc_class_refs(e)
    mine = {s.id() for s in (_ifc_class_system(r) for r in own) if s is not None}
    inherited = []
    for r in _ifc_class_refs(typ) if typ is not None else []:
        system = _ifc_class_system(r)
        if system is None or system.id() not in mine:
            inherited.append(r)
    order = lambda x: (str(x["system"] or "").lower(), str(x["code"] or ""), str(x["name"] or ""))  # noqa: E731
    return sorted((brief(r, False) for r in own), key=order) + sorted((brief(r, True) for r in inherited), key=order)


def _ifc_material_classes_brief(e):
    """The classes of an element's materials (core 1.8.0: IfcExternalReferenceRelationship from an IfcClassificationReference), as
    {"materials": [name], "classes": [{"material", "system", "edition", "code", "name"}]}: the names of the materials its material
    holds (one material, a set's layers, profiles or constituents, a list), each once, and each such material's classes by system and
    code. IFC2X3 has no place for a material's class, so its classes are none."""
    names, classes = [], []
    for name, x in _ifc_material_entities(e):
        names.append(name)
        for rel in getattr(x, "HasExternalReferences", None) or ():
            ref = rel.RelatingReference
            if ref is None or not ref.is_a("IfcClassificationReference"):
                continue
            system = _ifc_class_system(ref)
            classes.append({"material": name, "system": _ifc_text(system.Name) if system is not None else None,
                            "edition": _ifc_text(getattr(system, "Edition", None)) if system is not None else None,
                            "code": _ifc_text(getattr(ref, "Identification", None)), "name": _ifc_text(ref.Name)})
    classes.sort(key=lambda c: (c["material"].lower(), str(c["system"] or "").lower(), str(c["code"] or ""), str(c["name"] or "")))
    return {"materials": names, "classes": classes}


def _ifc_profile_classes_brief(e):
    """The classes of an element's profiles (core 1.22.0: IfcExternalReferenceRelationship from an IfcClassificationReference, the
    profile's HasExternalReference), as {"profiles": [name], "classes": [{"profile", "system", "edition", "code", "name"}]}: the
    named profiles (ProfileName) of its material profile set and of the extrusions of its own or its type's body, each once, and
    each such profile's classes by system and code. IFC2X3 has no place for a profile's class, so its classes are none."""
    import ifcopenshell.util.element as el
    found = []
    try:
        m = el.get_material(e, should_skip_usage=True)
    except Exception:
        m = None
    if m is not None and m.is_a("IfcMaterialProfileSet"):
        found += [x.Profile for x in (m.MaterialProfiles or []) if x.Profile is not None]
    try:
        typ = el.get_type(e) if e.is_a("IfcObject") else None
    except Exception:
        typ = None

    def swept(item, depth=0):
        if item is None or depth > 4:
            return
        if item.is_a("IfcSweptAreaSolid") and item.SweptArea is not None:
            found.append(item.SweptArea)
        elif item.is_a("IfcMappedItem") and item.MappingSource is not None:
            for x in item.MappingSource.MappedRepresentation.Items or ():
                swept(x, depth + 1)
        elif item.is_a("IfcBooleanResult"):
            swept(item.FirstOperand, depth + 1)
    shape = getattr(e, "Representation", None)
    for rep in (shape.Representations if shape is not None else ()) or ():
        for item in rep.Items or ():
            swept(item)
    for rmap in (getattr(typ, "RepresentationMaps", None) or ()) if typ is not None else ():
        for item in rmap.MappedRepresentation.Items or ():
            swept(item)
    names, classes, seen = [], [], set()
    for x in found:
        name = _ifc_text(getattr(x, "ProfileName", None))
        if not name or name in seen:
            continue
        seen.add(name)
        names.append(name)
        for rel in getattr(x, "HasExternalReference", None) or ():
            ref = rel.RelatingReference
            if ref is None or not ref.is_a("IfcClassificationReference"):
                continue
            system = _ifc_class_system(ref)
            classes.append({"profile": name, "system": _ifc_text(system.Name) if system is not None else None,
                            "edition": _ifc_text(getattr(system, "Edition", None)) if system is not None else None,
                            "code": _ifc_text(getattr(ref, "Identification", None)), "name": _ifc_text(ref.Name)})
    classes.sort(key=lambda c: (c["profile"].lower(), str(c["system"] or "").lower(), str(c["code"] or ""), str(c["name"] or "")))
    return {"profiles": names, "classes": classes}


def _ifc_array_facts(cs, e):
    """array_facts of the row or the grid an element is of: what the IfcElementAssembly itself holds, or the elements of the group
    (IfcGroup) the element is in, with that group as "holder" {id, name}, since a group is not chosen in the view; None for none."""
    if e.is_a("IfcElementAssembly"):
        holders = [e]
    else:
        holders = [r.RelatingGroup for r in getattr(e, "HasAssignments", None) or () if r.is_a("IfcRelAssignsToGroup")]
        holders = [g for g in holders if g is not None and g.is_a() == "IfcGroup"]
    for holder in holders:
        try:
            got = cs.array_facts(holder)
        except Exception:
            continue
        if not got.get("count"):
            continue
        if holder != e:
            if got["count"] * got["rows"]["count"] < 2:
                continue
            got["holder"] = {"id": holder.id(), "name": _ifc_text(holder.Name)}
        return got
    return None


def _ifc_face_facts(cs, e, typ, occurrences):
    """face_facts of an element, or of its type with that type as "holder" {id, name, occurrences} when the element shows the type's
    shape, whose faces are coloured there for every element of the type; {"note"} for a body without faces of its own, None for what
    has no body."""
    if not e.is_a("IfcProduct") or getattr(e, "Representation", None) is None:
        return None
    def told(x, body):
        # An IfcIndexedColourMap has one opacity for all its faces, which the form needs to show a change that waits.
        if len(body) == 1 and not body[0].is_a("IfcFacetedBrep"):
            x = dict(x, one_opacity=True)
        # A picture on a face set covers the colours of its faces, which the form says.
        try:
            covered = any(getattr(i, "HasTextures", None) for i in body)
        except Exception:
            covered = False
        return dict(x, pictured=True) if covered else x

    try:
        got = cs.face_facts(e.id())
        items = [i for r in e.Representation.Representations if r.RepresentationIdentifier == "Body" for i in r.Items or ()]
        if "note" not in got:
            return told(got, items)
        if typ is None:
            return got
        if not items or not all(i.is_a("IfcMappedItem") for i in items):
            return got
        shared = cs.face_facts(typ.id())
    except Exception:
        return None
    if "note" in shared:
        return shared
    shared = told(shared, [i for x in typ.RepresentationMaps or () for i in x.MappedRepresentation.Items or ()])
    return dict(shared, holder={"id": typ.id(), "guid": typ.GlobalId, "name": _ifc_text(typ.Name), "occurrences": occurrences})


def _ifc_edit_file(in_file, ref, out_file, options_json=None):
    """What the inspector's Ändra (phase 3 a) needs of one element of the model kept in a dataset file: what edit_element reads of it
    (_ChangeSet.parameters), the types of the model it may take (a wall's wall types, a slab's slab types: id, GlobalId and name, by
    name), the property and quantity set templates of its class and PredefinedType and of its type's, each with where its set may go
    (_ifc_edit_templates, B-194), the sets it and its type have (_ifc_sets_brief), the storeys by elevation and the one it is in
    (for assign), its material (_ifc_material_brief), and for set_classification (phase 3 b) its classes (_ifc_classes_brief), its
    materials' names and classes (_ifc_material_classes_brief, core 1.8.0), its profiles' names and classes (_ifc_profile_classes_brief,
    core 1.22.0), the model's classification systems by name and its type ("typed": id, name, class and how many occurrences it
    types), which the code goes on first, a typed door's or window's lining and panels ("fill", core 1.12.0:
    ChangeSet.fill_type_facts, for edit_fill_type), its materials' and profiles' sets with their templates ("resource_sets",
    _ifc_resource_sets) and what the templates' reference properties may name ("references", "model_materials":
    _ifc_reference_targets). Nothing is written back, and the JSON is written to out_file and returned."""
    import ifcopenshell.util.element as el
    with _ifc_reading(in_file, os.path.join(os.path.dirname(out_file), "edit-in.ifc"), options_json) as model:
        cs = _ChangeSet(model)
        e = cs.entity(ref)
        parameters = cs.parameters(e)
        classes = {"wall": ("IfcWallType",), "slab": ("IfcSlabType",)}.get(parameters.get("kind"), ())
        types = sorted(({"id": t.id(), "guid": t.GlobalId, "name": _ifc_text(t.Name)} for c in classes for t in model.by_type(c)),
                       key=lambda x: (str(x["name"] or ""), x["id"]))
        try:
            predefined = el.get_predefined_type(e) or ""
        except Exception:
            predefined = ""
        storeys = sorted(model.by_type("IfcBuildingStorey"), key=lambda x: (_topo_elevation(x, cs.scale), x.id()))
        container = cs.container(e)
        try:
            typ = el.get_type(e) if e.is_a("IfcObject") else None
        except Exception:
            typ = None
        try:  # A wall's or a slab's thickness that its material layers fix (edit_thickness), so that the form says so before it is typed over (P-2385).
            layers = cs.layers_of(e) if classes else None
        except Exception:
            layers = None
        systems = {}
        for c in model.by_type("IfcClassification"):
            if c.Name:
                systems.setdefault((_ifc_text(c.Name), _ifc_text(getattr(c, "Edition", None))), None)
        try:
            sets = _ifc_sets_brief(model, e, typ)
        except Exception:
            sets = []
        try:
            computed = _ifc_computed_qto(cs, e)
        except Exception:
            computed = None
        try:
            occurrences = len(el.get_types(typ)) if typ is not None else 0
        except Exception:
            occurrences = 0
        # B-194: the property and quantity set templates of the element and its type, each with where its set may go, and the sets it has;
        # PLAN 19 c and d: its materials' and profiles' sets and templates, and what a reference property may name.
        templates = _ifc_edit_templates(model, e, predefined, typ)
        try:
            resources = _ifc_resource_sets(model, e)
        except Exception:
            resources = {"material_templates": [], "profile_templates": [], "materials": [], "profiles": []}
        try:
            references, model_materials = _ifc_reference_targets(model, templates, resources["material_templates"], resources["profile_templates"])
        except Exception:
            references, model_materials = {}, []
        text = json.dumps({"parameters": parameters, "types": types, "templates": templates, "resource_sets": resources,
                           "references": references, "model_materials": model_materials,
                           "qto_templates": _ifc_edit_templates(model, e, predefined, typ, qto=True), "sets": sets, "computed_qto": computed,
                           "storeys": [_ifc_text(x.Name) for x in storeys if x.Name],
                           "storey": _ifc_text(container.Name) if container is not None and container.is_a("IfcBuildingStorey") else None,
                           # The storeys it belongs to beside its own, and those it could (core 1.74.0, reference_elements); None for what takes none.
                           "further": cs.references_of(e.id()),
                           "material": _ifc_material_brief(cs, e), "classes": _ifc_classes_brief(e, typ),
                           # Byt klass (change_class): the element's own PredefinedType and ObjectType, not its type's.
                           "predefined": _ifc_text(getattr(e, "PredefinedType", None)), "object_type": _ifc_text(getattr(e, "ObjectType", None)), "description": _ifc_text(getattr(e, "Description", None)), "tag": _ifc_text(getattr(e, "Tag", None)) if e.is_a("IfcElement") else None, "taggable": e.is_a("IfcElement"),
                           # LongName where the class has it: the spatial structure, a zone, the IfcProject (set_attributes long_name).
                           "long_name": _ifc_text(getattr(e, "LongName", None)), "has_long_name": "LongName" in e.get_info(include_identifier=False, recursive=False),
                           "material_classes": _ifc_material_classes_brief(e) if model.schema != "IFC2X3" else {"materials": [], "classes": []},
                           "profile_classes": _ifc_profile_classes_brief(e) if model.schema != "IFC2X3" else {"profiles": [], "classes": []},
                           "systems": [{"name": n, "edition": ed} for n, ed in sorted(systems, key=lambda k: (str(k[0]).lower(), str(k[1] or "")))],
                           "typed": {"id": typ.id(), "name": _ifc_text(typ.Name), "ifc_class": typ.is_a(), "occurrences": occurrences} if typ is not None else None,
                           "fill": cs.fill_type_facts(typ) if typ is not None else None,
                           "layered": {"thickness": layers[0], "type": _ifc_text(typ.Name) if typ is not None else None, "typed": typ is not None} if layers is not None and layers[0] > 0 else None,
                           # The row or the grid an assembly holds or a group's elements make (core 1.60.0, edit_array), for its number and distances in Ändra.
                           "array": _ifc_array_facts(cs, e),
                           # The faces that can take a colour of their own (core 1.61.0, set_face_style).
                           "faces": _ifc_face_facts(cs, e, typ, occurrences)},
                          ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


# ---- personal data out of a model's copy (the review before sharing) ----------------------------------------------------
# A model handed to an authority becomes a public record (Boverket 2023:4), so the copy that leaves the app can lose what names
# people. The app finds it (data/ifc-step `personalOf`, data/share-scan) and the person chooses per part: "hash" writes codes
# (salted SHA-256, the same as dm_hash, so a value gives the same code in the file and in the tables), "remove" takes it away.
# GlobalIds, the spatial structure and the elements stay; the dataset itself is never touched.
SCRUB_MASK = "[***]"
SCRUB_PLACEHOLDERS = ("", "none", "unknown", "undefined", "not defined", "not specified", "nobody", "n/a", "-", "?")


def _scrub_is_code(value):
    """Whether a value is one of the codes the review writes (16 hexadecimal digits, with a letter among them): it names nobody."""
    import re
    return isinstance(value, str) and re.fullmatch(r"(?=[0-9]*[a-f])[0-9a-f]{16}", value) is not None


def _scrub_code(salt, value):
    """The code of a value; a value that is a code already, from an earlier version or a colleague's, stays, so that the same person
    has the same row in every version."""
    import hashlib
    if _scrub_is_code(value):
        return value
    key = (str(salt) + "|" + str(value)) if salt else str(value)
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


def _scrub_id_attr(entity):
    """The identification attribute of a person or organisation: Identification from IFC4, Id in IFC2X3."""
    return "Identification" if hasattr(entity, "Identification") else "Id"


def _scrub_neutral_person(p):
    """The app's own neutral owner (identification "user", family name "User", no address) names nobody, nor does a coded person."""
    ident = getattr(p, _scrub_id_attr(p), None)
    names = [p.GivenName] + list(p.MiddleNames or ()) + list(p.PrefixTitles or ()) + list(p.SuffixTitles or ())
    if _scrub_is_code(ident) and p.FamilyName == ident and not any(names):
        return all(_scrub_is_code(v) for a in p.Addresses or () for v in _scrub_address_values(a))
    return (not ident or ident == "user") and p.FamilyName in (None, "", "User") and not any(names) and not p.Addresses


def _scrub_address_values(a):
    """What an address says of where, as a list of texts."""
    out = []
    for attr in ("TelephoneNumbers", "FacsimileNumbers", "ElectronicMailAddresses", "MessagingIDs", "PagerNumber", "WWWHomePageURL",
                 "AddressLines", "InternalLocation", "PostalBox", "Town", "Region", "PostalCode"):
        v = getattr(a, attr, None)
        out += list(v) if isinstance(v, tuple) else [v]
    return [v for v in out if v]


def _scrub_person_key(p):
    parts = [getattr(p, _scrub_id_attr(p), None), p.GivenName] + list(p.MiddleNames or ()) + [p.FamilyName]
    return " ".join(str(x) for x in parts if x) or "#%d" % p.id()


def _scrub_address(model, owner, choice, salt):
    """The postal and telecom addresses of a person or organisation: codes in every field that says where, or gone."""
    addresses = list(owner.Addresses or ())
    if choice == "remove":
        owner.Addresses = None
        for a in addresses:
            if not model.get_total_inverses(a):
                model.remove(a)
        return len(addresses)
    code = lambda v: _scrub_code(salt, v) if v else v  # noqa: E731
    for a in addresses:
        if a.is_a("IfcTelecomAddress"):
            for attr in ("TelephoneNumbers", "FacsimileNumbers", "ElectronicMailAddresses", "MessagingIDs"):
                if hasattr(a, attr) and getattr(a, attr):
                    setattr(a, attr, tuple(code(v) for v in getattr(a, attr)))
            for attr in ("PagerNumber", "WWWHomePageURL"):
                if getattr(a, attr, None):
                    setattr(a, attr, code(getattr(a, attr)))
        elif a.is_a("IfcPostalAddress"):
            if a.AddressLines:
                a.AddressLines = tuple(code(v) for v in a.AddressLines)
            for attr in ("InternalLocation", "PostalBox", "Town", "Region", "PostalCode"):
                if getattr(a, attr, None):
                    setattr(a, attr, code(getattr(a, attr)))
    return len(addresses)


def _scrub_person(model, p, choice, salt, codes=None):
    """A person with a code for names and identification ("hash"), or as the app's neutral user ("remove"); IFC2X3 needs a name.
    `codes` are the codes a person's row has on the server already, by STEP id, when the review no longer has the salt they came from."""
    value = ((codes or {}).get(str(p.id())) or _scrub_code(salt, _scrub_person_key(p))) if choice == "hash" else None
    setattr(p, _scrub_id_attr(p), value or "user")
    p.FamilyName = value or "User"
    for attr in ("GivenName", "MiddleNames", "PrefixTitles", "SuffixTitles"):
        setattr(p, attr, None)
    _scrub_address(model, p, choice, salt)


def _scrub_create(model, made, key, cls, **values):
    """A new entity with the STEP id it had in the version sent before (`made["ids"]`, by a key that says what it is), so that the
    server's merge sees the same row in every version; an id that something else has taken since gives a new one."""
    known = made["ids"].get(key)
    if known:
        try:
            held = model.by_id(int(known))
        except RuntimeError:
            held = None
        if held is None:
            e = model.create_entity(cls, id=int(known), **values)
        elif held.is_a() == cls and all(getattr(held, k) == v for k, v in values.items()):
            e = held
        else:
            e = model.create_entity(cls, **values)
    else:
        e = model.create_entity(cls, **values)
    made["ids"][key] = e.id()
    return e


def _scrub_neutral_owner(model, made, when):
    """IFC2X3 needs an owner history on every IfcRoot: the app's own (_ifc_new_owner), with the same rows in every version."""
    organisation = _scrub_create(model, made, "neutral:organization", "IfcOrganization", Id="Dataspatium", Name="Dataspatium")
    person = _scrub_create(model, made, "neutral:person", "IfcPerson", Id="user", FamilyName="User")
    user = _scrub_create(model, made, "neutral:user", "IfcPersonAndOrganization", ThePerson=person, TheOrganization=organisation)
    application = _scrub_create(model, made, "neutral:application", "IfcApplication", ApplicationDeveloper=organisation, Version="3",
                                ApplicationFullName="Dataspatium", ApplicationIdentifier="Dataspatium")
    return _scrub_create(model, made, "neutral:owner", "IfcOwnerHistory", OwningUser=user, OwningApplication=application, ChangeAction="ADDED", CreationDate=when)


def _scrub_stand_in(model, who, salt, made):
    """For "hash" of an owner or actor: a new user with a coded person in place of the one named (the same person gives the same
    stand-in); an organisation alone stays, since it names no person. When the people are coded as well the one named stays, coded
    where it is, so that no row is new. Returns the entity to point at."""
    if made["inplace"]:
        return who
    if who is None or not (who.is_a("IfcPerson") or who.is_a("IfcPersonAndOrganization")):
        return who
    person = who if who.is_a("IfcPerson") else who.ThePerson
    if person is None or _scrub_neutral_person(person):
        return who
    code = _scrub_code(salt, _scrub_person_key(person))
    key = (code, who.TheOrganization.id() if who.is_a("IfcPersonAndOrganization") and who.TheOrganization else 0)
    if key not in made:
        stand_in = _scrub_create(model, made, "person:" + code, "IfcPerson", **{"Id" if model.schema == "IFC2X3" else "Identification": code, "FamilyName": code})
        if who.is_a("IfcPersonAndOrganization"):
            stand_in = _scrub_create(model, made, "user:%s:%d" % key, "IfcPersonAndOrganization", ThePerson=stand_in, TheOrganization=who.TheOrganization)
        made[key] = stand_in
    return made[key]


def _scrub_orphans(model, ids):
    """Who an owner history or actor named and nothing names any more: gone, with their addresses."""
    for cls in ("IfcPersonAndOrganization", "IfcApplication", "IfcPerson", "IfcOrganization"):
        for e in list(model.by_type(cls)):
            if e.id() in ids and not model.get_total_inverses(e):
                addresses = list(getattr(e, "Addresses", None) or ())
                model.remove(e)
                for a in addresses:
                    if not model.get_total_inverses(a):
                        model.remove(a)


def _scrub_named(entity):
    """The ids an owner history's users and applications, or an actor's TheActor, point at (to clear the orphans afterwards)."""
    out = set()
    for i in range(len(entity)):
        v = entity[i]
        if hasattr(v, "is_a") and v.id() and (v.is_a("IfcPersonAndOrganization") or v.is_a("IfcPerson") or v.is_a("IfcOrganization") or v.is_a("IfcApplication")):
            out.add(v.id())
            for j in range(len(v)):
                inner = v[j]
                if hasattr(inner, "is_a") and inner.id():
                    out.add(inner.id())
    return out


def _scrub_owner(model, choice, salt, made):
    """The owner histories: their users get stand-ins ("hash"; the applications stay), or the histories go ("remove"; IFC2X3,
    where every object must have one, gets the app's neutral owner instead)."""
    histories = list(model.by_type("IfcOwnerHistory"))
    named = set()
    for h in histories:
        named |= _scrub_named(h)
    if choice == "hash":
        for h in histories:
            for attr in ("OwningUser", "LastModifyingUser"):
                user = getattr(h, attr)
                stand_in = _scrub_stand_in(model, user, salt, made)
                if stand_in is not user:
                    setattr(h, attr, stand_in)
    else:
        neutral = _scrub_neutral_owner(model, made, min(h.CreationDate for h in histories)) if model.schema == "IFC2X3" and histories else None
        for h in histories:
            if neutral is not None and h.id() == neutral.id():
                continue
            if neutral is not None:
                for e in model.get_inverse(h):
                    if hasattr(e, "OwnerHistory") and e.OwnerHistory == h:
                        e.OwnerHistory = neutral
            model.remove(h)
    _scrub_orphans(model, named)
    return len(histories)


def _scrub_header(model, choice, salt):
    """FILE_NAME's author, organisation and authorisation: codes, or empty as IfcOpenShell writes them. A name that is a path (some
    programs write the whole of it, with the user's folder) becomes the file's name alone."""
    fn = model.header.file_name
    fn.name = str(fn.name or "").replace("\\", "/").rsplit("/", 1)[-1]
    real = lambda v: str(v or "").strip().lower() not in SCRUB_PLACEHOLDERS  # noqa: E731
    if choice == "hash":
        fn.author = tuple(_scrub_code(salt, v) if real(v) else v for v in (fn.author or ("",)))
        fn.organization = tuple(_scrub_code(salt, v) if real(v) else v for v in (fn.organization or ("",)))
        fn.authorization = _scrub_code(salt, fn.authorization) if real(fn.authorization) else fn.authorization
    else:
        fn.author = ("",)
        fn.organization = ("",)
        fn.authorization = ""
    return 1


def _scrub_dangling(model, rels):
    """Relationships left without their relating or related side after an object went."""
    for rel in rels:
        try:
            info = rel.get_info(recursive=False)
        except Exception:
            continue
        if any((k.startswith("Relating") and v is None) or (k.startswith("Related") and k != "RelatedObjectsType" and v in (None, ()))
               for k, v in info.items()):
            model.remove(rel)


def _scrub_names_person(actor):
    """Whether an actor can be personal data: an occupant always (a tenant is often a person), an actor when it points at a person
    other than the app's neutral user. An actor that is an organisation alone, such as a model's responsible party, names nobody."""
    if actor.is_a("IfcOccupant"):
        return True
    who = actor.TheActor
    person = who if who is not None and who.is_a("IfcPerson") else (who.ThePerson if who is not None and who.is_a("IfcPersonAndOrganization") else None)
    return person is not None and not _scrub_neutral_person(person)


def _scrub_actors(model, choice, salt, made):
    """IfcActor and IfcOccupant that name a person (_scrub_names_person): a code for the name and a stand-in for the person
    ("hash"), or gone with their assignments ("remove"); an actor of a person at an organisation keeps the organisation, without
    the person, its name and its description, so that a model's responsible party stays."""
    actors = [a for a in model.by_type("IfcActor") if _scrub_names_person(a)]
    named = set()
    for a in actors:
        named |= _scrub_named(a)
        if choice == "hash":
            if a.Name:
                a.Name = _scrub_code(salt, a.Name)
            a.Description = None
            stand_in = _scrub_stand_in(model, a.TheActor, salt, made)
            if stand_in is not a.TheActor:
                a.TheActor = stand_in
        elif not a.is_a("IfcOccupant") and a.TheActor.is_a("IfcPersonAndOrganization") and a.TheActor.TheOrganization is not None:
            a.TheActor, a.Name, a.Description = a.TheActor.TheOrganization, None, None
        else:
            rels = [r for r in model.get_inverse(a) if r.is_a("IfcRelationship")]
            model.remove(a)
            _scrub_dangling(model, rels)
    _scrub_orphans(model, named)
    return len(actors)


def _scrub_value(model, value, clean):
    """A string, a wrapped value (IfcLabel, IfcText ...) or a list of them, with the pieces cleaned; the same object if nothing changed."""
    if isinstance(value, str):
        out = clean(value)
        return value if out == value else out
    if isinstance(value, tuple):
        out = tuple(_scrub_value(model, v, clean) for v in value)
        return value if all(a is b for a, b in zip(out, value)) else out
    if hasattr(value, "is_a") and not value.id() and isinstance(getattr(value, "wrappedValue", None), str):
        text = value.wrappedValue
        out = clean(text)
        return value if out == text else model.create_entity(value.is_a(), out)
    return value


def _scrub_text(model, choice, matches, salt):
    """The pieces of free text the app's detectors found, in Name and Description of every object and in the properties: a code
    each ("hash") or [***] ("remove"), the rest of the text as it was."""
    found = sorted({str(m) for m in matches or () if m}, key=len, reverse=True)
    if not found:
        return 0

    def clean(s):
        for m in found:
            if m in s:
                s = s.replace(m, _scrub_code(salt, m) if choice == "hash" else SCRUB_MASK)
        return s
    changed = 0
    for e in model.by_type("IfcRoot"):
        for attr in ("Name", "Description"):
            v = getattr(e, attr, None)
            if isinstance(v, str):
                out = clean(v)
                if out != v:
                    setattr(e, attr, out)
                    changed += 1
    for e in model.by_type("IfcProperty"):
        for i in range(len(e)):
            v = e[i]
            out = _scrub_value(model, v, clean)
            if out is not v:
                e[i] = out
                changed += 1
    return changed


def _scrub_consumption(model):
    """What a building or a meter used over time (IfcPerformanceHistory; what one home uses may be personal data): the histories go, with
    the relationships that held only them and what nothing else names any more: their property sets, series, values, units and
    source documents. What other parts of the model use too stays."""
    histories = list(model.by_type("IfcPerformanceHistory"))
    own = {}
    for h in histories:
        rels = [r for r in model.get_inverse(h) if r.is_a("IfcRelationship")]
        for rel in rels:
            for v in rel:
                if hasattr(v, "is_a") and v.id() and (v.is_a("IfcPropertySetDefinition") or not v.is_a("IfcRoot")) and not v.is_a("IfcOwnerHistory"):
                    for e in model.traverse(v):
                        if e.id() and not e.is_a("IfcOwnerHistory") and (e == v or not e.is_a("IfcRoot")):
                            own[e.id()] = e
        model.remove(h)
        _scrub_dangling(model, rels)
    for e in list(own.values()):  # a series' own link to its source (IfcExternalReferenceRelationship) would keep both
        if e.is_a("IfcTimeSeries"):
            for r in model.get_inverse(e):
                if r.is_a("IfcExternalReferenceRelationship"):
                    left = [x for x in r.RelatedResourceObjects if x.id() not in own]
                    if left:
                        r.RelatedResourceObjects = left
                    else:
                        model.remove(r)
    gone = True
    while gone:
        gone = [i for i, e in own.items() if not model.get_total_inverses(e)]
        for i in gone:
            model.remove(own.pop(i))
    return len(histories)


def _ifc_scrub(in_file, options_file, out_file):
    """The review before sharing: personal data out of the copy's model, by the parts the person chose (see above).

    options_file holds {"persons", "organizations", "owner", "header", "actors", "consumption", "text": "hash" | "remove" | absent, "matches":
    [pieces of free text], "salt", "standIns": {what: STEP id} from the version sent before, "codes": {a person's STEP id: code}}.
    The original IFC is read from the copy's SQLite file and the cleaned one written to out_file;
    the app builds the copy's tables from it. Returns what was changed per part, and `standIns` for the next version.
    """
    with open(options_file, encoding="utf-8") as fh:
        opts = json.load(fh) or {}
    salt = str(opts.get("salt") or "")
    file_name, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "scrub-in.ifc"), hold=True)
    choice = lambda k: opts.get(k) if opts.get(k) in ("hash", "remove") else None  # noqa: E731
    made = {"inplace": opts.get("persons") == "hash", "ids": {str(k): int(v) for k, v in (opts.get("standIns") or {}).items()}}
    done = {}
    if choice("header"):
        done["header"] = _scrub_header(model, choice("header"), salt)
    if choice("owner"):
        done["owner"] = _scrub_owner(model, choice("owner"), salt, made)
    if choice("actors"):
        done["actors"] = _scrub_actors(model, choice("actors"), salt, made)
    if choice("persons"):
        people = [p for p in model.by_type("IfcPerson") if not _scrub_neutral_person(p)]
        for p in people:
            _scrub_person(model, p, choice("persons"), salt, opts.get("codes"))
        done["persons"] = len(people)
    if choice("organizations"):
        done["organizations"] = sum(_scrub_address(model, o, choice("organizations"), salt) for o in model.by_type("IfcOrganization") if o.Addresses)
    if choice("consumption") == "remove":
        done["consumption"] = _scrub_consumption(model)
    if choice("text"):
        done["text"] = _scrub_text(model, choice("text"), opts.get("matches") or [], salt)
    _ifc_keep_guard(model)
    if getattr(model, "own_schema_name", None):
        model.header.file_schema.schema_identifiers = (model.own_schema_name,)  # a copy that differs in the personal data alone
    model.write(out_file)
    return json.dumps({"file": file_name, "changed": done, "elements": len(model.by_type("IfcElement")), "entities": sum(1 for _ in model), "standIns": made["ids"]}, ensure_ascii=False)


# ---- the right IFC class (decision B-57.2) ------------------------------------------------------------
# In native IFC the class is the classification (decision B-59): the most specific entity with its PredefinedType, an ObjectType
# only for USERDEFINED, and a type object; a system the person names comes on top through set_classification. _ifc_class_search
# finds the class for a thing from its English words in IfcOpenShell's documentation of the schema; _ifc_class_report lists what
# in a model falls short of that.

CLASS_ROOTS = ("IfcElement", "IfcSpatialElement", "IfcSpatialStructureElement", "IfcTypeProduct")
CLASS_RULES = {
    "userdefined": "IFC CorrectPredefinedType; ifc-gherkin-rules OJT001 Object Predefined Type",
    "type_conflicts": "ifc-gherkin-rules OJT001 Object Predefined Type (concept template 4.1.3.2)",
    "outside": "ifc-gherkin-rules SPS007 Spatial Containment",
}


def _ifc_below(decl, name):
    """Whether a declaration is the entity `name` or one of its subtypes."""
    while decl is not None:
        if decl.name() == name:
            return True
        decl = decl.supertype()
    return False


def _ifc_clip(text, n=300):
    text = " ".join(str(text or "").split())
    return text if len(text) <= n else text[:n].rsplit(" ", 1)[0] + " …"


_TEMPLATE_TEXTS = frozenset(("IfcLabel", "IfcText", "IfcIdentifier", "IfcDate", "IfcDateTime", "IfcTime", "IfcDuration", "IfcURIReference"))
_TEMPLATE_NUMBERS = frozenset(("IfcInteger", "IfcReal", "IfcPositiveInteger"))


def _ifc_template_kind_fits(kind, is_type):
    """Whether a template's TemplateType lets its set go on a type (is_type) or on an occurrence: PSET_TYPEDRIVENONLY and
    QTO_TYPEDRIVENONLY only on types, PSET_OCCURRENCEDRIVEN and QTO_OCCURRENCEDRIVEN only on occurrences, the others
    (..._TYPEDRIVENOVERRIDE, NOTDEFINED) on both."""
    kind = str(kind or "").upper()
    if kind.endswith("TYPEDRIVENONLY"):
        return bool(is_type)
    if kind.endswith("OCCURRENCEDRIVEN"):
        return not is_type
    return True


def _ifc_template_is_qto(t):
    """Whether a template is of a quantity set: its TemplateType QTO_..., or without a PSET_ one a name that starts with Qto_."""
    kind = str(t.TemplateType or "").upper()
    return kind.startswith("QTO_") or (not kind.startswith("PSET_") and str(t.Name or "").startswith("Qto_"))


# Per schema, the templates whose ApplicableEntity IfcOpenShell reads wrongly, each with its (class, predefined type) pairs.
_MISREAD_TEMPLATES = {}


def _ifc_misread_templates(schema, ifc_class, predefined_type, found):
    """The templates of a class that IfcOpenShell's get_applicable misses: IFC2X3's with the schema part before the class
    (IFCSHAREDBLDGELEMENTS/IfcBeam: Pset_ConcreteElementGeneral, Pset_Warranty …) and IFC4's with a predefined type of several words
    (IfcDiscreteAccessory/Corner fixing plate, the ObjectType of a user defined one)."""
    if schema not in _MISREAD_TEMPLATES:
        misread = []
        for t in _cs_pset_templates(schema).values():
            pairs = []
            for entry in str(t.ApplicableEntity or "").split(","):
                entry = entry.strip()
                part = re.match(r"^IFC[A-Z0-9]+/(Ifc\w+)$", entry)
                words = re.match(r"^(Ifc\w+)/(\w+(?: \w+)+)$", entry)
                if part or words:
                    pairs.append((part.group(1), "") if part else (words.group(1), words.group(2).lower()))
            if pairs:
                misread.append((t, pairs))
        _MISREAD_TEMPLATES[schema] = misread
    have = {str(t.Name) for t in found}
    out = []
    try:
        declared = _ifc_declaration(_ifc_schema(schema), ifc_class)
        occurrence = _ifc_declaration(_ifc_schema(schema), re.sub(r"Type$", "", ifc_class)) if ifc_class.endswith("Type") else None
    except Exception:
        return out
    for t, pairs in _MISREAD_TEMPLATES[schema]:
        if str(t.Name) in have:
            continue
        # A type driven set goes on the types of the class named too, as IfcOpenShell reads the others.
        classes = [c for c in (declared, occurrence if "TYPE" in str(t.TemplateType or "") else None) if c is not None]
        if any(c._is(name) and (not pre or pre == predefined_type.lower()) for name, pre in pairs for c in classes):
            out.append(t)
    return out


def _ifc_templates(schema, ifc_class, predefined_type="", qto=False, is_type=False, model=None):
    """IfcOpenShell's property set templates (qto: its quantity set templates) that apply to an IFC class and its PredefinedType in a
    schema, for the inspector's Egenskaper and Mängder (phase 3 a, B-194): ApplicableEntity with the predefined type, as
    IfcOpenShell reads it (a type by its occurrences' classes where the TemplateType is type driven), and the TemplateType
    (_ifc_template_kind_fits; is_type for a type object). Per set its name, description (the definition), TemplateType,
    ApplicableEntity and properties (_ifc_template_properties, with the units of the model when given: every kind, complex
    properties one level deep); sets left with none are left out. An IFC2X3 file takes IFC4's quantity sets, as the core writes them
    (property_template)."""
    import ifcopenshell.util.pset
    template = ifcopenshell.util.pset.get_template(str(schema))
    try:
        import ifcopenshell.util.schema
        family = ifcopenshell.util.schema.get_fallback_schema(str(schema))
    except Exception:
        family = "IFC4"
    try:
        found = template.get_applicable(ifc_class=str(ifc_class), predefined_type=str(predefined_type or ""), schema=family)
    except TypeError:
        found = template.get_applicable(ifc_class=str(ifc_class), predefined_type=str(predefined_type or ""))
    found = list(found) + _ifc_misread_templates(str(schema), str(ifc_class), str(predefined_type or ""), found)
    out = []
    for t in found:
        if not t.Name or _ifc_template_is_qto(t) != bool(qto) or not _ifc_template_kind_fits(t.TemplateType, is_type):
            continue
        props = _ifc_template_properties(t, model)
        if props:
            out.append({"name": str(t.Name), "description": _ifc_clip(t.Description, 200), "properties": props, "qto": bool(qto),
                        "template_type": str(t.TemplateType or "") or None, "applicable": str(t.ApplicableEntity or "") or None})
    if qto and not out and family == "IFC2X3":
        try:
            return _ifc_templates("IFC4", ifc_class, predefined_type, qto=True, is_type=is_type, model=model)
        except Exception:
            return []
    return sorted(out, key=lambda x: (not x["name"].endswith("Common"), x["name"]))


# The unit a value is given in to set_properties, where the core turns it into the file's units (property_value): metres, m², m³
# and degrees. Other measures are written as given, in the project's unit of the measure (_ifc_input_unit).
_INPUT_UNITS = {"Q_LENGTH": "m", "Q_AREA": "m²", "Q_VOLUME": "m³", "IfcLengthMeasure": "m", "IfcPositiveLengthMeasure": "m",
                "IfcNonNegativeLengthMeasure": "m", "IfcAreaMeasure": "m²", "IfcVolumeMeasure": "m³", "IfcPlaneAngleMeasure": "°",
                "IfcPositivePlaneAngleMeasure": "°"}


# IfcSIUnitName's symbols. IfcOpenShell's own table has only length, area, volume, mass, time, force and pressure, and writes k? for kW.
_SI_SYMBOLS = {"AMPERE": "A", "BECQUEREL": "Bq", "CANDELA": "cd", "COULOMB": "C", "CUBIC_METRE": "m³", "DEGREE_CELSIUS": "°C", "FARAD": "F",
               "GRAM": "g", "GRAY": "Gy", "HENRY": "H", "HERTZ": "Hz", "JOULE": "J", "KELVIN": "K", "LUMEN": "lm", "LUX": "lx", "METRE": "m",
               "MOLE": "mol", "NEWTON": "N", "OHM": "Ω", "PASCAL": "Pa", "RADIAN": "rad", "SECOND": "s", "SIEMENS": "S", "SIEVERT": "Sv",
               "SQUARE_METRE": "m²", "STERADIAN": "sr", "TESLA": "T", "VOLT": "V", "WATT": "W", "WEBER": "Wb"}


def _ifc_unit_symbol(unit):
    """A unit's symbol with the powers raised, as the app writes it elsewhere (src/data/model-basis.js): kW, °C, W/(m²·K); a unit
    without a symbol by its name; None without one."""
    if unit is None:
        return None
    try:
        import ifcopenshell.util.unit as units
        if unit.is_a("IfcDerivedUnit"):
            sides = {True: [], False: []}
            for e in unit.Elements:
                power = str(abs(e.Exponent)).translate(str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")) if abs(e.Exponent) != 1 else ""
                sides[e.Exponent > 0].append((_ifc_unit_symbol(e.Unit) or "?") + power)
            over, under = "·".join(sides[True]) or "1", "·".join(sides[False])
            symbol = over + ("/" + ("(%s)" % under if len(sides[False]) > 1 else under) if under else "")
            return None if "?" in symbol else symbol
        name = str(unit.Name or "")
        if unit.is_a("IfcSIUnit"):
            return units.prefix_symbols.get(unit.Prefix, "") + _SI_SYMBOLS[name]
        own = {"hour": "h", "day": "d", "litre": "l"}.get(name.lower()) or units.unit_symbols.get(name) or units.unit_symbols.get(name.lower())
        return str(own or name).replace("2", "²").replace("3", "³") or None
    except Exception:
        return None


def _ifc_input_unit(model, measure):
    """The unit a value of a measure (or of a quantity's Q_ kind) is given in to set_properties: metres, m², m³ and degrees, which
    the core turns into the file's units, else the project's unit of the measure, in which the core writes it as given (a mass, a
    time, a thermal transmittance …); None for a count, a ratio, a text, or where the project has no unit of it."""
    if measure in _INPUT_UNITS:
        return _INPUT_UNITS[measure]
    if model is None or not measure:
        return None
    measure = {"Q_WEIGHT": "IfcMassMeasure", "Q_TIME": "IfcTimeMeasure"}.get(measure, measure)
    if not measure.endswith("Measure") or "Count" in measure or "Ratio" in measure:
        return None
    try:
        import ifcopenshell.util.unit
        unit = _ifc_unit_symbol(ifcopenshell.util.unit.get_project_unit(model, ifcopenshell.util.unit.get_measure_unit_type(measure)))
    except Exception:
        unit = None
    return unit or _SI_UNITS.get(measure)


# The SI unit of a measure the project gives no unit of, where IFC's readers take SI: the common ones of buildingSMART's sets.
_SI_UNITS = {"IfcMassMeasure": "kg", "IfcTimeMeasure": "s", "IfcThermodynamicTemperatureMeasure": "K", "IfcPowerMeasure": "W", "IfcThermalTransmittanceMeasure": "W/(m²·K)",
             "IfcThermalConductivityMeasure": "W/(m·K)", "IfcMassDensityMeasure": "kg/m³", "IfcLinearVelocityMeasure": "m/s",
             "IfcPressureMeasure": "Pa", "IfcForceMeasure": "N", "IfcElectricCurrentMeasure": "A", "IfcElectricVoltageMeasure": "V",
             "IfcFrequencyMeasure": "Hz", "IfcVolumetricFlowRateMeasure": "m³/s", "IfcMassFlowRateMeasure": "kg/s"}


def _ifc_computed_qto(cs, e):
    """The base quantity set the core computes for the element at the end of every change set that touches it (ChangeSet.QUANTITIES,
    base_quantities: walls, slabs, roofs, doors, windows and others of the forms the app makes) and the quantities it writes there,
    as the file's schema spells them: {set, quantities}; None for an element of another class or form. A value written by hand in
    one of these is replaced, and the set comes back when it is taken off."""
    for ifc_class, name, method in getattr(cs, "QUANTITIES", ()):
        if not e.is_a(ifc_class):
            continue
        try:
            values = getattr(cs, method)(e)
        except Exception:
            values = None
        if not values:
            return None
        names = _cs_qto_names(getattr(cs.m, "schema_identifier", None) or cs.m.schema, name)
        spelled = [k if names is None else names.get(k.lower()) for k in values]
        return {"set": name, "quantities": [k for k in spelled if k]}
    return None


def _ifc_measure_kind(measure):
    """The kind of value a measure takes in Ändra: boolean, number or text; any for IfcValue (a number or a text, as typed); None
    for one it cannot give (a complex number, a compound measure)."""
    measure = str(measure or "")
    if measure in ("IfcBoolean", "IfcLogical"):
        return "boolean"
    if measure in _TEMPLATE_TEXTS or not measure:
        return "text"
    if measure in _TEMPLATE_NUMBERS or measure.endswith("Measure"):
        return "number"
    if measure == "IfcValue":
        return "any"
    return None


def _ifc_template_property(p, model=None):
    """One IfcSimplePropertyTemplate as Ändra offers it (_ifc_template_properties), or None for one it cannot give: a property of
    the kinds below, or a quantity."""
    measure = str(p.PrimaryMeasureType or "").strip()  # IFC2X3's library has some with a space after ("IfcMaterial ")
    kind_t = str(p.TemplateType or "P_SINGLEVALUE")
    if kind_t.startswith("Ifc"):  # three properties of IFC4's templates name their measure as the template type (as the core reads them)
        kind_t, measure = "P_SINGLEVALUE", measure or kind_t
    if kind_t.startswith("Q_"):
        if kind_t in _CoreChangeSet.QUANTITY_MEASURES:
            return {"name": str(p.Name), "description": _ifc_clip(p.Description, 200), "measure": kind_t, "kind": "number", "values": None,
                    "quantity": True, "unit": _ifc_input_unit(model, kind_t)}
        return None
    item = _ifc_measure_kind(measure)
    out = {"name": str(p.Name), "description": _ifc_clip(p.Description, 200), "measure": measure or "IfcLabel", "values": None, "unit": None}
    if kind_t == "P_ENUMERATEDVALUE" and p.Enumerators is not None:
        out.update(kind="enum", values=[str(v.wrappedValue).strip() for v in (p.Enumerators.EnumerationValues or ())])  # IfcOpenShell's library has line breaks round some
    elif kind_t == "P_SINGLEVALUE" and item in ("boolean", "text", "number"):
        out.update(kind=item, unit=_ifc_input_unit(model, measure) if item == "number" else None)
    elif kind_t == "P_SINGLEVALUE" and measure == "IfcComplexNumber":
        out.update(kind="pair")
    elif kind_t == "P_BOUNDEDVALUE" and item in ("number", "text"):
        out.update(kind="bounded", item=item, unit=_ifc_input_unit(model, measure) if item == "number" else None)
    elif kind_t == "P_LISTVALUE" and item is not None:
        out.update(kind="list", item=item, unit=_ifc_input_unit(model, measure) if item == "number" else None)
    elif kind_t == "P_TABLEVALUE" and item is not None and _ifc_measure_kind(str(getattr(p, "SecondaryMeasureType", None) or "").strip()) is not None:
        second = str(p.SecondaryMeasureType or "").strip() or "IfcLabel"
        item2 = _ifc_measure_kind(second)
        out.update(kind="table", item=item, unit=_ifc_input_unit(model, measure) if item == "number" else None,
                   measure2=second, item2=item2, unit2=_ifc_input_unit(model, second) if item2 == "number" else None)
    elif kind_t == "P_REFERENCEVALUE" and measure.startswith("Ifc"):
        out.update(kind="reference")
    else:
        return None
    return out


def _ifc_template_properties(t, model=None):
    """An IfcPropertySetTemplate's properties as the inspector's Egenskaper and Mängder offer them: name, description (the template's
    definition), measure and kind, and the unit the value is given in (_ifc_input_unit, with the model). The kinds are boolean,
    number, text, enum (with its values), and since core 1.48.0 bounded (the lower and upper bound and set point of a number, or of a
    text such as a duration, its item), pair (a complex number's real and imaginary part), list (its
    values' kind as item), table (the defining values' measure, kind and unit as measure, item and unit, the defined values' as
    measure2, item2 and unit2: IFC's PrimaryMeasureType and SecondaryMeasureType) and reference (the class it names as measure:
    IfcMaterialDefinition, IfcPerson, IfcTimeSeries …). A quantity (Q_LENGTH, Q_AREA …) is a number of its kind, marked quantity,
    where the core writes the kind (ChangeSet.QUANTITY_MEASURES: not Q_NUMBER, which it would write as a length). A complex property
    template (IfcComplexPropertyTemplate, PLAN 19 d) is complex, with its UsageName as usage and its simple properties, as these, as
    properties: one level deep, as the core writes it ({properties: {name: value}}). Values of a measure no field gives, and a
    complex template with none of them, are left out."""
    props = []
    for p in (t.HasPropertyTemplates or ()):
        if not p.Name:
            continue
        if p.is_a("IfcComplexPropertyTemplate"):
            inner = [x for x in (_ifc_template_property(q, model) for q in (p.HasPropertyTemplates or ())
                                 if q.is_a("IfcSimplePropertyTemplate") and q.Name) if x is not None and not x.get("quantity")]
            if inner:
                props.append({"name": str(p.Name), "description": _ifc_clip(p.Description, 200), "measure": None, "kind": "complex", "values": None,
                              "unit": None, "usage": _ifc_text(getattr(p, "UsageName", None)) or None, "properties": inner})
            continue
        if not p.is_a("IfcSimplePropertyTemplate"):
            continue
        out = _ifc_template_property(p, model)
        if out is not None:
            props.append(out)
    return props


def _ifc_reference_targets(model, *template_lists):
    """What Ändra offers a reference property of the templates (core 1.48.0): the model's materials by name, for one that names
    IfcMaterialDefinition or IfcMaterial ({material: name}), and per other class it names the model's entities of it, each
    {"id", "name"}, at most 100 by name ({reference: id}); nothing is made for a reference, so only what the model has is offered.
    Returns ({class: [entity]}, [material name])."""
    classes = set()
    for templates in template_lists:
        for x in templates or ():
            for p in [q for y in x.get("properties") or () for q in [y] + list(y.get("properties") or ())]:  # a complex one's too
                if p.get("kind") == "reference" and p.get("measure") not in ("IfcMaterialDefinition", "IfcMaterial"):
                    classes.add(p["measure"])
    out = {}
    for cls in sorted(classes):
        try:
            found = model.by_type(cls)
        except Exception:
            found = []
        named = []
        for x in found:
            name = _ifc_text(getattr(x, "Name", None)) or _ifc_text(getattr(x, "Identification", None)) or _ifc_text(getattr(x, "FamilyName", None))
            named.append({"id": x.id(), "name": name or "%s #%d" % (x.is_a(), x.id())})
        out[cls] = sorted(named, key=lambda v: (str(v["name"]).lower(), v["id"]))[:100]
    materials = sorted({_ifc_text(m.Name) for m in model.by_type("IfcMaterial") if m.Name}, key=lambda n: n.lower())[:500]
    return out, materials


def _ifc_templates_file(in_file, ids_json, out_file, options_json=None):
    """The property set templates (_ifc_edit_templates) of several elements of the model kept in a dataset file, one per class, for
    Ändra de markerade (P-1408): a list per id, in their order, from one reading of the file; empty for an id it does not have."""
    import ifcopenshell.util.element as el
    with _ifc_reading(in_file, os.path.join(os.path.dirname(out_file), "templates-in.ifc"), options_json) as model:
        out = []
        for ref in json.loads(ids_json):
            try:
                e = model.by_id(int(ref))
                typ = el.get_type(e) if e.is_a("IfcObject") else None
                try:
                    predefined = el.get_predefined_type(e) or ""
                except Exception:
                    predefined = ""
                out.append(_ifc_edit_templates(model, e, predefined, typ))
            except Exception:
                out.append([])
        text = json.dumps(out, ensure_ascii=False)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_edit_templates(model, e, predefined, typ, qto=False):
    """The templates Ändra offers for an element and its type (B-194): IfcOpenShell's property set templates (qto: quantity set
    templates) and, for property sets, the model's own, of the element's class and PredefinedType and of its type's, each once with
    targets, where its set may go: "element" (the object chosen, also when that is a type) and "type" (its type). The element's
    come first, in their order."""
    import ifcopenshell.util.element as el
    schema = getattr(model, "schema_identifier", None) or model.schema
    found, order = {}, []

    def add(obj, pre, target):
        is_type = obj.is_a("IfcTypeObject")
        listed = _ifc_templates(schema, obj.is_a(), pre, qto=qto, is_type=is_type, model=model)
        if not qto:
            listed += _ifc_own_templates(model, obj, pre)
        for x in listed:
            key = (x["name"], bool(x.get("own")))
            if key not in found:
                found[key] = dict(x, targets=[])
                order.append(key)
            if target not in found[key]["targets"]:
                found[key]["targets"].append(target)

    add(e, predefined, "element")
    if typ is not None:
        try:
            pre = el.get_predefined_type(typ) or ""
        except Exception:
            pre = ""
        add(typ, pre, "type")
    return [found[k] for k in order]


def _ifc_prop_brief(model, p):
    """One property or quantity of a set as Ändra lists it: its name, its value (a single value, an enumeration's values joined, a
    quantity's number; None for a list, a table, a bounded or a complex value), its unit as the file gives it, and whether it is a
    single value."""
    import ifcopenshell.util.unit
    value, simple = None, False
    if p.is_a("IfcPropertySingleValue"):
        v = p.NominalValue
        value, simple = (getattr(v, "wrappedValue", v) if v is not None else None), True
    elif p.is_a("IfcPropertyEnumeratedValue"):
        value, simple = ", ".join(str(getattr(x, "wrappedValue", x)) for x in (p.EnumerationValues or ())), True
    elif p.is_a("IfcPhysicalSimpleQuantity"):
        value, simple = p[3], True
    else:
        # The other kinds the templates use (core 1.48.0), shown as text: a range, a list, a table, a reference or a complex property.
        value, kind = _ifc_prop_text(p)
        out = {"name": str(p.Name), "value": _ifc_clip(value, 200) if value is not None else None, "unit": None, "simple": False}
        if kind:
            out["kind"] = kind
        return out
    unit = None
    if simple and isinstance(value, (int, float)) and not isinstance(value, bool):
        try:
            unit = _ifc_unit_symbol(ifcopenshell.util.unit.get_property_unit(p, model))
        except Exception:
            unit = None
        if isinstance(value, float):
            value = round(value, 9)
    elif value is not None and not isinstance(value, (str, bool)):
        value = str(value)
    if isinstance(value, str):
        value = _ifc_clip(value, 200)
    out = {"name": str(p.Name), "value": value, "unit": unit, "simple": simple}
    if p.is_a("IfcPhysicalSimpleQuantity"):  # F624 a: a length, an area or a volume, which the geometry gives in a base quantity set
        out["geometric"] = p.is_a("IfcQuantityLength") or p.is_a("IfcQuantityArea") or p.is_a("IfcQuantityVolume")
    return out


def _ifc_prop_text(p, depth=0):
    """A property that is not a single value as a short text and its kind (bounded, list, table, reference, complex), for Ändra."""
    w = lambda v: "" if v is None else str(round(v.wrappedValue, 9) if isinstance(getattr(v, "wrappedValue", None), float) else getattr(v, "wrappedValue", v))
    if p.is_a("IfcPropertyBoundedValue"):
        sp = getattr(p, "SetPointValue", None)
        return (w(p.LowerBoundValue) or "…") + "–" + (w(p.UpperBoundValue) or "…") + (" (" + w(sp) + ")" if sp is not None else ""), "bounded"
    if p.is_a("IfcPropertyListValue"):
        return "[" + ", ".join(w(v) for v in (p.ListValues or ())) + "]", "list"
    if p.is_a("IfcPropertyTableValue"):
        pairs = zip(p.DefiningValues or (), p.DefinedValues or ())
        return ", ".join(w(a) + " → " + w(b) for a, b in pairs), "table"
    if p.is_a("IfcPropertyReferenceValue"):
        r = p.PropertyReference
        if r is None:
            return None, "reference"
        return str(getattr(r, "Name", None) or (r.is_a() + " #" + str(r.id()))), "reference"
    if p.is_a("IfcComplexProperty") and depth < 3:
        return "{" + ", ".join(str(x.Name) + " " + (_ifc_prop_text(x, depth + 1)[0] or "") if not x.is_a("IfcPropertySingleValue") else str(x.Name) + " " + w(x.NominalValue)
                               for x in (p.HasProperties or ())) + "}", "complex"
    return None, None


def _ifc_sets_brief(model, e, typ):
    """The property sets and quantity sets an element has of its own and those of its type, for Ändra (B-194): per set its name,
    whether it is a quantity set, where it is (on "element" or "type"), how many objects share it, and its properties
    (_ifc_prop_brief); a quantity set also its method of measurement and whether it holds base quantities (F624 a). Each property
    has its value as set_properties takes it too ("raw", the core's read_properties, 1.48.0: metres, m², m³ and degrees, a bounded
    value, a list, a table, a reference, a complex property), which Ändra fills its fields from. A predefined set (a door's or a
    window's lining and panels: IfcPreDefinedPropertySet) is listed with its attributes, marked predefined (_ifc_predefined_brief),
    to be read. The element's first, by name."""
    from ifc_model_ops import read_properties
    out = []
    for on, obj in (("element", e), ("type", typ)):
        if obj is None:
            continue
        try:
            raws = {False: read_properties(model, obj), True: read_properties(model, obj, quantities=True)}
        except Exception:
            raws = {False: {}, True: {}}
        if obj.is_a("IfcTypeObject"):
            defs = list(obj.HasPropertySets or ())
        else:
            defs = []
            for rel in (getattr(obj, "IsDefinedBy", None) or ()):
                if rel.is_a("IfcRelDefinesByProperties"):
                    d = rel.RelatingPropertyDefinition
                    defs += list(d) if isinstance(d, (list, tuple)) else [d]
        for d in defs:
            if d is not None and (d.is_a("IfcPreDefinedPropertySet") or d.is_a() in _PREDEFINED_SETS):
                try:
                    out.append(_ifc_predefined_brief(model, d, on))
                except Exception:
                    pass
                continue
            if d is None or not (d.is_a("IfcPropertySet") or d.is_a("IfcElementQuantity")) or not d.Name:
                continue
            qto = d.is_a("IfcElementQuantity")
            rels = (getattr(d, "DefinesOccurrence", None) or getattr(d, "PropertyDefinitionOf", None) or ()) if not obj.is_a("IfcTypeObject") else ()
            shared = sum(len(r.RelatedObjects or ()) for r in rels) or 1
            props = [_ifc_prop_brief(model, p) for p in ((d.Quantities if qto else d.HasProperties) or ()) if p.Name]
            raw = raws[qto].get(str(d.Name)) or {}
            for p in props:
                if p["name"] in raw:
                    p["raw"] = raw[p["name"]]
            item = {"name": str(d.Name), "qto": qto, "on": on, "shared": shared, "properties": props}
            if qto:
                # F624 a: the method of measurement, and whether the set holds base quantities, which are measured on the geometry
                # (a Qto_...BaseQuantities set of the method BaseQuantities or none, as the core's base_method reads it).
                method = _ifc_text(getattr(d, "MethodOfMeasurement", None)) or ""
                name = item["name"].lower()
                item["method"] = method
                item["base"] = method.strip().lower() in ("", "basequantities") and name.startswith("qto_") and name.endswith("basequantities")
            out.append(item)
    out.sort(key=lambda x: (x["on"] != "element", x["name"].lower()))
    return out


# The predefined sets of IFC2X3, which are no IfcPreDefinedPropertySet there (IFC4 and later derive them from it).
_PREDEFINED_SETS = frozenset(("IfcDoorLiningProperties", "IfcDoorPanelProperties", "IfcWindowLiningProperties", "IfcWindowPanelProperties",
                              "IfcPermeableCoveringProperties", "IfcReinforcementDefinitionProperties"))
_LENGTH_TYPES = frozenset(("IfcLengthMeasure", "IfcPositiveLengthMeasure", "IfcNonNegativeLengthMeasure"))


def _ifc_predefined_brief(model, d, on):
    """A predefined property set (IfcDoorLiningProperties, IfcWindowPanelProperties …) as Ändra lists it, to be read, not changed:
    {"name" (its Name, else its class), "ifc_class", "qto": False, "on", "shared": 1, "predefined": True, "properties"}, each
    attribute it has beside GlobalId, OwnerHistory, Name and Description that is a value, not an entity, by its attribute name;
    lengths in metres."""
    import ifcopenshell.util.unit
    try:
        scale = float(ifcopenshell.util.unit.calculate_unit_scale(model) or 1.0)
    except Exception:
        scale = 1.0
    props = []
    try:
        attrs = _ifc_declaration(_ifc_schema(getattr(model, "schema_identifier", None) or model.schema), d.is_a()).all_attributes()
    except Exception:
        attrs = []
    for i, a in enumerate(attrs):
        if a.name() in ("GlobalId", "OwnerHistory", "Name", "Description"):
            continue
        try:
            v = d[i]
        except Exception:
            continue
        if v is None or hasattr(v, "is_a") or isinstance(v, (list, tuple)):
            continue
        try:
            declared = a.type_of_attribute().declared_type().name()
        except Exception:
            declared = ""
        unit = None
        if declared in _LENGTH_TYPES and isinstance(v, (int, float)) and not isinstance(v, bool):
            v, unit = round(float(v) * scale, 6), "m"
        elif isinstance(v, float):
            v = round(v, 9)
        props.append({"name": a.name(), "value": v if isinstance(v, (int, float, bool)) else _ifc_clip(v, 200), "unit": unit, "simple": False, "kind": "predefined"})
    return {"name": _ifc_text(getattr(d, "Name", None)) or d.is_a(), "ifc_class": d.is_a(), "qto": False, "on": on, "shared": 1, "predefined": True, "properties": props}


def _ifc_material_entities(e):
    """The materials an element's material holds (one material, a set's layers, profiles or constituents, a list), each once by
    its name, in order: [(name, IfcMaterial)]."""
    import ifcopenshell.util.element as el
    try:
        m = el.get_material(e, should_skip_usage=True)
    except Exception:
        m = None
    found = []
    if m is not None:
        if m.is_a("IfcMaterial"):
            found = [m]
        elif m.is_a("IfcMaterialLayerSet"):
            found = [x.Material for x in (m.MaterialLayers or [])]
        elif m.is_a("IfcMaterialProfileSet"):
            found = [x.Material for x in (m.MaterialProfiles or [])]
        elif m.is_a("IfcMaterialConstituentSet"):
            found = [x.Material for x in (m.MaterialConstituents or [])]
        elif m.is_a("IfcMaterialList"):
            found = list(m.Materials or [])
    out, seen = [], set()
    for x in found:
        name = _ifc_text(getattr(x, "Name", None)) if x is not None else None
        if name and name not in seen:
            seen.add(name)
            out.append((name, x))
    return out


def _ifc_resource_sets(model, e):
    """The property sets of an element's materials and profiles for Ändra (PLAN 19 c, core 1.48.0): {"material_templates",
    "profile_templates", "materials": [{"name", "sets"}], "profiles": [{"name", "ifc_class", "sets"}]}, the templates IfcOpenShell
    has for IfcMaterial (Pset_MaterialCommon, Pset_MaterialThermal …) and for the profiles' classes (Pset_ProfileMechanical), and
    each material's (_ifc_material_entities) and named profile's (_ifc_profile_classes_brief's) sets as _ifc_sets_brief gives an
    element's, with on "material" or "profile". set_properties writes them by the material's or the profile's name. IFC2X3 has
    no templates for either and no sets on profiles, so it gets none."""
    from ifc_model_ops import read_properties
    out = {"material_templates": [], "profile_templates": [], "materials": [], "profiles": []}
    if model.schema == "IFC2X3":
        return out
    schema = getattr(model, "schema_identifier", None) or model.schema

    def sets_of(obj, on):
        try:
            raw = read_properties(model, obj)
        except Exception:
            raw = {}
        listed = []
        for d in getattr(obj, "HasProperties", None) or ():
            if not d.is_a("IfcExtendedProperties") or not d.Name:
                continue
            props = [_ifc_prop_brief(model, p) for p in (d.Properties or ()) if p.Name]
            for p in props:
                if p["name"] in (raw.get(str(d.Name)) or {}):
                    p["raw"] = raw[str(d.Name)][p["name"]]
            listed.append({"name": str(d.Name), "qto": False, "on": on, "shared": 1, "properties": props})
        return sorted(listed, key=lambda x: x["name"].lower())

    materials = _ifc_material_entities(e)
    if materials:
        out["material_templates"] = [dict(x, targets=["material"]) for x in _ifc_templates(schema, "IfcMaterial", model=model)]
        out["materials"] = [{"name": name, "sets": sets_of(m, "material")} for name, m in materials]
    names = set(_ifc_profile_classes_brief(e)["profiles"])
    profiles, seen = [], set()
    for p in model.by_type("IfcProfileDef"):
        name = _ifc_text(getattr(p, "ProfileName", None))
        if name in names and name not in seen:
            seen.add(name)
            profiles.append((name, p))
    found = {}
    for name, p in profiles:
        for x in _ifc_templates(schema, p.is_a(), model=model):
            found.setdefault(x["name"], dict(x, targets=["profile"]))
        out["profiles"].append({"name": name, "ifc_class": p.is_a(), "sets": sets_of(p, "profile")})
    out["profile_templates"] = sorted(found.values(), key=lambda x: x["name"])
    return out


def _ifc_own_templates(model, e, predefined_type=""):
    """The model's own property set templates (IfcPropertySetTemplate, such as define_pset_template makes) that apply to an element,
    as _ifc_templates gives IfcOpenShell's, each marked own: its ApplicableEntity names the element's class or a class above it (with
    the element's PredefinedType when one is given; none is IfcObject), a type's for the occurrence classes it types, and its
    TemplateType fits (PSET_OCCURRENCEDRIVEN only on occurrences, PSET_TYPEDRIVENONLY only on types). By name."""
    if model.schema == "IFC2X3":
        return []
    is_type = e.is_a("IfcTypeObject")
    classes = [e.is_a()]
    if is_type:
        try:
            import ifcopenshell.util.type
            classes += [getattr(x, "ifc_class", x) for x in ifcopenshell.util.type.get_applicable_entities(e.is_a(), model.schema) or ()]  # a tuple since 0.9.1
        except Exception:
            pass

    schema = _ifc_schema(getattr(model, "schema_identifier", None) or model.schema)

    def fits(entry):
        cls, _, pre = entry.strip().partition("/")
        if not cls or (pre and pre.upper() != str(predefined_type or "").upper()):
            return False
        for c in classes:
            decl = _ifc_declaration(schema, c)
            try:
                if decl is not None and decl._is(cls):
                    return True
            except Exception:
                continue
        return False

    out = []
    for t in model.by_type("IfcPropertySetTemplate"):
        kind = str(t.TemplateType or "")
        if (kind == "PSET_OCCURRENCEDRIVEN" and is_type) or (kind == "PSET_TYPEDRIVENONLY" and not is_type) or not t.Name:
            continue
        if kind not in ("PSET_OCCURRENCEDRIVEN", "PSET_TYPEDRIVENONLY", "PSET_TYPEDRIVENOVERRIDE", "NOTDEFINED", ""):
            continue
        applies = [x for x in str(t.ApplicableEntity or "IfcObject").split(",") if x.strip()] or ["IfcObject"]
        if not any(fits(x) for x in applies):
            continue
        props = _ifc_template_properties(t, model)
        if props:
            out.append({"name": str(t.Name), "description": _ifc_clip(t.Description, 200), "properties": props, "own": True,
                        "template_type": kind or None, "applicable": str(t.ApplicableEntity or "") or None})
    return sorted(out, key=lambda x: x["name"].lower())


_QUANTITY_MEASURES = {"Q_LENGTH": "IFCLENGTHMEASURE", "Q_AREA": "IFCAREAMEASURE", "Q_VOLUME": "IFCVOLUMEMEASURE",
                      "Q_COUNT": "IFCCOUNTMEASURE", "Q_WEIGHT": "IFCMASSMEASURE", "Q_TIME": "IFCTIMEMEASURE"}


def _ifc_template_types(p):
    """The data types of a property template in upper case, none where it gives no single one to try (a reference, a complex property)."""
    kind = str(getattr(p, "TemplateType", None) or "")
    if kind in _QUANTITY_MEASURES:
        return [_QUANTITY_MEASURES[kind]]
    if kind == "P_REFERENCEVALUE" or not p.is_a("IfcSimplePropertyTemplate"):
        return []
    both = [p.PrimaryMeasureType] + ([p.SecondaryMeasureType] if kind == "P_TABLEVALUE" else [])
    return [str(x).upper() for x in both if x and str(x).upper().startswith("IFC")]


def _ifc_class_sets(classes):
    """The standard's sets that go on each class, for the requirements of a sheet (data/requirement-sheet, P-1149):
    {class: {set: {property: {"types": [data types], "versions": [releases that have it]}}}}. A class is written IfcCovering or
    IfcCovering.CEILING; the newest release that has the property gives its data types, and a class no release has is left out."""
    import ifcopenshell
    import ifcopenshell.util.pset
    out = {}
    for version, name in (("IFC4X3", "IFC4X3_ADD2"), ("IFC4", "IFC4"), ("IFC2X3", "IFC2X3")):
        templates = ifcopenshell.util.pset.get_template(version)
        declared = ifcopenshell.ifcopenshell_wrapper.schema_by_name(name)
        for wanted in classes:
            cls, _, predefined = str(wanted).partition(".")
            try:
                entity = declared.declaration_by_name(cls).as_entity()
            except Exception:
                entity = None
            if entity is None:
                continue
            for t in templates.get_applicable(cls, predefined, schema=version):
                if not t.Name:
                    continue
                props = out.setdefault(str(wanted), {}).setdefault(str(t.Name), {})
                for p in t.HasPropertyTemplates or ():
                    if p.Name:
                        props.setdefault(str(p.Name), {"types": _ifc_template_types(p), "versions": []})["versions"].append(name)
    return out


def _ifc_template_table(schema):
    """The standard's property and quantity sets of a schema as a small table for the lint of an IDS file (data/ids-templates):
    {set: {property: [data types in upper case]}} from IfcOpenShell's templates, and {"types": [...], "values": [...]} for a property
    whose values the standard lists. The list of types is empty where the template gives no single
    data type to try (a reference, a complex property). IFC2X3's file has no quantity sets of its own: IFC4's Qto_ names stand in."""
    import ifcopenshell.util.pset
    name = _ifc_schema(schema).name().upper()
    name = "IFC4X3_ADD2" if name.startswith("IFC4X3") else "IFC4" if name.startswith("IFC4") else name

    def entry(p):
        listed = p.Enumerators if p.is_a("IfcSimplePropertyTemplate") and str(p.TemplateType or "") == "P_ENUMERATEDVALUE" else None
        values = [str(v.wrappedValue).strip() for v in (listed.EnumerationValues or ())] if listed is not None else []  # some have line breaks round them
        return {"types": _ifc_template_types(p), "values": values} if values else _ifc_template_types(p)

    def sets_of(version, keep=lambda n: True):
        out = {}
        for f in ifcopenshell.util.pset.get_template(version).templates:
            for t in f.by_type("IfcPropertySetTemplate"):
                if t.Name and keep(str(t.Name)):
                    out.setdefault(str(t.Name), {}).update({str(p.Name): entry(p) for p in t.HasPropertyTemplates or () if p.Name})
        return out
    table = sets_of(name)
    if name == "IFC2X3" and not any(n.startswith("Qto_") for n in table):
        table.update(sets_of("IFC4", lambda n: n.startswith("Qto_")))
    return table


def _ifc_class_search(schema, query, limit=12):
    """The classes of a schema for a thing named in English IFC words (decision B-57.2). Every word of the query must occur, in any
    case, in the class's name, its description, a PredefinedType's name or doc, or a name IfcOpenShell suggests for the class
    (ifcopenshell.util.doc; without its data the schema's names and enumerations alone). Among the non-abstract elements, spatial
    elements and type products, hits on the class's own name come first, then those on a PredefinedType's name, then the rest, and
    occurrences before types; a type whose occurrence class is a hit is left out. Per hit: class, the matching PredefinedTypes with
    their docs (all of them when the class's name matched; deprecated ones last and marked, IFC102), a description clipped to about
    300 characters, spec_url when known, and the type class (for a type, the occurrence class)."""
    import re
    import ifcopenshell.util.doc as doc
    import ifcopenshell.util.type as types
    s = _ifc_schema(schema)
    family = "IFC4X3" if s.name().upper().startswith("IFC4X3") else s.name().upper()
    words = [w for w in re.split(r"[^0-9a-z]+", str(query).lower()) if w]
    if not words:
        raise DataspatiumError("give the thing to look for in English IFC words, such as sink, handrail or curtain wall")
    try:
        docs = (doc.get_db(s.name()) or {}).get("entities") or {}
    except Exception:
        docs = {}
    roots = [d for d in (_ifc_declaration(s, n) for n in CLASS_ROOTS) if d is not None]
    found = []
    for name in sorted({n for r in roots for n in _ifc_concrete(r)}):
        decl = s.declaration_by_name(name)
        info = docs.get(name) or {}
        pt_docs = info.get("predefined_types") or {}
        pts = list(dict.fromkeys((_ifc_enum_items(decl) or []) + list(pt_docs)))
        try:
            suggested = doc.get_class_suggestions(s.name(), name) or []
        except Exception:
            suggested = []
        lname, ldesc = name.lower(), str(info.get("description") or "").lower()

        def in_pt(w, pt):
            return w in pt.lower() or w in str(pt_docs.get(pt) or "").lower()
        said = [x for x in suggested if any(w in str(x.get("name", "")).lower() for w in words)]
        if not all(w in lname or w in ldesc or any(in_pt(w, pt) for pt in pts) or any(w in str(x.get("name", "")).lower() for x in said) for w in words):
            continue
        by_name = all(w in lname for w in words)
        tier = 0 if by_name else 1 if all(w in lname or any(w in pt.lower() for pt in pts) for w in words) else 2
        chosen = pts if by_name else [pt for pt in pts if any(in_pt(w, pt) for w in words) or any(x.get("predefined_type") == pt for x in said)]
        gone = set(DEPRECATED_VALUES.get(family, {}).get(name, ())) | {pt for pt in pts if ".deprecated" in str(pt_docs.get(pt) or "")}
        hit = {"class": name, "predefined_types": [dict({"name": pt, "doc": _ifc_clip(str(pt_docs.get(pt) or "").replace("{ .deprecated}", ""), 200) or None},
                                                        **({"deprecated": True} if pt in gone else {})) for pt in sorted(chosen, key=lambda p: p in gone)],
               "description": _ifc_clip(info.get("description")) or None}
        if info.get("spec_url"):
            hit["spec_url"] = info["spec_url"]
        if said:
            hit["known_as"] = [str(x.get("name")) for x in said]
        is_type = _ifc_below(decl, "IfcTypeProduct")
        try:
            pair = types.get_applicable_entities(name, schema=s.name()) if is_type else types.get_applicable_types(name, schema=s.name())
        except Exception:
            pair = []
        pair = [getattr(x, "ifc_class", x) for x in pair]
        hit["occurrence_class" if is_type else "type_class"] = pair[0] if pair else None
        if len(pair) > 1:
            hit["occurrence_classes" if is_type else "type_classes"] = pair[:8]
        found.append(((tier, is_type, len(name), name), hit))
    found.sort(key=lambda x: x[0])
    # A type is left out when its occurrence class matched as well (IFC2X3 keeps IfcSanitaryTerminalType over IfcFlowTerminal).
    tiers = {h["class"]: key[0] for key, h in found}
    hits = [h for key, h in found if tiers.get(h.get("occurrence_class"), 9) > key[0]]
    return hits[:max(1, min(50, int(limit or 12)))]


def _ifc_class_report(model, limit=50):
    """What in a model falls short of the right IFC class (decision B-57.2), as counts and up to `limit` examples each: proxies
    (IfcBuildingElementProxy); USERDEFINED without the name of the type, ObjectType on an occurrence or ElementType on a type (the
    schema's CorrectPredefinedType and OJT001); elements without a type although their class has a type class; occurrences with a
    PredefinedType of their own while their type has one other than NOTDEFINED (OJT001: the occurrence's must then be empty; IFC4
    and later); and elements outside the spatial structure, neither contained nor part of an element that is (SPS007). Feature
    elements (openings) are left out of the last three, as SPS007 does."""
    import ifcopenshell.util.element as el
    import ifcopenshell.util.type as types
    schema = getattr(model, "schema_identifier", None) or model.schema
    pairs = {}

    def type_classes(cls):
        if cls not in pairs:
            try:
                pairs[cls] = list(types.get_applicable_types(cls, schema=schema))[:5]
            except Exception:
                pairs[cls] = []
        return pairs[cls]

    def bucket(rule=None):
        return dict({"count": 0, "examples": []}, **({"rule": rule} if rule else {}))

    def add(b, e, **extra):
        b["count"] += 1
        if len(b["examples"]) < limit:
            rec = {"id": e.id(), "guid": getattr(e, "GlobalId", None), "ifc_class": e.is_a(), "name": _ifc_text(getattr(e, "Name", None))}
            rec.update({k: v for k, v in extra.items() if v is not None})
            b["examples"].append(rec)

    def located(e, depth=0):
        if getattr(e, "ContainedInStructure", None):
            return True
        wholes = [r.RelatingObject for inverse in ("Decomposes", "Nests") for r in (getattr(e, inverse, None) or ())]
        return depth < 32 and any(hasattr(w, "ContainsElements") or located(w, depth + 1) for w in wholes)

    proxies, untyped = bucket(), dict(bucket(), by_class={})
    userdefined = dict(bucket(CLASS_RULES["userdefined"]), occurrences=0, types=0)
    conflicts, outside = bucket(CLASS_RULES["type_conflicts"]), bucket(CLASS_RULES["outside"])
    gone = _ifc_placeholders(model)
    elements = [e for e in model.by_type("IfcElement") if e.id() not in gone]
    for e in elements:
        if e.is_a("IfcBuildingElementProxy"):
            add(proxies, e, object_type=_ifc_text(getattr(e, "ObjectType", None)), predefined_type=getattr(e, "PredefinedType", None))
        if e.is_a("IfcFeatureElement"):
            continue
        if el.get_type(e) is None and type_classes(e.is_a()):
            add(untyped, e, type_classes=type_classes(e.is_a()))
            untyped["by_class"][e.is_a()] = untyped["by_class"].get(e.is_a(), 0) + 1
        if not located(e):
            add(outside, e)
    untyped["by_class"] = dict(sorted(untyped["by_class"].items(), key=lambda x: (-x[1], x[0]))[:30])
    for o in model.by_type("IfcObject"):
        if getattr(o, "PredefinedType", None) == "USERDEFINED" and not str(getattr(o, "ObjectType", None) or "").strip():
            userdefined["occurrences"] += 1
            add(userdefined, o, kind="occurrence")
    for t in model.by_type("IfcTypeObject"):
        named = next((a for a in ("ElementType", "ProcessType", "ResourceType") if hasattr(t, a)), None)
        if named and getattr(t, "PredefinedType", None) == "USERDEFINED" and not str(getattr(t, named, None) or "").strip():
            userdefined["types"] += 1
            add(userdefined, t, kind="type")
    if model.schema != "IFC2X3":
        for rel in model.by_type("IfcRelDefinesByType"):
            t = rel.RelatingType
            tpt = getattr(t, "PredefinedType", None)
            if tpt is None or str(tpt).startswith("NOTDEFINED"):
                continue
            for o in (rel.RelatedObjects or ()):
                if getattr(o, "PredefinedType", None) is not None:
                    add(conflicts, o, predefined_type=o.PredefinedType, differs=o.PredefinedType != tpt,
                        type={"id": t.id(), "ifc_class": t.is_a(), "name": _ifc_text(getattr(t, "Name", None)), "predefined_type": tpt})
    return {"schema": schema, "elements": len(elements), "proxies": proxies, "userdefined": userdefined, "untyped": untyped,
            "type_conflicts": conflicts, "outside": outside}


# Names of properties that hold, in a set of the model's own, what IFC has a place of its own for (Dataspatium's PLAN 28 step 4,
# phase 5 of modelling: tidy to native IFC). Compared in lower case without spaces, hyphens and underscores.
NATIVE_CLASS_PROPS = {"classification": None, "klassifikation": None, "klassificering": None, "coclass": "CoClass", "bsab": "BSAB 96",
                      "bsab96": "BSAB 96", "uniclass": "Uniclass 2015", "uniclass2015": "Uniclass 2015", "omniclass": "OmniClass",
                      "ns3451": "NS 3451", "cci": "CCI", "ccs": "CCS", "talo2000": "Talo 2000", "tfm": "TFM", "sb11": "SB11"}
NATIVE_MATERIAL_PROPS = ("material", "materiale", "materiaal", "materiaali")
NATIVE_GEO_PROPS = ("eastings", "northings", "easting", "northing", "epsg", "epsgcode", "crs", "coordinatesystem", "koordinatsystem",
                    "coordinatereferencesystem", "mapconversion", "projectbasepoint", "surveypoint")
NATIVE_STATUS_WORDS = {"NEW": "NEW", "EXISTING": "EXISTING", "DEMOLISH": "DEMOLISH", "TEMPORARY": "TEMPORARY", "NY": "NEW",
                       "BEFINTLIG": "EXISTING", "RIVS": "DEMOLISH", "RIVNING": "DEMOLISH", "TILLFALLIG": "TEMPORARY", "TILLFÄLLIG": "TEMPORARY",
                       # Archicad's "To be Demolished" (AC_Pset_RenovationAndPhasing, "Demolished" in older releases) and whole Swedish words.
                       "TOBEDEMOLISHED": "DEMOLISH", "DEMOLISHED": "DEMOLISH", "SKARIVAS": "DEMOLISH", "ATTRIVA": "DEMOLISH", "NYTT": "NEW",
                       "BEFINTLIGT": "EXISTING", "TILLFÄLLIGT": "TEMPORARY"}
NATIVE_STATUS_PROPS = ("status", "renovationstatus")
NATIVE_STEP_IDS = 500  # the most ids of one step, the catalogue's max_ids


# Where IFC keeps what a program's own property sets carry (the K8 checks of the Bonsai course, Dataspatium's PLAN 15 i); a set of
# EPset_ or BBIM_ not listed has no place the app knows.
NATIVE_OWN_SETS = {"EPset_Status": "Pset_*Common.Status", "EPset_Parametric": "IfcMaterialLayerSetUsage, IfcMaterialProfileSetUsage",
                   "EPset_MapConversion": "IfcMapConversion", "EPset_ProjectedCRS": "IfcProjectedCRS",
                   "EPset_Drawing": "IfcGeometricRepresentationSubContext (TargetView, TargetScale)",
                   "EPset_Annotation": "IfcStyledItem, IfcTextLiteralWithExtent", "BBIM_Dimension": "IfcStyledItem, IfcTextLiteral",
                   "BBIM_Array": "IfcRelDefinesByType", "BBIM_Linked_Aggregate": "IfcElementAssembly, IfcElementAssemblyType",
                   "BBIM_Stair": "IfcStairFlight.NumberOfRisers, RiserHeight, TreadLength", "BBIM_Railing": "Pset_RailingCommon",
                   "BBIM_Boolean": "IfcBooleanResult", "BBIM_Fitting": "IfcPipeFittingType, IfcDuctFittingType",
                   "BBIM_Roof": "IfcRoof, IfcSlab ROOF (IfcRelAggregates)", "BBIM_Door": "IfcDoorLiningProperties, IfcDoorPanelProperties",
                   "BBIM_Window": "IfcWindowLiningProperties, IfcWindowPanelProperties"}
NATIVE_OWN_PREFIXES = ("EPset_", "BBIM_")
# Those that may say what the model says nowhere else (a status the app cannot read, a drawing's view and scale, a vertical datum), so
# that no step takes them away unread.
NATIVE_KEPT_SETS = ("EPset_Status", "EPset_Drawing", "EPset_MapConversion", "EPset_ProjectedCRS")
NATIVE_TEXT_STEPS = 100  # the most label texts written in one go, half of what a change set holds
# A door type's hand in its name (3480L, E3068R, a word LEFT or HÖGER) and in its OperationType.
NATIVE_HAND_WORDS = {"L": "LEFT", "R": "RIGHT", "LEFT": "LEFT", "RIGHT": "RIGHT", "VÄNSTER": "LEFT", "HÖGER": "RIGHT", "VÄ": "LEFT", "HÖ": "RIGHT"}


def _ifc_native_more(model, add, bucket):
    """The checks of the Bonsai course's faults (K8, Dataspatium's PLAN 15 i) for _ifc_native_report: program sets (EPset_, BBIM_)
    with IFC's place; groups that carry a program's data (BBIM_ names, JSON in Description); surface styles defined in another
    program's file; label templates ({{Name}}) in place of values; leftovers (types without occurrences, elements without
    representation or parts, ports without element, empty relationships); structure (an IfcRoof that is a body of its own, spaces
    without boundaries, parts of an aggregate with a container of their own); door types whose name says the other hand than their
    OperationType; personal data and repeated programs in the owner history; and specification text in material names. Returns the
    buckets and the steps of the catalogue that exist for them (ifc-model-ops 1.36.0 for most): remove_psets for Bonsai's backported
    EPset_MapConversion and EPset_ProjectedCRS where the model's IfcMapConversion and IfcProjectedCRS hold every value they hold
    (_ifc_native_map_sets); set_material's rename and description for a material name with a line break or more than 80 characters
    (the first line, at most 80 characters and unique among the materials, as the name, the whole text as the description; a name
    over the catalogue's 200 characters, or with blanks at its ends, which the core strips, cannot be named and is left); edit_fill_type for a door type's hand; tidy_relations for parts
    of an element with a container of their own; purge_unused for the types, the ports and the empty relationships; and
    tidy_owner_history, without anonymising, for applications that break IfcApplication's rules UR1 and UR2 or persons and
    organisations alike in what they say. Anonymising is the person's choice: the card offers it apart (people's `personal`, the
    persons with personal data other than the neutral user the core writes itself).
    Which program sets may go: only those whose whole content IFC holds after the change set, so that nothing is lost. That is
    EPset_Status where every value is a status the steps write in the class's Pset_*Common (_ifc_native_report), and the two map sets
    where IFC's own entities say the same. The other EPset_ and BBIM_ sets carry what the app cannot write IFC's way in a step (a
    layer set usage's parameters, a drawing's or a stair's settings, Bonsai's own links), so they stay in these steps.
    Since P-852 also: change_class for a roof that is a slab (_ifc_native_slab_roofs); set_entity_attributes for a label's template
    whose value the model gives (_ifc_native_label_texts); and apart from the steps, as anonymising is, the steps that take a
    program's own data away without writing it elsewhere, which is the person's choice (discard): remove_psets for the program sets
    whose content is a program's settings, and delete_elements for the groups, whose members stay."""
    import re
    import ifcopenshell.util.element as el
    own_sets, groups, styles, templates = bucket("IfcPropertySet"), bucket("IfcGroup"), bucket("IfcSurfaceStyle"), bucket("IfcTextLiteral")
    leftovers, structure, hand = bucket("purge_unused"), bucket("IfcRelAggregates, IfcRelSpaceBoundary"), bucket("OperationType")
    people, names = bucket("IfcOwnerHistory"), bucket("IfcMaterial.Description")
    steps = []
    # Program sets, one example per set with the objects that carry it; sets the project library has a template for are the
    # project's own and stay.
    templated = {t.Name for t in model.by_type("IfcPropertySetTemplate")} if model.schema != "IFC2X3" else set()
    carriers = {}
    for rel in model.by_type("IfcRelDefinesByProperties"):
        ps = rel.RelatingPropertyDefinition
        name = getattr(ps, "Name", None) or ""
        if name.startswith(NATIVE_OWN_PREFIXES) and name not in templated:
            carriers.setdefault(name, []).extend(rel.RelatedObjects or ())
    for t in model.by_type("IfcTypeObject"):
        for ps in getattr(t, "HasPropertySets", None) or ():
            name = getattr(ps, "Name", None) or ""
            if name.startswith(NATIVE_OWN_PREFIXES) and name not in templated:
                carriers.setdefault(name, []).append(t)
    unknown = 0
    for name, objs in sorted(carriers.items()):
        place = NATIVE_OWN_SETS.get(name)
        unknown += place is None
        add(own_sets, objs[0], found="%s × %d" % (name, len(objs)), native=place)
    own_sets["unplaced"] = unknown
    discard = []
    for name, objs in sorted(carriers.items()):
        if name in NATIVE_OWN_SETS and name not in NATIVE_KEPT_SETS:
            ids = sorted({o.GlobalId for o in objs if o.is_a("IfcObjectDefinition") and o.GlobalId})
            discard += [{"tool": "remove_psets", "args": {"ids": ids[i:i + NATIVE_STEP_IDS], "psets": [name], "confirm": True}} for i in range(0, len(ids), NATIVE_STEP_IDS)]
    for name, ids in _ifc_native_map_sets(model, templated):
        steps.append({"tool": "remove_psets", "args": {"ids": ids, "psets": [name], "confirm": True}})
    # Groups that carry a program's data.
    plain, own_groups = [g for g in model.by_type("IfcGroup") if g.is_a() == "IfcGroup"], []
    for g in plain:
        desc = str(g.Description or "").lstrip()
        if str(g.Name or "").startswith(NATIVE_OWN_PREFIXES):
            add(groups, g, found="IfcGroup.Name = %s" % g.Name, native=NATIVE_OWN_SETS.get(g.Name))
            own_groups.append(g.GlobalId)
        elif desc.startswith(("{", "[")):
            add(groups, g, found="IfcGroup.Description = %s" % desc[:60])
            own_groups.append(g.GlobalId)
    own_groups = sorted({g for g in own_groups if g})
    discard += [{"tool": "delete_elements", "args": {"ids": own_groups[i:i + NATIVE_STEP_IDS], "confirm": True}} for i in range(0, len(own_groups), NATIVE_STEP_IDS)]
    # Surface styles defined in another program's file, one example per file.
    seen = set()
    for s in model.by_type("IfcExternallyDefinedSurfaceStyle"):
        loc = str(getattr(s, "Location", None) or "")
        if loc.lower().endswith((".ifc", ".ifcxml", ".ifczip")):
            continue
        if loc in seen:
            styles["count"] += 1
            continue
        seen.add(loc)
        owner = next((x for x in model.get_inverse(s) if x.is_a("IfcSurfaceStyle")), s)
        add(styles, owner, found="IfcExternallyDefinedSurfaceStyle.Location = %s" % (loc[-60:] or "$"), native="IfcSurfaceStyleRendering")
    # Label templates in place of values.
    for lit in model.by_type("IfcTextLiteral"):
        if "{{" in str(lit.Literal or ""):
            add(templates, lit, found="IfcTextLiteral.Literal = %s" % str(lit.Literal)[:60], native="IfcTextLiteral.Literal")
    if templates["count"]:
        texts = _ifc_native_label_texts(model)
        templates["unplaced"] = templates["count"] - len(texts)
        steps += [{"tool": "set_entity_attributes", "args": {"id": i, "attributes": {"Literal": text}}} for i, text in texts[:NATIVE_TEXT_STEPS]]
    # Leftovers: types without occurrences that no library declares (purge_unused removes them), elements without representation
    # or parts, ports without element, relationships without objects.
    declared = set()
    for rel in (model.by_type("IfcRelDeclares") if model.schema != "IFC2X3" else ()):
        if rel.RelatingContext.is_a("IfcProjectLibrary"):
            declared.update(o.id() for o in rel.RelatedDefinitions or ())
    unused = [t for t in model.by_type("IfcTypeProduct") if t.id() not in declared and not el.get_types(t)]
    for t in unused:
        add(leftovers, t, found="IfcRelDefinesByType = ()", native="purge_unused")
    placeholders = _ifc_placeholders(model)
    for e in model.by_type("IfcElement"):
        if e.id() not in placeholders and e.Representation is None and not e.is_a("IfcFeatureElement") and not getattr(e, "IsDecomposedBy", None):
            add(leftovers, e, found="Representation = $")
    orphans = 0  # ports without element and relationships without objects, which purge_unused removes too (core 1.36.0)
    if model.schema != "IFC2X3":
        for p in model.by_type("IfcDistributionPort"):
            if not getattr(p, "Nests", None) and not getattr(p, "ContainedIn", None) and not getattr(p, "ConnectedTo", None) and not getattr(p, "ConnectedFrom", None):
                add(leftovers, p, found="Nests = ()")
                orphans += 1
    for cls, attr in (("IfcRelNests", "RelatedObjects"), ("IfcRelAggregates", "RelatedObjects"), ("IfcRelContainedInSpatialStructure", "RelatedElements"),
                      ("IfcRelDefinesByType", "RelatedObjects"), ("IfcRelAssociates", "RelatedObjects")):
        for r in model.by_type(cls):
            if not getattr(r, attr, None):
                add(leftovers, r, found="%s = ()" % attr)
                orphans += 1
    # Structure: a roof that is a body of its own instead of a whole of roof slabs, spaces without boundaries, and parts of an
    # aggregate with a container of their own (IFC keeps the part in its whole alone).
    for r in model.by_type("IfcRoof"):
        if r.Representation is not None and not getattr(r, "IsDecomposedBy", None):
            add(structure, r, found="IfcRoof.Representation", native="IfcSlab ROOF (IfcRelAggregates)")
    steps += [{"tool": "change_class", "args": {"ids": ids, "ifc_class": "IfcSlab", "predefined_type": "ROOF"}} for ids in _ifc_native_slab_roofs(model)]
    bare = [s for s in model.by_type("IfcSpace") if not getattr(s, "BoundedBy", None)]
    structure["spaces"] = len(bare)
    tidy_parts = 0
    for rel in model.by_type("IfcRelAggregates"):
        if rel.RelatingObject.is_a("IfcElement"):
            for part in rel.RelatedObjects or ():
                if getattr(part, "ContainedInStructure", None):
                    add(structure, part, found="ContainedInStructure", native="IfcRelAggregates")
                    tidy_parts += part.is_a("IfcElement")
    # A door type whose name says the other hand than its OperationType, such as a copy mirrored as 3480L that kept
    # SINGLE_SWING_RIGHT; edit_fill_type turns it (its geometry is made anew), when it has doors to take its size from: doors with
    # OverallWidth and OverallHeight (Bonsai's doors have none, its sizes stand in the type's own sets), else the finding stands alone.
    for t in model.by_type("IfcDoorType" if model.schema != "IFC2X3" else "IfcDoorStyle"):
        op = str(getattr(t, "OperationType", None) or "")
        has = "LEFT" if op.endswith("LEFT") else "RIGHT" if op.endswith("RIGHT") else None
        m = re.search(r"(?:\d|\b)(L|R)$|\b(LEFT|RIGHT|VÄNSTER|HÖGER|VÄ|HÖ)\b", str(t.Name or "").upper())
        says = NATIVE_HAND_WORDS.get((m.group(1) or m.group(2))) if m else None
        if has and says and has != says:
            other = op[:-len(has)] + says
            add(hand, t, found="%s.OperationType = %s" % (t.Name, op), native=other)
            if model.schema != "IFC2X3" and any(getattr(o, "OverallWidth", None) and getattr(o, "OverallHeight", None) for o in el.get_types(t)):
                steps.append({"tool": "edit_fill_type", "args": {"type": t.GlobalId, "operation": other}})
    # Personal data and repeated programs in the owner history; the neutral user the core writes itself (Identification user,
    # FamilyName User, nothing else) is no one's personal data.
    personal = 0
    for p in model.by_type("IfcPerson"):
        filled = [a for a in ("Identification", "FamilyName", "GivenName", "MiddleNames") if getattr(p, a, None)]
        neutral = (p[0], p.FamilyName) == ("user", "User") and not (p.GivenName or p.MiddleNames or p.PrefixTitles or p.SuffixTitles or p.Addresses)
        if filled and not neutral:
            add(people, p, found="IfcPerson: " + ", ".join(filled))
            personal += 1
    addresses = model.by_type("IfcTelecomAddress") + model.by_type("IfcPostalAddress")
    people["count"] += len(addresses)
    apps = model.by_type("IfcApplication")
    header = header_facts(model)["people"]
    people["count"] += len(header)
    people.update(header=len(header), owner_histories=len(model.by_type("IfcOwnerHistory")), addresses=len(addresses), applications=len(apps), personal=personal,
                  distinct_applications=len({(a.ApplicationIdentifier, a.Version, a.ApplicationFullName) for a in apps}))
    if people["distinct_applications"] < people["applications"]:
        people["count"] += people["applications"] - people["distinct_applications"]
    # IfcApplication's rules UR1 (one identifier, one application) and UR2 (one full name and version, one application), and
    # persons and organisations repeated alike: tidy_owner_history merges and identifies them.
    def repeated(values):
        values = list(values)
        return len(set(values)) < len(values)
    owners_untidy = (repeated(a.ApplicationIdentifier for a in apps) or repeated((a.ApplicationFullName, a.Version) for a in apps)
                     or repeated(tuple(str(v) for v in p) for p in model.by_type("IfcPerson"))
                     or repeated(tuple(str(v) for v in o) for o in model.by_type("IfcOrganization"))
                     or repeated(tuple(str(v) for v in h) for h in model.by_type("IfcOwnerHistory")))
    # Specification text in material names: a line break or more than 80 characters; set_material moves it into the description
    # and gives the material its first line as its name, unique among the materials.
    taken = {str(m.Name or "") for m in model.by_type("IfcMaterial")}
    renamed = {}
    for mat in model.by_type("IfcMaterial"):
        text = str(mat.Name or "")
        if "\n" in text or "\r" in text or len(text) > 80:
            add(names, mat, found="IfcMaterial.Name = %s" % re.sub(r"\s*[\r\n]+\s*", " / ", text)[:60])
            if text not in renamed and len(text) <= 200 and text.strip() and text == text.strip():  # the core names it stripped
                renamed[text] = _ifc_native_material_name(text, taken)
                taken.add(renamed[text])
    for text, name in renamed.items():
        steps.append({"tool": "set_material", "args": {"material": text, "category": None, "density": None, "resource": None,
                                                       "rename": name, "description": text if model.schema != "IFC2X3" else None}})
    if tidy_parts:
        steps.append({"tool": "tidy_relations", "args": {"confirm": True}})
    if unused or orphans:
        steps.append({"tool": "purge_unused", "args": {"confirm": True}})
    if owners_untidy:
        steps.append({"tool": "tidy_owner_history", "args": {"anonymise": False, "confirm": True}})
    return {"own_sets": own_sets, "groups": groups, "styles": styles, "templates": templates, "leftovers": leftovers,
            "structure": structure, "hand": hand, "people": people, "names": names, "discard": discard}, steps


def _ifc_native_slab_roofs(model):
    """The roofs that are slabs: IfcRoof instances without parts whose Body is one plate, an extrusion (with or without cuts) that is
    thin across its profile (less than 1 m and less than half its profile's least extent) or that a layer set usage says is built up
    along AXIS3, as Bonsai draws a roof's panels. A type's roofs come together, since change_class changes the type with them, and
    none of a type that also types another roof. Returns lists of at most 500 GlobalIds."""
    import ifcopenshell.util.element as el
    import ifcopenshell.util.unit
    metre = float(ifcopenshell.util.unit.calculate_unit_scale(model) or 1.0)

    def least(profile):
        """The least extent of a profile along its axes, in file units, or None for one it cannot be read from."""
        if profile.is_a("IfcRectangleProfileDef"):
            return min(profile.XDim, profile.YDim)
        curve = getattr(profile, "OuterCurve", None)
        if curve is not None and curve.is_a("IfcPolyline"):
            pts = [p.Coordinates for p in curve.Points]
        elif curve is not None and curve.is_a("IfcIndexedPolyCurve"):
            pts = list(curve.Points.CoordList)
        else:
            return None
        return min(max(p[k] for p in pts) - min(p[k] for p in pts) for k in (0, 1)) if pts else None

    def plate(roof):
        if roof.Representation is None or getattr(roof, "IsDecomposedBy", None):
            return False
        bodies = [r for r in roof.Representation.Representations if r.RepresentationIdentifier == "Body"]
        items = list(bodies[0].Items or ()) if len(bodies) == 1 else []
        if len(items) == 1 and items[0].is_a("IfcMappedItem"):
            items = list(items[0].MappingSource.MappedRepresentation.Items or ())
        if len(items) != 1:
            return False
        solid = items[0]
        while solid.is_a("IfcBooleanResult"):
            solid = solid.FirstOperand
        if not solid.is_a("IfcExtrudedAreaSolid"):
            return False
        usage = el.get_material(roof)
        if usage is not None and usage.is_a("IfcMaterialLayerSetUsage") and usage.LayerSetDirection == "AXIS3":
            return True
        extent = least(solid.SweptArea)
        return extent is not None and solid.Depth * metre < 1.0 and solid.Depth < extent / 2.0
    groups, whole = {}, {}
    for r in model.by_type("IfcRoof"):
        t = el.get_type(r)
        key = t.id() if t is not None else -r.id()
        whole[key] = whole.get(key, True) and plate(r) and (t is None or t.is_a("IfcRoofType"))
        groups.setdefault(key, []).append(r.GlobalId)
    out = []
    for key, ids in sorted(groups.items(), key=lambda x: min(x[1])):
        if not whole[key] or len(ids) > NATIVE_STEP_IDS:
            continue
        if not out or len(out[-1]) + len(ids) > NATIVE_STEP_IDS:
            out.append([])
        out[-1] += sorted(ids)
    return out


def _ifc_native_label_texts(model):
    """What the templates of labels say, where the model gives it: [(the IfcTextLiteral's id, its text)] for each IfcTextLiteral with
    {{...}} whose every annotation, also those that have it through their type's shape, is assigned to an element
    (IfcRelAssignsToProduct) and gives it the same text. Read are an attribute (Name, Description, Tag, LongName, ObjectType,
    PredefinedType, GlobalId), class, a property as Set.Property, and the same of the type with type. before it. A template with
    anything else, such as Bonsai's formulas, is left, and so is one without a value."""
    import re
    import ifcopenshell.util.element as el
    attributes = ("Name", "Description", "Tag", "LongName", "ObjectType", "PredefinedType", "GlobalId")

    def value(e, query):
        if query.startswith("type."):
            e, query = el.get_type(e), query[5:]
        if e is None:
            return None
        if query == "class":
            return e.is_a()
        if query in attributes:
            v = getattr(e, query, None)
        elif query.count(".") == 1:
            v = el.get_pset(e, *query.split("."))
        else:
            return None
        if v is None or isinstance(v, (bool, list, tuple, dict)) or not str(v).strip():
            return None
        return "%g" % round(v, 6) if isinstance(v, float) else str(v)

    def filled(text, e):
        if "``" in text:
            return None
        got = {q: value(e, q.strip()) for q in re.findall(r"\{\{(.*?)\}\}", text)}
        if not got or None in got.values():
            return None
        return re.sub(r"\{\{(.*?)\}\}", lambda m: got[m.group(1)], text)
    said = {}
    for a in model.by_type("IfcAnnotation"):
        target = next((r.RelatingProduct for r in (a.HasAssignments or ()) if r.is_a("IfcRelAssignsToProduct")), None)
        items = [i for r in (a.Representation.Representations if a.Representation is not None else ()) for i in r.Items or ()]
        while items:
            i = items.pop()
            if i.is_a("IfcMappedItem"):
                items += list(i.MappingSource.MappedRepresentation.Items or ())
            elif i.is_a("IfcTextLiteral") and "{{" in str(i.Literal or ""):
                known = target is not None and (target.is_a("IfcObject") or target.is_a("IfcTypeObject"))
                said.setdefault(i.id(), set()).add(filled(str(i.Literal), target) if known else None)
    return [(i, next(iter(v))) for i, v in sorted(said.items()) if len(v) == 1 and None not in v]


def _ifc_native_material_name(text, taken):
    """A material's name from a name that carries its specification: its first line that holds anything, at most 80 characters (cut
    at a space where one falls in the latter half), made unique among `taken` with (2), (3) and so on."""
    import re
    line = next((x.strip() for x in re.split(r"[\r\n]+", text) if x.strip()), text.strip())
    if len(line) > 80:
        cut = line[:80]
        space = cut.rfind(" ")
        line = (cut[:space] if space >= 40 else cut).rstrip(" ,;:-/")
    name, n = line, 2
    while name in taken:
        tail = " (%d)" % n
        name = line[:80 - len(tail)].rstrip() + tail
        n += 1
    return name


def _ifc_native_map_sets(model, templated=()):
    """Bonsai's backported georeferencing sets that IFC holds already: EPset_MapConversion and EPset_ProjectedCRS of an object (not
    through its type) where the model has an IfcMapConversion (IFC4 and later) and every value of the set is the value of the
    attribute of the same name of an IfcMapConversion, or of its IfcProjectedCRS (a number within a millionth, a text alike but for
    case and spaces; Scale and XAxisAbscissa unset are 1, XAxisOrdinate 0; MapUnit the unit's name with its prefix). A value IFC lacks
    or says otherwise keeps the set. Returns [(name, [GlobalId, ...]), ...] in name order, at most 500 objects a name."""
    if model.schema == "IFC2X3":
        return []
    conversions = [c for c in model.by_type("IfcMapConversion")]
    if not conversions:
        return []
    defaults = {"Scale": 1.0, "XAxisAbscissa": 1.0, "XAxisOrdinate": 0.0}

    def unit_name(u):
        if u is None:
            return None
        if u.is_a("IfcSIUnit"):
            return (str(u.Prefix or "") + str(u.Name or "")).upper()
        return str(getattr(u, "Name", None) or "").upper() or None

    def same(want, have):
        if have is None or want is None:
            return False
        if isinstance(have, (int, float)) and not isinstance(have, bool):
            try:
                return abs(float(want) - float(have)) <= 1e-6 * max(1.0, abs(float(have)))
            except (TypeError, ValueError):
                return False
        return str(want).replace(" ", "").upper() == str(have).replace(" ", "").upper()

    def holds(entity, props):
        attributes = entity.get_info(recursive=False) if entity is not None else {}
        for name, value in props.items():
            if name in ("id", "type") or name not in attributes:
                return False
            have = getattr(entity, name)
            if name == "MapUnit":
                have = unit_name(have)
            elif have is None:
                have = defaults.get(name)
            if not same(value, have):
                return False
        return True

    def values(pset):
        out = {}
        for p in getattr(pset, "HasProperties", None) or ():
            if not p.is_a("IfcPropertySingleValue"):
                return None
            v = p.NominalValue.wrappedValue if p.NominalValue is not None else None
            if v is not None and str(v).strip() != "":
                out[p.Name] = v
        return out

    found = {}
    for rel in model.by_type("IfcRelDefinesByProperties"):
        ps = rel.RelatingPropertyDefinition
        name = getattr(ps, "Name", None)
        if name not in ("EPset_MapConversion", "EPset_ProjectedCRS") or name in templated:
            continue
        props = values(ps)
        if not props:
            continue
        ok = any(holds(c, props) if name == "EPset_MapConversion" else holds(c.TargetCRS, props) for c in conversions)
        if ok:
            found.setdefault(name, []).extend(o.GlobalId for o in rel.RelatedObjects or () if getattr(o, "GlobalId", None))
    return [(name, sorted(set(ids))[:NATIVE_STEP_IDS]) for name, ids in sorted(found.items()) if ids]


def _ifc_native_report(model, limit=50):
    """What a model writes in a way of its own where IFC has a place of its own (Dataspatium's PLAN 28 step 4, phase 5 of modelling;
    the study's idea 8), each check with its count, examples and the steps of the catalogue that write it IFC's way: a status in a set
    of its own, such as Bonsai's EPset_Status, to Status in the class's Pset_*Common (set_properties), or in its Pset_*TypeCommon
    (set_status); a classification as a text property, named after its system, to IfcClassificationReference (set_classification); a material as a text property to an
    IfcMaterial (assign); IfcSite's LandTitleNumber, which IFC4.3 deprecates, to Pset_LandRegistration.LandID (set_properties); and
    georeferencing in properties without an IfcMapConversion, which only Placera på kartan writes (no step); and the checks of the
    Bonsai course's faults (_ifc_native_more). What an element has IFC's way already is left alone, and the properties of its own
    stay: removing them is the person's choice, but for a program's own set (EPset_, BBIM_) whose every value the steps write IFC's
    way or IFC holds already (_ifc_native_removable): remove_psets takes it off the objects named, after the steps that write it."""
    import re
    import ifcopenshell
    import ifcopenshell.util.element as el
    import ifcopenshell.util.pset
    schema = getattr(model, "schema_identifier", None) or model.schema
    try:
        templates = ifcopenshell.util.pset.get_template(schema)
    except Exception:
        templates = None
    common = {}

    def common_of(cls):
        """The set that holds the class's Status, as the core's status_set finds it: from the class up through its superclasses, the
        first Pset_<Class>Common, else Pset_<Class>TypeCommon (where IFC keeps it for distribution elements and furniture), whose
        template has Status and applies to the class; or None."""
        if cls not in common:
            common[cls] = None
            try:
                decl = ifcopenshell.schema_by_name(schema).declaration_by_name(cls)
            except Exception:
                decl = None
            names = []
            while decl is not None:
                names.append(decl.name())
                decl = decl.supertype()
            lower = {n.lower() for n in names}
            for name in names:
                for pset in ("Pset_" + name[3:] + "Common", "Pset_" + name[3:] + "TypeCommon"):
                    t = templates.get_by_name(pset) if templates is not None else None
                    applies = [c.split("/")[0].strip().lower() for c in str(getattr(t, "ApplicableEntity", None) or "").split(",")]
                    if t is not None and any(q.Name == "Status" for q in (t.HasPropertyTemplates or ())) and any(c in lower for c in applies):
                        common[cls] = pset
                        break
                if common[cls]:
                    break
        return common[cls]

    def key(name):
        return re.sub(r"[\s_\-]", "", str(name or "")).lower()

    def own(pset):
        return not str(pset).startswith(("Pset_", "Qto_"))

    def bucket(rule):
        return {"count": 0, "examples": [], "rule": rule}

    def add(b, o, **extra):
        b["count"] += 1
        if len(b["examples"]) < limit:
            rec = {"id": o.id(), "guid": getattr(o, "GlobalId", None), "ifc_class": o.is_a(), "name": _ifc_text(getattr(o, "Name", None))}
            rec.update({k: v for k, v in extra.items() if v is not None})
            b["examples"].append(rec)

    status, classification, material = bucket("Pset_*Common.Status"), bucket("IfcRelAssociatesClassification"), bucket("IfcRelAssociatesMaterial")
    land, georef = bucket("Pset_LandRegistration.LandID"), bucket("ePSet_ProjectedCRS, ePSet_MapConversion" if model.schema == "IFC2X3" else "IfcProjectedCRS, IfcMapConversion")
    unplaced = {"status": 0, "classification": 0}
    groups = {"status": {}, "classification": {}, "material": {}}
    has_map = bool(georeference_report(model)["conversion"] if model.schema == "IFC2X3" else model.by_type("IfcMapConversion"))
    templated = {t.Name for t in model.by_type("IfcPropertySetTemplate")} if model.schema != "IFC2X3" else set()
    removable = {}  # a program's set by name: the GlobalIds of the objects whose set of that name holds only statuses IFC holds
    for o in model.by_type("IfcObject"):
        guid = getattr(o, "GlobalId", None)
        try:
            psets = el.get_psets(o, psets_only=True)
        except Exception:
            continue
        if not psets:
            continue
        refs = None
        direct = None
        for pset, props in psets.items():
            if not own(pset):
                continue
            # Whether every value of the set is a status that IFC holds after the steps: only then may the set go.
            whole, statuses = str(pset).startswith(NATIVE_OWN_PREFIXES) and pset not in templated and pset in NATIVE_OWN_SETS, 0
            for name, value in props.items():
                if isinstance(value, (list, tuple)) and len(value) == 1:
                    value = value[0]  # an enumerated value, such as Bonsai's EPset_Status.Status
                if name == "id" or value is None or isinstance(value, (list, tuple, dict)):
                    if name != "id" and value not in (None, [], (), {}):
                        whole = False
                    continue
                k = key(name)
                text = str(value).strip()
                if not text:
                    continue
                if not (k in NATIVE_STATUS_PROPS and o.is_a("IfcProduct")):
                    whole = False
                if k in NATIVE_STATUS_PROPS and o.is_a("IfcProduct"):
                    word = NATIVE_STATUS_WORDS.get(text.upper().replace(" ", ""))
                    target = common_of(o.is_a())
                    if word is None or target is None:
                        unplaced["status"] += 1
                        whole = False
                        continue
                    statuses += 1
                    if (psets.get(target) or {}).get("Status") in (word, [word]):
                        continue
                    add(status, o, found="%s.%s = %s" % (pset, name, text), native="%s.Status = %s" % (target, word))
                    groups["status"].setdefault((target, word), []).append(guid)
                elif k in NATIVE_CLASS_PROPS:
                    system = NATIVE_CLASS_PROPS[k] or (name if k not in ("classification", "klassifikation", "klassificering") else None)
                    if refs is None:
                        refs = [r for r in (getattr(o, "HasAssociations", None) or ()) if r.is_a("IfcRelAssociatesClassification")]
                    if refs:
                        continue
                    m = re.match(r"^(\S+)(?:\s*[-–:]?\s+(.+))?$", text)
                    code, label = (m.group(1), (m.group(2) or "").strip() or None) if m else (text, None)
                    add(classification, o, found="%s.%s = %s" % (pset, name, text), system=system)
                    if system is None:
                        unplaced["classification"] += 1
                        continue
                    groups["classification"].setdefault((system, code[:200], (label or "")[:200] or None), []).append(guid)
                elif k in NATIVE_MATERIAL_PROPS and o.is_a("IfcElement"):
                    if el.get_material(o) is not None:
                        continue
                    add(material, o, found="%s.%s = %s" % (pset, name, text))
                    groups["material"].setdefault(text[:200], []).append(guid)
                elif k in NATIVE_GEO_PROPS and not has_map and any(o.is_a(c) for c in ("IfcProject", "IfcSite", "IfcBuilding")):
                    add(georef, o, found="%s.%s = %s" % (pset, name, text))
            if whole and statuses and guid:
                if direct is None:  # the sets the object has itself, not through its type, which remove_psets takes off it
                    direct = {getattr(r.RelatingPropertyDefinition, "Name", None) for r in (getattr(o, "IsDefinedBy", None) or ()) if r.is_a("IfcRelDefinesByProperties")}
                if pset in direct:
                    removable.setdefault(pset, []).append(guid)
    if model.schema not in ("IFC2X3", "IFC4"):
        for site in model.by_type("IfcSite"):
            title = str(getattr(site, "LandTitleNumber", None) or "").strip()
            if title and not (el.get_pset(site, "Pset_LandRegistration") or {}).get("LandID"):
                add(land, site, found="IfcSite.LandTitleNumber = %s" % title)
                groups.setdefault("land", {}).setdefault(title[:200], []).append(site.GlobalId)
    steps = []

    def chunks(ids):
        return [ids[i:i + NATIVE_STEP_IDS] for i in range(0, len(ids), NATIVE_STEP_IDS)]
    for (pset, word), ids in sorted(groups["status"].items()):
        # A common set by set_properties; a type's common set (Pset_<Class>TypeCommon, distribution elements and furniture) by
        # set_status, which writes the element's own set as the core's status_set finds it and keeps it over a create step's status
        # (set_properties does that only for the class's common set).
        if pset.endswith("TypeCommon"):
            steps += [{"tool": "set_status", "args": {"ids": c, "status": word}} for c in chunks(ids)]
        else:
            steps += [{"tool": "set_properties", "args": {"ids": c, "pset": pset, "properties": [{"name": "Status", "value": word}]}} for c in chunks(ids)]
    for (system, code, label), ids in sorted(groups["classification"].items(), key=lambda x: (x[0][0], x[0][1], x[0][2] or "")):
        steps += [{"tool": "set_classification", "args": {"ids": c, "system": system, "code": code, "name": label, "uri": None}} for c in chunks(ids)]
    for name, ids in sorted(groups["material"].items()):
        steps += [{"tool": "assign", "args": {"ids": c, "storey": None, "material": name}} for c in chunks(ids)]
    for title, ids in sorted(groups.get("land", {}).items()):
        steps.append({"tool": "set_properties", "args": {"ids": ids, "pset": "Pset_LandRegistration", "properties": [{"name": "LandID", "value": title}]}})
    for pset, ids in sorted(removable.items()):
        steps += [{"tool": "remove_psets", "args": {"ids": c, "psets": [pset], "confirm": True}} for c in chunks(sorted(ids))]
    more, more_steps = _ifc_native_more(model, add, bucket)
    return dict({"schema": schema, "status": dict(status, unplaced=unplaced["status"]), "classification": dict(classification, unplaced=unplaced["classification"]),
                 "material": material, "land": land, "georef": georef, "steps": steps + more_steps}, **more)


def _ifc_compare(a, b, **given):
    """The core's compare_versions, which says to the app how far it has come where the core can (1.156.0)."""
    if "progress" in inspect.signature(compare_versions).parameters:
        given["progress"] = _ifc_tell()
    return compare_versions(a, b, **given)


_CORE_READS = {f.__name__: f for f in (find_elements, read_element, list_rooms, suspect_classes, compare_versions, read_library_information, read_flat_sources)}


def _ifc_read_files(name, in_files, args):
    """One of the core's reads (the catalogue's reads) of the model kept in a dataset file, of two for compare_versions, or of it and
    the files its flats came from for read_flat_sources, for the command of the same name. An argument that is None takes the core's own value. Returns the JSON text."""
    given = {k: v for k, v in args.items() if v is not None}
    if name == "compare_versions":
        out = _ifc_compare(*[_ifc_given(p, p + ".ifc")[1] for p in in_files], **given)
    elif name == "read_flat_sources":  # the model first, then the files its flats came from, by the names given
        model, *files = [_ifc_given_model(p, p + ".ifc")[1] for p in in_files]
        out = read_flat_sources(model, {n: {"file": f, "name": n} for n, f in zip(given.get("names") or [], files)})
    else:
        out = _CORE_READS[name](_ifc_given_model(in_files[0], in_files[0] + ".ifc")[1], **given)
    return json.dumps(out, ensure_ascii=False, default=str)


def _ifc_native_report_file(in_file, out_file):
    """The native IFC report (_ifc_native_report) of the model kept in a dataset file, for the card Native IFC in Kontrollera: the
    original IFC is read from the SQLite file, and the JSON is written to out_file and returned."""
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "native-in.ifc"))
    text = json.dumps(_ifc_native_report(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_class_report_file(in_file, out_file):
    """The class report (_ifc_class_report) of the model kept in a dataset file, for the read tool get_class_report and the card
    IFC-klasser in Kontrollera: the original IFC is read from the SQLite file, and the JSON is written to out_file and returned."""
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "classes-in.ifc"))
    text = json.dumps(_ifc_class_report(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


# What the 3D view and the exports leave out: holes, rooms, alignments and other elements without a body of their own.
_IFC_GEOMETRY_SKIP = ("IfcOpeningElement", "IfcSpace", "IfcAlignment", "IfcAlignmentSegment", "IfcReferent", "IfcGrid", "IfcAnnotation", "IfcVirtualElement")


# ---- a model in a later schema (B-182, P-93) -------------------------------------------------------------

def _ifc_dated_owners(model, report):
    """IFC4 wants a LastModifiedDate with a ChangeAction (IfcOwnerHistory's CorrectChangeAction), which IFC2X3 does without: what was added
    was last written when it was made, so an owner history ADDED without one gets its CreationDate (P-2520), told as filled in the
    core's report. A history that says MODIFIED or DELETED without a date is left for the schema check to tell: nobody knows when."""
    made = [h for h in model.by_type("IfcOwnerHistory") if h.ChangeAction == "ADDED" and h.LastModifiedDate is None and h.CreationDate is not None]
    for h in made:
        h.LastModifiedDate = h.CreationDate
    if made:
        report["filled"]["IfcOwnerHistory.LastModifiedDate"] = len(made)


def _ifc_upgrade(in_file, out_file, name="", schema="IFC4"):
    """An IFC file (in_file, the file itself) in a later schema, written to out_file by the core's migrate_schema: IFC2X3 as IFC4 or
    IFC4X3_ADD2, and IFC4 as IFC4X3_ADD2, with every STEP id and GlobalId kept. How far it has come is told to the app. Returns the core's report as JSON {from, schema, steps,
    instances, mapped, dropped, lost, unset, filled, guids}."""
    _ifc_spf_fix()
    new, report = migrate_schema(_ifc_open(in_file), schema, progress=_ifc_tell())
    _ifc_dated_owners(new, report)
    _app_header(new, name or None)
    new.write(out_file)
    return json.dumps(report, ensure_ascii=False, default=str)


def _ifc_view(in_file, out_file, view="ReferenceView", name=""):
    """A copy of an IFC4 file (in_file, left as it is) after one of buildingSMART's model views, written to out_file by the core's
    to_view (P-1515). The app's header is set first, as to_view then names the view only when the copy is within it, which the header's
    own rules for a file with openings would take away. Returns the core's report as JSON {view, header, why, changed, removed, left,
    unchecked}."""
    model = _ifc_open(in_file)
    _app_header(model, name or None)
    copy, report = to_view(model, view)
    # Core 1.88.0 takes the plan's context away and leaves its IfcMapConversion without a SourceCRS, which IFC does not allow.
    for lone in [c for c in copy.by_type("IfcCoordinateOperation") if c.SourceCRS is None]:
        copy.remove(lone)
    copy.write(out_file)
    return json.dumps(report, ensure_ascii=False, default=str)


def _ifc_merge(base_file, others_json, out_file, guid_conflict="new", placement="map", named=False, convert=False):
    """A model and its linked models as one IFC file (federation step 3, B-199; the core's merge_models since 1.53.0): base_file
    the model, others_json the linked files' paths as a JSON list, out_file the merged file; guid_conflict new, base or other for
    a GlobalId the files hold with different content; placement map (each linked file where both files' map conversions put it) or
    origin (origin to origin); named, whether materials, their sets, types and classifications of the same name and content are
    merged too (core 1.56.0, off as a merged type loses its own GlobalId); convert, whether a file with other units is converted
    to the model's in the merged one (core 1.77.0; without it refused with the code units). Who answers for each file is kept on that file's elements
    (parties, core 1.58.0). Returns JSON {ok, report} or {ok: false, error, code, report}, the code naming why the map cannot
    place the files (georef_missing, georef_crs ...)."""
    import ifcopenshell
    from ifc_model_ops import merge_models
    _ifc_spf_fix()
    base = _ifc_open(base_file)
    others = [_ifc_open(p) for p in json.loads(others_json or "[]")]
    try:
        merged, report = merge_models(base, others, guid_conflict=guid_conflict, placement=placement, named=bool(named), parties=True, units="convert" if convert else "same")
    except ModelOpsError as err:
        return json.dumps({"ok": False, "error": str(err), "code": getattr(err, "code", None), "report": getattr(err, "report", None)}, default=str)
    _app_header(merged)
    merged.write(out_file)
    return json.dumps({"ok": True, "report": report}, default=str)


def _shape_scale(model):
    """What the kernel's lengths are multiplied by to be metres (the core's _kernel_scale): 1 but in a file with a project library too."""
    projects = model.by_type("IfcProject")
    return _kernel_scale(projects[0]) if projects else 1.0


def _shape_faces(geometry):
    """A shape's corners and triangles as rows. The browser's kernel leaves no faces inside a solid along an alignment; the core, which runs with older ones too, takes those away."""
    import numpy as np
    return np.asarray(geometry.verts, dtype=np.float64).reshape(-1, 3), np.asarray(geometry.faces, dtype=np.int64).reshape(-1, 3)


def _part_colour(material, element):
    """The colour (r, g, b) and the opacity of a part of a shape. Where the kernel found no style it gives a grey of its own: an element of
    material layers then has the colour of its first solid layer, see-through only when every layer is, as the IFC engine draws it (G347)."""
    colour, alpha = (0.75, 0.75, 0.75), 1.0
    try:
        colour = tuple(float(c) for c in material.diffuse.components)
    except Exception:
        pass
    t = getattr(material, "transparency", None)
    if t is not None and t == t:
        alpha = max(0.0, min(1.0, 1.0 - float(t)))
    try:
        if material.instance_id() == 0:
            layers = _layer_colours(element)
            if layers:
                return next((x for x in layers if x[1] >= 0.99), layers[0])
    except Exception:
        pass
    return colour, alpha


def _layer_colours(element):
    """The colours and opacities of the styled materials of an element's layers, in order."""
    import ifcopenshell.util.element as el
    material = el.get_material(element, should_skip_usage=True)
    out = []
    if material is None or not material.is_a("IfcMaterialLayerSet"):
        return out
    for layer in material.MaterialLayers or []:
        for shown in getattr(layer.Material, "HasRepresentation", None) or []:
            styles = [s for r in shown.Representations or [] for item in r.Items or [] if item.is_a("IfcStyledItem") for s in item.Styles or []]
            # IFC2X3 and IFC4 may have an IfcPresentationStyleAssignment between.
            styles = [x for s in styles for x in (s.Styles if s.is_a("IfcPresentationStyleAssignment") else [s])]
            shading = next((x for s in styles if getattr(s, "is_a", None) and s.is_a("IfcSurfaceStyle") for x in s.Styles if x.is_a("IfcSurfaceStyleShading")), None)
            if shading is not None:
                c = shading.SurfaceColour
                out.append(((float(c.Red), float(c.Green), float(c.Blue)), max(0.0, min(1.0, 1.0 - float(getattr(shading, "Transparency", None) or 0.0)))))
                break
    return out


def _mesh_area(verts, faces):
    import numpy as np
    c = verts[faces]
    return float(np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1).sum()) / 2


def _ifc_meshes(in_file, out_file):
    """The model's triangles made by IfcOpenShell (IB-02: for the 3D view when web-ifc draws an element wrongly, IFC4X3's swept
    solids along an alignment for one). in_file is an IFC file. out_file gets: a little-endian uint32 with the header's length, the
    header as UTF-8 JSON {"elements": [[step id, vertex count, [[index count, r, g, b, a], ...]], ...], "failed": [step ids],
    "empty": [step ids of those it says nothing of but gives no triangles]}, the
    vertices as float64 (x, y, z in metres in the model's world, Z up: float64 keeps millimetres at map coordinates) and the indices as uint32, element by element, each part's
    indices counted from its element's first vertex. Returns the counts as JSON."""
    import struct
    import numpy as np
    import ifcopenshell
    import ifcopenshell.geom
    model = _csg_copy(_ifc_open(in_file))  # with cylinders and cones as solids that it makes (P-1994)
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    skip = _IFC_GEOMETRY_SKIP
    elements, failed, empty, verts, index = [], [], [], [], []
    scale = _shape_scale(model)
    for e in model.by_type("IfcProduct"):
        if getattr(e, "Representation", None) is None or any(e.is_a(c) for c in skip):
            continue
        try:
            g = ifcopenshell.geom.create_shape(settings, e).geometry
        except Exception:
            failed.append(e.id())
            continue
        v, faces = _shape_faces(g)
        if not len(faces):
            empty.append(e.id())
            continue
        ids = np.asarray(g.material_ids, dtype=np.int64) if len(g.material_ids) == len(faces) else np.full(len(faces), -1)
        faces = faces.astype(np.uint32)
        parts = []
        for k in np.unique(ids):
            colour, alpha = (0.75, 0.75, 0.75), 1.0
            if 0 <= k < len(g.materials):
                m = g.materials[int(k)]
                colour, alpha = _part_colour(m, e)
            tri = faces[ids == k].ravel()
            parts.append([int(len(tri)), round(colour[0], 4), round(colour[1], 4), round(colour[2], 4), round(alpha, 4)])
            index.append(tri)
        elements.append([e.id(), int(len(v)), parts])
        verts.append(v.ravel() * scale)
    head = json.dumps({"elements": elements, "failed": failed, "empty": empty}).encode("utf-8")
    os.makedirs(os.path.dirname(out_file) or ".", exist_ok=True)
    with open(out_file, "wb") as fh:
        fh.write(struct.pack("<I", len(head)))
        fh.write(head)
        fh.write(b"\0" * ((8 - (4 + len(head)) % 8) % 8))  # the arrays start on a multiple of eight bytes
        fh.write(np.concatenate(verts).astype("<f8").tobytes() if verts else b"")
        fh.write(np.concatenate(index).astype("<u4").tobytes() if index else b"")
    nv = sum(x[1] for x in elements)
    nt = sum(len(x) for x in index) // 3
    return json.dumps({"elements": len(elements), "failed": failed, "vertices": nv, "triangles": nt})


def _ifc_export(in_file, out_file, kind):
    """The model's geometry made by IfcOpenShell and written as files (IB-03): kind 'glb' gives binary glTF, 'obj' gives OBJ with
    its materials in a .mtl file beside out_file. Every element is a node (glTF) or a group (OBJ) named by its GlobalId, with a
    part per material, and Y is up as both formats expect (x, y, z = IFC x, z, -y). The browser's IfcOpenShell has no glTF
    serializer, so both are written here. When the model lies more than 10 km from the origin, as at map coordinates, it is moved by
    whole kilometres first, because both formats keep single precision (about half a metre at SWEREF 99); the move is written in the
    file (asset.extras.dataspatium.offset in glTF, the first comment in OBJ) and returned. Returns JSON {elements, failed, offset}."""
    import struct
    import numpy as np
    import ifcopenshell
    import ifcopenshell.geom
    if kind not in ("glb", "obj"):
        raise ValueError("kind is glb or obj")
    model = _csg_copy(_ifc_open(in_file))
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    shapes, failed = [], []
    scale = _shape_scale(model)
    for e in model.by_type("IfcProduct"):
        if getattr(e, "Representation", None) is None or any(e.is_a(c) for c in _IFC_GEOMETRY_SKIP):
            continue
        try:
            g = ifcopenshell.geom.create_shape(settings, e).geometry
        except Exception:
            failed.append(e.id())
            continue
        verts, faces = _shape_faces(g)
        verts = verts * scale
        if not len(faces) or not len(verts):
            continue
        ids = np.asarray(g.material_ids, dtype=np.int64) if len(g.material_ids) == len(faces) else np.full(len(faces), -1)
        parts = []
        for k in np.unique(ids):
            colour, alpha, name = (0.75, 0.75, 0.75), 1.0, "Standard"
            if 0 <= k < len(g.materials):
                m = g.materials[int(k)]
                colour, alpha = _part_colour(m, e)
                name = str(getattr(m, "name", "") or name)
            parts.append(((round(colour[0], 4), round(colour[1], 4), round(colour[2], 4), round(alpha, 4), name), faces[ids == k]))
        shapes.append((e, verts, parts))
    offset = [0.0, 0.0, 0.0]
    if shapes:
        lo = np.min([v.min(axis=0) for _, v, _ in shapes], axis=0)
        hi = np.max([v.max(axis=0) for _, v, _ in shapes], axis=0)
        centre = (lo + hi) / 2
        if float(np.abs(centre).max()) > 10000:
            offset = [float(round(x / 1000.0) * 1000.0) for x in centre]
    shift = np.asarray(offset)
    materials, material_of = [], {}

    def material(key):
        if key not in material_of:
            material_of[key] = len(materials)
            materials.append(key)
        return material_of[key]

    def yup(v):
        w = v - shift
        return np.stack([w[:, 0], w[:, 2], -w[:, 1]], axis=1)

    os.makedirs(os.path.dirname(out_file) or ".", exist_ok=True)
    if kind == "obj":
        mtl = os.path.splitext(out_file)[0] + ".mtl"
        lines = ["# Dataspatium: %s m subtracted from IFC x, y, z before writing; add them back for map coordinates. "
                 "Y is up: OBJ x, y, z = IFC x, z, -y." % " ".join("%.3f" % x for x in offset),
                 "# Geometry by IfcOpenShell %s" % _ifcopenshell_version(),
                 "mtllib " + os.path.basename(mtl)]
        base = 1
        for e, verts, parts in shapes:
            lines.append("g " + str(e.GlobalId))
            lines.extend("v %.4f %.4f %.4f" % tuple(p) for p in yup(verts))
            for key, tri in parts:
                lines.append("usemtl m%d" % material(key))
                lines.extend("f %d %d %d" % tuple(t) for t in (tri + base))
            base += len(verts)
        with open(out_file, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("\n".join(lines) + "\n")
        with open(mtl, "w", encoding="utf-8", newline="\n") as fh:
            for i, (r, g_, b, a, name) in enumerate(materials):
                fh.write("newmtl m%d\n# %s\nKd %.4f %.4f %.4f\nd %.4f\n\n" % (i, name.replace("\n", " "), r, g_, b, a))
    else:
        blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

        def view(data, target):
            while len(blob) % 4:
                blob.append(0)
            views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
            blob.extend(data)
            return len(views) - 1

        for e, verts, parts in shapes:
            pos = yup(verts).astype("<f4")
            accessors.append({"bufferView": view(pos.tobytes(), 34962), "componentType": 5126, "count": int(len(pos)), "type": "VEC3",
                              "min": [float(x) for x in pos.min(axis=0)], "max": [float(x) for x in pos.max(axis=0)]})
            position = len(accessors) - 1
            primitives = []
            for key, tri in parts:
                idx = tri.astype("<u4").ravel()
                accessors.append({"bufferView": view(idx.tobytes(), 34963), "componentType": 5125, "count": int(len(idx)), "type": "SCALAR"})
                primitives.append({"attributes": {"POSITION": position}, "indices": len(accessors) - 1, "material": material(key), "mode": 4})
            meshes.append({"name": str(e.GlobalId), "primitives": primitives})
            nodes.append({"name": str(e.GlobalId), "mesh": len(meshes) - 1,
                          "extras": {"ifc_class": e.is_a(), "name": str(getattr(e, "Name", "") or ""), "step_id": e.id()}})
        head = {"asset": {"version": "2.0", "generator": "Dataspatium with IfcOpenShell %s" % _ifcopenshell_version()},
                "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
                "materials": [{"name": name, "doubleSided": True, "alphaMode": "BLEND" if a < 1 else "OPAQUE",
                               "pbrMetallicRoughness": {"baseColorFactor": [r, g_, b, a], "metallicFactor": 0.0, "roughnessFactor": 0.9}}
                              for r, g_, b, a, name in materials],
                "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}]}
        if any(offset):
            head["asset"]["extras"] = {"dataspatium": {"offset": offset, "unit": "m", "axes": "IFC x, y, z"}}
        while len(blob) % 4:
            blob.append(0)
        body = json.dumps(head, separators=(",", ":")).encode("utf-8")
        body += b" " * ((4 - len(body) % 4) % 4)
        with open(out_file, "wb") as fh:
            fh.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(body) + 8 + len(blob)))
            fh.write(struct.pack("<I4s", len(body), b"JSON") + body)
            fh.write(struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob))
    return json.dumps({"elements": len(shapes), "failed": failed, "offset": offset})


# ---- basic requirements (recommendation 5 of the Praxi study, 2026-11-12) ---------------------------------------------------
# The card Grunduppgifter in Kontrollera tries a model against the basic rules of BIM Alliance's guidance Praxi for IFC, in the app's
# own words (decision B-59.3: no text, value list or template of Praxi is copied): the file header names the view, the originating
# system, the preprocessor and the time; the model has a projected CRS named by one EPSG code with a map conversion and a height
# system; the site, the building (with its long name) and the storeys (with a description) have names; every space has a number
# (Name) of its own within its building; a set of one's own neither starts like IFC's Pset_ and Qto_ nor uses other characters
# than A-Z, digits, - and _, starts with a country code (SE-…) and names its properties in PascalCase; and no text value carries
# its unit ("40 dB" instead of 40). IDS cannot try the header or uniqueness, which is why this is a check of its own.

BASICS_CHECKS = ("header", "crs", "names", "rooms", "psets", "units")
_BASICS_UNITS = ("mm", "cm", "dm", "m", "km", "m2", "m²", "m3", "m³", "kg", "g", "t", "kn", "n", "pa", "kpa", "mpa", "db", "db(a)",
                 "°c", "°", "k", "w", "kw", "kwh", "w/m2k", "w/m²k", "w/(m2k)", "w/(m²k)", "w/mk", "l", "l/s", "m3/s", "m³/s", "h", "min", "s")


def _wkt_system(text):
    """The EPSG code of a coordinate system written as well-known text, and its height system's code when the text joins the two: by
    the text's own code, else by its parts' for a compound one, else by the name of a SWEREF 99 system. None for what it does not say."""
    import re
    text = str(text or "")
    found, depth = [], 0
    for m in re.finditer(r'(?:\b(?:ID|AUTHORITY)\s*[\[(]\s*"EPSG"\s*,\s*"?(\d+)"?)|"(?:[^"]|"")*"|[\[(]|[\])]', text, re.I):
        if m.group(1):
            found.append((depth, int(m.group(1))))
        if m.group(1) or m.group(0) in "[(":
            depth += 1
        elif m.group(0) in "])":
            depth -= 1
    own = [c for d, c in found if d == 1]
    if own:
        return own[-1], None
    if re.match(r"\s*(?:COMPD_CS|COMPOUNDCRS)\b", text, re.I):
        parts = [c for d, c in found if d == 2]
        return (parts[0] if parts else None), (parts[1] if len(parts) > 1 else None)
    name = re.search(r'"([^"]*)"', text)
    name = re.sub(r"[^a-z0-9]", "", name.group(1).lower()) if name else ""
    zones = ["tm", "1200", "1330", "1500", "1630", "1800", "1415", "1545", "1715", "1845", "2015", "2145", "2315"]
    return (3006 + zones.index(name[8:]) if name.startswith("sweref99") and name[8:] in zones else None), None


def _ifc_basics(model, limit=8):
    """The basic requirements of a model (the card Grunduppgifter): per check in BASICS_CHECKS its status (ok, warn or fail), facts
    to show and its faults, each {code, level, count, examples} with up to `limit` examples as short technical lines."""
    import re
    schema = str(getattr(model, "schema", "") or "").upper()
    family = "IFC4X3" if schema.startswith("IFC4X3") else "IFC2X3" if schema.startswith("IFC2X3") else "IFC4"

    def label(e):
        return "#%d %s %s" % (e.id(), e.is_a(), repr(str(getattr(e, "Name", None) or "")) if getattr(e, "Name", None) else "–")

    def check(key, facts=None):
        return {"key": key, "status": "ok", "facts": facts or {}, "faults": []}

    def fault(c, code, level, items):
        items = list(items)
        if not items:
            return
        c["faults"].append({"code": code, "level": level, "count": len(items), "examples": [str(x) for x in items[:limit]]})
        if level == "fail" or (level == "warn" and c["status"] == "ok"):
            c["status"] = level

    out = []
    # The header: the view definition, the originating system, the preprocessor and the time (author and organisation are a
    # person's facts and stay out of the card).
    head = getattr(model, "header", None)
    name = getattr(head, "file_name", None)
    description = [str(x) for x in (getattr(getattr(head, "file_description", None), "description", None) or ())]
    view = next((x for x in description if "viewdefinition" in x.lower().replace(" ", "")), "")
    facts = {"view": view, "system": str(getattr(name, "originating_system", "") or ""), "preprocessor": str(getattr(name, "preprocessor_version", "") or ""),
             "time": str(getattr(name, "time_stamp", "") or ""), "schema": ", ".join(str(x) for x in (getattr(getattr(head, "file_schema", None), "schema_identifiers", None) or ()))}
    c = check("header", facts)
    fault(c, "no_system", "fail", ["FILE_NAME originating_system"] if not facts["system"].strip() else [])
    fault(c, "no_view", "warn", ["FILE_DESCRIPTION"] if not view else [])
    fault(c, "no_preprocessor", "warn", ["FILE_NAME preprocessor_version"] if not facts["preprocessor"].strip() else [])
    fault(c, "no_time", "warn", ["FILE_NAME time_stamp"] if not re.match(r"^\d{4}-\d\d-\d\dT\d\d:\d\d", facts["time"]) else [])
    out.append(c)
    # The coordinate system; in IFC2X3 buildingSMART's property sets ePSet_ProjectedCRS and ePSet_MapConversion hold it.
    old = georeference_report(model) if family == "IFC2X3" else {}
    crs = [x for x in model.by_type("IfcCoordinateReferenceSystem")] if family != "IFC2X3" else []
    conversions = model.by_type("IfcMapConversion") if family != "IFC2X3" else []
    first = crs[0] if crs else None
    # A system whose name is no EPSG code may give it in IFC 4.3's IfcWellKnownText.
    said = {}
    try:
        for x in model.by_type("IfcWellKnownText") if family == "IFC4X3" else []:
            if x.CoordinateReferenceSystem is not None:
                said[x.CoordinateReferenceSystem.id()] = _wkt_system(x.WellKnownText)
    except RuntimeError:  # an edition without the class
        pass

    def named(x):
        name = str(getattr(x, "Name", None) or "").strip()
        code = None if re.match(r"^EPSG:\d+$", name) else said.get(x.id(), (None, None))[0] if x is not None else None
        return "EPSG:%d" % code if code else name

    def heights(x):
        own = str(getattr(x, "VerticalDatum", None) or "")
        code = said.get(x.id(), (None, None))[1] if x is not None and not own else None
        return "EPSG:%d" % code if code else own
    c = check("crs", {"crs": named(first), "height": heights(first), "conversions": len(conversions)})
    if family == "IFC2X3":
        found, conversion = old.get("crs") or {}, old.get("conversion")
        code, height = str(found.get("name") or "").strip(), str(found.get("vertical_datum") or "")
        c["facts"] = {"crs": code, "height": height, "conversions": 1 if conversion else 0}
        if not conversion:
            # The sets are not in the standard, so that they lack is a warning, and the site's place is asked for instead.
            fault(c, "no_map_sets", "warn", ["ePSet_MapConversion"])
            fault(c, "no_latlon", "fail", [label(s) for s in model.by_type("IfcSite") if not getattr(s, "RefLatitude", None) or not getattr(s, "RefLongitude", None)])
        else:
            fault(c, "no_crs", "fail", [] if code else ["ePSet_ProjectedCRS"])
            fault(c, "not_epsg", "fail", ["ePSet_ProjectedCRS %r" % code] if code and not re.match(r"^EPSG:\d+$", code) else [])
            compound = code[5:].isdigit() and 5845 <= int(code[5:]) <= 5857
            fault(c, "no_height", "warn", ["ePSet_ProjectedCRS %r" % code] if code and not height and not compound else [])
    else:
        fault(c, "no_crs", "fail", ["IfcProjectedCRS"] if not crs else [])
        fault(c, "not_epsg", "fail", ["#%d %s %r" % (x.id(), x.is_a(), str(x.Name or "")) for x in crs if not re.match(r"^EPSG:\d+$", named(x))])
        fault(c, "no_conversion", "fail", ["IfcMapConversion"] if crs and not conversions else [])

        def has_height(x):
            code = named(x)[5:]
            return bool(heights(x)) or (code.isdigit() and 5845 <= int(code) <= 5857)
        fault(c, "no_height", "warn", ["#%d %s %r" % (x.id(), x.is_a(), str(x.Name or "")) for x in crs if x.is_a("IfcProjectedCRS") and not has_height(x)])
    out.append(c)
    # Names on the site, the building and the storeys.
    c = check("names")
    fault(c, "no_name", "fail", [label(e) for cls in ("IfcProject", "IfcSite", "IfcBuilding", "IfcBuildingStorey") for e in model.by_type(cls) if not str(e.Name or "").strip()])
    fault(c, "no_long_name", "warn", [label(e) for e in model.by_type("IfcBuilding") if not str(getattr(e, "LongName", None) or "").strip()])
    fault(c, "no_description", "warn", [label(e) for e in model.by_type("IfcBuildingStorey") if not str(e.Description or "").strip()])
    buildings = model.by_type("IfcBuilding")
    fault(c, "buildings", "warn", [label(e) for e in buildings] if len(buildings) > 1 else [])
    c["facts"] = {"sites": len(model.by_type("IfcSite")), "buildings": len(buildings), "storeys": len(model.by_type("IfcBuildingStorey"))}
    out.append(c)
    # Room numbers: every space has a Name, unique within its building.
    import ifcopenshell.util.element as el
    spaces = model.by_type("IfcSpace")
    c = check("rooms", {"spaces": len(spaces)})
    fault(c, "no_number", "fail", [label(s) for s in spaces if not str(s.Name or "").strip()])
    seen = {}
    for s in spaces:
        number = str(s.Name or "").strip()
        if not number:
            continue
        p, building = s, None
        for _ in range(32):
            p = el.get_aggregate(p) or el.get_container(p)
            if p is None or p.is_a("IfcBuilding"):
                building = p
                break
        seen.setdefault(((building.id() if building is not None else 0), number), []).append(s)
    fault(c, "duplicate", "fail", ["%r: %s" % (k[1], ", ".join("#%d" % s.id() for s in v[:6])) for k, v in sorted(seen.items(), key=lambda x: x[0][1]) if len(v) > 1])
    out.append(c)
    # The naming of one's own property and quantity sets.
    try:
        import ifcopenshell.util.pset
        templates = ifcopenshell.util.pset.get_template(getattr(model, "schema_identifier", None) or model.schema)
    except Exception:
        templates = None
    try:  # IFC2X3 has no quantity sets of its own, and the sets IFC4 added are written there as IFC4 defines them
        later = ifcopenshell.util.pset.get_template("IFC4") if family == "IFC2X3" else None
    except Exception:
        later = None
    own = {}
    for s in list(model.by_type("IfcPropertySet")) + list(model.by_type("IfcElementQuantity")):
        n = str(s.Name or "")
        if any(k is not None and k.get_by_name(n) is not None for k in (templates, later)):
            continue
        if family == "IFC2X3" and n.lower() in ("epset_mapconversion", "epset_projectedcrs"):
            continue  # buildingSMART's own, for what IFC2X3 has no entities for
        rec = own.setdefault(n, set())
        for p in (getattr(s, "HasProperties", None) or getattr(s, "Quantities", None) or ()):
            rec.add(str(p.Name or ""))
    c = check("psets", {"own": len(own)})
    fault(c, "prefix", "fail", [n for n in sorted(own) if re.match(r"^(pset|qto)_?", n, re.I)])
    fault(c, "chars", "warn", [n for n in sorted(own) if not re.match(r"^[A-Za-z0-9_-]+$", n)])
    fault(c, "country", "warn", [n for n in sorted(own) if not re.match(r"^[A-Z]{2}-", n) and not re.match(r"^(pset|qto)_?", n, re.I)])
    fault(c, "pascal", "warn", ["%s.%s" % (n, p) for n in sorted(own) for p in sorted(own[n]) if not re.match(r"^[A-Z][A-Za-z0-9]*$", p)])
    out.append(c)
    # Units written inside text values.
    units = "|".join(re.escape(u) for u in sorted(_BASICS_UNITS, key=len, reverse=True))
    pattern = re.compile(r"^\s*[-+]?\d+(?:[.,]\d+)?\s*(?:%s)\s*$" % units, re.I)
    found = []
    for p in model.by_type("IfcPropertySingleValue"):
        v = p.NominalValue
        if v is None or v.is_a() not in ("IfcLabel", "IfcText", "IfcIdentifier"):
            continue
        text = str(v.wrappedValue or "")
        if pattern.match(text):
            sets = [s.Name for s in (getattr(p, "PartOfPset", None) or ())]
            found.append("%s.%s = %r" % (sets[0] if sets else "?", p.Name, text))
    c = check("units")
    fault(c, "unit", "warn", list(dict.fromkeys(found)))
    out.append(c)
    return {"schema": getattr(model, "schema_identifier", None) or model.schema, "checks": out}


def _ifc_rule_measures(model):
    """What the rule library (data/rule-library, the card Regler med paragraf) measures in a model, in metres and as ratios:
    per ramp flight (IfcRampFlight) its slope as rise over run from Pset_RampFlightCommon.Slope in the file's angle unit and its
    ClearWidth, per door (IfcDoor) its OverallWidth and OverallHeight, or Qto_DoorBaseQuantities' Width and Height where the
    attributes are empty, and whether it is a lift's (`lift`, 1 when it is part of one or its name says so); per building (IfcBuilding) the difference between its highest and lowest storey (`rise`, from Elevation,
    or from the placement where IFC4.3 leaves Elevation out), its storeys (`storeys`) and its lifts (`lifts`, IfcTransportElement of
    the predefined type ELEVATOR in its storeys or spaces), for the building class its storeys above and below ground (`above`,
    `below`: Pset_BuildingStoreyCommon.AboveGround, or the storey's level where the model does not say, `by_level` counting those),
    its building area (`footprint`, Qto_BuildingBaseQuantities.FootPrintArea in m²), OccupancyType and FireProtectionClass of
    Pset_BuildingCommon; and per lift the shorter of Pset_TransportElementElevator's ClearWidth
    and ClearDepth (`short_side`), the longer (`long_side`) and whether it is a firefighting lift (`firefighting`, 1 when
    FireFightingLift is true); per stair (IfcStair) the least Headroom of its flights' Pset_StairFlightCommon (`headroom`), their
    highest RiserHeight (`riser_height`, Pset_StairCommon's where the flights lack it) and its handrails (`handrails`): per railing
    among the stair's parts the curves of its 'Axis' representation (a railing along both sides of a stair is one IfcRailing with
    one walking line per side, as create_element makes it), at least one. A value the model does not give is None; nothing is
    guessed from the geometry."""
    import math
    import ifcopenshell.util.element
    import ifcopenshell.util.unit

    def scale(kind, default=1.0):
        try:
            return float(ifcopenshell.util.unit.calculate_unit_scale(model, kind) or default)
        except Exception:
            return default

    length = scale("LENGTHUNIT")
    angle = scale("PLANEANGLEUNIT")

    def label(e):
        return "#%d %s %s" % (e.id(), e.is_a(), repr(str(getattr(e, "Name", None) or "")) if getattr(e, "Name", None) else "-")

    def number(v):
        try:
            v = float(v)
        except (TypeError, ValueError):
            return None
        return v if math.isfinite(v) else None

    ramps = []
    for flight in model.by_type("IfcRampFlight"):
        pset = ifcopenshell.util.element.get_pset(flight, "Pset_RampFlightCommon") or {}
        slope = number(pset.get("Slope"))
        width = number(pset.get("ClearWidth"))
        ratio = None
        if slope is not None and 0 <= slope * angle < math.pi / 2:
            ratio = round(math.tan(slope * angle), 6)
        ramps.append({"guid": flight.GlobalId, "label": label(flight), "slope": ratio,
                      "clear_width": round(width * length, 4) if width is not None else None})
    doors = []
    # A lift's own doors: parts of the lift, or doors whose name says it.
    of_lift = set()
    for t in model.by_type("IfcTransportElement"):
        for p in ifcopenshell.util.element.get_decomposition(t):
            of_lift.add(p.id())
    lift_words = re.compile(r"aufzug|fahrstuhl|(^|[^a-z])(hiss|lift|heis|elevator)|hissdörr|hissi(n)?ovi", re.I)
    for door in model.by_type("IfcDoor"):
        qto = ifcopenshell.util.element.get_pset(door, "Qto_DoorBaseQuantities") or {}
        width = number(getattr(door, "OverallWidth", None))
        height = number(getattr(door, "OverallHeight", None))
        if width is None:
            width = number(qto.get("Width"))
        if height is None:
            height = number(qto.get("Height"))
        doors.append({"guid": door.GlobalId, "label": label(door),
                      "width": round(width * length, 4) if width is not None else None,
                      "height": round(height * length, 4) if height is not None else None,
                      "lift": 1 if door.id() in of_lift or lift_words.search(" ".join(str(getattr(door, k, None) or "") for k in ("Name", "ObjectType", "Description"))) else 0})
    def building_of(e):
        seen = 0
        while e is not None and seen < 50:
            if e.is_a("IfcBuilding"):
                return e
            e = ifcopenshell.util.element.get_container(e) or ifcopenshell.util.element.get_aggregate(e)
            seen += 1
        return None

    lifts = {}
    cars = []
    for t in model.by_type("IfcTransportElement"):
        if str(ifcopenshell.util.element.get_predefined_type(t) or "").upper() == "ELEVATOR":
            pset = ifcopenshell.util.element.get_pset(t, "Pset_TransportElementElevator") or {}
            sides = [number(pset.get("ClearWidth")), number(pset.get("ClearDepth"))]
            cars.append({"guid": t.GlobalId, "label": label(t),
                         "short_side": round(min(sides) * length, 4) if None not in sides else None,
                         "long_side": round(max(sides) * length, 4) if None not in sides else None,
                         "firefighting": 1 if pset.get("FireFightingLift") is True else 0})
            b = building_of(t)
            if b is not None:
                lifts[b.id()] = lifts.get(b.id(), 0) + 1
    levels_of = {}
    storeys_of = {}
    ground_of = {}
    for s in model.by_type("IfcBuildingStorey"):
        v = number(_topo_elevation(s, 1.0))  # Elevation, or the placement where IFC4.3 leaves it out
        b = building_of(s)
        if b is not None:
            storeys_of[b.id()] = storeys_of.get(b.id(), 0) + 1
            # Above or below ground for the building class: Pset_BuildingStoreyCommon.AboveGround where the model says it, else by
            # the storey's level (below nought is below ground), counted apart so that the card can say it was taken from the level.
            g = ground_of.setdefault(b.id(), {"above": 0, "below": 0, "by_level": 0})
            said = (ifcopenshell.util.element.get_pset(s, "Pset_BuildingStoreyCommon") or {}).get("AboveGround")
            if said is True or said is False:
                g["above" if said else "below"] += 1
            elif v is not None:
                g["above" if v * length >= -1e-6 else "below"] += 1
                g["by_level"] += 1
        if v is not None and b is not None:
            levels_of.setdefault(b.id(), []).append(v * length)
    area = scale("AREAUNIT")
    buildings = []
    for b in model.by_type("IfcBuilding"):
        levels = levels_of.get(b.id(), [])
        common = ifcopenshell.util.element.get_pset(b, "Pset_BuildingCommon") or {}
        qto = ifcopenshell.util.element.get_pset(b, "Qto_BuildingBaseQuantities") or {}
        foot = number(qto.get("FootPrintArea"))
        g = ground_of.get(b.id(), {"above": 0, "below": 0, "by_level": 0})
        buildings.append({"guid": b.GlobalId, "label": label(b), "rise": round(max(levels) - min(levels), 4) if levels else None,
                          "storeys": storeys_of.get(b.id(), 0), "lifts": lifts.get(b.id(), 0),
                          "above": g["above"], "below": g["below"], "by_level": g["by_level"],
                          "footprint": round(foot * area, 2) if foot is not None else None,
                          "occupancy": str(common.get("OccupancyType") or "") or None,
                          "fire_class": str(common.get("FireProtectionClass") or "") or None})
    def parts(e, seen=0):
        out = []
        for rel in getattr(e, "IsDecomposedBy", None) or []:
            for p in rel.RelatedObjects or []:
                out.append(p)
                if seen < 5:
                    out += parts(p, seen + 1)
        return out

    def runs(railing):
        n = 0
        for rep in getattr(getattr(railing, "Representation", None), "Representations", None) or []:
            if rep.RepresentationIdentifier == "Axis":
                n += sum(1 for item in rep.Items or [] if item.is_a("IfcCurve"))
        return max(1, n)

    stairs = []
    for stair in model.by_type("IfcStair"):
        inside = parts(stair)
        flights = [p for p in inside if p.is_a("IfcStairFlight")]
        common = ifcopenshell.util.element.get_pset(stair, "Pset_StairCommon") or {}
        heads, risers = [], []
        for f in flights:
            ps = ifcopenshell.util.element.get_pset(f, "Pset_StairFlightCommon") or {}
            if number(ps.get("Headroom")) is not None:
                heads.append(number(ps.get("Headroom")))
            if number(ps.get("RiserHeight")) is not None:
                risers.append(number(ps.get("RiserHeight")))
        if not risers and number(common.get("RiserHeight")) is not None:
            risers.append(number(common.get("RiserHeight")))
        stairs.append({"guid": stair.GlobalId, "label": label(stair), "flights": len(flights),
                       "headroom": round(min(heads) * length, 4) if heads else None,
                       "riser_height": round(max(risers) * length, 4) if risers else None,
                       "handrails": sum(runs(p) for p in inside if p.is_a("IfcRailing"))})
    return {"schema": str(getattr(model, "schema", "") or ""), "ramps": ramps, "doors": doors, "buildings": buildings, "lifts": cars, "stairs": stairs}


def _ifc_rule_measures_file(in_file, out_file):
    """The rule library's measures (_ifc_rule_measures) of the model kept in a dataset file, for the card Regler med paragraf in
    Kontrollera: the original IFC is read from the SQLite file, and the JSON is written to out_file and returned."""
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "rules-in.ifc"))
    text = json.dumps(_ifc_rule_measures(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_library_update_file(in_file, given_json, out_file):
    """What update_type would do with a type and a library (the core's library_update_facts, catalogue 1.118.0), for the question before it: given_json
    is {id: the type, library: its key, libraries (as _ifc_libraries takes them), steps: the change set's steps before it}. As _ifc_type_follow_file."""
    given = json.loads(given_json)
    folder = os.path.dirname(out_file)
    _, model = _ifc_given_model(in_file, os.path.join(folder, "update-in.ifc"))
    return _ifc_told_after(model, given, lambda cs: cs.library_update_facts(given["id"], given["library"]), out_file, _ifc_libraries(given.get("libraries"), folder))


def _ifc_told_after(model, given, ask, out_file, libraries=None):
    """What the core tells (ask) of the model once the steps that wait are carried out on it in memory, or {refused: why}, with step: true when one
    of those steps cannot be; written as JSON to out_file and returned."""
    cs = _ChangeSet(model, libraries=libraries) if libraries else _ChangeSet(model)
    out = None
    if given.get("steps"):
        try:
            cs.apply(given["steps"])
        except ModelOpsError as exc:
            out = {"refused": str(exc), "step": True}
    if out is None:
        try:
            out = ask(cs)
        except ModelOpsError as exc:
            out = {"refused": str(exc)}
    text = json.dumps(out, ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_origin_facts(cs, given):
    """What move_origin would do (the core's origin_facts, catalogue 1.119.0) with the origin put at a place in the box of what is drawn: given
    `share` is how far along each side of the box it lies, 0 to 1, and x_axis the new X, or None. The facts with the `point` in metres."""
    facts = cs.origin_facts(given["id"])
    if facts.get("refused"):
        return facts
    if not facts.get("box"):
        return dict(facts, refused="the size of what is drawn cannot be read, so no place in it can be given")
    low, high = facts["box"]
    point = [round(a + (b - a) * float(k), 6) + 0.0 for a, b, k in zip(low, high, given["share"])]
    return dict(cs.origin_facts(given["id"], point, given.get("x_axis")), point=point)


def _ifc_type_facts(cs, given):
    """What a step on a type would do, as `_ifc_type_follow_file` is asked: the move of an origin, a type's bodies, a door or window divided, or a type updated."""
    if given.get("ask") == "origin":
        return _ifc_origin_facts(cs, given)
    if given.get("ask") == "solids":
        return cs.type_solids(given["id"])
    if given.get("ask") == "parts":
        return {"slabs": cs.layer_parts_facts(given["ids"], given["layers"])}
    if given.get("fill"):
        return cs.fill_split_facts(given["id"])
    return cs.type_update_facts(given["id"], given["type"]) if given.get("type") else cs.type_update_facts(given["id"])


def _ifc_type_follow_file(in_file, given_json, out_file):
    """What update_type_from_element would do (the core's type_update_facts, catalogue 1.115.0), for the question in Objekt: given_json is
    {id: the occurrence, type: a type without a form that is to get its form, or none, steps: the change set's steps before it}, which are
    carried out on a copy in memory first; with ask "origin" what move_origin would do (_ifc_origin_facts), with ask "solids" the bodies
    a type is drawn by (type_solids), and with ask "parts" the parts that slabs (ids) would become by the rules in layers (layer_parts_facts). Gives the facts, or
    {refused: why} with the core's words, and {refused, step: true} when a step before it cannot be carried out. With fill true id is a door or
    window type, and the facts are what dividing it into parts or drawing it as one again would do (fill_split_facts). The original IFC is read
    from the SQLite file, nothing is written back, and the JSON is written to out_file and returned."""
    given = json.loads(given_json)
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "follow-in.ifc"))
    return _ifc_told_after(model, given, lambda cs: _ifc_type_facts(cs, given), out_file)


def _ifc_phases_file(in_file, out_file):
    """The phases and statuses (the core's phase_facts, catalogue 1.35.0) of the model kept in a dataset file, for the panel Faser in
    Bearbeta: {schedules, phases, elements}. The original IFC is read from the SQLite file, nothing is written back, and the JSON is
    written to out_file and returned."""
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "phases-in.ifc"))
    text = json.dumps(_ChangeSet(model).phase_facts(), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_basics_file(in_file, out_file):
    """The basic requirements (_ifc_basics) of the model kept in a dataset file, for the card Grunduppgifter in Kontrollera: the
    original IFC is read from the SQLite file, and the JSON is written to out_file and returned."""
    _, model = _ifc_given_model(in_file, os.path.join(os.path.dirname(out_file), "basics-in.ifc"))
    text = json.dumps(_ifc_basics(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _app_header(model, file_name=None, new=False, author=None, organization=None):
    """The STEP header of a file the app writes, by the core's set_header with the app's name and version (recommendation 11 of the
    Praxi study): the author and organisation are empty on a new file unless the person entered them, and kept on one the app changes."""
    app = {"name": "Dataspatium", "version": _state.get("version") or "0", "developer": "Dataspatium"}
    set_header(model, None if file_name is None else str(file_name), application=app, author=author, organization=organization, new=new)


def _ifc_new_owner(model):
    """IFC2X3 needs an owner history on every IfcRoot: the application as its own user, with no person's name."""
    import time
    import ifcopenshell.api.owner
    organisation = ifcopenshell.api.owner.add_organisation(model, identification="Dataspatium", name="Dataspatium")
    person = ifcopenshell.api.owner.add_person(model, identification="user", family_name="User", given_name="")
    user = ifcopenshell.api.owner.add_person_and_organisation(model, person=person, organisation=organisation)
    application = ifcopenshell.api.owner.add_application(model, application_developer=organisation, version="3",
                                                         application_full_name="Dataspatium", application_identifier="Dataspatium")
    return model.createIfcOwnerHistory(OwningUser=user, OwningApplication=application, ChangeAction="ADDED", CreationDate=int(time.time()))


def _ifc_new_model(schema, settings_json, out_file):
    """A new, empty building model (OB-06): a project with metre units, metres per second and the model contexts, a site, a building and a
    first storey, written in the schema chosen (IFC4X3_ADD2 by default, IFC4 or IFC2X3).

    The names come from settings_json ({"project", "site", "building", "storey", "elevation"}); the storeys, walls and the rest
    are added afterwards by Ändra med AI, whose change sets work on this file like on any other. Returns the report: the schema,
    the counts, the schema check's findings and notes (the missing CRS, bSI rule GRF003, until set_site gives one).

    Optional keys, each written only when given (recommendations 2, 11 and 15 of the Praxi and native IFC studies, B3 of Boverket's
    report 2024:26): site_long_name (IfcSite.LongName; the app names the site after the property designation when there is one),
    land_id (the property designation as Pset_LandRegistration.LandID), building_long_name (IfcBuilding.LongName; the name is the
    building number when there is one), building_id (the national building id as Pset_BuildingCommon.BuildingID with
    IsPermanentID true), storey_description (the first storey's Description), author and organization (the header's, personal
    data the person enters) and file_name (the header's name of the file). The model contexts are Model with Body and Axis.
    party ({organization, role, user_role, designation, contact_role, contact_person}) is the model's responsible party, written
    by set_responsible_party (recommendation 8 of the study of the IFC and BCF guidelines).
    """
    import ifcopenshell.api.aggregate
    import ifcopenshell.api.context
    import ifcopenshell.api.project
    _ifc_spf_fix()
    import ifcopenshell.api.unit
    import ifcopenshell.guid
    schema = str(schema or IFC_NEW_SCHEMAS[0]).upper()
    if schema not in IFC_NEW_SCHEMAS:
        raise DataspatiumError("unknown schema %r; choose one of %s" % (schema, ", ".join(IFC_NEW_SCHEMAS)))
    opts = json.loads(settings_json or "{}")
    # A site model (Platsmodell ur kartan): the project and the site alone, no building and no storey.
    site_only = bool(opts.get("site_only"))

    def name(key, default):
        value = str(opts.get(key) or "").strip()
        return value[:255] if value else default

    model = ifcopenshell.api.project.create_file(version=schema)
    owner = _ifc_new_owner(model) if schema == "IFC2X3" else None
    project = model.create_entity("IfcProject", GlobalId=ifcopenshell.guid.new(), Name=name("project", "Project"))
    if owner is not None:
        project.OwnerHistory = owner
    units = [ifcopenshell.api.unit.add_si_unit(model, unit_type=kind) for kind in ("LENGTHUNIT", "AREAUNIT", "VOLUMEUNIT", "PLANEANGLEUNIT", "TIMEUNIT")]
    # A speed has no unit unless the project assigns one, and IFC has no SI unit of it (P-2670).
    units.append(ifcopenshell.api.unit.add_derived_unit(model, "LINEARVELOCITYUNIT", None, {units[0]: 1, units[4]: -1}))
    cs = _ChangeSet(model)
    previous = cs.owner_settings()
    try:
        ifcopenshell.api.unit.assign_unit(model, units=units)
        context = ifcopenshell.api.context.add_context(model, context_type="Model")
        ifcopenshell.api.context.add_context(model, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=context)
        # The walls' Axis representations have their sub-context from the start (recommendation 15 of the native IFC study).
        ifcopenshell.api.context.add_context(model, context_type="Model", context_identifier="Axis", target_view="GRAPH_VIEW", parent=context)
        # So has what is drawn in the plan, so that no later step adds a context to the project, which two people would both do (P-1725).
        cs.new_plan_contexts()
        site = cs.root("IfcSite", name("site", "Site"))
        site.CompositionType = "ELEMENT"
        site.ObjectPlacement = cs.placement(None, 0, 0, 0)
        ifcopenshell.api.aggregate.assign_object(model, products=[site], relating_object=project)
        building = None
        if not site_only:
            building = cs.root("IfcBuilding", name("building", "Building"))
            building.CompositionType = "ELEMENT"
            building.ObjectPlacement = cs.placement(site.ObjectPlacement, 0, 0, 0)
            ifcopenshell.api.aggregate.assign_object(model, products=[building], relating_object=site)
        _ifc_new_names(model, site, building, opts)
    finally:
        cs.restore_owner_settings(previous)
    cs.scale = 1.0
    first = {"name": name("storey", "Level 1"), "elevation": _cs_num(opts, "elevation", 0.0)}
    if name("storey_description", None):
        first["description"] = name("storey_description", None)
    party = opts.get("party") if isinstance(opts.get("party"), dict) else None
    steps = ([] if site_only else [{"tool": "create_storeys_and_grid", "storeys": [first]}]) + ([dict(party, tool="set_responsible_party")] if party else [])
    if steps:
        cs.apply(steps)
    findings, errors = cs.findings()
    notes = [n for n in [_ifc_crs_note(model)] if n]
    _app_header(model, opts.get("file_name") or out_file, new=True, author=opts.get("author"), organization=opts.get("organization"))
    os.makedirs(os.path.dirname(out_file) or ".", exist_ok=True)
    model.write(out_file)
    return json.dumps({"schema": model.schema_identifier if hasattr(model, "schema_identifier") else schema, "entities": sum(1 for _ in model),
                       "storeys": len(model.by_type("IfcBuildingStorey")), "findings": findings[:20], "errors": errors, "notes": notes},
                      ensure_ascii=False, default=str)


def _ifc_new_names(model, site, building, opts):
    """The Swedish names and numbers of a new model, each only when given (see _ifc_new_model): the site's long name and the
    property designation in Pset_LandRegistration.LandID, the building's long name, and the national building id in
    Pset_BuildingCommon.BuildingID with IsPermanentID true (Boverket's B3: one lasting identity per building)."""
    import ifcopenshell.api.pset

    def text(key):
        return str(opts.get(key) or "").strip()[:255] or None
    if text("site_long_name"):
        site.LongName = text("site_long_name")
    if text("land_id"):
        pset = ifcopenshell.api.pset.add_pset(model, product=site, name="Pset_LandRegistration")
        ifcopenshell.api.pset.edit_pset(model, pset=pset, properties={"LandID": text("land_id")})
    if building is None:
        return
    if text("building_long_name"):
        building.LongName = text("building_long_name")
    if text("building_id"):
        pset = ifcopenshell.api.pset.add_pset(model, product=building, name="Pset_BuildingCommon")
        ifcopenshell.api.pset.edit_pset(model, pset=pset, properties={"BuildingID": text("building_id"), "IsPermanentID": True})


def _ifc_crs_note(model):
    """The report's note when a model with a site or a building has no coordinate reference system (bSI rule GRF003, industry
    practice); None when it has one, and in IFC2X3, which the rule leaves out."""
    if model.schema == "IFC2X3" or model.by_type("IfcCoordinateReferenceSystem"):
        return None
    if not (model.by_type("IfcSite") or model.by_type("IfcBuilding")):
        return None
    return ("GRF003: the model has no coordinate reference system yet; place it with set_site and an EPSG code (for a building in "
            "Sweden SWEREF 99 with RH 2000) when its place is known")
