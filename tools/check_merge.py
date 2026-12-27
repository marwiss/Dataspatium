#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Checks a three-way merge of IFC files from outside the app and the merge program: base, ours, theirs and the result, by GlobalId.

    python tools/check_merge.py base.ifc ours.ifc theirs.ifc result.ifc [--report report.json] [--out answer.json] [--no-geometry]
    python tools/check_merge.py --alike one.ifc other.ifc [--out answer.json]    whether two files hold the same model: every object
        with a GlobalId the same but for its owner history, and the same rooms' boundaries between the same rooms and elements

Uses IfcOpenShell alone. What the result should be is worked out here: an attribute that one side changed has that side's value, what
nobody changed stands as it was, and what both changed differently is a conflict. Sets (the parts of a relation, properties) are held
together part by part. report.json is the merge program's report; with it every conflict must have been reported and nothing else.
Ends with 1 when something is wrong.
"""
import argparse
import collections
import functools
import hashlib
import json
import re
import sys

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.ifcopenshell_wrapper as W
import ifcopenshell.util.shape
import ifcopenshell.validate

GONE = ("gone",)
LINE = re.compile(r"#(\d+)\s*=\s*((?:[^;']|'(?:[^']|'')*')*);", re.S)
#: The parts of a set that are known by their name, otherwise by all they hold.
NAMED = ("IfcProperty", "IfcPhysicalQuantity", "IfcShapeModel", "IfcMaterialProperties")
#: Worked out again from other things by the programs: a conflict in them is real in the file but no choice of a person.
DERIVED = ("IfcRelSpaceBoundary", "IfcElementQuantity")


@functools.lru_cache(None)
def sets_of(schema, cls):
    out = []
    for a in W.schema_by_name(schema).declaration_by_name(cls).as_entity().all_attributes():
        t = a.type_of_attribute()
        g = t.as_aggregation_type() if hasattr(t, "as_aggregation_type") else None
        out.append((a.name(), bool(g) and g.type_of_aggregation_string() == "set"))
    return out


class Model:
    """A file as trees: one per GlobalId, with all that has no id of its own inside it."""

    def __init__(self, file):
        self.file = str(file)
        self.text = open(file, "rb").read().decode("utf-8", "replace")
        self.m = ifcopenshell.open(str(file))
        self.schema = self.m.schema_identifier
        self.memo = {}
        self.guid = collections.defaultdict(list)
        for e in self.m.by_type("IfcRoot"):
            self.guid[e.GlobalId].append(e)
        self.lines = {}
        self.double_lines = []
        for k, v in LINE.findall(self.text):
            if int(k) in self.lines:
                self.double_lines.append(int(k))
            self.lines[int(k)] = re.sub(r"\s+", "", v) if "'" not in v else v.strip()

    def value(self, v, set=False):
        if isinstance(v, ifcopenshell.entity_instance):
            if not v.id():
                return ("typed", v.is_a(), self.value(v[0]))
            if v.is_a("IfcRoot"):
                return ("ref", v.GlobalId)
            return self.tree(v)
        if isinstance(v, (tuple, list)):
            parts = tuple(self.value(x) for x in v)
            return ("set", tuple(sorted(parts, key=digest))) if set else ("list", parts)
        return ("v", repr(v))

    def tree(self, e):
        if e.id() not in self.memo:
            name = sets_of(self.schema, e.is_a())
            self.memo[e.id()] = ("e", e.is_a(), tuple((n, self.value(e[i], s)) for i, (n, s) in enumerate(name)))
        return self.memo[e.id()]

    def root(self, g):
        return self.tree(self.guid[g][0]) if g in self.guid else GONE

    @functools.cached_property
    def loose(self):
        """What has no GlobalId and is not reached from anything that has: colours, layers, the map conversion ..."""
        reached = set()
        queue = list(self.m.by_type("IfcRoot"))
        while queue:
            e = queue.pop()
            if e.id() in reached:
                continue
            reached.add(e.id())
            queue += [x for x in self.m.traverse(e, max_levels=1) if x.id() and x.id() not in reached]
        rest = [e for e in self.m if e.id() not in reached]
        held = {x.id() for e in rest for x in self.m.traverse(e, max_levels=1)[1:] if x.id()}
        out = collections.Counter()
        self.loose_names = {}
        for e in rest:
            if e.id() not in held:
                h = digest(self.tree(e))
                out[h] += 1
                self.loose_names[h] = f"#{e.id()} {e.is_a()}"
        return out


SUMS = {}


def digest(t):
    k = id(t)
    hit = SUMS.get(k)
    if hit and hit[0] is t:
        return hit[1]
    d = hashlib.sha1()

    def feed(x):
        if isinstance(x, tuple) and x and x[0] in ("e", "set", "list", "typed"):
            d.update((x[0] + "(").encode())
            for y in x[1:]:
                if isinstance(y, tuple):
                    for z in y:
                        d.update(digest(z).encode() if isinstance(z, tuple) and z and z[0] != z else repr(z).encode())
                        d.update(b",")
                else:
                    d.update(repr(y).encode())
            d.update(b")")
        else:
            d.update(repr(x).encode())

    feed(t)
    SUMS[k] = (t, d.hexdigest())
    return SUMS[k][1]


def same(a, b):
    return a is b or digest(a) == digest(b)


def key_of(t):
    if t[0] == "ref":
        return t
    if t[0] == "e":
        values = dict(t[2])
        for n in ("Name", "RepresentationIdentifier"):
            if n in values and values[n] != ("v", "None"):
                return ("name", t[1], n, values[n], values.get("ContextOfItems") and digest(values["ContextOfItems"]))
    return ("whole", digest(t))


def joined(b, o, t, path):
    """What one place of the file should hold: a value, or ('conflict', path, base, ours, theirs)."""
    if same(o, t):
        return o
    if same(o, b):
        return t
    if same(t, b):
        return o
    if GONE not in (b, o, t):
        if b[0] == o[0] == t[0] == "e" and b[1] == o[1] == t[1]:
            return ("e", b[1], tuple((n, joined(x, y, z, path + (n,))) for (n, x), (_, y), (_, z) in zip(b[2], o[2], t[2])))
        if b[0] == o[0] == t[0] == "set":
            sides = [collections.OrderedDict() for _ in range(3)]
            for s, v in zip(sides, (b, o, t)):
                for d in v[1]:
                    k = key_of(d)
                    while k in s:
                        k = (k, "again")
                    s[k] = d
            every = dict.fromkeys(k for s in sides for k in s)
            parts = [joined(*(s.get(k, GONE) for s in sides), path + (str(k[3][1]) if k[0] == "name" else "del",)) for k in every]
            return ("set", tuple(sorted((d for d in parts if d != GONE), key=digest)))
        if b[0] == o[0] == t[0] == "list" and len(b[1]) == len(o[1]) == len(t[1]):
            return ("list", tuple(joined(x, y, z, path + (str(i),)) for i, (x, y, z) in enumerate(zip(b[1], o[1], t[1]))))
    return ("conflict", path, b, o, t)


def brief(t):
    if t == GONE:
        return "gone"
    if t[0] in ("v", "ref"):
        return str(t[1])[:80]
    if t[0] == "typed":
        return f"{t[1]}({brief(t[2])})"
    if t[0] == "conflict":
        return "conflict"
    if t[0] == "e":
        return t[1] + "(" + ", ".join(brief(v) for _, v in t[2][:3])[:60] + ")"
    return f"{len(t[1])} parts"


def differences(wanted, got, path=()):
    """Where the result is another than it should be; the conflicts apart."""
    if wanted[0] == "conflict":
        yield ("conflict", wanted[1], wanted, got)
        return
    if wanted[0] == "set" and got[0] == "set":
        have = collections.defaultdict(list)
        for d in got[1]:
            have[key_of(d)].append(d)
        for d in wanted[1]:
            if d[0] == "conflict":
                k = next((key_of(x) for x in d[2:] if x != GONE), None)
                hit = have[k].pop(0) if have.get(k) else GONE
                yield ("conflict", d[1], d, hit)
                continue
            k = key_of(d) if not has_conflict(d) else next((q for q, v in have.items() if v and q[0] == "name" and d[0] == "e" and q[1] == d[1] and q[3] == dict(d[2]).get("Name", dict(d[2]).get("RepresentationIdentifier"))), None)
            if have.get(k):
                yield from differences(d, have[k].pop(0), path + ((str(k[3][1]) if k[0] == "name" else "del"),))
            else:
                yield ("missing", path, d, GONE)
        for k, rest in have.items():
            for d in rest:
                yield ("too much", path, GONE, d)
        return
    if not has_conflict(wanted) and same(wanted, got):
        return
    if wanted[0] == got[0] == "e" and wanted[1] == got[1]:
        for (n, x), (_, y) in zip(wanted[2], got[2]):
            yield from differences(x, y, path + (n,))
        return
    if wanted[0] == got[0] == "list" and len(wanted[1]) == len(got[1]):
        for i, (x, y) in enumerate(zip(wanted[1], got[1])):
            yield from differences(x, y, path + (str(i),))
        return
    yield ("wrong value", path, wanted, got)


HELD = {}


def has_conflict(t):
    if t[0] == "conflict":
        return True
    if t[0] not in ("e", "set", "list"):
        return False
    k = id(t)
    if k not in HELD or HELD[k][0] is not t:
        parts = (v for _, v in t[2]) if t[0] == "e" else t[1]
        HELD[k] = (t, any(has_conflict(x) for x in parts))
    return HELD[k][1]


def refs(t):
    if t[0] == "ref":
        yield t[1]
    elif t[0] == "e":
        for _, v in t[2]:
            yield from refs(v)
    elif t[0] in ("set", "list"):
        for v in t[1]:
            yield from refs(v)


def owners(model, sid):
    """The things with a GlobalId that a line of the file belongs to."""
    try:
        start = model.m.by_id(sid)
    except RuntimeError:
        return set()
    queue, seen, out = [start], set(), set()
    while queue:
        e = queue.pop()
        if e.id() in seen:
            continue
        seen.add(e.id())
        if e.is_a("IfcRoot"):
            out.add(e.GlobalId)
        else:
            queue += list(model.m.get_inverse(e))
    return out


def named(model, g):
    """The name of what a person sees: the element itself, or what a relation or a property set belongs to."""
    if g not in model.guid:
        return g
    e = model.guid[g][0]
    out = []
    for x in [e] if not e.is_a("IfcPropertySetDefinition") and not e.is_a("IfcRelationship") else ([y for r in model.m.get_inverse(e) if r.is_a("IfcRelDefinesByProperties") for y in r.RelatedObjects] if e.is_a("IfcPropertySetDefinition") else [y for y in model.m.traverse(e, max_levels=1)[1:] if y.is_a("IfcObjectDefinition")]):
        out.append(getattr(x, "LongName", None) or getattr(x, "Name", None) or x.is_a())
    return f"{e.is_a()}: " + ", ".join(sorted(set(map(str, out)))[:6])


def whole(mod):
    """What should hold in every file by itself; tried on all four, so that only new faults count."""
    m, out = mod.m, set()
    for g, l in mod.guid.items():
        if len(l) > 1:
            out.add(("a GlobalId twice", g))
    for i in mod.double_lines:
        out.add(("a line number twice", str(i)))
    there = set(mod.lines)
    for i, r in mod.lines.items():
        for x in re.findall(r"#(\d+)", re.sub(r"'(?:[^']|'')*'", "", r)):
            if int(x) not in there:
                out.add(("points at what is not there", f"#{i} -> #{x}"))
    for r in m.by_type("IfcRelationship"):
        for (n, _), v in zip(sets_of(mod.schema, r.is_a()), r):
            if n.startswith(("Related", "Relating")) and (v is None or v == ()) and not (r.is_a("IfcRelSpaceBoundary") or r.is_a("IfcRelSequence")) and n not in ("RelatedObjectsType", "RelatingPriorities", "RelatedPriorities", "RelatingConnectionType", "RelatedConnectionType"):
                out.add(("a relation without a party", f"{r.GlobalId} {r.is_a()} {n}"))
    count = lambda name, x: len([r for r in getattr(x, name, None) or ()])
    for e in m.by_type("IfcElement"):
        homes = count("ContainedInStructure", e) + count("Decomposes", e) + count("Nests", e) + count("VoidsElements", e)
        if homes != 1:
            out.add(("not in exactly one place", f"{e.GlobalId} {e.is_a()} {homes}"))
        if e.is_a("IfcOpeningElement") and count("VoidsElements", e) != 1:
            out.add(("an opening without a wall", e.GlobalId))
        if count("FillsVoids", e) > 1:
            out.add(("fills several openings", e.GlobalId))
        if not e.ObjectPlacement:
            out.add(("an element without a placement", e.GlobalId))
    for e in m.by_type("IfcObject"):
        if count("IsTypedBy", e) > 1:
            out.add(("several types", e.GlobalId))
        if len([r for r in getattr(e, "HasAssociations", ()) if r.is_a("IfcRelAssociatesMaterial")]) > 1:
            out.add(("several materials", e.GlobalId))
        name = collections.Counter(r.RelatingPropertyDefinition.Name for r in getattr(e, "IsDefinedBy", ()) if r.is_a("IfcRelDefinesByProperties") and hasattr(r.RelatingPropertyDefinition, "Name"))
        for n, k in name.items():
            if k > 1:
                out.add(("the same property set twice", f"{e.GlobalId} {n}"))
    for p in m.by_type("IfcPropertySet"):
        for n, k in collections.Counter(x.Name for x in p.HasProperties).items():
            if k > 1:
                out.add(("the same property twice", f"{p.GlobalId} {n}"))
        if not m.get_inverse(p):
            out.add(("a property set without an owner", p.GlobalId))
    for p in m.by_type("IfcPort"):
        if count("Nests", p) != 1:
            out.add(("a port without an element", p.GlobalId))
        if count("ConnectedTo", p) + count("ConnectedFrom", p) > 1:
            out.add(("a port connected several times", p.GlobalId))
    for e in m:
        if not e.is_a("IfcRoot") and e.is_a() in ("IfcLocalPlacement", "IfcProductDefinitionShape", "IfcShapeRepresentation", "IfcPropertySingleValue", "IfcQuantityLength", "IfcQuantityArea", "IfcQuantityVolume", "IfcMaterialLayerSetUsage", "IfcMaterial") and not m.get_inverse(e):
            out.add(("used by nothing", f"{e.is_a()} {digest(mod.tree(e))[:12]}"))
    return out


def schema_faults(mod):
    log = ifcopenshell.validate.json_logger()
    ifcopenshell.validate.validate(mod.m, log, express_rules=True)
    out = collections.Counter()
    for s in log.statements:
        x = s.get("instance")
        try:
            name = getattr(x, "GlobalId", None) or (x.is_a() if x else "")
        except RuntimeError:
            name = ""
        out[(str(s.get("attribute") or ""), str(name), re.sub(r"0x[0-9a-fA-F]+", "0x", re.sub(r"#\d+", "#", str(s.get("message"))))[:160])] += 1
    return out


def measures(mod):
    out = {}
    s = ifcopenshell.geom.settings()
    s.set("use-world-coords", True)
    it = ifcopenshell.geom.iterator(s, mod.m, 1, include=[e for e in mod.m.by_type("IfcProduct") if e.is_a("IfcElement") or e.is_a("IfcSpace")])
    if it.initialize():
        while True:
            f = it.get()
            v = f.geometry.verts
            if v:
                axes = [v[i::3] for i in range(3)]
                out[f.guid] = [round(ifcopenshell.util.shape.get_volume(f.geometry), 5)] + [round(min(a), 4) for a in axes] + [round(max(a), 4) for a in axes]
            if not it.next():
                break
    return out


def check(base, ours, theirs, result, report=None, geometry=True):
    B, O, T, R = (x if isinstance(x, Model) else Model(x) for x in (base, ours, theirs, result))
    faults, conflicts = [], []
    add = lambda kind, where, **more: faults.append({"kind": kind, "where": where, **more})
    every = dict.fromkeys([*B.guid, *O.guid, *T.guid, *R.guid])
    count = collections.Counter()
    wanted_there = set()
    for g in every:
        b, o, t, r = (x.root(g) for x in (B, O, T, R))
        # The owner history is tried apart: any side's will do.
        owner = [dict(x[2]).get("OwnerHistory") if x != GONE else None for x in (b, o, t, r)]
        b, o, t, r = ((x if x == GONE else (x[0], x[1], tuple(p for p in x[2] if p[0] != "OwnerHistory"))) for x in (b, o, t, r))
        if r != GONE and owner[3] is not None and not any(a is not None and same(a, owner[3]) for a in owner[:3]):
            add("an owner history of no side", g, name=named(R, g))
        wanted = joined(b, o, t, ())
        if wanted != GONE:
            wanted_there.add(g)
        kind = "untouched" if same(b, o) and same(b, t) else "added" if b == GONE else "deleted" if GONE in (o, t) else "changed"
        count[kind] += 1
        named_in = next(x for x in (R, O, T, B) if g in x.guid)
        for typed, path, f, got in differences(wanted, r):
            if typed == "conflict":
                _, _, kb, queue, kt = f
                conflicts.append({"guid": g, "cls": named_in.guid[g][0].is_a(), "name": named(named_in, g), "path": "/".join(path), "base": brief(kb), "ours": brief(queue), "theirs": brief(kt), "result": brief(got),
                                "chosen": "base" if same(got, kb) else "ours" if same(got, queue) else "theirs" if same(got, kt) else "other", "derived": named_in.guid[g][0].is_a().startswith(DERIVED)})
            else:
                add({"missing": "missing in the result", "too much": "there without a reason", "wrong value": "wrong value"}[typed], g, name=named(named_in, g), path="/".join(path), wanted=brief(f), got=brief(got), change=kind)
    # One side deletes what the other points at: neither changed the same line, but it does not go together.
    for g in wanted_there:
        for x in set(refs(joined(*(m.root(g) for m in (B, O, T)), ()))) - wanted_there:
            if x in every:
                conflicts.append({"guid": g, "cls": "", "name": named(O if g in O.guid else T, g), "path": "points at what is deleted", "base": "", "ours": "", "theirs": x, "result": "", "chosen": "", "derived": (O if g in O.guid else T).guid[g][0].is_a().startswith(DERIVED)})
    for h, n in R.loose.items():
        v = max(0, max(B.loose[h], O.loose[h], T.loose[h]))
        if n > v:
            add("a loose line that no side has", R.loose_names[h])
    for h in set(O.loose) | set(T.loose):
        should = O.loose[h] + T.loose[h] - B.loose[h]
        if should > 0 and not R.loose[h]:
            add("a loose line that went away", (O if O.loose[h] else T).loose_names[h])
    for i, line in B.lines.items():
        if O.lines.get(i) == line == T.lines.get(i) and R.lines.get(i) != line:
            add("an untouched line changed", f"#{i}", wanted=line[:120], got=str(R.lines.get(i))[:120])
    new = whole(R) - whole(B) - whole(O) - whole(T)
    for kind, where in sorted(new):
        add(kind, where)
    sf = [schema_faults(x) for x in (B, O, T, R)]
    for k, n in sf[3].items():
        if n > max(x[k] for x in sf[:3]):
            add("a new schema or EXPRESS fault", k[1], text=k[2])
    if geometry:
        mb, mo, mt, mr = (measures(x) for x in (B, O, T, R))
        conflicting = {k["guid"] for k in conflicts}
        for g in set(mr) | set(mb) | set(mo) | set(mt):
            b, o, t, r = (x.get(g) for x in (mb, mo, mt, mr))
            near = lambda x, y: x is y or (x and y and all(abs(p - q) < 2e-3 for p, q in zip(x, y)))
            if g not in wanted_there or g in conflicting:
                continue
            should = o if near(b, t) else t if near(b, o) else o if near(o, t) else None
            if should is None and b and o and t and r:
                v = o[0] + t[0] - b[0]
                if abs(r[0] - v) > max(5e-3, abs(v) * 5e-3):
                    add("the volume does not follow both changes", g, name=named(R, g), wanted=v, got=r[0])
            elif should and not near(should, r):
                add("wrong shape or place", g, name=named(R, g), wanted=should, got=r)
    for f in faults:  # the elements a set of quantities belongs to, which may have been measured anew
        for e in R.guid.get(f["where"], [])[:1]:
            if e.is_a("IfcElementQuantity"):
                f["of"] = sorted(y.GlobalId for r in R.m.get_inverse(e) if r.is_a("IfcRelDefinesByProperties") for y in r.RelatedObjects)
    answer = {"count": dict(count), "faults": faults, "conflicts": conflicts}
    if report is not None:
        reported, groups = [], []
        for k in report.get("conflicts", []):
            own = owners(B, k["id"]) or owners(T, k["id"]) or owners(O, k["id"]) if k.get("id") else set()
            groups.append(own)
            reported.append({"guid": sorted(own), "kind": k.get("kind"), "entity": k.get("entity"), "attribut": k.get("attributeName")})
        mine = {k["guid"] for k in conflicts}
        answer["reported"] = len(reported)
        without = [a for a in reported if not mine & set(a["guid"])]
        # Coarse: both sides changed the same attribute of the same thing, but in parts of the value that could have been joined.
        both = {}
        for g in {x for a in without for x in a["guid"]}:
            three = [m.root(g) for m in (B, O, T)]
            both[g] = GONE not in three and any(not same(x, y) and not same(x, z) for (n, x), (_, y), (_, z) in zip(*(t[2] for t in three)) if n != "OwnerHistory")
        answer["coarse"] = [a for a in without if any(both[g] for g in a["guid"])]
        answer["no_reason"] = [a for a in without if not any(both[g] for g in a["guid"])]
        coarse = {g for a in answer["coarse"] for g in a["guid"]}
        answer["follows"] = [f for f in faults if f["where"] in coarse]
        answer["faults"] = [f for f in faults if f["where"] not in coarse]
        answer["silent"] = [k for k in conflicts if not any(k["guid"] in a for a in groups)]
        answer["real"] = sorted({k["name"] for k in conflicts if not k["derived"]})
        answer["derived_names"] = sorted({k["name"] for k in conflicts if k["derived"]})
    return answer


def contents(path):
    """A file's objects by GlobalId without their owner history, and its rooms' boundaries, which are worked out anew with new GlobalIds, by the room and what bounds it."""
    m, bounds, things = Model(path), collections.Counter(), {}
    for g, l in m.guid.items():
        if l[0].is_a("IfcRelSpaceBoundary"):
            bounds[(getattr(l[0].RelatingSpace, "GlobalId", ""), getattr(l[0].RelatedBuildingElement, "GlobalId", ""))] += 1
        else:
            t = m.root(g)
            things[g] = (t[0], t[1], tuple(x for x in t[2] if x[0] != "OwnerHistory"))
    return m, things, bounds


def alike(one, other):
    (a, x, p), (b, y, q) = contents(one), contents(other)
    out = [{"kind": "in one alone", "name": named(a if g in x else b, g), "where": g} for g in sorted(set(x) ^ set(y))]
    out += [{"kind": "not the same", "name": named(b, g), "where": g, "parts": ["/".join(d[1]) for d in differences(x[g], y[g])][:5]} for g in sorted(set(x) & set(y)) if not same(x[g], y[g])]
    return out + [{"kind": "a room's boundaries", "where": " - ".join(k), "counts": [p[k], q[k]]} for k in sorted(set(p) | set(q)) if p[k] != q[k]], len(x), sum(p.values())


def main():
    p = argparse.ArgumentParser()
    if "--alike" in sys.argv:
        p.add_argument("--alike", nargs=2)
        p.add_argument("--out")
        a = p.parse_args()
        found, things, bounds = alike(*a.alike)
        if a.out:
            json.dump({"differences": found, "objects": things, "boundaries": bounds}, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        print("objects", things, "| boundaries", bounds, "| differences", len(found), *(json.dumps(f, ensure_ascii=False)[:300] for f in found[:20]), sep="\n  ")
        return 1 if found else 0
    for x in ("base", "ours", "theirs", "result"):
        p.add_argument(x)
    p.add_argument("--report")
    p.add_argument("--out")
    p.add_argument("--no-geometry", action="store_true")
    a = p.parse_args()
    answer = check(a.base, a.ours, a.theirs, a.result, json.load(open(a.report, encoding="utf-8")) if a.report else None, not a.no_geometry)
    if a.out:
        json.dump(answer, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("counts", answer["count"], "| faults", len(answer["faults"]), "| conflicts", len(answer["conflicts"]), "| settled in silence", len(answer.get("silent", [])), "| coarse", len(answer.get("coarse", [])), "| reported without a reason", len(answer.get("no_reason", [])))
    for f in answer["faults"][:25]:
        print("  FAULT", json.dumps(f, ensure_ascii=False)[:400])
    for k in answer["conflicts"][:25]:
        print("  conflict", k["name"], k["path"], "|", k["base"], "|", k["ours"], "|", k["theirs"], "->", k["chosen"], "(derived)" if k["derived"] else "")
    for k in answer.get("silent", [])[:15]:
        print("  SILENT", k["name"], k["path"], k["chosen"])
    for k in answer.get("no_reason", [])[:15]:
        print("  NO REASON", json.dumps(k, ensure_ascii=False)[:300])
    return 1 if answer["faults"] or answer.get("coarse") or answer.get("silent") or answer.get("no_reason") else 0


if __name__ == "__main__":
    sys.exit(main())
