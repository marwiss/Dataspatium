// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
// One run in a worker, as in the app: Python, the wheels one at a time, import, open, first change, first shape, another schema.
'use strict';
const ask = new URLSearchParams(location.search);
const tell = (o) => fetch('/event', { method: 'POST', body: JSON.stringify(o) });
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
if (ask.get('slim') === '1') {
  let make = null;
  self.Dataspatium = { define: (name, deps, factory) => { make = factory; } };
  importScripts('/wasm-locals.js');
  (0, eval)(make().source());
}
let py = null;
async function step(name, work) {
  await tell({ at: 'start', name });
  const t = performance.now();
  let said = null; let failed = null;
  try { said = await work(); } catch (err) { failed = String((err && err.message) || err).slice(-1500); }
  await tell({ at: 'end', name, ms: Math.round(performance.now() - t), wasm: py ? py._module.HEAPU8.length : 0, said: said === undefined ? null : String(said), failed });
  await rest(4000);
  await tell({ at: 'rest', name });
}
(async () => {
  const set = await (await fetch('/set.json?side=' + ask.get('side'))).json();
  importScripts('/py/pyodide.js');
  await step('python', async () => { py = await loadPyodide({ indexURL: location.origin + '/py/' }); await py.loadPackage(set.packages); for (const f of set.pure) await py.loadPackage(location.origin + '/py/' + f); });
  await step('wheels', async () => { for (const f of set.wheels) await py.loadPackage(location.origin + f, { errorCallback: (m) => { throw new Error(m); } }); });
  // The wheel of the proposal does not find its schema data in Pyodide: laid where it looks, or, to see that, left as it came.
  if (ask.get('place') === '1') py.runPython("import pathlib, shutil, sysconfig\nhome = pathlib.Path(sysconfig.get_path('purelib')) / 'ifcopenshell'\nlaid = pathlib.Path('/ifcopenshell/schemas')\nlaid.mkdir(parents=True, exist_ok=True)\nfor x in home.glob('*.json'): shutil.copy(x, laid)");
  await step('import', () => py.runPython('import ifcopenshell, ifcopenshell.geom, ifcopenshell.api.root, ifcopenshell.api.attribute\nifcopenshell.version'));
  for (const s of ['IFC4', 'IFC4X3_ADD2', 'LARGE']) py.FS.writeFile('/tmp/' + s + '.ifc', new Uint8Array(await (await fetch('/model/' + s)).arrayBuffer()));
  if (ask.get('place') === '0') { await step('as built', () => py.runPython(`
import ctypes, os
said = []
def attempt(what):
    try: said.append(what + ': ' + str(len(ifcopenshell.schema_by_name('IFC4').declarations())) + ' declarations')
    except Exception as e: said.append(what + ': ' + repr(e))
attempt('as built')
where = ifcopenshell.get_plugin_search_paths()
said.append('the wrapper has %s' % (where,))
plugin = ctypes.CDLL(os.path.join(where[0], 'ifcopenshell_parse_schema_ifc4.so'))
read = getattr(plugin, '_ZN12ifcopenshell6plugin12search_pathsEv')
read.restype = None
def listed():
    out = (ctypes.c_uint32 * 3)()
    read(out)
    return (out[1] - out[0]) // 12
said.append('the schema plugin has %d paths' % listed())
# One std::vector<std::string> of the libc++ in Pyodide (its second ABI): where the text is, how long, and the room with the highest bit set.
text = ctypes.create_string_buffer(where[0].encode())
one = (ctypes.c_uint32 * 3)(ctypes.addressof(text), len(where[0]), 0x80000000 | (len(where[0]) + 1))
start = ctypes.addressof(one)
many = (ctypes.c_uint32 * 3)(start, start + 12, start + 12)
put = getattr(plugin, '_ZN12ifcopenshell6plugin16set_search_pathsERKNSt3__26vectorINS1_12basic_stringIcNS1_11char_traitsIcEENS1_9allocatorIcEEEENS6_IS8_EEEE')
put.restype = None
put(many)
said.append('after the same path is given to the schema plugin it has %d' % listed())
attempt('then')
attempt_other = 'IFC4X3_ADD2, whose plugin was given nothing'
try: said.append(attempt_other + ': ' + str(len(ifcopenshell.schema_by_name('IFC4X3_ADD2').declarations())))
except Exception as e: said.append(attempt_other + ': ' + repr(e))
said.append('/ifcopenshell exists: %s' % os.path.exists('/ifcopenshell'))
' ;; '.join(said)`)); await tell({ at: 'done' }); return; }
  await step('open', () => py.runPython("model = ifcopenshell.open('/tmp/IFC4.ifc')\nlen(model.by_type('IfcWall'))"));
  await step('change', () => py.runPython(`
wall = model.by_type('IfcWall')[0]
ifcopenshell.api.attribute.edit_attributes(model, product=wall, attributes={'Name': 'Changed'})
new = ifcopenshell.api.root.create_entity(model, ifc_class='IfcWall', name='New')
new.GlobalId = '1hqIFTRjfV6AWq_bMtnZwI'
len(model.to_string())`));
  await step('shape', () => py.runPython(`
_s = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), wall, geometry_library='opencascade')
'%d corners, %d triangles' % (len(_s.geometry.verts) // 3, len(_s.geometry.faces) // 3)`));
  await step('other', () => py.runPython("other = ifcopenshell.open('/tmp/IFC4X3_ADD2.ifc')\nlen(other.by_type('IfcWall'))"));
  await step('large', () => py.runPython("large = ifcopenshell.open('/tmp/LARGE.ifc')\nlen(large.by_type('IfcWall'))"));
  // Not measured: that the text written and the schemas described are the same on both sides.
  await step('same', () => py.runPython(`
import hashlib
def kind(t):
    if t is None: return ''
    if t.as_named_type(): return t.as_named_type().declared_type().name()
    if t.as_aggregation_type():
        a = t.as_aggregation_type()
        return '%s[%s:%s] %s' % (a.type_of_aggregation(), a.bound1(), a.bound2(), kind(a.type_of_element()))
    if t.as_simple_type(): return str(t.as_simple_type().declared_type())
    return '?'
def described(name):
    rows = []
    for d in ifcopenshell.schema_by_name(name).declarations():
        row = [d.name()]
        e = d.as_entity()
        if e:
            row += [str(e.is_abstract()), e.supertype().name() if e.supertype() else '', [(a.name(), bool(a.optional()), kind(a.type_of_attribute())) for a in e.attributes()],
                    list(map(bool, e.derived())), [(i.name(), str(i.type_of_aggregation()), i.bound1(), i.bound2(), i.entity_reference().name(), i.attribute_reference().name()) for i in e.all_inverse_attributes()], [x.name() for x in e.subtypes()]]
        elif d.as_enumeration_type(): row += [list(d.as_enumeration_type().enumeration_items())]
        elif d.as_select_type(): row += [[x.name() for x in d.as_select_type().select_list()]]
        elif d.as_type_declaration(): row += [kind(d.as_type_declaration().declared_type())]
        rows.append(repr(row))
    return '%d %s' % (len(rows), hashlib.sha256('\\n'.join(rows).encode()).hexdigest()[:16])
' | '.join(['model ' + hashlib.sha256(model.to_string().split('DATA;', 1)[1].encode()).hexdigest()[:16]] + [n + ' ' + described(n) for n in ('IFC2X3', 'IFC4', 'IFC4X3_ADD2')])`));
  await tell({ at: 'done' });
})().catch((err) => tell({ at: 'done', failed: String((err && err.stack) || err) }));
