// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Portar (P-1782), one of Rördelar's: an element that lies in the file already gets the ports it lacks, IFC's IfcDistributionPort.
 *
 * - Efter klassen: the ports that IFC names for its class and kind (data/port-uses), on the sides of its body where they usually sit; the side
 *   clicked is its back. A pipe, a duct or a cable without ports gets one at each end. Ports it has are left as they are.
 * - Där jag klickar: one port at the point clicked on the body, whatever the element's class and form, with the kind, the system and the way chosen.
 *
 * A run of pipe can start at them at once (ui/bearbeta/pipe-tool, by `s.given`). What meets what in a whole file is proposed by analysis/network-mends instead.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/port-tool', ['ui/base', 'ui/basic', 'data/port-uses', 'data/pipe-run', 'data/run-line', 'data/insulation', 'ai/many-steps', 'ai/model-ops'], (base, basic, portUses, pipeRun, runLine, insulation, many, catalogue) => {
    const { t, i18n } = base;
    const WHICH = ['uses', 'one']; const MEDIA = Object.keys(pipeRun.KINDS); const FLOWS = ['SINK', 'SOURCE', 'SOURCEANDSINK', 'none'];
    const SEGMENT = /^IFC(PIPE|DUCT|CABLECARRIER|CABLE|FLOW)SEGMENT$/i; const KIND = /** @type {Record<string, string>} */ ({ PIPE: 'PIPE', DUCT: 'DUCT', CABLECARRIER: 'CABLECARRIER', CABLE: 'CABLE' });
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e4) / 1e4 + 0;
    const rowsOf = (/** @type {any} */ res) => (res[0] ? res[0].values : []);

    /**
     * The ports of a class on the sides of a body. @param {any[]} uses data/port-uses usesOf's @param {{min: number[], max: number[]}} box in the element's own axes @param {{axis: number, way: number}} side the one clicked; an
     *   upright one is the back @param {boolean} [round] a round body: only the middle of a side lies on it
     * @returns {Array<{args: any, way: number[]}>} create_port's args without `element`, and the way out there in the element's axes
     */
    function byClass(uses, box, side, round = false) {
      const back = side.axis < 2 ? [side.axis === 0 ? side.way : 0, side.axis === 1 ? side.way : 0] : [0, -1]; const out = [-back[0] + 0, -back[1] + 0]; const right = [out[1], -out[0] + 0];
      const long = (/** @type {number[]} */ d) => Math.abs(d[0]) * (box.max[0] - box.min[0]) + Math.abs(d[1]) * (box.max[1] - box.min[1]); const mid = [0, 1].map((k) => (box.min[k] + box.max[k]) / 2);
      const turned = (/** @type {number[]} */ p) => [right[0] * p[0] + out[0] * p[1], right[1] * p[0] + out[1] * p[1]];
      const steps = portUses.stepsOf(uses, { width: long(right), depth: long(out), height: box.max[2] - box.min[2], round, put: (p) => { const q = turned(p); return [mid[0] + q[0], mid[1] + q[1], box.min[2] + p[2]].map(tidy); } });
      const ways = /** @type {Record<string, number[]>} */ ({ back: [...back, 0], under: [0, 0, -1], top: [0, 0, 1], left: [-right[0] + 0, -right[1] + 0, 0], right: [...right, 0] });
      return steps.map((args, i) => ({ args, way: ways[uses[i].face] }));
    }
    /** The nearest point of a body's box and the way out there; `plan`: the point is seen from above, and the port sits halfway up. @param {{min: number[], max: number[]}} box @param {number[]} p @param {boolean} [plan] */
    function onBox(box, p, plan = false) {
      const side = insulation.sideOf(box, p, plan); const way = [0, 0, 0]; way[side.axis] = side.way; if (!plan) return { at: p.map(tidy), way };
      const at = p.map((v, k) => Math.min(box.max[k], Math.max(box.min[k], v))); at[side.axis] = side.way > 0 ? box.max[side.axis] : box.min[side.axis]; at[2] = (box.min[2] + box.max[2]) / 2; return { at: at.map(tidy), way };
    }
    /** The ends of a segment as ports. @param {any} line data/run-line's @param {any} place the element's own axes @param {string} typ */
    function atEnds(line, place, typ) {
      const list = line.stretches; const own = (/** @type {number[]} */ p) => insulation.inAxes(p, place); const way = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const d = own(b).map((v, k) => v - own(a)[k]); const l = Math.hypot(...d) || 1; return d.map((v) => v / l); };
      const kind = KIND[(SEGMENT.exec(typ) || ['', ''])[1].toUpperCase()] || null; const [first, last] = [list[0], list[list.length - 1]];
      return [['Start', first.a, way(first.b, first.a)], ['End', last.b, way(last.a, last.b)]].map(([name, at, out]) => ({ args: { name, flow_direction: null, predefined_type: kind, system_type: null, object_type: null, at: own(/** @type {any} */ (at)).map(tidy) }, way: /** @type {number[]} */ (out) }));
    }

    /** What the file says of an element: its class, its kind (its type's when it has none itself) and its ports' names. @param {string} datasetId @param {any} id */
    async function facts(datasetId, id) {
      const { net } = await D.require('analysis/network-checks').load(datasetId); const n = Number(id); const node = net.nodes.get(n); if (!node) return null;
      const { engine } = await D.require('data/datasets').ensureOpen(datasetId); const kindOf = (/** @type {any} */ text) => { const m = /\.([A-Z_0-9]+)\.\s*\)?\s*;?\s*$/.exec(String(text || '')); return m && m[1] !== 'NOTDEFINED' ? m[1] : ''; };
      const read = async (/** @type {number} */ x) => kindOf((rowsOf(await engine.exec(`select attribut from _entities where id = ${x}`))[0] || [])[0]); let kind = await read(n);
      if (!kind) for (const [text] of rowsOf(await engine.exec(`select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE' and (attribut like '%#${n},%' or attribut like '%#${n})%')`))) { const m = /#(\d+)\s*\)?\s*$/.exec(String(text || '')); if (m) kind = (await read(Number(m[1]))) || kind; }
      return { typ: String(node.typ), kind, names: node.ports.map((/** @type {any} */ p) => p.name), systems: Array.from(node.kinds) };
    }

    /** @param {any} kit form-tools' @param {any} o Rördelar's choices @param {{read?: (id: any) => Promise<any>, box?: (id: any, typ: string, place: any) => Promise<any>}} [from] where the facts and the body's box come from, for a test */
    function create(kit, o, from = {}) {
      const read = from.read || ((/** @type {any} */ id) => facts(kit.datasetId(), id)); const box = from.box || boxOf;
      const { s } = kit; Object.assign(o, { which: 'uses', medium: 'pipe', system: '', way: 'none' }); let turn = 0;
      /** @param {any} view @param {any} id @param {number} x @param {number} y */
      async function click(view, id, x, y) {
        const mine = ++turn; const hit = view.snapIn3d ? view.snapIn3d(x, y, { snap: false }) : null; const flat = hit ? null : kit.planPoint(view, x, y);
        const fail = (/** @type {string} */ key, /** @type {any} */ v) => { s.error = t('model.edit.fitting.port.' + key, v); };
        try {
          const [said, shape] = await Promise.all([read(id), kit.shapeOf(id)]); const place = shape && shape.placement; if (mine !== turn || s.tool !== 'fitting' || o.kind !== 'port') return;
          if (!said || !place || !(hit || flat)) fail('unread');
          else {
            const line = o.which === 'uses' && SEGMENT.test(said.typ) ? runLine.lineOf(shape) : null; let list = /** @type {any[]} */ ([]);
            if (line) { if (said.names.length) { fail('all'); kit.render(); return; } list = atEnds(line, place, said.typ); }
            else {
              const body = await box(id, said.typ, place); if (mine !== turn || s.tool !== 'fitting') return; if (!body) { fail('unread'); kit.render(); return; }
              const p = insulation.inAxes(hit ? hit.at : [...kit.world(flat).slice(0, 2), place.o[2]], place);
              if (o.which === 'one') list = [one(body, p, !hit, said)];
              else {
                const side = insulation.sideOf(body, p, !hit); const uses = portUses.usesOf(said.typ, said.kind, side.axis === 2 && side.way > 0); if (!uses.length) { fail('none', { cls: said.typ + (said.kind ? ' ' + said.kind : '') }); kit.render(); return; }
                const first = (shape.items || [])[0]; const round = !!(first && first.profile && (first.profile.round || first.profile.kind === 'circle')); list = byClass(uses, body, side, round).filter((/** @type {any} */ q) => !said.names.includes(q.args.name)); if (!list.length) { fail('all'); kit.render(); return; }
              }
            }
            give(view, id, list, place);
          }
        } catch (err) { s.error = String((/** @type {any} */ (err) && /** @type {any} */ (err).message) || err); }
        kit.render();
      }
      async function boxOf(/** @type {any} */ id, /** @type {string} */ typ, /** @type {any} */ place) {
        const original = await D.require('data/model').original(kit.datasetId()); const [body] = original ? await D.require('engines/ifc-said').bodies(original.bytes, [typ.toUpperCase()], { ids: [Number(id)] }) : [];
        return body ? insulation.boxOf(body.pos, place) : null;
      }
      function one(/** @type {any} */ box, /** @type {number[]} */ p, /** @type {boolean} */ plan, /** @type {any} */ said) {
        const got = onBox(box, p, plan); const n = said.names.length + waiting; const name = String(o.name || '').trim() || t('model.edit.fitting.port.name', { n: n + 1 });
        return { way: got.way, args: { name, flow_direction: o.way === 'none' ? null : o.way, predefined_type: pipeRun.KINDS[/** @type {'pipe'} */ (o.medium)].port, system_type: o.system || null, object_type: null, at: got.at } };
      }
      /** How many ports the tool has made in a row, for their names. */ let waiting = 0;
      /** The ports made in one change, and kept for a run to start at before the change set is applied. @param {any} view @param {any} id @param {any[]} list @param {any} place */
      function give(view, id, list, place) {
        const old = /^IFC2X3/i.test(kit.schema ? kit.schema() || '' : ''); const n = kit.ops ? kit.ops().length : 0;
        if (!kit.addAll(list.map((q) => ({ tool: 'create_port', args: Object.assign({ element: id }, q.args, old ? { predefined_type: null, system_type: null } : {}) })))) return;
        waiting += list.length; const made = Array.from(many.each(kit.ops ? kit.ops().slice(n) : [])).filter((/** @type {any} */ x) => x && x.tool === 'create_port' && x.ref); const model = (/** @type {number[]} */ v) => [0, 1, 2].map((k) => place.x[k] * v[0] + place.y[k] * v[1] + place.z[k] * v[2]);
        s.given = (s.given || []).concat(made.map((/** @type {any} */ x, /** @type {number} */ i) => ({ id: x.ref, at: model(list[i].args.at).map((v, k) => v + place.o[k]), dir: model(list[i].way), flow: list[i].args.flow_direction || '', system: list[i].args.system_type || '', kind: list[i].args.predefined_type || '', named: '' })));
        kit.letGo(view);
      }
      const attr = (/** @type {string} */ key) => ({ title: t(`model.edit.fitting.port.${key}.tip`), 'data-model-tools-form': 'fitting.port.' + key });
      const choose = (/** @type {string} */ key, /** @type {string[]} */ values, /** @type {(v: string) => string} */ say) => basic.select(t(`model.edit.fitting.port.${key}`), values.map((v) => ({ value: v, label: say(v) })), o[key], (/** @type {string} */ v) => { o[key] = v; if (key === 'medium') o.system = ''; s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const systemOf = (/** @type {string} */ v) => (!v ? t('model.edit.pipe.type.none') : i18n.has('model.edit.pipe.system.' + v) ? t('model.edit.pipe.system.' + v) : v.charAt(0) + v.slice(1).toLowerCase());
      /** The tool's options. @returns {any[]} */
      const fields = () => [choose('which', WHICH, (v) => t('model.edit.fitting.port.which.' + v)), ...(o.which === 'one' ? [choose('medium', MEDIA, (v) => t('model.edit.pipe.kind.' + v)), choose('system', ['', ...pipeRun.SYSTEMS[/** @type {'pipe'} */ (o.medium)]], systemOf), choose('way', FLOWS, (v) => t('model.edit.fitting.port.way.' + v)), kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-form': 'fitting.port.name' })] : []), sizes()];
      /** The sizes that the model's ports lack (set_port_sizes, P-2083); IFC2X3 has no place for them. */
      const sizes = () => (!catalogue.OPERATIONS.set_port_sizes || /^IFC2X3/i.test(kit.schema ? kit.schema() || '' : '') ? null : basic.button(Object.assign({ label: t('model.edit.fitting.port.sizes'), icon: 'ruler', size: 'sm',
        onClick: () => { s.error = ''; if (kit.addAll([{ tool: 'set_port_sizes', args: { ids: null } }])) kit.letGo(kit.view ? kit.view() : null); kit.render(); } }, attr('sizes'))));
      return { click, fields, step: () => 'model.edit.fitting.port.click.' + o.which };
    }
    return { WHICH, byClass, onBox, atEnds, facts, create };
  });
})();
