// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The tools that change an IFC5 model in the graph view and its 3D part (P-805, data/ifcx-edit): add an object, change what is said of
 * one, move it, take it away, and take back the last change made here. Each asks which layer it is said in, the one chosen last first.
 * When a layer over it goes before, that is told, since the change is then made and does not show.
 *
 * Ändra mått and Sätt in fönster change a part's shape by way of the measures that lie beside its triangles (data/ifcx-measures, P-2266).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ifcx-edit-tools', ['ui/base', 'ui/view-bar', 'data/graph', 'data/mesh-classes', 'ui/bearbeta/ifcx-words'], (base, viewBar, graph, meshClasses, words) => {
    const { h, t, i18n } = base;
    /** What was changed here, by model: the versions Ångra takes back, the last one first; and the layer chosen last. */
    const made = new Map(); const chosen = new Map();
    /**
     * The models something is being done to, with what is told when it is done. Kept by model and not by set of tools: a change redraws the
     * view before it is wholly done, and tools that did not know of it let the same version be undone twice and the one under it be lost.
     * @type {Map<string, Set<() => void>>}
     */
    const doing = new Map();
    const NEW = '*new*';
    /** Classes offered beside those the model has: where things are, what is built and what is in a building. */
    const OFFERED = Array.from(new Set(['IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace', 'IfcZone', ...meshClasses.CLASSES, 'IfcOpeningElement', 'IfcElementAssembly', 'IfcSensor', 'IfcAlarm', 'IfcFireSuppressionTerminal', 'IfcOutlet', 'IfcSwitchingDevice', 'IfcAirTerminal', 'IfcValve', 'IfcPump', 'IfcFan', 'IfcSpaceHeater', 'IfcTransportElement']));
    /** What is written in a field as the value it stands for: a text stays a text where there was one, else what JSON reads as something else is that. */
    function valueOf(text, was) {
      const raw = String(text);
      if (typeof was === 'string') return raw;
      try { const v = JSON.parse(raw); return v === null ? raw : v; } catch (_e) { return raw; }
    }

    /**
     * @param {{ui: any, shell: any, state: any, form: (title: string, fields: any[], ok: string, check?: (out: any) => boolean) => Promise<any>, hint: any, goTo: (path: string) => Promise<any>}} o
     *   `state` is the view's own (id, layers, selected), `form` its form dialog
     */
    function create(o) {
      const { ui, shell, state: s } = o;
      const edit = () => D.ensure(['ifcx'], () => D.require('data/ifcx-edit'));
      const node = () => (s.selected && s.selected.kind === 'node' ? s.selected : null);
      const nameOf = (n) => (n.data && n.data.namn) || n.id;
      const stack = (id = s.id) => { if (!made.has(id)) made.set(id, []); return made.get(id); };
      // The object being moved is in the view's state: the view is drawn anew, with new tools, whenever the model has been saved.
      const busy = () => doing.has(s.id);
      /** The tools of this model off, until what is answered with is called. */
      function begin() {
        const id = s.id; doing.set(id, new Set([sync])); sync();
        return () => { const told = doing.get(id) || []; doing.delete(id); for (const fn of told) fn(); };
      }
      /** The layers that are on, strongest first, of which one is to say it. */
      function layerField() {
        const lit = s.layers.filter((l) => !l.off).map((l) => l.id).reverse();
        const el = /** @type {any} */ (h('dm-select', { label: t('ifcxgraph.edit.layer'), 'data-ifcx-edit-layer': '' }));
        el.options = lit.map((id) => ({ value: id, label: (s.layers.find((l) => l.id === id) || {}).name || id }));
        el.value = lit.includes(chosen.get(s.id)) ? chosen.get(s.id) : lit[0];
        return { name: 'layer', el };
      }
      const field = (name, label, value, attrs) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label, 'data-ifcx-edit-field': name }, attrs))); el.value = value; return { name, el }; };
      /** One change: done, told and remembered for Ångra. @param {() => Promise<any>} run @param {string} what the words for the toast */
      async function change(run, what) {
        if (busy()) return null;
        const id = s.id; const end = begin();
        try {
          const got = await run();
          if (got && !got.repeated) stack(id).push(got.version);
          const over = (got && got.overruled) || [];
          const text = t('ifcxgraph.edit.done', { what, n: i18n.formatNumber(got.version) });
          shell.log(text, 'ok');
          ui.toast.show(over.length ? text + ' ' + t('ifcxgraph.edit.overruled', { layers: over.join(', ') }) : text, { kind: over.length ? 'info' : 'ok', timeout: over.length ? 10000 : 5000 });
          return got;
        } catch (err) {
          ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 });
          return null;
        } finally { end(); }
      }
      async function ask(title, fields, ok, check) {
        const v = await o.form(title, [layerField(), ...fields, field('message', t('ifcxgraph.edit.message'), '', { maxlength: '500' })], ok, check);
        if (v) chosen.set(s.id, v.layer);
        return v;
      }

      async function add() {
        const at = node(); if (!at) return;
        const tools = await edit();
        const cls = field('class', t('ifcxgraph.edit.class'), '', { placeholder: 'IfcWall' }); const label = field('label', t('common.name'), '');
        const used = (((await graph.summary(s.id)) || {}).labels || []).map((/** @type {any} */ l) => String(l.name || '')).filter((/** @type {string} */ n) => /^Ifc/.test(n));
        cls.el.suggestions = Array.from(new Set(used.concat(OFFERED))).sort();
        // What is wrong is said at its field, and what has been written stands (G519).
        const v = await ask(t('ifcxgraph.edit.add.in', { name: nameOf(at) }), [cls, label], t('common.add'), (out) => {
          const fault = tools.faultOf({ class: out.class, name: out.label });
          cls.el.error = fault && fault.field === 'class' ? fault.error.message : ''; label.el.error = fault && fault.field === 'name' ? fault.error.message : '';
          if (fault) (fault.field === 'class' ? cls : label).el.focus();
          return !fault;
        });
        if (!v) return;
        const got = await change(async () => tools.add(s.id, v.layer, at.id, { class: v.class, name: v.label }, v), t('ifcxgraph.edit.done.add'));
        if (got) await o.goTo(got.path);
      }
      async function setValue() {
        const at = node(); if (!at) return;
        const store = await D.ensure(['ifcx'], () => D.require('data/ifcx-store'));
        const props = graph.parseProps(at.data.egenskaper);
        // Also what only a layer that is overruled or says it is gone speaks of; a value shown by its size (a mesh) is not written by hand.
        const said = (await store.opinions(s.id, at.id)).filter((x) => x.part === 'attributes');
        const long = new Set(said.filter((x) => x.size).map((x) => x.name));
        const names = Array.from(new Set([...Object.keys(props), ...said.map((x) => x.name)])).filter((n) => !long.has(n));
        const which = /** @type {any} */ (h('dm-select', { label: t('ifcxgraph.edit.property'), 'data-ifcx-edit-field': 'which' }));
        which.options = names.map((n) => ({ value: n, label: words.nameOf(n, names) })).concat({ value: NEW, label: t('ifcxgraph.edit.property.new') });
        which.value = names[0] || NEW;
        const own = field('own', t('ifcxgraph.edit.property.name'), '');
        const kind = /** @type {any} */ (h('dm-select', { label: t('ifcxgraph.edit.says'), title: t('ifcxgraph.edit.says.tip'), 'data-ifcx-edit-field': 'kind' }));
        kind.options = ['value', 'delete', 'none'].map((k) => ({ value: k, label: t('ifcxgraph.edit.says.' + k) })); kind.value = 'value';
        const value = field('value', t('ifcxgraph.edit.value'), '');
        const show = () => {
          own.el.hidden = which.value !== NEW; value.el.hidden = kind.value !== 'value';
          const v = props[which.value];
          value.el.value = v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
        };
        which.addEventListener('change', show); kind.addEventListener('change', () => { value.el.hidden = kind.value !== 'value'; }); show();
        const v = await ask(t('ifcxgraph.edit.set.of', { name: nameOf(at) }), [{ name: 'which', el: which }, own, { name: 'kind', el: kind }, value], t('common.save'),
          (out) => { const ok = out.which !== NEW || !!out.own.trim(); own.el.error = ok ? '' : t('ifcxgraph.edit.err.name'); if (!ok) own.el.focus(); return ok; });
        if (!v) return;
        const name = v.which === NEW ? v.own.trim() : v.which;
        await change(async () => (v.kind === 'none' ? (await edit()).withdraw(s.id, v.layer, at.id, 'attributes', name, v) : (await edit()).set(s.id, v.layer, at.id, name, v.kind === 'delete' ? null : valueOf(v.value, props[name]), v)), t('ifcxgraph.edit.done.set'));
      }
      /** Two presses: the object, then the one it is to hang under. */
      async function move() {
        const at = node(); if (!at) return;
        if (!s.moving || s.moving.id === at.id) { s.moving = s.moving ? null : { id: at.id, name: nameOf(at), of: s.id }; sync(); return; }
        const what = s.moving;
        const v = await ask(t('ifcxgraph.edit.move.to', { name: what.name, to: nameOf(at) }), [], t('ifcxgraph.edit.move'));
        if (!v) return;
        s.moving = null;
        const got = await change(async () => (await edit()).move(s.id, v.layer, what.id, at.id, v), t('ifcxgraph.edit.moved'));
        if (got) await o.goTo(what.id);
      }
      async function remove() {
        const at = node(); if (!at) return;
        const v = await ask(t('ifcxgraph.edit.remove.of', { name: nameOf(at) }), [{ name: 'note', el: h('p', { class: 'dm-help dm-small', text: t('ifcxgraph.edit.remove.help') }) }], t('common.delete'));
        if (v) await change(async () => (await edit()).remove(s.id, v.layer, at.id, v), t('ifcxgraph.edit.remove'));
      }
      /** What is written in a field in metres; NaN for what is no number. */
      const metres = (v) => { const x = String(v).replace(/[\s\u00a0]/g, '').replace(',', '.'); return /^[-−]?\d*\.?\d+$/.test(x) ? Number(x.replace('−', '-')) : NaN; };
      const inMetres = (k, v) => field(k, t('ifcxgraph.measures.' + k), typeof v === 'number' ? i18n.formatNumber(v, { useGrouping: false, maximumFractionDigits: 4 }) : '', { inputmode: 'decimal' });
      const MAY_BE_0 = new Set(['sill', 'offset']);
      /** Every measure a number, above 0 but for those that may be 0; the first that is not is told at its field. */
      const right = (fields) => (out) => {
        let ok = true;
        for (const f of fields) { const v = metres(out[f.name]); const fine = f.name === 'side' ? !Number.isNaN(v) : v > 0 || v === 0 && MAY_BE_0.has(f.name); f.el.error = fine ? '' : t(f.name === 'side' ? 'ifcxgraph.measures.err.side' : 'ifcxgraph.measures.err.number'); if (!fine && ok) { ok = false; f.el.focus(); } }
        return ok;
      };
      /** What does not go with a change of shape is said before it is made. */
      const stays = () => ({ name: 'stays', el: h('p', { class: 'dm-help dm-small', 'data-ifcx-measures-stay': '', text: t('ifcxgraph.measures.stay') }) });
      const numbers = (fields, v) => Object.fromEntries(fields.map((f) => [f.name, metres(v[f.name])]));
      const shape = () => D.ensure(['ifcx'], () => D.require('data/ifcx-measures'));
      /** The part's measures as they are, read while the view says so; null when they cannot be read, and then why is told. */
      async function measured(at) {
        if (busy()) return null;
        const end = begin(); o.hint.show(t('ifcxgraph.measures.reading', { name: nameOf(at) }), '');
        try { return await (await shape()).read(s.id, at.id); } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); return null; } finally { end(); }
      }
      /** The change of shape, and what else it changed. */
      async function reshape(at, step, v, what) {
        const got = await change(async () => (await shape()).change(s.id, v.layer, at.id, step(await shape()), v), what);
        if (!got) return null;
        shell.log(t('ifcxgraph.measures.changed', { names: got.names.join(', ') }));
        if (got.left.length) ui.toast.show(t('ifcxgraph.measures.left', { names: got.left.join(', ') }), { kind: 'info', timeout: 10000 });
        if (got.bare) ui.toast.show(t('ifcxgraph.measures.bare', { n: got.bare }), { kind: 'info', timeout: 10000 });
        return got;
      }
      async function measures() {
        const at = node(); if (!at) return;
        const now = await measured(at); if (!now) return;
        const wall = now.kind === 'wall'; const straight = wall && Array.isArray(now.start) && Array.isArray(now.end) && !now.through;
        const names = wall ? (straight ? ['length', 'height', 'side'] : ['height']) : now.kind === 'opening' && !now.diameter && now.width ? ['width', 'height', 'sill', 'offset'] : [];
        if (!names.length) { const why = now.note ? await D.ensure(['ai'], () => D.require('ai/core-words').wordsOf(String(now.note))).catch(() => String(now.note)) : ''; ui.toast.show(`${t('ifcxgraph.measures.err.kind', { name: nameOf(at) })} ${why}`.trim(), { kind: 'info', timeout: 10000 }); return; }
        if (straight) now.length = Math.hypot(now.end[0] - now.start[0], now.end[1] - now.start[1]);
        now.side = 0;
        const fields = names.map((k) => inMetres(k, now[k]));
        const v = await ask(t('ifcxgraph.measures.of', { name: nameOf(at) }), [...fields, stays()], t('common.save'), right(fields));
        if (v) await reshape(at, (m) => m.stepsOf(now, numbers(fields, v)), v, t('ifcxgraph.measures.done'));
      }
      async function windowIn() {
        const at = node(); if (!at) return;
        const now = await measured(at); if (!now) return;
        if (now.kind !== 'wall') { ui.toast.show(t('ifcxgraph.measures.err.kind', { name: nameOf(at) }), { kind: 'info' }); return; }
        const fields = [['offset', 1], ['width', 1.2], ['height', 1.2], ['sill', 0.9]].map(([k, d]) => inMetres(k, d));
        const v = await ask(t('ifcxgraph.measures.window.in', { name: nameOf(at) }), [...fields, stays()], t('common.add'), right(fields));
        const got = v && await reshape(at, (m) => m.stepsOf(now, { window: numbers(fields, v) }), v, t('ifcxgraph.measures.window.done'));
        if (got && got.added.length) await o.goTo(got.added[0]);
      }
      async function undo() {
        const id = s.id; const n = stack().slice(-1)[0]; if (!n || busy()) return;
        const end = begin();
        try {
          const got = await (await edit()).undo(id, n); made.set(id, stack(id).filter((x) => x !== n));
          ui.toast.show(t('ifcxgraph.edit.undone', { n: i18n.formatNumber(n), now: i18n.formatNumber(got.version) }), { kind: 'ok' });
        } catch (err) { ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 8000 }); } finally { end(); }
      }

      const tool = (id, more) => viewBar.tool(Object.assign({ fold: id !== 'set', 'data-ifcx-tool': id }, more));
      const tools = {
        set: tool('set', { label: t('ifcxgraph.edit.set'), icon: 'pencil', title: t('ifcxgraph.edit.set.tip'), onClick: setValue }),
        measures: tool('measures', { label: t('ifcxgraph.measures.edit'), icon: 'ruler', title: t('ifcxgraph.measures.edit.tip'), onClick: measures }),
        window: tool('window', { label: t('ifcxgraph.measures.window'), icon: 'grid-2x2', title: t('ifcxgraph.measures.window.tip'), onClick: windowIn }),
        add: tool('add', { label: t('ifcxgraph.edit.add'), icon: 'plus', title: t('ifcxgraph.edit.add.tip'), onClick: add }),
        move: tool('move', { label: t('ifcxgraph.edit.move.start'), icon: 'move', title: t('ifcxgraph.edit.move.tip'), onClick: move }),
        remove: tool('remove', { label: t('common.delete'), icon: 'trash-2', title: t('ifcxgraph.edit.remove.tip'), onClick: remove }),
        undo: tool('undo', { label: t('common.undo'), icon: 'undo-2', title: t('ifcxgraph.edit.undo.tip'), onClick: undo }),
      };
      /** The tools on or off by what is chosen, and what the next press does. */
      function sync() {
        if (s.moving && s.moving.of !== s.id) s.moving = null;
        const at = !!node();
        for (const id of ['set', 'add', 'move', 'remove']) tools[id].disabled = busy() || !at;
        const cls = at ? String((node().data || {}).etikett || '') : '';
        tools.measures.disabled = busy() || !/^Ifc(Wall|Window|Door)/.test(cls); tools.window.disabled = busy() || !/^IfcWall/.test(cls);
        tools.undo.disabled = busy() || !stack().length;
        tools.move.setAttribute('pressed', String(!!s.moving)); 
        const word = t(s.moving && at && node().id !== s.moving.id ? 'ifcxgraph.edit.move' : 'ifcxgraph.edit.move.start');
        tools.move.setAttribute('label', word); tools.move.setAttribute('title', `${word} – ${t('ifcxgraph.edit.move.tip')}`);
        if (s.moving) o.hint.show(t('ifcxgraph.edit.moving', { name: s.moving.name }), t('ifcxgraph.edit.moving.step')); else o.hint.show('', '');
      }
      if (busy()) doing.get(s.id).add(sync);
      return { tools, sync, change };
    }
    return { create, valueOf, /** @param {string} id */ busy: (id) => doing.has(id), /** A version made elsewhere in the view (the history), which Ångra takes back too. @param {string} id @param {number} n */ remember: (id, n) => { made.set(id, (made.get(id) || []).concat(n)); } };
  });
})();
