// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Delar, a section of the model view's inspector (P-713): what the parts of the element chosen are made of, an
 * IfcMaterialConstituentSet as a table of part, material, share and category, given to its type or to it alone; and which of its
 * solids each part is, an IfcShapeAspect of the same name. For what has neither layers nor one profile, such as a window's frame and
 * glass. Each choice is a step in Ändringar (data/element-parts); no material or share is proposed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/parts-section', ['ui/base', 'ui/basic', 'data/ifc-step', 'data/element-parts', 'ai/write-tools', 'ai/model-ops', 'ui/bearbeta/op-form'], (base, basic, ifcStep, parts, writeTools, catalogue, opForm) => {
    const { h, t, i18n, replace } = base;
    const key = (k) => 'parts.' + k;
    /** Whether the core has the operations. */
    const available = () => writeTools.has('set_constituents') && writeTools.has('set_shape_aspect');
    const EMPTY = { name: '', material: '', share: '', category: '', description: '' };

    /** What a solid is, with its size in metres where it has one. @param {any} item data/ifc-shape's */
    function solidText(item) {
      const body = item.kind === 'boolean' && item.first ? item.first : item; const ring = body.profile && body.profile.ring; const m = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000);
      const span = (k) => Math.max(...ring.map((p) => p[k])) - Math.min(...ring.map((p) => p[k]));
      const size = ring && ring.length ? [span(0), span(1)].concat(body.depth ? [body.depth] : []).map(m).join(' × ') + ' m' : '';
      return [t(item.kind === 'boolean' ? 'model.shape.body' : 'model.shape.form.' + item.kind), size].filter(Boolean).join(' ');
    }

    /**
     * @param {{source: () => {key: string, bytes: () => Promise<Uint8Array|null>}|null, element: () => number|null, add: (tool: string, args: any) => Promise<any>|any, look?: () => boolean}} o
     *   source: the file shown and its key; element: the element chosen alone; add: a step into the change set, {error} when refused; look: the parts are
     *   only told, as in Bearbeta's view (P-1068)
     */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm dm-field-rows', 'data-parts-section': '' });
      const s = { gone: false, busy: false, error: '', id: 0, model: /** @type {any} */ (null), facts: /** @type {any} */ (null), got: /** @type {any} */ (null), set: 0, values: parts.valuesOf(null), to: 'type', part: '', solids: /** @type {number[]} */ ([]) };
      let asked = '';
      const wanted = () => { const fold = /** @type {any} */ (el.closest('dm-collapsible')); return !fold || fold.open; };
      const setOf = () => (s.model && s.model.sets.find((x) => x.id === s.set)) || null;
      const refOf = () => (s.to === 'type' && s.facts.typeId ? s.facts.typeId : s.facts.id);
      function choose(id) { s.set = Number(id) || 0; const set = setOf(); s.values = parts.valuesOf(set); if (!set) s.values.rows.push(Object.assign({}, EMPTY), Object.assign({}, EMPTY)); s.error = ''; render(); }
      /** Reads the element's parts when they are not read, and draws the section. A new version of the file keeps what is typed. */
      function sync() {
        const src = o.source(); const id = o.element();
        if (!src || id === null || !wanted()) return;
        const mine = `${id}|${src.key}`;
        if (asked === mine) return;
        asked = mine;
        const again = !!s.model && s.id === id; if (!again) { s.model = null; s.error = ''; render(); }
        Promise.all([ifcStep.shape(src.key, src.bytes, id), src.bytes().then((b) => { if (!b) throw new Error(t('model.structure.nofile')); return parts.load(b); })]).then(([facts, model]) => {
          if (s.gone || asked !== mine) return;
          const was = setOf();
          Object.assign(s, { id, facts, model, got: parts.of(model, facts) });
          if (again && (was ? model.sets.some((x) => x.id === was.id && x.name === was.name) : true)) { render(); return; }
          s.to = facts.typeId && !s.got.own ? 'type' : 'element'; s.part = ''; s.solids = [];
          choose(s.got.set ? s.got.set.id : 0);
        }).catch((err) => { if (!s.gone && asked === mine) { s.error = String((err && err.message) || err); render(); } });
      }
      async function run(got, done) {
        if (s.busy) return false;
        s.busy = true; let error = '';
        try {
          if (got.why) error = t(key('err.' + got.why), { most: catalogue.LIMITS.max_constituents });
          else { const out = (await o.add(got.step.tool, got.step.args)) || {}; error = out.error ? opForm.said(out.error) : ''; }
        } catch (err) { error = opForm.said(String((err && err.message) || err)); }
        s.busy = false; s.error = error;
        if (!error && done) done();
        if (!s.gone) render();
        return !error;
      }
      const giveSet = () => run(parts.constituentStep(s.values, setOf(), { to: refOf(), sets: s.model.sets, most: catalogue.LIMITS.max_constituents }));
      const target = () => (s.got.typed ? s.facts.typeId : s.facts.id);
      const givePart = () => run(parts.aspectStep(target(), s.part, s.solids, s.got.solids.length), () => { s.part = ''; s.solids = []; });
      const freePart = (name) => run({ step: { tool: 'set_shape_aspect', args: { id: target(), name, description: null, items: null, remove: true } } });

      function field(k, obj, name, more = {}) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label: t(key(k)), title: t(key(k) + '.tip'), inline: '', 'data-parts-field': k }, more)));
        input.value = String(obj[name] || '');
        const keep = () => { obj[name] = String(input.value || ''); };
        input.addEventListener('input', keep); input.addEventListener('change', keep);
        return input;
      }
      const help = (k, params) => h('p', { class: 'dm-help dm-small', 'data-parts-help': k, text: t(key(k), params) });
      function row(r, i) {
        const known = writeTools.MATERIAL_CATEGORIES.map((c) => ({ value: c, label: t('element.edit.category.' + c) }));
        const own = r.category && !writeTools.MATERIAL_CATEGORIES.includes(r.category) ? [{ value: r.category, label: r.category }] : [];
        return h('div', { class: 'dm-row-wrap dm-field-set', role: 'listitem', 'data-parts-row': String(i) }, field('row.name', r, 'name'),
          basic.button({ label: t(key('row.remove')), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t(key('row.remove.tip')), 'data-parts-row-remove': '', onClick: () => { s.values.rows.splice(i, 1); render(); } }),
          field('row.material', r, 'material'), field('row.share', r, 'share', { inputmode: 'decimal' }),
          basic.select(t(key('row.category')), [{ value: '', label: '–' }].concat(own, known), r.category, (v) => { r.category = v; }, { inline: '', title: t(key('row.category.tip')), 'data-parts-field': 'row.category' }));
      }
      /** The constituents. */
      function made() {
        if (/^IFC2X/.test(s.model.schema)) return [help('old')];
        const set = setOf(); const v = s.values; const others = set ? set.on.filter((id) => id !== refOf()).length : 0;
        return [
          h('div', { class: 'dm-row-wrap' },
            s.model.sets.length ? basic.select(t(key('set')), [{ value: '0', label: t(key('set.new')) }].concat(s.model.sets.map((x) => ({ value: String(x.id), label: x.name || '#' + x.id }))), String(s.set), choose, { inline: '', title: t(key('set.tip')), 'data-parts-field': 'set' }) : null,
            field('name', v, 'name'),
            s.facts.typeId ? basic.select(t(key('to')), [{ value: 'type', label: t(key('to.type'), { name: s.facts.typeName || '#' + s.facts.typeId }) }, { value: 'element', label: t(key('to.element')) }], s.to, (x) => { s.to = x; render(); }, { inline: '', title: t(key('to.tip')), 'data-parts-field': 'to' }) : null),
          v.rows.length ? h('div', { class: 'dm-stack-xs', role: 'list', 'aria-label': t(key('rows')) }, v.rows.map(row)) : null,
          h('div', { class: 'dm-row-wrap' }, v.rows.length < catalogue.LIMITS.max_constituents ? basic.button({ label: t(key('row.add')), icon: 'plus', size: 'sm', variant: 'ghost', title: t(key('row.add.tip')), 'data-parts-row-add': '', onClick: () => { v.rows.push(Object.assign({}, EMPTY)); render(); } }) : null,
            basic.button({ label: t(key(set ? 'change' : 'make')), icon: 'plus', size: 'sm', title: t(key('make.tip')), 'data-parts-go': '', onClick: () => { void giveSet(); } })),
          others ? help('shared', { n: others }) : null];
      }
      /** The solids and their names. */
      function named() {
        const g = s.got;
        if (g.why) return [help('why.' + g.why)];
        const names = (setOf() || { parts: [] }).parts.map((p) => p.name).filter(Boolean);
        return [g.typed ? help('typed', { name: s.facts.typeName || '#' + s.facts.typeId }) : null,
          h('div', { class: 'dm-stack-xs', role: 'group', 'aria-label': t(key('solids')) }, g.solids.map((x) => {
            const sw = /** @type {any} */ (h('dm-switch', { label: `${x.place}. ${solidText(x.item)}${x.aspect ? ` (${x.aspect})` : ''}`, title: t(key('solid.tip')), 'data-parts-solid': String(x.place) }));
            sw.checked = s.solids.includes(x.place);
            sw.addEventListener('change', () => { s.solids = s.solids.filter((p) => p !== x.place).concat(sw.checked ? [x.place] : []); });
            return sw;
          })),
          h('div', { class: 'dm-row-wrap' }, names.length ? basic.select(t(key('part.of')), [{ value: '', label: '–' }].concat(names.map((n) => ({ value: n, label: n }))), names.includes(s.part) ? s.part : '', (v) => { s.part = v; render(); }, { inline: '', title: t(key('part.of.tip')), 'data-parts-field': 'part.of' }) : null,
            field('part', s, 'part'), basic.button({ label: t(key('part.give')), icon: 'tag', size: 'sm', title: t(key('part.give.tip')), 'data-parts-part-go': '', onClick: () => { void givePart(); } })),
          g.aspects.length ? h('div', { class: 'dm-row-wrap', role: 'list', 'aria-label': t(key('names')) }, g.aspects.map((a) => h('span', { role: 'listitem' }, basic.button({ label: a.name, icon: 'x', size: 'sm', variant: 'ghost', title: t(key('part.remove.tip')), 'data-parts-part-remove': a.name, onClick: () => { void freePart(a.name); } })))) : null];
      }
      /** The parts as they are, without a field. */
      function told() {
        const rows = ((s.got.set && s.got.set.parts) || []).map((p) => ({ label: p.name || t('model.unnamed'), value: [p.material, typeof p.fraction === 'number' ? i18n.formatNumber(p.fraction * 100, { maximumFractionDigits: 1 }) + ' %' : ''].filter(Boolean).join(' · ') || '–' })); const names = (s.got.aspects || []).map((a) => a.name).filter(Boolean);
        if (names.length) rows.push({ label: t(key('names')), value: names.join(', ') });
        // Nothing to tell: the section goes.
        const fold = /** @type {any} */ (el.closest('dm-collapsible')); if (fold) fold.hidden = !rows.length;
        if (!rows.length) return [help('none')];
        const kv = /** @type {any} */ (h('dm-kv')); kv.items = rows; return [kv];
      }
      function render() {
        if (s.gone) return;
        const error = h('p', { class: 'dm-error dm-small', role: 'alert', 'data-parts-error': '', hidden: s.error ? null : true, text: s.error });
        if (!s.model) { replace(el, s.error ? error : h('p', { class: 'dm-help dm-small', text: t('model.shape.reading') })); return; }
        if (o.look && o.look()) { replace(el, ...told(), error); return; }
        replace(el, h('h4', { text: t(key('made')) }), ...made(), h('h4', { text: t(key('named')) }), ...named(), error);
      }
      render();
      return { el, state: s, sync, choose, giveSet, givePart, freePart, destroy: () => { s.gone = true; el.remove(); } };
    }
    return { create, available, solidText };
  });
})();
