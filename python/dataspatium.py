# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
# Dataspatium Python helpers, imported into every Python session (``from dataspatium import *``).
# User documentation (Swedish): docs/sv/python.md.
#
# Datasets are exchanged with the app as SQLite files in /data (see docs/sv/format.md for the schema):
#   dm_list()                 datasets available in this session (a pandas DataFrame)
#   dm_read("Namn")           read a dataset as a pandas DataFrame with restored types
#   dm_write(df, "Namn")      hand a DataFrame back to the app as a new dataset
#   dm_value_labels(df, "kolumn", {1: "Man", 2: "Kvinna"}, to="labels")   value labels
#   theme_dataspatium()       matplotlib style and palette shared with the rest of the app
# Code comments are in English; messages shown to the user follow the app's language (dm_setup(lang)).
import base64
import csv
import datetime as _dt
import inspect
import io
import json
import math
import os
import random
import sqlite3
import sys

# The core (python/ifc-model-ops/ifc_model_ops.py, an unchanged copy of ifc-model-ops, https://github.com/marwiss/ifc-model-ops):
# the change set, the topology and the guard of the STEP ids. Every name of it is imported, so that dataspatium.<name> works as
# before for the app's code and the tests.
from ifc_model_ops import (
    _ChangeSet as _CoreChangeSet, _cs_angle, _cs_at, _cs_axes, _cs_compose, _cs_crs_description, _cs_crs_facts, _cs_crs_height,
    _cs_crs_plan, _cs_crs_vertical, _cs_dot, _cs_invert, _cs_item_points, _cs_label, _cs_num, _cs_placement, _cs_profile_points,
    _cs_pset_templates, _cs_qto_names, _cs_rectangle, _cs_roof_faces, _cs_turn, _cs_type_values, _cs_unit, _cs_unit_in,
    _CS_UNITS, _cs_xy, _FACINGS, _ifc_concrete, _ifc_declaration, _ifc_enum_items, _ifc_guards, _ifc_hold_ids, _ifc_ids,
    _ifc_is_guard, _ifc_keep_guard, _ifc_new_guard, _ifc_schema, _ifc_text, _ifc_topology, _ifc_value, _is_na, _PSET_TEMPLATES,
    _QTO_NAMES, _topo_axis, _topo_cross, _topo_curtain, _topo_curve, _topo_elevation, _topo_facing, _topo_footprint, _topo_north,
    _topo_outward, _topo_pairs, _topo_plan, _topo_point, _topo_settings, _topo_snap, _topo_thickness, CS_COMPOUND_RH2000,
    CS_RH2000, CS_SWEREF_ZONES, DEPRECATED_VALUES, IFC_NEW_SCHEMAS, STEP_ID_GUARD, TOPOLOGY_MAX_WALLS, TOPOLOGY_MIN_ROOM,
    TOPOLOGY_MIN_WIDTH, ModelOpsError, FACT_CLASSES, facts, new_model,
)

__all__ = ["dm_list", "dm_read", "dm_read_nodes", "dm_read_edges", "dm_read_properties", "dm_read_quantities", "dm_write", "dm_find", "dm_index", "dm_value_labels", "dm_palette",
           "theme_dataspatium", "dm_setup", "DataspatiumError", "dm_ifc", "dm_ifc_write", "dm_ifc_elements", "dm_ifc_psets", "dm_ifc_tree", "dm_ifc_validate",
           "dm_ifc_select", "dm_ifc_set", "dm_ifc_geometry", "dm_ifc_ids", "dm_changeset", "ModelOpsError"]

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
        "cs.tool": "Ändringssetet har inget steg som heter %s. Stegen är %s.",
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
        "ids.invalid": "IDS-filen kunde inte läsas: %s",
        "ids.missing": "IDS-filen hittades inte: %s",
    },
    "da": {
        "list.empty": "Ingen datasæt er tilgængelige i Python-sessionen endnu. Importér under Hent.",
        "find.none": "Der findes ingen datasæt i Python-sessionen. Kør dm_list() for at se, hvad der findes.",
        "find.many": "Flere datasæt matcher \"%s\": %s",
        "find.missing": "Kan ikke finde et datasæt med navnet \"%s\". Kør dm_list() for at se, hvad der findes.",
        "read.notmirrored": "Datasættet \"%s\" er ikke spejlet til Python endnu. Prøv igen om et øjeblik.",
        "write.df": "dm_write() kræver en pandas DataFrame.",
        "write.nocols": "Datasættet har ingen kolonner.",
        "write.sent": "Datasættet \"%s\" sendes til appen (%d rækker, %d kolonner).",
        "write.log": "Oprettet med dm_write() i Python",
        "write.default": "Fra Python",
        "plot.gone": "Diagrammet findes ikke længere i Python-sessionen.",
        "labels.named": "Værdietiketterne skal være en dict fra kode til etiket, for eksempel {1: \"Mand\", 2: \"Kvinde\"}.",
        "labels.column": "Kolonnen \"%s\" findes ikke i tabellen.",
        "step.nofunction": "Koden skal definere en funktion step(df).",
        "step.notframe": "step(df) skal returnere en pandas DataFrame.",
        "plot.plotly": "Et plotly-diagram eksporteres af appen, ikke af Python.",
        "ifc.notmodel": "Datasættet er ingen IFC-model (mangler originalfil).",
        "ifc.nofile": "Modellens originalfil mangler i datasættet.",
        "ifc.needs": "Hjælperen skal have en model fra dm_ifc().",
        "ifc.written": "Modellen \"%s\" sendes til appen som nyt datasæt.",
        "ifc.changed": "ændret",
        "ifc.default": "Model",
        "ifc.step.nofunction": "Koden skal definere en funktion step(model).",
        "ifc.step.notmodel": "step(model) skal returnere modellen (eller None).",
        "ifc.key.missing": "Tabellen mangler nøglekolonnen \"%s\".",
        "ids.invalid": "IDS-filen kunne ikke læses: %s",
        "ids.missing": "IDS-filen blev ikke fundet: %s",
    },
    "nb": {
        "list.empty": "Ingen datasett er tilgjengelige i Python-sesjonen ennå. Importer under Hent.",
        "find.none": "Det finnes ingen datasett i Python-sesjonen. Kjør dm_list() for å se hva som finnes.",
        "find.many": "Flere datasett matcher \"%s\": %s",
        "find.missing": "Finner ikke noe datasett som heter \"%s\". Kjør dm_list() for å se hva som finnes.",
        "read.notmirrored": "Datasettet \"%s\" er ikke speilet til Python ennå. Prøv igjen om et øyeblikk.",
        "write.df": "dm_write() krever en pandas DataFrame.",
        "write.nocols": "Datasettet har ingen kolonner.",
        "write.sent": "Datasettet \"%s\" sendes til appen (%d rader, %d kolonner).",
        "write.log": "Opprettet med dm_write() i Python",
        "write.default": "Fra Python",
        "plot.gone": "Diagrammet finnes ikke lenger i Python-sesjonen.",
        "labels.named": "Verdietikettene må være en dict fra kode til etikett, for eksempel {1: \"Mann\", 2: \"Kvinne\"}.",
        "labels.column": "Kolonnen \"%s\" finnes ikke i tabellen.",
        "step.nofunction": "Koden må definere en funksjon step(df).",
        "step.notframe": "step(df) må returnere en pandas DataFrame.",
        "plot.plotly": "Et plotly-diagram eksporteres av appen, ikke av Python.",
        "ifc.notmodel": "Datasettet er ingen IFC-modell (mangler originalfil).",
        "ifc.nofile": "Modellens originalfil mangler i datasettet.",
        "ifc.needs": "Hjelperen trenger en modell fra dm_ifc().",
        "ifc.written": "Modellen \"%s\" sendes til appen som nytt datasett.",
        "ifc.changed": "endret",
        "ifc.default": "Modell",
        "ifc.step.nofunction": "Koden må definere en funksjon step(model).",
        "ifc.step.notmodel": "step(model) må returnere modellen (eller None).",
        "ifc.key.missing": "Tabellen mangler nøkkelkolonnen \"%s\".",
        "ids.invalid": "IDS-filen kunne ikke leses: %s",
        "ids.missing": "IDS-filen ble ikke funnet: %s",
    },
    "nn": {
        "list.empty": "Ingen datasett er tilgjengelege i Python-sesjonen enno. Importer under Hent.",
        "find.none": "Det finst ingen datasett i Python-sesjonen. Køyr dm_list() for å sjå kva som finst.",
        "find.many": "Fleire datasett samsvarar med \"%s\": %s",
        "find.missing": "Finn ikkje noko datasett som heiter \"%s\". Køyr dm_list() for å sjå kva som finst.",
        "read.notmirrored": "Datasettet \"%s\" er ikkje spegla til Python enno. Prøv igjen om ei stund.",
        "write.df": "dm_write() krev ein pandas DataFrame.",
        "write.nocols": "Datasettet har ingen kolonnar.",
        "write.sent": "Datasettet \"%s\" blir sendt til appen (%d rader, %d kolonnar).",
        "write.log": "Oppretta med dm_write() i Python",
        "write.default": "Frå Python",
        "plot.gone": "Diagrammet finst ikkje lenger i Python-sesjonen.",
        "labels.named": "Verdietikettane må vere ein dict frå kode til etikett, til dømes {1: \"Mann\", 2: \"Kvinne\"}.",
        "labels.column": "Kolonnen \"%s\" finst ikkje i tabellen.",
        "step.nofunction": "Koden må definere ein funksjon step(df).",
        "step.notframe": "step(df) må returnere ein pandas DataFrame.",
        "plot.plotly": "Eit plotly-diagram blir eksportert av appen, ikkje av Python.",
        "ifc.notmodel": "Datasettet er ingen IFC-modell (manglar originalfil).",
        "ifc.nofile": "Originalfila til modellen manglar i datasettet.",
        "ifc.needs": "Hjelparen treng ein modell frå dm_ifc().",
        "ifc.written": "Modellen \"%s\" blir send til appen som nytt datasett.",
        "ifc.changed": "endra",
        "ifc.default": "Modell",
        "ifc.step.nofunction": "Koden må definere ein funksjon step(model).",
        "ifc.step.notmodel": "step(model) må returnere modellen (eller None).",
        "ifc.key.missing": "Tabellen manglar nøkkelkolonnen \"%s\".",
        "ids.invalid": "IDS-fila kunne ikkje lesast: %s",
        "ids.missing": "IDS-fila vart ikkje funnen: %s",
    },
    "fi": {
        "list.empty": "Python-istunnossa ei ole vielä aineistoja. Tuo aineisto Nouda-tilassa.",
        "find.none": "Python-istunnossa ei ole aineistoja. Aja dm_list() nähdäksesi, mitä on saatavilla.",
        "find.many": "Useat aineistot vastaavat hakua \"%s\": %s",
        "find.missing": "Aineistoa nimeltä \"%s\" ei löydy. Aja dm_list() nähdäksesi, mitä on saatavilla.",
        "read.notmirrored": "Aineistoa \"%s\" ei ole vielä peilattu Pythoniin. Yritä hetken kuluttua uudelleen.",
        "write.df": "dm_write() tarvitsee pandas DataFrame -olion.",
        "write.nocols": "Aineistossa ei ole sarakkeita.",
        "write.sent": "Aineisto \"%s\" lähetetään sovellukseen (%d riviä, %d saraketta).",
        "write.log": "Luotu dm_write()-funktiolla Pythonissa",
        "write.default": "Pythonista",
        "plot.gone": "Kaaviota ei enää ole Python-istunnossa.",
        "labels.named": "Arvoselitteiden on oltava dict koodista selitteeseen, esimerkiksi {1: \"Mies\", 2: \"Nainen\"}.",
        "labels.column": "Saraketta \"%s\" ei ole taulukossa.",
        "step.nofunction": "Koodin on määriteltävä funktio step(df).",
        "step.notframe": "step(df):n on palautettava pandas DataFrame.",
        "plot.plotly": "Sovellus vie plotly-kaavion, ei Python.",
        "ifc.notmodel": "Tietoaineisto ei ole IFC-malli (alkuperäinen tiedosto puuttuu).",
        "ifc.nofile": "Mallin alkuperäinen tiedosto puuttuu tietoaineistosta.",
        "ifc.needs": "Apufunktio tarvitsee mallin dm_ifc()-kutsusta.",
        "ifc.written": "Malli \"%s\" lähetetään sovellukseen uutena tietoaineistona.",
        "ifc.changed": "muutettu",
        "ifc.default": "Malli",
        "ifc.step.nofunction": "Koodin on määriteltävä funktio step(model).",
        "ifc.step.notmodel": "step(model)-funktion on palautettava malli (tai None).",
        "ifc.key.missing": "Taulukosta puuttuu avainsarake \"%s\".",
        "ids.invalid": "IDS-tiedostoa ei voitu lukea: %s",
        "ids.missing": "IDS-tiedostoa ei löytynyt: %s",
    },
    "is": {
        "list.empty": "Engin gagnasöfn eru tiltæk í Python-setunni enn. Flyttu inn undir Sækja.",
        "find.none": "Engin gagnasöfn eru í Python-setunni. Keyrðu dm_list() til að sjá hvað er til.",
        "find.many": "Fleiri gagnasöfn passa við \"%s\": %s",
        "find.missing": "Finn ekkert gagnasafn sem heitir \"%s\". Keyrðu dm_list() til að sjá hvað er til.",
        "read.notmirrored": "Gagnasafnið \"%s\" hefur ekki verið speglað til Python enn. Reyndu aftur eftir augnablik.",
        "write.df": "dm_write() þarf pandas DataFrame.",
        "write.nocols": "Gagnasafnið hefur enga dálka.",
        "write.sent": "Gagnasafnið \"%s\" er sent til forritsins (%d raðir, %d dálkar).",
        "write.log": "Búið til með dm_write() í Python",
        "write.default": "Frá Python",
        "plot.gone": "Myndritið er ekki lengur til í Python-setunni.",
        "labels.named": "Gildismerkimiðar verða að vera dict frá kóða í merkimiða, til dæmis {1: \"Karl\", 2: \"Kona\"}.",
        "labels.column": "Dálkurinn \"%s\" er ekki í töflunni.",
        "step.nofunction": "Kóðinn verður að skilgreina fall step(df).",
        "step.notframe": "step(df) verður að skila pandas DataFrame.",
        "plot.plotly": "Forritið flytur út plotly-myndrit, ekki Python.",
        "ifc.notmodel": "Gagnasafnið er ekki IFC-líkan (upprunalegu skrána vantar).",
        "ifc.nofile": "Upprunalegu skrá líkansins vantar í gagnasafnið.",
        "ifc.needs": "Hjálparfallið þarf líkan frá dm_ifc().",
        "ifc.written": "Líkanið \"%s\" er sent til forritsins sem nýtt gagnasafn.",
        "ifc.changed": "breytt",
        "ifc.default": "Líkan",
        "ifc.step.nofunction": "Kóðinn þarf að skilgreina fallið step(model).",
        "ifc.step.notmodel": "step(model) þarf að skila líkaninu (eða None).",
        "ifc.key.missing": "Töfluna vantar lykildálkinn \"%s\".",
        "ids.invalid": "Ekki tókst að lesa IDS-skrána: %s",
        "ids.missing": "IDS-skráin fannst ekki: %s",
    },
    "en": {
        "list.empty": "No datasets are available in the Python session yet. Import one in Import.",
        "find.none": "There are no datasets in the Python session. Run dm_list() to see what exists.",
        "find.many": "Several datasets match \"%s\": %s",
        "find.missing": "No dataset called \"%s\" was found. Run dm_list() to see what exists.",
        "read.notmirrored": "The dataset \"%s\" has not been mirrored to Python yet. Try again in a moment.",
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
        "cs.tool": "The change set has no step called %s. The steps are %s.",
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
        for k in ("rowCount", "columnCount"):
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
    return _read_file(file, columns=columns, where=where, n=n, did=did)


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
    which the IFC files the app writes name in their header (_ifc_header)."""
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


def _ifc_libraries(given, folder):
    """The libraries a change set's steps name, opened for ifc-model-ops (ChangeSet's libraries): {key: {file, uri, name,
    version, date}}, from {key: {path, name, uri, version, date}} where path is the library's dataset as a SQLite file, or its IFC
    file itself (a library of the server's); None without any. Each original IFC file is opened from a copy of its own, so the
    model's files are never touched."""
    if not isinstance(given, dict) or not given:
        return None
    out = {}
    for n, (key, lib) in enumerate(sorted(given.items())):
        if not isinstance(lib, dict) or not lib.get("path"):
            continue
        with open(lib["path"], "rb") as fh:
            head = fh.read(16)
        if head.startswith(b"ISO-10303-21"):
            with open(lib["path"], "rb") as fh:
                data = fh.read()
        else:
            _name, data = _ifc_original_from(lib["path"])
        entry = {"file": _ifc_open_bytes(os.path.join(folder, "library-%d.ifc" % n), data)}
        for k in ("name", "uri", "version", "date"):
            if lib.get(k) not in (None, ""):
                entry[k] = str(lib[k])
        out[str(key)] = entry
    return out or None


def _ifc_open_bytes(path, data):
    import ifcopenshell
    with open(path, "wb") as fh:
        fh.write(data)
    return ifcopenshell.open(path)


def _ifc_keep_ids(file, model):
    """_ifc_hold_ids with the highest id kept for the dataset in its SQLite file (`_meta.model` maxId). Returns the model."""
    try:
        con = sqlite3.connect(file)
        try:
            row = con.execute("select value from _meta where key = 'model'").fetchone()
        finally:
            con.close()
        known = int(json.loads(row[0]).get("maxId") or 0) if row else 0
    except Exception:
        known = 0
    return _ifc_hold_ids(model, known)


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
    os.makedirs(IFC_DIR, exist_ok=True)
    stamp = "".join(ch for ch in str(info.get("updatedAt", "")) if ch.isalnum()) or "0"
    path = os.path.join(IFC_DIR, "%s-%s.ifc" % (did, stamp))
    if not os.path.exists(path) or os.path.getsize(path) != len(data):
        for old in os.listdir(IFC_DIR):
            if old.startswith(did + "-"):
                os.remove(os.path.join(IFC_DIR, old))
        model = _ifc_open_bytes(path, data)
    else:
        import ifcopenshell
        model = ifcopenshell.open(path)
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
    _ifc_header(model, info.get("file") or (str(name) + ".ifc"))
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

        def plain(o):
            # numpy's arrays and numbers and pandas's values as Python's, anything else as its text
            if hasattr(o, "tolist"):
                return o.tolist()
            return o.item() if hasattr(o, "item") else str(o)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump({"dataset": self.dataset, "name": self.name, "steps": self.steps}, fh, ensure_ascii=False, default=plain)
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
    return list(model.by_type(str(ifc_class or "IfcElement")))


def dm_ifc_elements(model, ifc_class="IfcElement", elements=None):
    """Elements straight from the model as a DataFrame with the dataset's column names: guid, typ, namn, beskrivning,
    objekttyp, tagg, vaning (the storey), typnamn, material and id (the file's #id)."""
    import pandas as pd
    import ifcopenshell.util.element as el
    m = _ifc_of(model)
    rows = []
    for e in _ifc_items(m, ifc_class, elements):
        try:
            container = el.get_container(e)
        except Exception:
            container = None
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


def dm_ifc_psets(model, ifc_class="IfcElement", psets=None, qtos=False, elements=None):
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


def dm_ifc_validate(model, express=False):
    """Check the model against its schema; a table of findings: niva (level), typ, id, guid, attribut, meddelande.

    express=True also runs the schema's rules (slower; the app fetches pytest the first time).
    """
    import pandas as pd
    import ifcopenshell.validate
    m = _ifc_of(model)
    logger = ifcopenshell.validate.json_logger()
    ifcopenshell.validate.validate(m, logger, express_rules=bool(express))
    rows = []
    for s in logger.statements:
        inst = s.get("instance") if isinstance(s, dict) else None
        rows.append([str(s.get("level", "")) if isinstance(s, dict) else "", inst.is_a() if inst is not None else None,
                     inst.id() if inst is not None else None, getattr(inst, "GlobalId", None) if inst is not None else None,
                     _ifc_text(s.get("attribute")) if isinstance(s, dict) else None, str(s.get("message", s)) if isinstance(s, dict) else str(s)])
    return pd.DataFrame(rows, columns=["niva", "typ", "id", "guid", "attribut", "meddelande"])


def dm_ifc_select(model, query):
    """Elements matched by IfcOpenShell's selector syntax, as dm_ifc_elements() lists them.

    Examples: "IfcWall", "IfcWall, Pset_WallCommon.FireRating=EI60", "IfcElement, material=Betong", "IfcSlab, Name=/Bjälklag.*/".
    """
    import ifcopenshell.util.selector as sel
    m = _ifc_of(model)
    return dm_ifc_elements(m, elements=sel.filter_elements(m, str(query)))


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


def dm_ifc_geometry(model, ifc_class="IfcElement", elements=None):
    """Measured on the geometry (OpenCASCADE, metres): guid, typ, namn, volym_m3, yta_m2 (surface), bredd_m, djup_m, hojd_m
    (the bounding box), hornpunkter; elements without a shape get empty measures. Slow for big models."""
    import pandas as pd
    import ifcopenshell.geom
    import ifcopenshell.util.shape as shape_util
    m = _ifc_of(model)
    settings = ifcopenshell.geom.settings()
    rows = []
    for e in _ifc_items(m, ifc_class, elements):
        base = [getattr(e, "GlobalId", None), e.is_a(), _ifc_text(getattr(e, "Name", None))]
        if getattr(e, "Representation", None) is None:
            rows.append(base + [None, None, None, None, None, 0])
            continue
        try:
            geometry = ifcopenshell.geom.create_shape(settings, e).geometry
            verts = shape_util.get_vertices(geometry)
            lo, hi = shape_util.get_bbox(verts)
            rows.append(base + [round(float(shape_util.get_volume(geometry)), 4), round(float(shape_util.get_area(geometry)), 4),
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


def dm_ifc_ids(model, source, name=None):
    """Check the model against an IDS file (buildingSMART Information Delivery Specification) with ifctester.

    source: a path in Python's file system, the IDS as XML text, or bytes. Returns a table with one row per requirement and
    element: specifikation, krav, status (godkänd, underkänd or ej tillämpligt), guid, typ, namn, orsak. The summary of the
    check (specifications, requirements, checks, passed and failed, and each specification's name and status, which also tells a
    specification that asks for at least one element and found none) is in df.attrs["ids"]. ifctester is LGPL-3.0 and travels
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
    ids.validate(m, should_filter_version=True)  # a specification applies only to the IFC versions it names
    res = ifctester.reporter.Json(ids).report()
    rows = []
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
                rows.append([spec_name, label, "underkänd", e.get("global_id"), e.get("class"), e.get("name"), e.get("reason")])
            for e in passed:
                rows.append([spec_name, label, "godkänd", e.get("global_id"), e.get("class"), e.get("name"), None])
            if not failed and not passed:
                rows.append([spec_name, label, "ej tillämpligt", None, None, None, req.get("description") or None])
    df = pd.DataFrame(rows, columns=["specifikation", "krav", "status", "guid", "typ", "namn", "orsak"])
    df.attrs["ids"] = {
        "title": res.get("title"), "status": bool(res.get("status")), "specifications": int(res.get("total_specifications") or 0),
        "specifications_pass": int(res.get("total_specifications_pass") or 0), "requirements": int(res.get("total_requirements") or 0),
        "requirements_pass": int(res.get("total_requirements_pass") or 0), "checks": int(res.get("total_checks") or 0),
        "checks_pass": int(res.get("total_checks_pass") or 0), "checks_fail": int(res.get("total_checks_fail") or 0),
        "specs": [{"name": spec.get("name") or "", "status": bool(spec.get("status"))} for spec in res.get("specifications", [])],
    }
    return df


def _frame_json(df, limit=None, extra=None):
    """A DataFrame as the JSON table the app's tools show: columns with Dataspatium types, rows as plain values, and any extra facts."""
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
    rows = [[_cell(v, types[str(c)]) for c, v in zip(df.columns, rec)] for rec in df.itertuples(index=False, name=None)]
    out = {"columns": columns, "rows": rows, "total": total}
    if extra:
        out["summary"] = extra
    return json.dumps(out, ensure_ascii=False, default=str)


def _ifc_tool(x, tool, params_json="{}"):
    """The model tools of Analysera (JSON in, JSON table out): validate, structure, psets, select, elements, geometry."""
    p = json.loads(params_json or "{}")
    model = dm_ifc(x)
    ifc_class = p.get("ifc_class") or "IfcElement"
    if tool == "validate":
        df = dm_ifc_validate(model, express=bool(p.get("express")))
    elif tool == "ids":
        df = dm_ifc_ids(model, p.get("ids") or "")
        return _frame_json(df, limit=p.get("limit"), extra=df.attrs.get("ids"))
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
    return _frame_json(df, limit=p.get("limit"))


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
    file_name, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_keep_ids(in_file, _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "step-in.ifc"), data))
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
    _ifc_header(out, file_name)
    out.write(out_file)
    return json.dumps({"elements": len(out.by_type("IfcElement")), "entities": len(list(out)), "file": file_name, "name": name})


def _ifc_apply(in_file, table_file, key, out_file):
    """The recipe step "Skriv tabell till modellen": a table's values into the model with dm_ifc_set(), written as IFC."""
    file_name, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_keep_ids(in_file, _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "apply-in.ifc"), data))
    df = _read_file(table_file)
    changed = dm_ifc_set(model, df, key=key or "guid")
    _ifc_keep_guard(model)
    _ifc_header(model, file_name)
    model.write(out_file)
    return json.dumps({"changed": changed, "rows": int(len(df)), "file": file_name})


class _ChangeSet(_CoreChangeSet):
    """The core's change set with the app's proposal: the changed elements in Dataregium's form of a change proposal."""

    MAX_PROPOSAL = 10000

    def proposal(self, base):
        """The changed elements against the base, in the form Dataregium takes as a change proposal (see _Proposal)."""
        p = _Proposal(base, self.m)
        for rec in list(self.changed.values()):
            p.element(rec["id"])
        return {"changes": p.changes[:self.MAX_PROPOSAL], "truncated": len(p.changes) > self.MAX_PROPOSAL, "instances": len(p.instances),
                "unexpressed": {"created": len(self.created), "deleted": len(self.deleted), "relations": p.unexpressed}}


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
        return isinstance(v, ifcopenshell.entity_instance)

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
            referrers = list(self.base.get_inverse(inst))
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
            brels = [r for r in (getattr(b, inverse, None) or ()) if self.instance(r)]
            crels = [r for r in (getattr(c, inverse, None) or ()) if self.instance(r)]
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


def _ifc_shape_differs(base, cand, b, c):
    """Whether a product's shape (its Representation and all under it, which the proposal's form leaves out) differs between
    the base and the candidate: another representation, or one whose instances read otherwise in the file."""
    rb = getattr(b, "Representation", None)
    rc = getattr(c, "Representation", None)
    if rb is None or rc is None:
        return (rb is None) != (rc is None)
    if rb.id() != rc.id():
        return True
    try:
        return sorted(str(x) for x in base.traverse(rb)) != sorted(str(x) for x in cand.traverse(rc))
    except Exception:
        return False


def _ifc_proposal_between(base, cand):
    """The changes from a base version to a changed file of the same model (decision F123 a: a change made in the table or with
    Python, proposed as Dataregium's DataregiumIfcChangeSet), in the form of _ChangeSet.proposal: `changes` (at most
    _ChangeSet.MAX_PROPOSAL), `truncated`, `instances` and `unexpressed`.

    The candidate is written from the base, so the instances both have keep their STEP ids. The rooted entities that both files
    have with the same GlobalId, STEP id and class are compared with _Proposal: the products first, in the order of their placements
    (the spatial structure before what it contains), so that a placement others build on is named from the product that owns it,
    then the relationships, property sets and types by id. What the form cannot say is counted in `unexpressed`: `created` and
    `deleted` products (also a product whose STEP id or class changed under the same GlobalId), `relations` for the other rooted
    entities only one file has and the new members and properties _Proposal meets, and `geometry`, the products whose shape
    differs (the form leaves the Representation out)."""
    p = _Proposal(base, cand)
    created = deleted = relations = geometry = 0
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
        elif b.is_a("IfcProduct"):
            deleted += 1
            if c is not None:
                created += 1
        else:
            relations += 1
    for c in cand.by_type("IfcRoot"):
        guid = _Proposal.guid_of(c)
        if guid and guid not in known:
            if c.is_a("IfcProduct"):
                created += 1
            else:
                relations += 1
    order = lambda pair: (0, _ifc_placement_depth(pair[0]), pair[0].id()) if pair[0].is_a("IfcProduct") else (1, 0, pair[0].id())
    for b, c in sorted(pairs, key=order):
        p.diff(b, c)
        if b.is_a("IfcProduct") and _ifc_shape_differs(base, cand, b, c):
            geometry += 1
    most = _ChangeSet.MAX_PROPOSAL
    return {"changes": p.changes[:most], "truncated": len(p.changes) > most, "instances": len(p.instances),
            "unexpressed": {"created": created, "deleted": deleted, "relations": relations + p.unexpressed, "geometry": geometry}}


def _ifc_proposal_files(base_path, model_path):
    """_ifc_proposal_between on two IFC files, for the app (data/python-bridge runIfcProposal): the base version as the server
    keeps it and the model's current file. Nothing is written; returns the JSON text."""
    import ifcopenshell
    return json.dumps(_ifc_proposal_between(ifcopenshell.open(base_path), ifcopenshell.open(model_path)), ensure_ascii=False, default=str)


def _ifc_integrity(model):
    """What breaks the model's relationships, keyed so that a base and its candidate can be compared: openings without a host,
    doors and windows without an opening, elements outside the spatial structure, and relationships with nothing on one side.
    A door or window outside an opening is a warning: IFC allows it (a door made from a proxy by change_class, one in a frame of its
    own), and it is often a sign that its opening was forgotten."""
    out = {}

    def add(kind, e, message, level="error"):
        key = "%s:%s" % (kind, getattr(e, "GlobalId", None) or e.id())
        out[key] = {"level": level, "kind": "integrity", "ifc_class": e.is_a(), "id": e.id(), "attribute": None, "message": message}

    for o in model.by_type("IfcOpeningElement"):
        if not (getattr(o, "VoidsElements", None) or ()):
            add("opening", o, "opening without a host element")
    for cls in ("IfcDoor", "IfcWindow"):
        for e in model.by_type(cls):
            if not (getattr(e, "FillsVoids", None) or ()):
                add("filling", e, "%s without an opening" % cls, "warning")
    for e in model.by_type("IfcElement"):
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
            rels = model.by_type(cls)
        except Exception:
            continue
        for r in rels:
            if not (getattr(r, attr, None) or ()):
                add("empty", r, "%s with no %s" % (cls, attr))
    return out


# ---- buildingSMART's normative rules (recommendation 8 of the native IFC study, 2026-11-12) -------------------------
# A selection of the rules of buildingSMART's validation service, ifc-gherkin-rules (https://github.com/buildingSMART/ifc-gherkin-rules,
# read at commit 893f827 of 2026-07-29), ported to the app's own Python without behave, pyproj or rtree: IFC102, GEM111, SWE001,
# PSE001, PSE002, QTY001, GRF001, GRF003, GRF005, SPS007, OJT001 and PJS003. The tables of IFC102 are the rule's own. PSE001 and QTY001
# read IfcOpenShell's property set templates instead of the rule's CSV tables, SWE001 asks shapely whether a profile is valid, GRF005
# knows a CRS's unit from the Nordic codes the app writes or from the CRS's MapUnit where the rule asks pyproj, and PJS003 also
# counts a GlobalId used twice. Every finding carries its rule; implementer agreements and informal propositions are errors and
# industry practice warnings, as the validation service grades them. The preview of a change set (_ifc_changeset) tries what the
# change set made or changed and counts only what the base did not have already.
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
               "GRF001": "error", "GRF003": "warning", "GRF005": "warning", "SPS007": "error", "OJT001": "error", "PJS003": "error"}
RULE_TITLES = {
    "IFC102": "Absence of deprecated entities", "GEM111": "No duplicated points within a polyloop or polyline",
    "SWE001": "Arbitrary profile boundary no self-intersections", "PSE001": "Standard properties and property sets validation",
    "PSE002": "Custom properties and property sets validation", "QTY001": "Standard quantities and quantity sets validation",
    "GRF001": "Identical coordinate operations", "GRF003": "CRS presence with spatial entities", "GRF005": "CRS unit type differences",
    "SPS007": "Spatial containment", "OJT001": "Object predefined type", "PJS003": "Globally unique identifiers"}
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

    def __init__(self, model):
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
        self._guids = None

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
                g = getattr(e, "GlobalId", None)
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
                out += self.sps007(e)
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
                ok = any(q.is_applicable(q.schema.declaration_by_name(c).as_entity(), applicable, pt, "", self.family) for c in types.get_applicable_entities(obj.is_a(), self.family))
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
                allowed = {getattr(v, "wrappedValue", v) for v in (t.Enumerators.EnumerationValues or ())}
                wrong = [getattr(v, "wrappedValue", v) for v in (p.EnumerationValues or ()) if getattr(v, "wrappedValue", v) not in allowed]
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
            if not e.is_a("IfcFeatureElement") and not parts and not held:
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
                    out.append(self.finding("GRF005", conv, "Scale", "the map conversion has no scale, but the project's length unit (%g m) differs from the CRS's (%g m); the rule wants Scale %g" % (project, crs, crs / project)))
            elif not math.isclose(crs / project, float(scale), rel_tol=1e-9):
                out.append(self.finding("GRF005", conv, "Scale", "the map conversion's Scale %g is not the CRS's unit (%g m) divided by the project's (%g m), %g" % (float(scale), crs, project, crs / project)))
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
    """An arc through three points as n segments; the three points when they are in line."""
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
    return [(ux + r * math.cos(t0 + sweep * k / n), uy + r * math.sin(t0 + sweep * k / n)) for k in range(n + 1)]


def _ifc_rules(model, scope=None, limit=RULE_MAX_FINDINGS):
    """The rules on a model (every instance, or the step ids in scope): {"findings": [...], "errors", "warnings", "rules": {code:
    {level, title, count}}, "source"}, errors first."""
    found = _Rules(model).run(scope)
    return _rule_report(list(found.values()), limit)


def _rule_report(findings, limit=RULE_MAX_FINDINGS):
    findings = sorted(findings, key=lambda f: (f["level"] != "error", str(f.get("rule") or "~"), f.get("id") or 0))
    by_rule = {}
    for f in findings:
        code = f.get("rule") or "read"
        r = by_rule.setdefault(code, {"level": f["level"], "title": RULE_TITLES.get(code), "count": 0})
        r["count"] += 1
    return {"findings": [{k: v for k, v in f.items() if k != "_key"} for f in findings[:limit]], "errors": sum(1 for f in findings if f["level"] == "error"),
            "warnings": sum(1 for f in findings if f["level"] != "error"), "rules": by_rule, "source": RULE_SOURCE}


def _ifc_max_id(model):
    try:
        return int(model.get_max_id())
    except Exception:
        return max((e.id() for e in model), default=0)


def _ifc_rules_new(base, model, touched=()):
    """The rules' findings on a candidate that its base did not have (_ifc_changeset): the instances the change set added (step ids
    above the base's), the ones it touched with their property and quantity sets and their types are tried, a finding on an instance
    the base has counts only when the base's instance lacks it, and the model-level rules count when the base passed them."""
    top = _ifc_max_id(base)
    scope = {e.id() for e in model if e.id() > top}  # the ids may start far above the base's own (a guard of a long history)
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
    candidate = _Rules(model).run(scope)
    old = [f for f in candidate.values() if f.get("id") is not None and f["id"] <= top]
    before = {}
    if old:
        rules = _Rules(base)
        for i in {f["id"] for f in old}:
            try:
                for f in rules.of(base.by_id(i)):
                    before[f["_key"]] = f
            except Exception:
                continue
    for f in _Rules(base).model_level():
        before[f["_key"]] = f
    return _rule_report([f for key, f in candidate.items() if key not in before])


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
        key = "%s:%s:%s" % (rule, inst.id() if inst is not None else "model", message if rule is None else "")
        out.setdefault(key, {"level": "error", "kind": "express", "rule": rule, "ifc_class": inst.is_a() if inst is not None else None,
                             "id": inst.id() if inst is not None else None, "guid": getattr(inst, "GlobalId", None) if inst is not None else None,
                             "attribute": rule, "message": message})
    return out


def _ifc_express_new(base, model, limit=20):
    """The EXPRESS rules at approval: {"ran", "errors", "findings"} with only what the base did not break already (the base is checked
    only when the candidate has findings), or {"ran": false, "note"} for a model above EXPRESS_MAX_ENTITIES or without the rules."""
    try:
        size = sum(1 for _ in model)  # the instances, not the highest id, which a guard of a long history raises
        if size > EXPRESS_MAX_ENTITIES:
            return {"ran": False, "errors": 0, "findings": [], "note": "the schema's rules were left out on a model of %d instances" % size}
        found = _ifc_express(model)
        before = _ifc_express(base) if found else {}
    except Exception as exc:
        return {"ran": False, "errors": 0, "findings": [], "note": "the schema's rules could not run: %s: %s" % (type(exc).__name__, exc)}
    new = [f for key, f in found.items() if key not in before]
    return {"ran": True, "errors": len(new), "findings": new[:limit]}


def _ifc_ids_brief(model, path, limit=8):
    """A candidate against an IDS file for the preview: the specifications that fail, each with its name, how many checks fail and
    the first elements with the reason; {"error"} when ifctester cannot read the file or is missing."""
    try:
        import ifctester.reporter
        ids = _ids_open(path)
        ids.validate(model, should_filter_version=True)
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

    Called by the app with the dataset as a SQLite file (also for the preview, which never touches the dataset). Returns the
    report: what was created (with refs), changed and deleted, the schema findings and what the change set broke in the model's
    relationships (new against the base, counted as errors), counts for the log, the changes of
    existing instances in Dataregium's proposal form (`proposal`), `notes` about what an operation could not do in the
    file's schema (the map conversion in IFC2X3), each element the change set made or changed given its own owner history (ADDED
    or MODIFIED by the app, owned by a neutral user), and the candidate's `topology` (_ifc_topology) on the storeys of the walls the
    change set created, changed or deleted, or {"error"} when it could not be computed, and `steps`: what each step, and the work
    after the steps (step 0), did in IFC (ifc-model-ops's step_log: the classes it made, and the elements it created, changed and
    deleted).

    Also `rules`, buildingSMART's rules on what the change set made or changed (_ifc_rules_new: the new findings carry their rule
    among the findings, errors counted and warnings apart). options_json (optional): {"express": true} runs the schema's EXPRESS rules
    as well, at approval (`express`, _ifc_express_new; new errors counted), {"ids": path} tries the candidate against an IDS file
    (`ids`, _ifc_ids_brief; not counted as errors), and {"changeset_id": id} derives the GlobalIds the steps make from the change
    set's id (ifc-model-ops's derived_global_id), so that the preview and the approval give the same ones. {"libraries": {key:
    {path, name, uri, version, date}}} opens the libraries the steps name (append_type and update_type, fas 4): each a model
    dataset of the workspace as a SQLite file at path, its original IFC file given to the core under the key the steps use
    (_ifc_libraries).
    """
    opts = json.loads(options_json or "{}")
    file_name, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_keep_ids(in_file, _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "changeset-in.ifc"), data))
    ops = json.loads(changeset_json or "[]")
    # The change set's own owner history (phase 3 e): what it made ADDED and what it changed MODIFIED, by the app at this time, owned
    # by a neutral user that names no person (ifc-model-ops's stamp_history), as the app's new models are (_ifc_new_owner).
    app = {"identifier": "Dataspatium", "name": "Dataspatium", "version": str(_state.get("version") or "0")[:255], "developer": "Dataspatium"}
    libraries = _ifc_libraries(opts.get("libraries"), os.path.dirname(out_file))
    cs = _ChangeSet(model, changeset_id=opts.get("changeset_id") or None, history={"application": app}, libraries=libraries)
    cs.apply(ops)
    _ifc_keep_guard(model)
    findings, errors = cs.findings()
    note = _ifc_crs_note(model) if cs.created else None
    if note:
        cs.notes.append(note)
    _ifc_header(model, file_name)
    model.write(out_file)
    # The base opened once more: the old values for the proposal are the file's, and only what the change set broke counts.
    base = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "changeset-base.ifc"), data)
    try:
        before = _ifc_integrity(base)
        broken = [f for key, f in _ifc_integrity(model).items() if key not in before]
    except Exception as exc:
        broken = [{"level": "error", "kind": "integrity", "ifc_class": None, "id": None, "attribute": None, "message": "integrity check failed: %s" % exc}]
    findings = broken[:20] + findings
    # Only an error blocks approval; a warning (a door outside an opening) is shown but counted apart.
    errors += sum(1 for f in broken if f.get("level") == "error")
    try:
        rules = _ifc_rules_new(base, model, [r.get("id") for r in cs.created + list(cs.changed.values())])
    except Exception as exc:
        rules = {"findings": [], "errors": 0, "warnings": 0, "rules": {}, "error": "%s: %s" % (type(exc).__name__, exc)}
    express = _ifc_express_new(base, model) if opts.get("express") else None
    findings, errors = _ifc_rule_findings(findings, errors, rules, express)
    try:
        proposal = cs.proposal(base)
    except Exception as exc:
        proposal = {"changes": [], "truncated": False, "instances": 0, "unexpressed": {"created": len(cs.created), "deleted": len(cs.deleted), "relations": 0}, "error": str(exc)}
    # Only the storeys whose walls the change set touched: a preview of other changes on a large model stays quick.
    storeys = {r.get("storey") for r in cs.created + list(cs.changed.values()) + cs.deleted if str(r.get("ifc_class") or "").startswith(("IfcWall", "IfcCurtainWall"))}
    try:
        topology = _ifc_topology(model, storeys=storeys) if storeys else []
    except Exception as exc:
        topology = {"error": str(exc) or type(exc).__name__}
    extra = {"rules": {k: v for k, v in rules.items() if k != "findings"}}
    if express is not None:
        extra["express"] = {k: v for k, v in express.items() if k != "findings"}
    if opts.get("ids"):
        extra["ids"] = _ifc_ids_brief(model, opts["ids"])
    return json.dumps(dict({"elements": len(model.by_type("IfcElement")), "entities": len(list(model)), "file": file_name, "operations": len(ops),
                            "created": cs.created, "changed": list(cs.changed.values()), "deleted": cs.deleted, "findings": findings, "errors": errors,
                            "proposal": proposal, "notes": cs.notes, "topology": topology, "steps": cs.step_log}, **extra),
                      ensure_ascii=False, default=str)


def _ifc_topology_file(in_file, out_file):
    """The topology (_ifc_topology) of the model kept in a dataset file, for the read tool get_topology and the card Topologi in
    Kontrollera: the original IFC is read from the SQLite file, and the JSON list is written to out_file and returned."""
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "topology-in.ifc"), data)
    text = json.dumps(_ifc_topology(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


PARAMETERS_MAX = 200


def _ifc_parameters_file(in_file, ids_json, out_file):
    """The measures edit_element reads of elements (_ChangeSet.parameters), for the read tool get_parameters: ids_json is a JSON list of
    STEP ids or GlobalIds, at most PARAMETERS_MAX; an id the model lacks gives {"id", "error"}. The original IFC is read from the SQLite
    file, nothing is written back, and the JSON list is written to out_file and returned."""
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "parameters-in.ifc"), data)
    cs = _ChangeSet(model)
    out = []
    for ref in (json.loads(ids_json or "[]") or [])[:PARAMETERS_MAX]:
        try:
            out.append(cs.parameters(cs.entity(ref)))
        except ModelOpsError as exc:
            out.append({"id": ref, "error": str(exc)})
    text = json.dumps(out, ensure_ascii=False, default=str)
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
    names, classes, seen = [], [], set()
    for x in found:
        name = _ifc_text(getattr(x, "Name", None)) if x is not None else None
        if not name or name in seen:
            continue
        seen.add(name)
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


def _ifc_edit_file(in_file, ref, out_file):
    """What the inspector's Ändra (phase 3 a) needs of one element of the model kept in a dataset file: what edit_element reads of it
    (_ChangeSet.parameters), the types of the model it may take (a wall's wall types, a slab's slab types: id, GlobalId and name, by
    name), the property set templates of its class and PredefinedType (_ifc_templates), the storeys by elevation and the one it is in
    (for assign), its material (_ifc_material_brief), and for set_classification (phase 3 b) its classes (_ifc_classes_brief), its
    materials' names and classes (_ifc_material_classes_brief, core 1.8.0), its profiles' names and classes (_ifc_profile_classes_brief,
    core 1.22.0), the model's classification systems by name and its type
    ("typed": id, name and class), which the code goes on first, and a typed door's or window's lining and panels ("fill",
    core 1.12.0: ChangeSet.fill_type_facts, for edit_fill_type). Nothing is
    written back, and the JSON is written to out_file and returned."""
    import ifcopenshell.util.element as el
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "edit-in.ifc"), data)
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
    schema = getattr(model, "schema_identifier", None) or model.schema
    storeys = sorted(model.by_type("IfcBuildingStorey"), key=lambda x: (_topo_elevation(x, cs.scale), x.id()))
    container = cs.container(e)
    try:
        typ = el.get_type(e) if e.is_a("IfcObject") else None
    except Exception:
        typ = None
    systems = {}
    for c in model.by_type("IfcClassification"):
        if c.Name:
            systems.setdefault((_ifc_text(c.Name), _ifc_text(getattr(c, "Edition", None))), None)
    text = json.dumps({"parameters": parameters, "types": types, "templates": _ifc_templates(schema, e.is_a(), predefined) + _ifc_own_templates(model, e, predefined),
                       "storeys": [_ifc_text(x.Name) for x in storeys if x.Name],
                       "storey": _ifc_text(container.Name) if container is not None and container.is_a("IfcBuildingStorey") else None,
                       "material": _ifc_material_brief(cs, e), "classes": _ifc_classes_brief(e, typ),
                       # Byt klass (change_class): the element's own PredefinedType and ObjectType, not its type's.
                       "predefined": _ifc_text(getattr(e, "PredefinedType", None)), "object_type": _ifc_text(getattr(e, "ObjectType", None)), "description": _ifc_text(getattr(e, "Description", None)), "tag": _ifc_text(getattr(e, "Tag", None)) if e.is_a("IfcElement") else None, "taggable": e.is_a("IfcElement"),
                       "material_classes": _ifc_material_classes_brief(e) if model.schema != "IFC2X3" else {"materials": [], "classes": []},
                       "profile_classes": _ifc_profile_classes_brief(e) if model.schema != "IFC2X3" else {"profiles": [], "classes": []},
                       "systems": [{"name": n, "edition": ed} for n, ed in sorted(systems, key=lambda k: (str(k[0]).lower(), str(k[1] or "")))],
                       "typed": {"id": typ.id(), "name": _ifc_text(typ.Name), "ifc_class": typ.is_a()} if typ is not None else None,
                       "fill": cs.fill_type_facts(typ) if typ is not None else None},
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


def _scrub_code(salt, value):
    import hashlib
    key = (str(salt) + "|" + str(value)) if salt else str(value)
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


def _scrub_id_attr(entity):
    """The identification attribute of a person or organisation: Identification from IFC4, Id in IFC2X3."""
    return "Identification" if hasattr(entity, "Identification") else "Id"


def _scrub_neutral_person(p):
    """The app's own neutral owner (identification "user", family name "User", no address) names nobody."""
    ident = getattr(p, _scrub_id_attr(p), None)
    names = [p.GivenName] + list(p.MiddleNames or ()) + list(p.PrefixTitles or ()) + list(p.SuffixTitles or ())
    return (not ident or ident == "user") and p.FamilyName in (None, "", "User") and not any(names) and not p.Addresses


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


def _scrub_person(model, p, choice, salt):
    """A person with a code for names and identification ("hash"), or as the app's neutral user ("remove"); IFC2X3 needs a name."""
    value = _scrub_code(salt, _scrub_person_key(p)) if choice == "hash" else None
    setattr(p, _scrub_id_attr(p), value or "user")
    p.FamilyName = value or "User"
    for attr in ("GivenName", "MiddleNames", "PrefixTitles", "SuffixTitles"):
        setattr(p, attr, None)
    _scrub_address(model, p, choice, salt)


def _scrub_stand_in(model, who, salt, made):
    """For "hash" of an owner or actor: a new user with a coded person in place of the one named (the same person gives the same
    stand-in); an organisation alone stays, since it names no person. Returns the entity to point at."""
    if who is None or not (who.is_a("IfcPerson") or who.is_a("IfcPersonAndOrganization")):
        return who
    person = who if who.is_a("IfcPerson") else who.ThePerson
    if person is None or _scrub_neutral_person(person):
        return who
    code = _scrub_code(salt, _scrub_person_key(person))
    key = (code, who.TheOrganization.id() if who.is_a("IfcPersonAndOrganization") and who.TheOrganization else 0)
    if key not in made:
        stand_in = model.create_entity("IfcPerson", **{"Id" if model.schema == "IFC2X3" else "Identification": code, "FamilyName": code})
        made["persons"].add(stand_in.id())
        if who.is_a("IfcPersonAndOrganization"):
            stand_in = model.create_entity("IfcPersonAndOrganization", ThePerson=stand_in, TheOrganization=who.TheOrganization)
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
        neutral = _ifc_new_owner(model) if model.schema == "IFC2X3" and histories else None
        for h in histories:
            if neutral is not None:
                for e in model.get_inverse(h):
                    if hasattr(e, "OwnerHistory") and e.OwnerHistory == h:
                        e.OwnerHistory = neutral
            model.remove(h)
    _scrub_orphans(model, named)
    return len(histories)


def _scrub_header(model, choice, salt):
    """FILE_NAME's author, organisation and authorisation: codes, or empty as IfcOpenShell writes them."""
    fn = model.header.file_name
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


def _ifc_scrub(in_file, options_file, out_file):
    """The review before sharing: personal data out of the copy's model, by the parts the person chose (see above).

    options_file holds {"persons", "organizations", "owner", "header", "actors", "text": "hash" | "remove" | absent, "matches":
    [pieces of free text], "salt"}. The original IFC is read from the copy's SQLite file and the cleaned one written to out_file;
    the app builds the copy's tables from it. Returns what was changed per part.
    """
    file_name, data = _ifc_original_from(in_file)
    with open(options_file, encoding="utf-8") as fh:
        opts = json.load(fh) or {}
    salt = str(opts.get("salt") or "")
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_keep_ids(in_file, _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "scrub-in.ifc"), data))
    choice = lambda k: opts.get(k) if opts.get(k) in ("hash", "remove") else None  # noqa: E731
    made = {"persons": set()}
    done = {}
    if choice("header"):
        done["header"] = _scrub_header(model, choice("header"), salt)
    if choice("owner"):
        done["owner"] = _scrub_owner(model, choice("owner"), salt, made)
    if choice("actors"):
        done["actors"] = _scrub_actors(model, choice("actors"), salt, made)
    if choice("persons"):
        people = [p for p in model.by_type("IfcPerson") if not _scrub_neutral_person(p) and not (choice("persons") == "hash" and p.id() in made["persons"])]
        for p in people:
            _scrub_person(model, p, choice("persons"), salt)
        done["persons"] = len(people)
    if choice("organizations"):
        done["organizations"] = sum(_scrub_address(model, o, choice("organizations"), salt) for o in model.by_type("IfcOrganization") if o.Addresses)
    if choice("text"):
        done["text"] = _scrub_text(model, choice("text"), opts.get("matches") or [], salt)
    _ifc_keep_guard(model)
    model.write(out_file)
    return json.dumps({"file": file_name, "changed": done, "elements": len(model.by_type("IfcElement")), "entities": len(list(model))}, ensure_ascii=False)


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


def _ifc_templates(schema, ifc_class, predefined_type=""):
    """IfcOpenShell's property set templates that apply to an IFC class (and its PredefinedType) in a schema, for the inspector's
    Egenskaper (phase 3 a): per set its name, description and properties, each with its name, description, measure and kind
    (boolean, number, text, or enum with its values). Properties of other kinds (lists, tables, bounded values) are left out, as
    are sets left with none. No model is read."""
    import ifcopenshell.util.pset
    template = ifcopenshell.util.pset.get_template(str(schema))
    out = []
    for t in template.get_applicable(ifc_class=str(ifc_class), predefined_type=str(predefined_type or ""), pset_only=True):
        props = _ifc_template_properties(t)
        if props:
            out.append({"name": str(t.Name), "description": _ifc_clip(t.Description, 200), "properties": props})
    return sorted(out, key=lambda x: (not x["name"].endswith("Common"), x["name"]))


def _ifc_template_properties(t):
    """An IfcPropertySetTemplate's simple properties as the inspector's Egenskaper offers them: name, description, measure and kind
    (boolean, number, text, or enum with its values); other kinds (lists, tables, bounded values) are left out."""
    props = []
    for p in (t.HasPropertyTemplates or ()):
        if not p.is_a("IfcSimplePropertyTemplate") or not p.Name:
            continue
        measure = str(p.PrimaryMeasureType or "")
        values = None
        if p.TemplateType == "P_ENUMERATEDVALUE" and p.Enumerators is not None:
            kind, values = "enum", [str(v.wrappedValue) for v in (p.Enumerators.EnumerationValues or ())]
        elif p.TemplateType != "P_SINGLEVALUE":
            continue
        elif measure in ("IfcBoolean", "IfcLogical"):
            kind = "boolean"
        elif measure in _TEMPLATE_TEXTS or not measure:
            kind = "text"
        elif measure in _TEMPLATE_NUMBERS or measure.endswith("Measure"):
            kind = "number"
        else:
            continue
        props.append({"name": str(p.Name), "description": _ifc_clip(p.Description, 200), "measure": measure or "IfcLabel", "kind": kind, "values": values})
    return props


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
            classes += list(ifcopenshell.util.type.get_applicable_entities(e.is_a(), model.schema) or ())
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
        props = _ifc_template_properties(t)
        if props:
            out.append({"name": str(t.Name), "description": _ifc_clip(t.Description, 200), "properties": props, "own": True})
    return sorted(out, key=lambda x: x["name"].lower())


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
    elements = model.by_type("IfcElement")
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
                       "BEFINTLIG": "EXISTING", "RIVS": "DEMOLISH", "RIVNING": "DEMOLISH", "TILLFALLIG": "TEMPORARY", "TILLFÄLLIG": "TEMPORARY"}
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
    layer set usage's parameters, a drawing's or a stair's settings, Bonsai's own links), so they stay."""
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
    for name, ids in _ifc_native_map_sets(model, templated):
        steps.append({"tool": "remove_psets", "args": {"ids": ids, "psets": [name], "confirm": True}})
    # Groups that carry a program's data.
    plain = [g for g in model.by_type("IfcGroup") if g.is_a() == "IfcGroup"]
    for g in plain:
        desc = str(g.Description or "").lstrip()
        if str(g.Name or "").startswith(NATIVE_OWN_PREFIXES):
            add(groups, g, found="IfcGroup.Name = %s" % g.Name, native=NATIVE_OWN_SETS.get(g.Name))
        elif desc.startswith(("{", "[")):
            add(groups, g, found="IfcGroup.Description = %s" % desc[:60])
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
    # Leftovers: types without occurrences that no library declares (purge_unused removes them), elements without representation
    # or parts, ports without element, relationships without objects.
    declared = set()
    for rel in (model.by_type("IfcRelDeclares") if model.schema != "IFC2X3" else ()):
        if rel.RelatingContext.is_a("IfcProjectLibrary"):
            declared.update(o.id() for o in rel.RelatedDefinitions or ())
    unused = [t for t in model.by_type("IfcTypeProduct") if t.id() not in declared and not el.get_types(t)]
    for t in unused:
        add(leftovers, t, found="IfcRelDefinesByType = ()", native="purge_unused")
    for e in model.by_type("IfcElement"):
        if e.Representation is None and not e.is_a("IfcFeatureElement") and not getattr(e, "IsDecomposedBy", None):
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
    # SINGLE_SWING_RIGHT; edit_fill_type turns it (its geometry is made anew), when it has doors to take its size from.
    for t in model.by_type("IfcDoorType" if model.schema != "IFC2X3" else "IfcDoorStyle"):
        op = str(getattr(t, "OperationType", None) or "")
        has = "LEFT" if op.endswith("LEFT") else "RIGHT" if op.endswith("RIGHT") else None
        m = re.search(r"(?:\d|\b)(L|R)$|\b(LEFT|RIGHT|VÄNSTER|HÖGER|VÄ|HÖ)\b", str(t.Name or "").upper())
        says = NATIVE_HAND_WORDS.get((m.group(1) or m.group(2))) if m else None
        if has and says and has != says:
            other = op[:-len(has)] + says
            add(hand, t, found="%s.OperationType = %s" % (t.Name, op), native=other)
            if el.get_types(t) and model.schema != "IFC2X3":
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
    people.update(owner_histories=len(model.by_type("IfcOwnerHistory")), addresses=len(addresses), applications=len(apps), personal=personal,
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
            "structure": structure, "hand": hand, "people": people, "names": names}, steps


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
    land, georef = bucket("Pset_LandRegistration.LandID (IFC4.3 deprecates IfcSite.LandTitleNumber)"), bucket("IfcProjectedCRS and IfcMapConversion")
    unplaced = {"status": 0, "classification": 0}
    groups = {"status": {}, "classification": {}, "material": {}}
    has_map = bool(model.schema != "IFC2X3" and model.by_type("IfcMapConversion"))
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
                if not (k == "status" and o.is_a("IfcProduct")):
                    whole = False
                if k == "status" and o.is_a("IfcProduct"):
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


def _ifc_native_report_file(in_file, out_file):
    """The native IFC report (_ifc_native_report) of the model kept in a dataset file, for the card Native IFC in Kontrollera: the
    original IFC is read from the SQLite file, and the JSON is written to out_file and returned."""
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "native-in.ifc"), data)
    text = json.dumps(_ifc_native_report(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_class_report_file(in_file, out_file):
    """The class report (_ifc_class_report) of the model kept in a dataset file, for the read tool get_class_report and the card
    IFC-klasser in Kontrollera: the original IFC is read from the SQLite file, and the JSON is written to out_file and returned."""
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "classes-in.ifc"), data)
    text = json.dumps(_ifc_class_report(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


# What the 3D view and the exports leave out: holes, rooms, alignments and other elements without a body of their own.
_IFC_GEOMETRY_SKIP = ("IfcOpeningElement", "IfcSpace", "IfcAlignment", "IfcAlignmentSegment", "IfcReferent", "IfcGrid", "IfcAnnotation", "IfcVirtualElement")


def _ifc_meshes(in_file, out_file):
    """The model's triangles made by IfcOpenShell (IB-02: for the 3D view when web-ifc draws an element wrongly, IFC4X3's swept
    solids along an alignment for one). in_file is an IFC file. out_file gets: a little-endian uint32 with the header's length, the
    header as UTF-8 JSON {"elements": [[step id, vertex count, [[index count, r, g, b, a], ...]], ...], "failed": [step ids]}, the
    vertices as float64 (x, y, z in metres in the model's world, Z up: float64 keeps millimetres at map coordinates) and the indices as uint32, element by element, each part's
    indices counted from its element's first vertex. Returns the counts as JSON."""
    import struct
    import numpy as np
    import ifcopenshell
    import ifcopenshell.geom
    model = ifcopenshell.open(in_file)
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    skip = _IFC_GEOMETRY_SKIP
    elements, failed, verts, index = [], [], [], []
    for e in model.by_type("IfcProduct"):
        if getattr(e, "Representation", None) is None or any(e.is_a(c) for c in skip):
            continue
        try:
            g = ifcopenshell.geom.create_shape(settings, e).geometry
        except Exception:
            failed.append(e.id())
            continue
        faces = np.asarray(g.faces, dtype=np.uint32).reshape(-1, 3)
        if not len(faces):
            continue
        ids = np.asarray(g.material_ids, dtype=np.int64) if len(g.material_ids) == len(faces) else np.full(len(faces), -1)
        parts = []
        for k in np.unique(ids):
            colour, alpha = (0.75, 0.75, 0.75), 1.0
            if 0 <= k < len(g.materials):
                m = g.materials[int(k)]
                try:
                    colour = tuple(float(c) for c in m.diffuse.components)
                except Exception:
                    pass
                t = getattr(m, "transparency", None)
                alpha = 1.0 if t is None or t != t else max(0.0, min(1.0, 1.0 - float(t)))
            tri = faces[ids == k].ravel()
            parts.append([int(len(tri)), round(colour[0], 4), round(colour[1], 4), round(colour[2], 4), round(alpha, 4)])
            index.append(tri)
        v = np.asarray(g.verts, dtype=np.float64)
        elements.append([e.id(), int(len(v) // 3), parts])
        verts.append(v)
    head = json.dumps({"elements": elements, "failed": failed}).encode("utf-8")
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
    model = ifcopenshell.open(in_file)
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    shapes, failed = [], []
    for e in model.by_type("IfcProduct"):
        if getattr(e, "Representation", None) is None or any(e.is_a(c) for c in _IFC_GEOMETRY_SKIP):
            continue
        try:
            g = ifcopenshell.geom.create_shape(settings, e).geometry
        except Exception:
            failed.append(e.id())
            continue
        faces = np.asarray(g.faces, dtype=np.int64).reshape(-1, 3)
        verts = np.asarray(g.verts, dtype=np.float64).reshape(-1, 3)
        if not len(faces) or not len(verts):
            continue
        ids = np.asarray(g.material_ids, dtype=np.int64) if len(g.material_ids) == len(faces) else np.full(len(faces), -1)
        parts = []
        for k in np.unique(ids):
            colour, alpha, name = (0.75, 0.75, 0.75), 1.0, "Standard"
            if 0 <= k < len(g.materials):
                m = g.materials[int(k)]
                try:
                    colour = tuple(float(c) for c in m.diffuse.components)
                except Exception:
                    pass
                t = getattr(m, "transparency", None)
                alpha = 1.0 if t is None or t != t else max(0.0, min(1.0, 1.0 - float(t)))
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
    # The coordinate system.
    crs = [x for x in model.by_type("IfcCoordinateReferenceSystem")] if family != "IFC2X3" else []
    conversions = model.by_type("IfcMapConversion") if family != "IFC2X3" else []
    first = crs[0] if crs else None
    c = check("crs", {"crs": str(getattr(first, "Name", "") or ""), "height": str(getattr(first, "VerticalDatum", "") or ""), "conversions": len(conversions)})
    if family == "IFC2X3":
        sites = model.by_type("IfcSite")
        fault(c, "ifc2x3", "warn", ["IFC2X3"])
        fault(c, "no_latlon", "fail", [label(s) for s in sites if not getattr(s, "RefLatitude", None) or not getattr(s, "RefLongitude", None)])
    else:
        fault(c, "no_crs", "fail", ["IfcProjectedCRS"] if not crs else [])
        fault(c, "not_epsg", "fail", ["#%d %s %r" % (x.id(), x.is_a(), str(x.Name or "")) for x in crs if not re.match(r"^EPSG:\d+$", str(x.Name or "").strip())])
        fault(c, "no_conversion", "fail", ["IfcMapConversion"] if crs and not conversions else [])

        def has_height(x):
            code = str(x.Name or "")[5:]
            return bool(getattr(x, "VerticalDatum", None)) or (code.isdigit() and 5845 <= int(code) <= 5857)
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
    attributes are empty; per building (IfcBuilding) the difference between its highest and lowest storey (`rise`, from Elevation,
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
                      "height": round(height * length, 4) if height is not None else None})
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
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "rules-in.ifc"), data)
    text = json.dumps(_ifc_rule_measures(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_phases_file(in_file, out_file):
    """The phases and statuses (the core's phase_facts, catalogue 1.35.0) of the model kept in a dataset file, for the panel Faser in
    Bearbeta: {schedules, phases, elements}. The original IFC is read from the SQLite file, nothing is written back, and the JSON is
    written to out_file and returned."""
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "phases-in.ifc"), data)
    text = json.dumps(_ChangeSet(model).phase_facts(), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


def _ifc_basics_file(in_file, out_file):
    """The basic requirements (_ifc_basics) of the model kept in a dataset file, for the card Grunduppgifter in Kontrollera: the
    original IFC is read from the SQLite file, and the JSON is written to out_file and returned."""
    _, data = _ifc_original_from(in_file)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    model = _ifc_open_bytes(os.path.join(os.path.dirname(out_file), "basics-in.ifc"), data)
    text = json.dumps(_ifc_basics(model), ensure_ascii=False, default=str)
    with open(out_file, "w", encoding="utf-8") as fh:
        fh.write(text)
    return text


# The view definition the header of a file the app writes declares, per schema family (recommendation 11 of the Praxi study). Only
# the names buildingSMART's validation service accepts per schema count (github.com/buildingSMART/validate, header_policy
# valid_descriptions.yaml; the header guide in github.com/buildingSMART/IFC4.x-IF, docs/IFC-file-header): CoordinationView_V2.0
# for IFC2X3 and ReferenceView_V1.2 for IFC4, the base views those schemas have, which no bSI rule holds a file's entities against.
# IFC4X3_ADD2 accepts only ReferenceView and Alignment-basedView, and bSI rule IFC430 places IfcExtrudedAreaSolid,
# IfcMaterialLayerSetUsage, IfcRelConnectsPathElements and IfcRelSpaceBoundary outside the IFC4.3 Reference View, so no official
# view fits a model the app authors in the full schema. There the header says 'ViewDefinition [notYetAssigned]', the neutral form
# of buildingSMART's own example files, rather than claim a view the file does not follow; the validation service flags it as it
# would flag no view at all, and a recipient who requires a view says which in the EIR.
IFC_HEADER_VIEWS = {"IFC2X3": "CoordinationView_V2.0", "IFC4": "ReferenceView_V1.2", "IFC4X3": None}
IFC_HEADER_VALID = {"IFC2X3": ("CoordinationView_V2.0", "SpaceBoundaryAddonView", "BasicFMHandoverView", "StructuralAnalysisView"),
                    "IFC4": ("ReferenceView_V1.2", "IFC4Precast"), "IFC4X3": ("ReferenceView", "Alignment-basedView")}


def _ifc_header_view(entries, schema, new):
    """FILE_DESCRIPTION.description: the entries (Comment, ExchangeRequirement, Option …) kept, and the ViewDefinition entry the
    app's for the schema (IFC_HEADER_VIEWS) on a new file, or on a file whose own one names no view the validation service accepts
    for its schema; a file's valid view stays, since it is its author's statement."""
    import re
    entries = [str(e) for e in (entries or ()) if str(e).strip()]
    views = [e for e in entries if e.strip().startswith("ViewDefinition")]
    named = []
    for e in views:
        found = re.search(r"\[(.*)\]", e)
        named += [v.strip() for v in (found.group(1) if found else "").split(",") if v.strip()]
    valid = IFC_HEADER_VALID.get(schema, ())
    if not new and named and all(v in valid or "AddOnView" in v for v in named) and all(re.match(r"^ViewDefinition \[", e.strip()) for e in views):
        return tuple(entries)
    own = "ViewDefinition [%s]" % (IFC_HEADER_VIEWS.get(schema) or "notYetAssigned")
    return tuple([own] + [e for e in entries if e not in views])


def _ifc_header(model, file_name, new=False, author=None, organization=None):
    """The STEP header of a file the app writes (recommendation 11 of the Praxi study; the header guide of buildingSMART):
    FILE_DESCRIPTION with the view definition (_ifc_header_view) and implementation level '2;1', and FILE_NAME with the file's name,
    the time in ISO 8601 (UTC), the preprocessor (Dataspatium with its version and IfcOpenShell's) and the originating system in the
    form the validation service reads ('Dataspatium - Dataspatium - <version>'). The author and organisation are empty on a new
    file unless the person entered them (they are personal data), and kept as they are on a file the app changes, as are its
    authorisation and an originating system of another program."""
    import ifcopenshell
    header = model.header
    schema = "IFC4X3" if str(model.schema).upper().startswith("IFC4X3") else str(model.schema).upper()
    header.file_description.description = _ifc_header_view(header.file_description.description, schema, new)
    header.file_description.implementation_level = "2;1"
    version = _state.get("version") or "0"
    name = header.file_name
    name.name = os.path.basename(str(file_name or "")) or "model.ifc"
    name.time_stamp = _dt.datetime.now(_dt.timezone.utc).replace(microsecond=0).isoformat()
    name.preprocessor_version = "Dataspatium %s (IfcOpenShell %s)" % (version, _ifcopenshell_version() or "?")
    origin = str(name.originating_system or "").strip()
    if new or not origin or origin.startswith("IfcOpenShell") or origin.startswith("Dataspatium"):
        name.originating_system = "Dataspatium - Dataspatium - %s" % version
    if new:
        name.author = (str(author or "").strip()[:255],)
        name.organization = (str(organization or "").strip()[:255],)
        name.authorization = ""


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
    """A new, empty building model (OB-06): a project with metre units and the model contexts, a site, a building and a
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
    import ifcopenshell.api.unit
    import ifcopenshell.guid
    schema = str(schema or IFC_NEW_SCHEMAS[0]).upper()
    if schema not in IFC_NEW_SCHEMAS:
        raise DataspatiumError("unknown schema %r; choose one of %s" % (schema, ", ".join(IFC_NEW_SCHEMAS)))
    opts = json.loads(settings_json or "{}")

    def name(key, default):
        value = str(opts.get(key) or "").strip()
        return value[:255] if value else default

    model = ifcopenshell.api.project.create_file(version=schema)
    owner = _ifc_new_owner(model) if schema == "IFC2X3" else None
    project = model.create_entity("IfcProject", GlobalId=ifcopenshell.guid.new(), Name=name("project", "Project"))
    if owner is not None:
        project.OwnerHistory = owner
    units = [ifcopenshell.api.unit.add_si_unit(model, unit_type=kind) for kind in ("LENGTHUNIT", "AREAUNIT", "VOLUMEUNIT", "PLANEANGLEUNIT")]
    cs = _ChangeSet(model)
    previous = cs.owner_settings()
    try:
        ifcopenshell.api.unit.assign_unit(model, units=units)
        context = ifcopenshell.api.context.add_context(model, context_type="Model")
        ifcopenshell.api.context.add_context(model, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=context)
        # The walls' Axis representations have their sub-context from the start (recommendation 15 of the native IFC study).
        ifcopenshell.api.context.add_context(model, context_type="Model", context_identifier="Axis", target_view="GRAPH_VIEW", parent=context)
        site = cs.root("IfcSite", name("site", "Site"))
        site.CompositionType = "ELEMENT"
        site.ObjectPlacement = cs.placement(None, 0, 0, 0)
        ifcopenshell.api.aggregate.assign_object(model, products=[site], relating_object=project)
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
    cs.apply([{"tool": "create_storeys_and_grid", "storeys": [first]}] + ([dict(party, tool="set_responsible_party")] if party else []))
    findings, errors = cs.findings()
    notes = [n for n in [_ifc_crs_note(model)] if n]
    _ifc_header(model, opts.get("file_name") or out_file, new=True, author=opts.get("author"), organization=opts.get("organization"))
    os.makedirs(os.path.dirname(out_file) or ".", exist_ok=True)
    model.write(out_file)
    return json.dumps({"schema": model.schema_identifier if hasattr(model, "schema_identifier") else schema, "entities": len(list(model)),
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
    if text("building_long_name"):
        building.LongName = text("building_long_name")
    if text("building_id"):
        pset = ifcopenshell.api.pset.add_pset(model, product=building, name="Pset_BuildingCommon")
        ifcopenshell.api.pset.edit_pset(model, pset=pset, properties={"BuildingID": text("building_id"), "IsPermanentID": True})


def _ifc_crs_note(model):
    """The report's note when a model with a site or a building has no coordinate reference system (bSI rule GRF003, industry
    practice); None when it has one, and in IFC2X3, which has none to give."""
    if model.schema == "IFC2X3" or model.by_type("IfcCoordinateReferenceSystem"):
        return None
    if not (model.by_type("IfcSite") or model.by_type("IfcBuilding")):
        return None
    return ("GRF003: the model has no coordinate reference system yet; place it with set_site and an EPSG code (for a building in "
            "Sweden SWEREF 99 with RH 2000) when its place is known")
