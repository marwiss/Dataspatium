// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A trial for tests/perf-direct.js alone (P-3167), never used by the app: what the modelling core and the wheel read of the whole model at
 * every change set is read once for each open file and kept, and an approved change is done on the open model instead of reading the new file.
 * On a house of 26 MB the files and the reports are the same as without it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/fixtures/fast-core', [], () => ({ code: String.raw`
"""Prototype (P-3167): what the core reads of the whole model for each change set is read once per base and kept."""
import contextlib
SIZES = {}  # how many instances an open model has and its highest id, forgotten when it is carried on

def install_core(d, KNOWN):
    Old=d._ChangeSet
    def make(model,*a,**k): return (Fast if model.transaction is not None else Old)(model,*a,**k)
    class Fast(Old):
        def __init__(s, model, *a, **k):
            s._t = model.transaction; super().__init__(model,*a,**k)
            K=KNOWN
            if K.get('file') is not model or K.get('count')!=s._t.count:
                K.clear(); K['file']=model; K['count']=s._t.count
                K['base']={e.id():(e[0],e.is_a()) for e in model.by_type("IfcRoot")}
                g={}
                for i,(x,_) in K['base'].items(): g.setdefault(x,[]).append(i)
                K['ids']=g; K['void']=any(r.RelatingPropertyDefinition is None and r.RelatedObjects for r in model.by_type("IfcRelDefinesByProperties"))
            s._base=K['base']
        def keep_cost_shapes(s,x): return super().keep_cost_shapes(x)
        def take_void_definitions(s): return super().take_void_definitions() if KNOWN['void'] else []
        def there(s,ids):
            for i in sorted(ids):
                try: e=s.m.by_id(i)
                except Exception: continue
                if e.is_a("IfcRoot"): yield e
        def base_changes(s):
            out=[]; b=s._base
            for i in sorted(s._t.old):
                if i in b:
                    try: now=s.m.by_id(i)[0]
                    except Exception: now=None
                    if now!=b[i][0]: out.append({"id":i,"guid_was":b[i][0],"ifc_class":b[i][1],"guid":now})
            return out
        def apply(s,ops):  # the loops over every IfcRoot see only what was made
            m=s.m; whole=m.__class__; made=s._t.made; fast=s
            real=whole.by_type
            class Part(whole):
                def by_type(self,cls,include_subtypes=True):
                    if cls=="IfcRoot": return list(fast.there(made))
                    if cls=="IfcRelDefinesByTemplate" : return real(self,cls,include_subtypes)
                    return real(self,cls,include_subtypes)
            m.__class__=Part
            try: return super().apply(ops)
            finally: m.__class__=whole
        def checking(s,ids):
            if ids is None: return super().checking(ids)
            b,by=s._base,KNOWN['ids']; more=set()
            for i in ids:
                try: g=s.m.by_id(int(i)); g=g[0] if g.is_a("IfcRoot") else None
                except Exception: g=None
                if g is not None: more.update(by.get(g,()))
            m=s.m; whole=m.__class__; chosen=set()
            for i in set(map(int,ids))|more:
                try:
                    if m.by_id(i).id(): chosen.add(i)
                except Exception: pass
            class Part(whole):
                def __iter__(self): return iter([self.by_id(i) for i in sorted(chosen)])
            @contextlib.contextmanager
            def part():
                m.__class__=Part
                try: yield
                finally: m.__class__=whole
            return part()
    d._ChangeSet=make

"""Second prototype: the count, the highest id, the file's sum, the GlobalIds and the writing follow the change, not the file (native trial)."""
import collections.abc
def install(d, K):
    install_core(d, K); T=d._IfcTouched; init=T.__init__
    size=SIZES
    def init2(s, model):
        got=size.get(id(model))
        if got is None: init(s, model); size[id(model)]=(s.count, s.top); return
        s.file, s.old, s.made = model, set(), set(); s.count, s.top = got; s.was={}; s.head=[(e,tuple(e)) for e in d._ifc_header(model)]; s.whole="characters" if d._SPF_RECODED[0] else None; model.transaction=s
    T.__init__=init2
    src=__import__('inspect').getsource(T.back)
    a=src.index("            as_was = len("); b=src.index("            return None if not as_was")
    body=src[:a]+'''            as_was = not any(_ifc_has(model, i) for i in self.made if i not in self.was) and all(tuple(e) == v for e, v in self.head) and all(
                e.to_string(True) == row and self.named(e) == named for e, (_, row, named, _) in ((model.by_id(i), was) for i, was in self.was.items()))
'''+src[b:]
    ns=d.__dict__; import textwrap; exec(textwrap.dedent(body), ns, loc:={}); T.back=loc['back']
    class Over(collections.abc.Mapping):  # the file's GlobalIds with what the change moved laid over
        def __init__(s,had,more): s.h,s.m=had,more
        def __getitem__(s,g):
            n=s.h.get(g,0)+s.m.get(g,0)
            if not n and g not in s.m: raise KeyError(g)
            return n
        def __iter__(s): yield from s.h; yield from (g for g in s.m if g not in s.h)
        def __len__(s): return len(s.h)
        def get(s,g,x=None): return s.h.get(g,0)+s.m.get(g,0) or x
    def after(model,touched,facts):
        had=K.get('n')
        if had is None or K.get('nf') is not K['base']: had=K['n']={g:len(i) for g,i in K['ids'].items()}; K['nf']=K['base']
        return Over(had,touched.guids()), had
    d._ifc_guids_after=after

def keep_through(d):
    """An approval keeps the open model as a preview does."""
    old = d._ifc_changeset
    def f(a, b, c, e=None):
        x = d.json.loads(e or "{}"); x["keep"] = True
        return old(a, b, c, d.json.dumps(x))
    d._ifc_changeset = f

def carry(d, new, ops, cs, known=0):
    """The approved change done on the open base once more: it is then the approved file, open."""
    import time, json
    t = time.perf_counter(); k = d._ifc_open_kept
    m = k.get("base")
    if m is None: return json.dumps({"carried": False})
    touched = d._IfcTouched(m); d._ifc_hold_ids(m, known)
    x = d._ChangeSet(m, changeset_id=cs, history={"application": {"identifier": "Dataspatium", "name": "Dataspatium", "version": str(d._state.get("version") or "0")[:255], "developer": "Dataspatium"}}, libraries={}, written=None, defer=True)
    x.apply(json.loads(ops)); d._ifc_keep_guard(m); touched.let_go(); loose = getattr(x, "_loose", None)
    i = loose.rfind(1) if loose else -1
    while i >= 0:
        m.remove(m.by_id(i)); i = loose.rfind(1, 0, i)
    m.recalculate_id_counter(); SIZES.clear(); a = time.perf_counter() - t
    k["key"] = d._ifc_file_key(new, known); k["facts"] = {}
    return json.dumps({"carried": True, "steps": round(a, 2), "with the sum": round(time.perf_counter() - t, 2)})
` }));
})();
