// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Several changes of a model in a row (P-3168), and what a new wall and a move take the time for in the core (P-3166). With
 * tests/perf.html?part=large&direct=<n>&do=row: n storeys of the block of tests/perf-work.js (10: 26 MB). On GitHub: [perf-large=direct-10+row].
 * The rows go through the panel itself (ui/bearbeta/ai-panel), with its wait, its own previews and its queue of checks; the picture is drawn here as the
 * view draws it. Nothing of the app or the core is changed: the core's methods are followed from outside, in this page's own Python alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const params = new URLSearchParams(location.search);
  const { test } = D.require('tests/harness'); const { log } = D.require('tests/perf-step');
  const SIZE = Number(params.get('direct')) || 0; const ROUNDS = 5; const SIZES = [1, 5, 10]; const APART = 300;
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const middle = (/** @type {number[]} */ a) => { const s = a.slice().sort((x, y) => x - y); const k = s.length >> 1; return s.length ? Math.round(s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2) : NaN; };

  /** Follows the core from outside. `look(true)`: every function, by cProfile, which slows it; `follow`: only the named methods, by the clock. Both tell in `take()`. */
  const PYTHON = `
import json as _pj, time as _pt
try:
    import cProfile as _pp
except ImportError:
    import profile as _pp
import pstats as _ps
_pc = _dataspatium._ChangeSet
_pr = {"own": _pc.__dict__["apply"], "told": [], "was": {}, "sums": {}, "open": {}}
def _p_look():
    def apply(self, ops):
        pr = _pp.Profile()
        try:
            return pr.runcall(_pr["own"], self, ops)
        finally:
            _pr["told"] = [{"at": "%s:%d" % (f[0].split("/")[-1], f[1]), "name": f[2], "calls": v[1], "own": round(v[2] * 1000), "all": round(v[3] * 1000)} for f, v in _ps.Stats(pr).stats.items()]
    _pc.apply = apply
def _p_follow(names):
    for name in names:
        real = getattr(_pc, name)
        _pr["was"][name] = (name in _pc.__dict__, real)
        def told(self, *a, _real=real, _name=name, **k):
            deep = _pr["open"].get(_name, 0); _pr["open"][_name] = deep + 1; t = _pt.perf_counter()
            try:
                return _real(self, *a, **k)
            finally:
                _pr["open"][_name] = deep; x = _pr["sums"].setdefault(_name, [0, 0]); x[0] += 1
                if not deep:
                    x[1] += (_pt.perf_counter() - t) * 1000
        setattr(_pc, name, told)
def _p_end():
    _pc.apply = _pr["own"]
    for name, (own, real) in _pr["was"].items():
        if own: setattr(_pc, name, real)
        else: delattr(_pc, name)
    _pr["was"].clear(); _p_take()
def _p_take():
    told, sums = _pr["told"], _pr["sums"]; _pr["told"], _pr["sums"] = [], {}
    # A plain method of the core's own is what the clock can follow.
    import types as _ty
    for x in told: x["method"] = isinstance(next((c.__dict__[x["name"]] for c in _pc.__mro__ if x["name"] in c.__dict__), None), _ty.FunctionType) and not x["name"].startswith("__") and x["name"] != "apply"
    return _pj.dumps({"told": told, "sums": sums})
"null"`;

  if (SIZE) test(`perf row: changes in a row in a model of ${SIZE}`, async (assert) => {
    await D.ensure(['model', 'draw', 'bearbeta', 'ai', 'import', 'engines']); const importer = D.require('io/import'); const { bridge } = D.require('data/python-bridge'); const ops = D.require('data/ifc-ops'); const datasets = D.require('data/datasets');
    const draw = D.require('viz/model-draw'); const model = D.require('data/model'); const failed = /** @type {string[]} */ ([]); const of = `kvarteret ${SIZE}`; const hosts = /** @type {HTMLElement[]} */ ([]); let id = ''; /** @type {any} */ let standing = null;
    const ask = (/** @type {string} */ code) => bridge.ifcJob(() => bridge.engine.evalJson(code), { models: true }); // keeps the model that is open
    try {
      const meta = await importer.run(new File([D.require('tests/perf-block').blockText(SIZE)], 'hus.ifc'), { format: 'model' }, null, 'Hus'); id = meta.id;
      const walls = (await model.rowsOf(id, "select id from data where typ = 'IfcWall' order by id")).map((/** @type {any} */ x) => Number(x.id)); let at = walls.length >> 1; const next = () => walls[at++ % walls.length];
      const KINDS = /** @type {Record<string, (k: number) => [string, any]>} */ ({
        'ny vägg': (k) => ['create_wall', { storey: 'Plan 1', start: [70, k], end: [75, k], thickness: 0.2, height: 2.7, name: 'Ny ' + k }],
        flytt: () => ['transform_elements', { ids: [next()], dx: 0, dy: 0.1, dz: 0 }],
      });
      await draw.meshesOf(id, { quick: true }); await bridge.start(); await bridge.ensurePackages(['ifcopenshell']);
      await ops.previewChangeset(id, [{ tool: 'set_attributes', items: [{ id: next(), description: 'Öppna' }] }], { changesetId: 'oppna', near: 'later' }).then((/** @type {any} */ got) => got.later()); ops.forgetPreview();
      log(`${of}: modellen öppen i Python: ${bridge.modelsOpen}`); await bridge.opened;
      const canDraw = !!document.createElement('canvas').getContext('webgl2'); if (!canDraw) log(`${of}: webbläsaren har ingen WebGL, tiden är till räknad bild`);

      // ---- the rows, through the panel ----
      /** The picture of a candidate, to the first pixel read back from it. @param {Uint8Array|null} bytes */
      const picture = async (bytes) => {
        const meshes = await draw.meshesOf(id, bytes ? { bytes, quick: true } : { quick: true }); if (!canDraw) return !!meshes.joints;
        const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1000px;height:700px'; document.body.append(host); hosts.push(host); const from = standing ? standing.handOver() : null;
        standing = await draw.render(host, { datasetId: id, meshes }, { pixelRatio: 1, from }); const gl = /** @type {any} */ (host.querySelector('canvas')).getContext('webgl2'); await new Promise((done) => requestAnimationFrame(done)); gl.readPixels(500, 350, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        while (hosts.length > 1) /** @type {HTMLElement} */ (hosts.shift()).remove(); return !!meshes.joints;
      };
      await picture(null);
      /** One row in a panel of its own. `calm`: each step comes when the one before is seen; else they come `APART` ms after each other. @param {string} kind @param {number} n @param {boolean} calm */
      const row = async (kind, n, calm) => {
        const seen = /** @type {{steps: number, at: number, python: number, whole: boolean}[]} */ ([]); const added = /** @type {number[]} */ ([]);
        const p = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: id, auto: () => 'yes', preview: async (/** @type {any} */ x) => { if (!x || !x.bytes) return; const joined = await picture(x.bytes); const { times } = (p.state.preview || { report: {} }).report; seen.push({ steps: x.steps, at: performance.now(), python: times ? Math.round(times.steps * 1000) : NaN, whole: !joined }); } });
        document.body.append(p.el); const button = () => p.el.querySelector('[data-ai-approve]'); const has = (/** @type {number} */ k) => seen.find((x) => x.steps === k);
        /** Until `done`; false when nothing is under way for three seconds, so that no picture comes by itself any more. @param {() => boolean} done */
        const until = async (done) => { let idle = performance.now(); const end = idle + 120000; while (!done()) { if (p.state.previewing || p.state.preview || bridge.state !== 'ready') idle = performance.now(); if (performance.now() - idle > 3000 || performance.now() > end) return false; await wait(5); } return true; };
        try {
          p.setMode('change'); await p.load(); const out = { seen: /** @type {number[]} */ ([]), python: /** @type {number[]} */ ([]), pictures: 0, whole: 0, last: NaN, checked: NaN, approve: '', stopped: 0 };
          for (let k = 1; k <= n; k++) {
            const [name, args] = KINDS[kind](k); const from = performance.now(); added.push(from); const made = p.add(name, args); if (made.error) { failed.push(`${kind} ${k}: ${made.error}`); return out; }
            if (!calm) { if (k < n) await wait(APART); continue; }
            if (!(await until(() => !!has(k)))) { out.stopped = k; break; } const x = /** @type {any} */ (has(k)); out.seen.push(x.at - from); out.python.push(x.python);
          }
          const last = added[added.length - 1];
          if (!out.stopped) {
            if (!(await until(() => !!has(n)))) out.stopped = n; else {
              out.last = /** @type {any} */ (has(n)).at - last; const ready = () => { const b = button(); return !!b && !b.hasAttribute('disabled') && !!p.state.preview && !p.state.previewing; }; const over = () => ready() || (p.atFault().length > 0 && !p.looking());
              if (await until(over)) { out.checked = performance.now() - last; out.approve = ready() ? 'kan godkännas' : `FEL: ${p.faultText()}`; } else out.approve = 'INTE KLAR';
              if (!ready()) failed.push(`${kind} ${n}: ${out.approve}`);
            }
          }
          out.pictures = seen.length; out.whole = seen.filter((x) => x.whole).length; return out;
        } finally { for (let i = 0; i < 2400 && p.state.previewing; i++) await wait(50); await p.reject(); p.destroy(); p.el.remove(); ops.forgetPreview(); await wait(300); }
      };
      const sums = /** @type {Map<string, number[]>} */ (new Map()); const put = (/** @type {string} */ k, /** @type {number} */ v) => { if (Number.isFinite(v)) sums.set(k, (sums.get(k) || []).concat(v)); }; const ms = (/** @type {number[]} */ a) => a.map((x) => Math.round(x)).join(', ');
      for (let r = 0; r < ROUNDS; r++) for (const kind of r % 2 ? ['flytt', 'ny vägg'] : ['ny vägg', 'flytt']) {
        for (const n of r % 2 ? SIZES.slice().reverse() : SIZES) {
          const got = await row(kind, n, false); put(`${kind}, ${n} i rad: den sista syns`, got.last); put(`${kind}, ${n} i rad: kontrollerade`, got.checked); if (got.stopped) put(`${kind}, ${n} i rad: BILDEN UTEBLEV`, got.stopped);
          log(`${of}: omgång ${r + 1}: ${kind}, ${n} i rad var ${APART}:e ms: den sista syns efter ${Math.round(got.last)} ms, kontrollerade efter ${Math.round(got.checked)} ms, ${got.approve}, bilder ${got.pictures}, hela modellen ${got.whole}${got.stopped ? ', BILDEN UTEBLEV' : ''}`);
        }
        const calm = await row(kind, 10, true); calm.seen.forEach((x, i) => { put(`${kind}, steg ${i + 1} när det förra syns: syns`, x); put(`${kind}, steg ${i + 1} när det förra syns: kärnans steg`, calm.python[i]); });
        log(`${of}: omgång ${r + 1}: ${kind}, tio, vart och ett när det förra syns: ${ms(calm.seen)} ms; kärnans steg ${ms(calm.python)} ms; kontrollerade ${Math.round(calm.checked)} ms efter det sista, ${calm.approve}${calm.stopped ? `, BILDEN UTEBLEV vid steg ${calm.stopped}` : ''}`);
      }
      for (const [k, v] of sums) log(`${of}: median: ${k} ${middle(v)} (${ms(v)}), n=${v.length}`);

      // ---- what the core does ----
      await ask(PYTHON); let n = 0;
      const once = async (/** @type {string} */ kind, /** @type {number} */ count) => {
        const steps = Array.from({ length: count }, (_x, k) => { const [tool, args] = KINDS[kind](k + 1); return { tool, ...args }; }); const got = await ops.previewChangeset(id, steps, { changesetId: `profil-${n++}`, near: 'later' }); ops.forgetPreview();
        return Object.assign({ steps: Math.round(got.report.times.steps * 1000) }, await ask('_p_take()'));
      };
      for (const kind of Object.keys(KINDS)) for (const count of [1, 10]) {
        const name = `${of}: profil: ${kind}, ${count} steg`; await ask('(_p_look(), "null")[1]'); await once(kind, count); const all = await once(kind, count); await ask('(_p_end(), "null")[1]');
        const line = (/** @type {any} */ x) => `${x.name} (${x.at}) ${x.all} ms, själv ${x.own}, ${x.calls} anrop`; const by = (/** @type {string} */ key) => all.told.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => b[key] - a[key]);
        log(`${name}: med cProfile ${all.steps} ms`); if (!all.told.length) { failed.push(name + ': no profile'); continue; }
        by('all').slice(0, 30).forEach((/** @type {any} */ x) => log(`${name}: med det den anropar: ${line(x)}`)); by('own').slice(0, 20).forEach((/** @type {any} */ x) => log(`${name}: själv: ${line(x)}`));
        // The heaviest of the core's methods once more, by the clock alone, in turns with nothing followed: what they take when nothing slows them.
        const names = [...new Set(by('all').filter((/** @type {any} */ x) => x.method).map((/** @type {any} */ x) => x.name))].slice(0, 14); const plain = /** @type {number[]} */ ([]); const told = /** @type {number[]} */ ([]); const each = /** @type {Map<string, number[]>} */ (new Map()); const calls = new Map();
        for (let r = 0; r < ROUNDS * 2; r++) {
          if (r % 4 === 0 || r % 4 === 3) { plain.push((await once(kind, count)).steps); continue; }
          await ask(`(_p_follow(${JSON.stringify(names)}), "null")[1]`); const got = await once(kind, count); await ask('(_p_end(), "null")[1]'); told.push(got.steps);
          for (const [k, v] of Object.entries(/** @type {Record<string, number[]>} */ (got.sums))) { each.set(k, (each.get(k) || []).concat(v[1])); calls.set(k, v[0]); }
        }
        log(`${name}: kärnans steg utan mätning, median ${middle(plain)} ms (${ms(plain)}); med klockan på metoderna ${middle(told)} ms (${ms(told)})`);
        Array.from(each).sort((a, b) => middle(b[1]) - middle(a[1])).forEach(([k, v]) => log(`${name}: ${k}, median ${middle(v)} ms (${ms(v)}), ${calls.get(k)} anrop`));
      }
    } finally { if (standing) standing.destroy(); for (const el of hosts) el.remove(); ops.forgetPreview(); if (id) await datasets.remove(id).catch(() => {}); draw.clearCache(); }
    assert.deepEqual(failed, [], 'every step was drawn and checked'); return 'measured';
  }, 3000000, { serial: true });
})();
