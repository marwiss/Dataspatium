// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Python of the sweep over IfcOpenShell's property and quantity set templates (tests/template-sweep.test.js, P-57), through the
 * app's own functions of python/dataspatium.py: `LISTED` makes a model of the schema with one object, material or profile per class
 * a template applies to and lists the templates with their properties as Ändra offers them, `WRITTEN` applies the steps the app's
 * write tools made in one change set and reads every value back as Ändra reads it. The values are added, changed to others, and
 * taken off again, all but one a set by name and then the set (P-52).
 */
(function () {
  'use strict';
  globalThis.Dataspatium.define('tests/fixtures/template-sweep', [], () => {
    /** Writes {templates, unknown, references} as JSON to `out`; `schema` and `out` are set before it. */
    const LISTED = String.raw`
import json, ifcopenshell, ifcopenshell.guid, ifcopenshell.util.pset
import dataspatium as d
model = ifcopenshell.file(schema_version=(4, 3, 2, 0)) if schema == "IFC4X3_ADD2" else ifcopenshell.file(schema=schema)
declared = ifcopenshell.schema_by_name(schema)
owner = None
if schema == "IFC2X3":  # every IfcRoot has an owner history there; a made-up one
    org = model.create_entity("IfcOrganization", Name="Example")
    owner = model.create_entity("IfcOwnerHistory",
        OwningUser=model.create_entity("IfcPersonAndOrganization", ThePerson=model.create_entity("IfcPerson", FamilyName="Example"), TheOrganization=org),
        OwningApplication=model.create_entity("IfcApplication", ApplicationDeveloper=org, Version="1", ApplicationFullName="Sweep", ApplicationIdentifier="sweep"),
        ChangeAction="ADDED", CreationDate=0)

def concrete(name):
    """The class, or its first concrete subclass by name; None when the schema lacks it."""
    try:
        c = declared.declaration_by_name(name)
    except Exception:
        return None
    if not c.is_abstract():
        return c.name()
    return next((x for x in (concrete(s.name()) for s in sorted(c.subtypes(), key=lambda s: s.name())) if x), None)

def rooted(cls):
    x = model.create_entity(cls, GlobalId=ifcopenshell.guid.new())
    if owner is not None:
        x.OwnerHistory = owner
    return x

project = rooted("IfcProject")
project.Name = "Sweep"
project.UnitsInContext = model.create_entity("IfcUnitAssignment", [model.create_entity("IfcSIUnit", UnitType=u, Name=n) for u, n in (("LENGTHUNIT", "METRE"), ("AREAUNIT", "SQUARE_METRE"), ("VOLUMEUNIT", "CUBIC_METRE"), ("PLANEANGLEUNIT", "RADIAN"))])
material = model.create_entity("IfcMaterial", Name="Sweep")
made = {}

def target(cls):
    """(field of set_properties, id) of the object, material or profile of a class, made once."""
    c = declared.declaration_by_name(cls)
    if cls == "IfcMaterial" or (schema != "IFC2X3" and c._is("IfcMaterialDefinition")):
        return "materials", material.id()
    if c._is("IfcProfileDef"):
        if cls not in made:
            made[cls] = model.create_entity(cls, ProfileType="AREA", ProfileName="Sweep " + cls)
        return "profiles", made[cls].id()
    if cls not in made:
        made[cls] = project if cls == "IfcProject" else rooted(cls)
    return "ids", made[cls].id()

REFERRED = {"IfcExternalReference": "IfcLibraryReference", "IfcTimeSeries": "IfcIrregularTimeSeries", "IfcAppliedValue": "IfcCostValue"}
listed, unknown, wanted, offered = [], [], set(), {}
library = sorted((t for f in ifcopenshell.util.pset.get_template(schema).templates for t in f.by_type("IfcPropertySetTemplate") if t.Name), key=lambda t: str(t.Name))
for t in library:
    classes = [c for c in (concrete("IfcMaterial" if c == "IfcMaterialDefinition" else c) for c in d._CoreChangeSet.template_classes(t)) if c]
    if not classes:
        unknown.append(str(t.Name))
        continue
    qto = d._ifc_template_is_qto(t)
    props = d._ifc_template_properties(t, model)
    every = [str(p.Name) for p in t.HasPropertyTemplates or () if p.Name]
    field, at = target(classes[0])
    for p in [q for x in props for q in [x] + list(x.get("properties") or ())]:
        if p["kind"] == "reference" and p["measure"] not in ("IfcMaterial", "IfcMaterialDefinition"):
            wanted.add(p["measure"])
    pre = next((x.split("/")[1].strip() for x in str(t.ApplicableEntity or "").split(",") if x.strip().startswith(d._CoreChangeSet.template_classes(t)[0] + "/")), "")
    key = (classes[0], pre, qto)
    if key not in offered:
        offered[key] = set()
        for on_type in (False, True):
            offered[key] |= {x["name"] for x in d._ifc_templates(schema, classes[0], pre, qto=qto, is_type=on_type, model=model)}
    listed.append({"name": str(t.Name), "qto": qto, "field": field, "id": at, "ifc_class": classes[0], "properties": props,
                   "left_out": [n for n in every if n not in {p["name"] for p in props}], "offered": str(t.Name) in offered[key]})
for cls in sorted(wanted):
    c = concrete(REFERRED.get(cls, cls))
    if c and not model.by_type(cls):
        model.create_entity(c)
references = d._ifc_reference_targets(model, listed)[0]
with open(out, "w", encoding="utf-8") as f:
    json.dump({"templates": listed, "unknown": unknown, "references": references}, f)
`;
    /** Writes {refused: [[index, words]], sets: {"id|0 or 1 for quantities": {set: {property: value}}}, seconds} to `out`; `steps` is set before it, `model` by LISTED. */
    const WRITTEN = String.raw`
import json, time
import dataspatium as d
from ifc_model_ops import read_properties
t0 = time.perf_counter()
cs = d._ChangeSet(model)
refused = []
for i, step in enumerate(steps):
    try:
        cs.apply([step])
    except d.ModelOpsError as exc:
        refused.append([i, str(exc)[:300]])
sets = {}
for step in steps:
    at = next(step[k][0] for k in ("ids", "materials", "profiles") if step.get(k))
    x = model.by_id(at) if isinstance(at, int) else model.by_guid(at)
    for qto in (False, True):
        key = "%d|%d" % (x.id(), qto)
        if key not in sets:
            sets[key] = read_properties(model, x, quantities=True) if qto and step.get("ids") else {} if qto else read_properties(model, x)
with open(out, "w", encoding="utf-8") as f:
    json.dump({"refused": refused, "sets": sets, "seconds": round(time.perf_counter() - t0, 1)}, f)
`;
    const LATER = { IfcDate: '2027-01-31', IfcDateTime: '2027-01-31T08:30:00', IfcTime: '08:30:00', IfcDuration: 'P2Y', IfcURIReference: 'https://example.org/b' };
    const TEXTS = { IfcDate: '2026-12-23', IfcDateTime: '2026-12-23T10:00:00', IfcTime: '10:00:00', IfcDuration: 'P1D', IfcURIReference: 'https://example.org/a' };
    /** A valid value of a measure as a person types it, the first or the second. */
    const single = (kind, measure, second = false) => (kind === 'boolean' ? String(!second) : kind === 'number' ? (/Count|Integer/.test(measure) || measure === 'Q_COUNT' ? (second ? '3' : '2') : second ? '0,75' : '0,5') : kind === 'any' ? (second ? '4' : '3') : ((second ? LATER : TEXTS)[measure] || (second ? 'A1 b' : 'A1')));
    /** The value of a property's fields, by its kind, or another one. @param {any} p @param {Record<string, any[]>} references @param {boolean} [other] */
    function typed(p, references, other = false) {
      const both = other ? [true] : [false, true];
      if (p.kind === 'enum') return p.values[other ? p.values.length - 1 : 0];
      if (p.kind === 'complex') return Object.fromEntries(p.properties.map((q) => [q.name, typed(q, references, other)]));
      if (p.kind === 'bounded') return { lower: other ? '' : single(p.item, p.measure), upper: single(p.item, p.measure, true), set_point: '' };
      if (p.kind === 'pair') return other ? '1; -0,25' : '0,5; 2';
      if (p.kind === 'list') return both.map((x) => single(p.item, p.measure, x)).join('; ');
      if (p.kind === 'table') return { defining: both.map((x) => single(p.item, p.measure, x)).join('; '), defined: both.map((x) => single(p.item2, p.measure2, x)).join('; ') };
      if (p.kind === 'reference') return /^IfcMaterial(Definition)?$/.test(p.measure) ? 'Sweep' : String(((references[p.measure] || [])[0] || {}).id || '');
      return single(p.kind, p.measure, other);
    }
    /** The steps of the templates as Ändra and the write tools make them. @param {any} listed @param {any} edit @param {any} tools @param {boolean} [other] with other values, to change them */
    function made(listed, edit, tools, other = false) {
      const wrong = []; const asked = []; const steps = [];
      for (const x of listed.templates) {
        const properties = [];
        for (const p of x.properties) {
          const got = edit.valueOf(p, typed(p, listed.references, other), p.name);
          if (got.error) wrong.push(`${x.name}.${p.name}: ${got.error}`); else properties.push({ name: p.name, value: got.value, p });
        }
        if (!properties.length) continue;
        const cs = tools.create();
        const res = tools.call(cs, 'set_properties', { [x.field]: [x.id], pset: x.name, properties: properties.map(({ name, value }) => ({ name, value })) });
        if (!res || res.error || cs.ops.length !== 1) { wrong.push(`${x.name}: ${(res && res.error) || 'no step'}`); continue; }
        steps.push(...tools.toWheel(cs)); asked.push({ x, properties });
      }
      return { wrong, asked, steps };
    }
    /**
     * The steps that take the sets of `asked` off again, as Ändra's Ta bort makes them: each property by its name but the last, or the whole set.
     * @param {any[]} asked @param {any} tools @param {boolean} whole @returns {{wrong: string[], steps: any[]}}
     */
    function removed(asked, tools, whole) {
      const wrong = []; const steps = [];
      for (const { x, properties } of asked) {
        const names = properties.slice(0, -1).map((p) => p.name);
        if (!whole && !names.length) continue;
        const cs = tools.create();
        const res = tools.call(cs, whole ? 'remove_psets' : 'remove_properties', Object.assign({ [x.field]: [x.id], confirm: true }, whole ? { psets: [x.name] } : { pset: x.name, properties: names }));
        if (!res || res.error || cs.ops.length !== 1) wrong.push(`${x.name}: ${(res && res.error) || 'no step'}`); else steps.push(...tools.toWheel(cs));
      }
      return { wrong, steps };
    }
    /** What is left otherwise than it should be: the last property of each set alone, or nothing of it; a roof's IsExternal the core writes itself. @param {any[]} asked @param {any} written @param {boolean} whole */
    function leftovers(asked, written, whole) {
      const out = written.refused.map(([i, words]) => `step ${i}: ${words}`);
      for (const { x, properties } of asked) {
        if (!whole && properties.length < 2) continue;
        const names = Object.keys((written.sets[`${x.id}|${x.qto ? 1 : 0}`] || {})[x.name] || {}).filter((n) => n !== 'id' && !(x.name === 'Pset_RoofCommon' && n === 'IsExternal'));
        const want = whole ? [] : [properties[properties.length - 1].name];
        if (JSON.stringify(names) !== JSON.stringify(want)) out.push(`${x.name}: left ${names.join(', ')}`);
      }
      return out;
    }
    /** What came back otherwise than it was typed, through the same fields. @param {any[]} asked @param {any} written @param {any} edit */
    function differences(asked, written, edit) {
      const out = written.refused.map(([i, words]) => `${asked[i].x.name}: ${words}`);
      for (const { x, properties } of asked) {
        const set = (written.sets[`${x.id}|${x.qto ? 1 : 0}`] || {})[x.name] || {};
        for (const { name, value, p } of properties) {
          const back = set[name] === undefined ? undefined : edit.valueOf(p, edit.inputOf(p, set[name]), name).value;
          // The core finds a roof external from the topology and writes it itself.
          if (x.name === 'Pset_RoofCommon' && name === 'IsExternal') continue;
          if (JSON.stringify(back) !== JSON.stringify(value)) out.push(`${x.name}.${name}: ${JSON.stringify(value)} came back as ${JSON.stringify(set[name])}`);
        }
      }
      return out;
    }
    return { LISTED, WRITTEN, made, removed, differences, leftovers };
  });
})();
