// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A redraw that one change does not hold (P-2244). It is reckoned whole, by the road as it was, and what did not fit is given again once
 * the first steps are in the file: the steps say where each thing is to be and not how far it moves, so what the file already has is left
 * out and nothing is moved twice. It is remembered by the model and the line's GlobalId, with the app's settings so that it is there after
 * a restart too, until the file has all of it or the line is changed again.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/redraw-rounds', ['platform/storage/idb', 'data/road-redraw'], (idb, redraw) => {
    const KEEP = 'lineredraw.rest:'; const NEAR = 0.002; const POINTS = 40;
    const held = /** @type {Map<string, any>} */ (new Map());
    /** A model's key is its dataset's id and when it was saved. */
    const nameOf = (/** @type {string} */ key, /** @type {string} */ guid) => key.split(':')[0] + ':' + guid;
    const targets = (/** @type {any} */ args) => (args.ids || [args.id === undefined ? args.part : args.id]).map(String);
    const eventsOf = (/** @type {any[]} */ events) => JSON.stringify(events.map((x) => [x.kind, Number(Number(x.distance).toFixed(3)), x.side, Number(Number(x.value).toFixed(6)), x.transition || '']).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)));
    const placesOf = (/** @type {any} */ line) => Array.from({ length: POINTS + 1 }, (_v, i) => { const p = line.at(line.length * i / POINTS); return [p.x, p.y, p.z || 0]; });
    const close = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < NEAR);

    /** Whether the file has what a step says. @param {any} step @param {any} things data/ifc-details' followers @param {any} plan the redraw reckoned from the file as it is */
    function done(step, things, plan) {
      const { tool, args } = step; const [id] = targets(args); const of = (/** @type {any[]} */ list, /** @type {string} */ guid) => list.find((x) => x.guid === guid);
      if (tool === 'edit_sections') { const x = of(things.swept, id); const n = args.sections.length - 1; return !x || (Math.abs(x.sections[0].at - args.sections[0].distance) < NEAR && Math.abs(x.sections[x.sections.length - 1].at - args.sections[n].distance) < NEAR && args.sections.every((/** @type {any} */ y) => { const pts = redraw.outlineAt(x, y.distance); return pts.length === y.outline.length && pts.every((p, i) => close(p, [y.outline[i][0] + x.off[0], y.outline[i][1] + x.off[1]])); })); }
      if (tool === 'place_along') return targets(args).every((guid, i) => { const x = of(things.placed, guid); return !x || close([x.distance, x.lateral, x.vertical], [args.distance + i * (args.spacing || 0), args.offset_lateral || 0, args.offset_vertical || 0]); });
      if (tool === 'edit_surface_feature') { const x = of(things.features, id); return !x || (!!x.faces && x.faces.length === args.faces.length && x.faces.every((/** @type {any} */ f, /** @type {number} */ i) => f.length === args.faces[i].length && close(f[0], args.faces[i][0]))); }
      if (tool === 'edit_surface_layer') { const x = of(things.layers || [], id); return !x || (x.points.length === args.surface.points.length && x.points.every((/** @type {number[]} */ p, /** @type {number} */ i) => close(p, args.surface.points[i]))); }
      if (tool === 'mark_junction') { const x = of(things.marks || [], id); const order = (/** @type {number[]} */ list) => list.slice().sort((a, b) => a - b); return !x || close(order(x.at), order(args.lines.map((/** @type {any} */ y) => y.distance))); }
      if (tool === 'set_properties' || tool === 'remove_properties') { const x = of(things.pavements, id); return !x || args.properties.every((/** @type {any} */ p) => { const v = (p.name || p) === 'NominalWidth' ? x.width : x.slope; return tool === 'remove_properties' ? v === null || v === undefined : typeof v === 'number' && Math.abs(v - p.value) < 1e-4; }); }
      return !plan.steps.some((/** @type {any} */ x) => x.tool === tool && targets(x.args)[0] === id);
    }

    /** Remembers a redraw that does not fit. @param {{key: string, guid: string, plan: any, things: any, now: any, events: any[]}} o plan: with all its steps */
    function remember(o) {
      const names = new Map(['swept', 'placed', 'features', 'pavements'].flatMap((k) => (o.things[k] || []).map((/** @type {any} */ x) => [String(x.id), x.guid]))); const named = (/** @type {any} */ id) => names.get(String(id)) || id;
      const rest = { places: placesOf(o.now), events: eventsOf(o.events), steps: o.plan.steps.map((/** @type {any} */ x) => ({ tool: x.tool, args: Object.assign({}, x.args, x.args.ids ? { ids: x.args.ids.map(named) } : x.args.id === undefined ? {} : { id: named(x.args.id) }) })), follows: o.plan.follows.map((/** @type {any} */ x) => Object.assign({}, x, { id: named(x.id) })) };
      const name = nameOf(o.key, o.guid); held.set(name, rest); void idb.setSetting(KEEP + name, rest).catch((/** @type {any} */ err) => D.log('redraw-rounds', err));
    }
    /** @param {string} name */
    function forget(name) { held.delete(name); void idb.deleteSetting(KEEP + name).catch((/** @type {any} */ err) => D.log('redraw-rounds', err)); }
    /** What was remembered of a line before the app was started anew. @param {string} key @param {string} guid */
    async function recall(key, guid) {
      const name = nameOf(key, guid); if (!guid || held.has(name)) return;
      const rest = await idb.getSetting(KEEP + name, null).catch(() => null); if (rest && !held.has(name)) held.set(name, rest);
    }
    /** Whether something is left of a model's redraw. @param {string} key */
    const any = (key) => { const [own] = key.split(':'); return Array.from(held.keys()).some((x) => x.split(':')[0] === own); };

    /**
     * The plan, or what is left of the one before it. @param {{key: string, guid: string, plan: any, things: any, now: any, events: any[], ops: any[]}} o plan: reckoned from the file as it is; ops: the steps that wait
     * @returns {any} a plan as data/road-redraw's, with `left` true for the rest of an earlier one
     */
    function resumed(o) {
      const name = nameOf(o.key, o.guid); const rest = held.get(name); if (!rest) return o.plan;
      const places = placesOf(o.now); if (eventsOf(o.events) !== rest.events || places.some((p, i) => !close(p, rest.places[i]))) {
        if (!o.ops.some((op) => op.tool === 'edit_alignment' || op.tool === 'set_line_events')) { forget(name); return o.plan; }
        // A line changed anew while the rest waits: the file's road is partly the one it was, so the rest is to be taken first.
        const n = rest.steps.filter((/** @type {any} */ x) => done(x, o.things, o.plan)).length; return n && n < rest.steps.length ? Object.assign({}, o.plan, { steps: [], follows: [], stays: [], error: 'rest', distance: null }) : o.plan;
      }
      const all = rest.steps.filter((/** @type {any} */ x) => !done(x, o.things, o.plan)); if (!all.length) { forget(name); return o.plan; }
      const named = new Set(o.ops.flatMap((op) => (op.ids || (op.id === undefined ? (op.part === undefined ? [] : [op.part]) : [op.id])).map((/** @type {any} */ v) => op.tool + ':' + v))); const own = idsOf(o.things);
      const steps = all.filter((/** @type {any} */ x) => !targets(x.args).every((v) => named.has(x.tool + ':' + v) || named.has(x.tool + ':' + own.get(v)) || named.has('delete_elements:' + v) || named.has('delete_elements:' + own.get(v))));
      const waits = new Set(steps.flatMap((/** @type {any} */ x) => targets(x.args)));
      const crossing = steps.some((/** @type {any} */ x) => /^(edit_surface_layer|mark_junction)$/.test(x.tool));
      return { steps, follows: rest.follows.filter((/** @type {any} */ x) => waits.has(String(x.id)) || (x.kind === 'junction' && crossing) || (x.kind === 'turnout' && steps.some((/** @type {any} */ y) => y.tool === 'edit_alignment'))), stays: crossing ? o.plan.stays.filter((/** @type {any} */ x) => !/^junction/.test(x.why)) : o.plan.stays, error: '', distance: null, left: true };
    }
    const idsOf = (/** @type {any} */ things) => new Map(['swept', 'placed', 'features', 'pavements'].flatMap((k) => (things[k] || []).map((/** @type {any} */ x) => [x.guid, String(x.id)])));
    return { remember, recall, resumed, any, forget };
  });
})();
