// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two of ui/bearbeta/form-tools' tools, for installations:
 *
 * - Isolera (P-1603): the pipe or the duct clicked, its whole run or its whole system gets insulation of a thickness, a part of its own
 *   round each (IfcCovering INSULATION) that the core lets follow the part. What is insulated already gets the new thickness.
 * - Betjäningsutrymme (P-1604): the side clicked of an appliance gets a space before it that is to be free, IFC's representation
 *   'Clearance', which Kollisioner checks (analysis/clash). It is no element and is not drawn as one.
 *
 * Both need core 1.92.0, whose newest operation is set_clearance: before it neither is offered.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/insulate-tool', ['ui/base', 'ui/basic', 'data/insulation'], (base, basic, insulation) => {
    const { t, i18n } = base;
    const NEWER = { insulate: 'set_clearance', servicespace: 'set_clearance' };
    const ICONS = { insulate: 'pipe-sleeve', servicespace: 'free-around' };
    const WAYS = ['set', 'none'];
    const is = (/** @type {string} */ name) => Object.prototype.hasOwnProperty.call(NEWER, name);
    const typed = (/** @type {any} */ v) => { const x = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
    const named = (/** @type {string} */ material, /** @type {number} */ thickness) => t('model.edit.insulate.type', { material, mm: i18n.formatNumber(Math.round(thickness * 1000)) });
    /** The steps that insulate parts, also those that wait (refs), for a tool that draws them. @param {any[]} refs @param {{thickness: number, material?: string, name?: string, type?: string|null, own?: Map<any, number[]>}} o data/insulation stepsFor's */
    const stepFor = (refs, o) => insulation.stepsFor(refs, o, named);

    /** @param {any} kit form-tools' */
    function create(kit) {
      const { s } = kit;
      const st = { insulate: { extent: 'part', thickness: 0.05, material: '', name: '' }, servicespace: { way: 'set', out: 1, more: 0, height: '' } };
      /** What is read now, so that a click on another part meanwhile does not end in the first one's place. */ let turn = 0;
      const failed = (/** @type {any} */ err) => { s.error = String((err && err.message) || err); };

      /** @param {any} view @param {any} id the element clicked @param {number} x @param {number} y */
      function click(view, id, x, y) {
        if (s.tool === 'insulate') void insulate(view, kit.marked().length > 1 && kit.marked().some((/** @type {any} */ m) => String(m) === String(id)) ? kit.marked().slice() : [id]);
        else void space(view, id, x, y);
      }
      /** @param {any} view @param {any[]} ids */
      async function insulate(view, ids) {
        const mine = ++turn; const o = Object.assign({}, st.insulate);
        const taken = ids.filter((id) => !view.typeOf || insulation.TAKES.test(String(view.typeOf(id) || '')));
        if (!taken.length) s.error = t('model.edit.insulate.pick');
        else if (!(o.thickness > 0)) s.error = t('model.edit.insulate.thickness.needed');
        else {
          try {
            const got = await insulation.read(kit.datasetId());
            if (s.tool !== 'insulate' || mine !== turn) return;
            const parts = insulation.partsOf(got, taken, o.extent);
            if (kit.addAll(stepFor(parts.length ? parts : taken, Object.assign(o, { own: got.own })))) kit.letGo(view);
          } catch (err) { failed(err); }
        }
        kit.render();
      }
      /** The space before the side of the element that was clicked: in 3D the side under the pointer, from above the nearest upright one. */
      async function space(/** @type {any} */ view, /** @type {any} */ id, /** @type {number} */ x, /** @type {number} */ y) {
        const mine = ++turn; const o = Object.assign({}, st.servicespace); const height = typed(o.height);
        if (o.way === 'none') { if (kit.add('set_clearance', { id, box: null, name: null })) kit.letGo(view); kit.render(); return; }
        const hit = view.snapIn3d ? view.snapIn3d(x, y, { snap: false }) : null; const flat = hit ? null : kit.planPoint(view, x, y);
        try {
          const [shape, original] = await Promise.all([kit.shapeOf(id), D.require('data/model').original(kit.datasetId())]);
          const place = shape && shape.placement; const type = String((view.typeOf && view.typeOf(id)) || (shape && shape.type) || '').toUpperCase();
          const [body] = place && original ? await D.require('engines/ifc-said').bodies(original.bytes, [type], { ids: [Number(id)] }) : [];
          if (s.tool !== 'servicespace' || mine !== turn) return;
          if (!body || !(hit || flat)) s.error = t('model.edit.servicespace.nobody');
          else {
            const box = insulation.boxOf(body.pos, place); const p = hit ? hit.at : [...kit.world(flat).slice(0, 2), place.o[2]];
            const side = insulation.sideOf(box, insulation.inAxes(p, place), !hit);
            if (kit.add('set_clearance', { id, box: insulation.spaceAt(box, side, { out: o.out, more: o.more, height: height !== null && height > 0 ? height : null }), name: null })) kit.letGo(view);
          }
        } catch (err) { failed(err); }
        kit.render();
      }
      /** What is chosen when Isolera is taken is insulated at once. @param {any[]} ids @param {any} view */
      function take(ids, view) { if (s.tool !== 'insulate') return false; void insulate(view || {}, ids.slice()); return true; }

      const attr = (/** @type {string} */ key, /** @type {any} */ more) => Object.assign({ title: t(`model.edit.${s.tool}.${key}.tip`), 'data-model-tools-form': `${s.tool}.${key}` }, more || {});
      const label = (/** @type {string} */ key) => t(`model.edit.${s.tool}.${key}`);
      const choose = (/** @type {any} */ o, /** @type {string} */ key, /** @type {string[]} */ values) => basic.select(label(key), values.map((v) => ({ value: v, label: label(key + '.' + v) })), o[key], (/** @type {string} */ v) => { o[key] = v; s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const num = (/** @type {any} */ o, /** @type {string} */ key, /** @type {any} */ more, /** @type {any} */ zero) => kit.num(label(key), o[key], attr(key, more), (/** @type {number} */ v) => { o[key] = v; }, zero);
      /** The tool's options. @returns {any[]} */
      function fields() {
        if (s.tool === 'insulate') {
          const o = st.insulate;
          return [choose(o, 'extent', insulation.EXTENTS), num(o, 'thickness', { step: '0.01' }), kit.textField(label('material'), o, 'material', attr('material')), kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-form': 'insulate.name' })];
        }
        const o = st.servicespace; const set = o.way === 'set';
        return [choose(o, 'way', WAYS), ...(set ? [num(o, 'out', { step: '0.1' }), num(o, 'more', { step: '0.1' }, true), kit.optionalNumber(label('height'), o, 'height', attr('height'))] : [])];
      }
      const step = () => (s.tool === 'servicespace' && st.servicespace.way === 'none' ? 'model.edit.servicespace.remove' : `model.edit.${s.tool}.pick`);
      /** The choices made, for the line at the bottom of the view. */
      const choices = () => (s.tool === 'insulate' ? [label('extent.' + st.insulate.extent), `${label('thickness')} ${i18n.formatNumber(st.insulate.thickness)}`] : [label('way.' + st.servicespace.way)]);
      return { state: st, click, take, fields, step, choices };
    }
    return { NEWER, ICONS, is, named, stepFor, create };
  });
})();
