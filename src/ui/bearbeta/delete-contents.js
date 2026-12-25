// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What becomes of the contents when a site, a building, a storey, a space, another spatial element or an assembly is deleted (core
 * 1.56.0, delete_elements' `contents` and `container`): the core refuses a deletion that would leave something without a container, so
 * Ta bort asks first. `contentsOf` reads from the model's structures (data/ifc-step `structures`) what the object holds, how much is
 * under it all the way down and where IFC lets it go; the nearest container stands first, as the core reckons it: a space's own
 * storey, for a storey the one of its building nearest in height, else what the object lies in. A building's storeys have no nearest
 * building, so one is chosen. Null, and no question, when nothing would lose its container: what goes along anyway (a space's
 * coverings, ports) and the parts of a stair, a roof or a curtain wall, which are the thing itself, are not asked about.
 * A door or a window leaves its hole (P-1624): `holesOf` finds the openings that nothing else fills, and `askHoles` says so and lets the
 * person choose, with the hole going along from the start. The last flight of a stair or a ramp leaves it without a shape (G389): `emptied`
 * finds it, and `askWhole` asks whether it goes too.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/delete-contents', ['ui/base', 'ui/overlays', 'data/ifc-structure-rules', 'data/federation'], (base, overlays, rules, fed) => {
    const { h, t, i18n } = base;
    const HOLDERS = /^Ifc(Site|Building|BuildingStorey|Space|SpatialZone|ExternalSpatialElement|ElementAssembly|Facility\w*|Bridge(Part)?|Road(Part)?|Railway(Part)?|Marine(Facility|Part))$/i;
    /** Whether a class can hold something that needs a container of its own. @param {string} cls */
    const holds = (cls) => HOLDERS.test(String(cls || ''));
    const nameOf = (n) => (n && (n.n || n.c)) || '';

    /**
     * @typedef {{name: string, cls: string, count: number, classes: string, planned: number, nearest: string|null, targets: Array<{value: string, label: string}>, taken: string[]}} Contents
     * count: everything under the object; classes: the same by class, the most first; planned: what the change set makes there;
     * nearest: the value of the target preselected ('' is the core's own nearest, a whole's outer whole), null when one must be
     * chosen; targets: where it may go, their values delete_elements' `container`; taken: the buildings left out, which have a
     * storey of the same name already.
     */
    /**
     * @param {any} read data/ifc-step `structures`, or a federation's @param {number} id
     * @param {any[]} [ops] the change set's steps: what they delete is not asked about, what they make there is counted
     * @returns {Contents|null}
     */
    function contentsOf(read, id, ops = []) {
      const nodes = (read && read.nodes) || {}; const node = nodes[id];
      if (!node || !holds(node.c)) return null;
      const down = new Map(); const up = new Map();
      const link = (p, c) => { if (!down.has(p)) down.set(p, new Set()); down.get(p).add(c); if (!up.has(c)) up.set(c, p); };
      const isPort = (c) => /^Ifc(Distribution)?Port$/i.test((nodes[c] || {}).c || '');
      for (const [p, c, note] of (read.structures || {}).spatial || []) if (note !== 'referenced') link(p, c);
      for (const [p, c] of (read.structures || {}).nesting || []) if (!isPort(c)) link(p, c);
      const under = (from) => { const out = new Set(); const stack = [from]; while (stack.length) for (const c of down.get(stack.pop()) || []) if (!out.has(c) && c !== from) { out.add(c); stack.push(c); } return out; };
      // What earlier steps take away or move out is not there any more.
      const gone = new Set();
      const byGuid = new Map(Object.entries(nodes).filter(([, n]) => n.g).map(([k, n]) => [n.g, Number(k)]));
      for (const op of ops) {
        if (op.tool !== 'delete_elements') continue;
        for (const x of op.ids || []) {
          const key = typeof x === 'number' ? x : byGuid.get(x);
          if (key === undefined) continue;
          if (op.contents === 'delete') under(key).forEach((c) => gone.add(c));
          gone.add(key);
        }
      }
      const space = /^IfcSpace$/i.test(node.c);
      const own = Array.from(down.get(id) || []).filter((c) => !gone.has(c) && nodes[c] && !(space && /^IfcCovering$/i.test(nodes[c].c)));
      const makes = (op) => /^create_/.test(op.tool) && [op.storey, op.container].some((x) => typeof x === 'string' && node.n && (x === node.n || x.endsWith('/' + node.n)));
      const planned = node.s ? ops.filter(makes).length : 0;
      if (!own.length && !planned) return null;
      const all = new Set(own); own.forEach((c) => under(c).forEach((x) => { if (!gone.has(x)) all.add(x); }));
      const tally = new Map(); all.forEach((c) => { const cls = (nodes[c] || {}).c; if (cls) tally.set(cls, (tally.get(cls) || 0) + 1); });
      const classes = Array.from(tally).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      // Where it may go: elements in any spatial structure element, a spatial element where IFC puts its class.
      const schema = rules.schemaOf(read.schema) || 'IFC4';
      const below = own.filter((c) => nodes[c].s); const inside = own.length > below.length || !below.length;
      const inIt = under(id);
      const slot = fed.split(id).slot;
      const fits = (k) => {
        const n = nodes[k];
        if (!n.s || k === id || !n.g || gone.has(k) || inIt.has(k) || fed.split(k).slot !== slot) return false;
        if (inside && /^Ifc(Project|SpatialZone)$/i.test(n.c)) return false;
        // IFC lets a storey be part of a storey, but a building's storeys belong in a building.
        if (/^IfcBuilding$/i.test(node.c) && /^IfcBuildingStorey$/i.test(n.c) && below.some((c) => /^IfcBuildingStorey$/i.test(nodes[c].c))) return false;
        return below.every((c) => rules.allows(schema, n.c, nodes[c].c, 'aggregates'));
      };
      const storeys = new Set(below.filter((c) => /^IfcBuildingStorey$/i.test(nodes[c].c)).map((c) => String(nodes[c].n || '').trim().toLowerCase()));
      const taken = [];
      const found = Object.keys(nodes).map(Number).filter((k) => Number.isFinite(k) && fits(k)).filter((k) => {
        if (!storeys.size || !Array.from(down.get(k) || []).some((c) => nodes[c] && /^IfcBuildingStorey$/i.test(nodes[c].c) && storeys.has(String(nodes[c].n || '').trim().toLowerCase()))) return true;
        taken.push(nameOf(nodes[k]));
        return false;
      });
      // The container by its name where only it has that name, so that the step reads well in Ändringar; else by its GlobalId.
      const names = new Map(); for (const n of Object.values(nodes)) if (n.s && n.n) names.set(n.n.trim().toLowerCase(), (names.get(n.n.trim().toLowerCase()) || 0) + 1);
      const plain = (s) => !!s && s === s.trim() && s.length <= 200 && !/^(\d+|new-\d+|project|[0-9A-Za-z_$]{22})$/i.test(s) && !s.includes('/');
      const valueOf = (k) => (plain(nodes[k].n) && names.get(nodes[k].n.trim().toLowerCase()) === 1 ? nodes[k].n : nodes[k].g);
      const labelOf = (k) => { const above = nodes[up.get(k)]; return (above && above.s && !/^Ifc(Project|Site)$/i.test(above.c) && above.file === undefined ? nameOf(above) + ' / ' : '') + nameOf(nodes[k]) + (nodes[k].n ? ` (${nodes[k].c})` : ''); };
      const parent = up.get(id); let near = parent;
      if (/^IfcBuildingStorey$/i.test(node.c)) {
        const gap = (k) => Math.round(Math.abs(Number(nodes[k].z) - Number(node.z)) * 1e6);
        const beside = Array.from(down.get(parent) || []).filter((k) => found.includes(k) && /^IfcBuildingStorey$/i.test(nodes[k].c) && Number.isFinite(gap(k)));
        near = beside.sort((a, b) => gap(a) - gap(b) || nodes[a].z - nodes[b].z)[0] || parent;
      }
      const targets = found.map((k) => ({ k, value: valueOf(k), label: labelOf(k) }))
        .sort((a, b) => Number(b.k === near) - Number(a.k === near) || Number(/^IfcSpace$/i.test(nodes[a.k].c)) - Number(/^IfcSpace$/i.test(nodes[b.k].c)));
      let nearest = targets[0] && targets[0].k === near ? targets[0].value : null;
      const list = targets.map(({ value, label }) => ({ value, label }));
      // An assembly in another whole: its parts go to that whole, which only the core's own nearest container is.
      if (!node.s && nodes[parent] && !nodes[parent].s) { nearest = ''; list.unshift({ value: '', label: labelOf(parent) }); }
      return { name: nameOf(node), cls: node.c, count: all.size, classes: classes.slice(0, 6).map(([c, n]) => `${i18n.formatNumber(n)} ${c}`).join(', ') + (classes.length > 6 ? ' …' : ''), planned, nearest, targets: list, taken };
    }

    /**
     * The dialog: delete it with its contents, or move them, the nearest container preselected.
     * @param {Contents} c @returns {Promise<{contents: 'delete'|'move', container?: string}|null>} null when nothing is to be deleted
     */
    async function ask(c) {
      const n = i18n.formatNumber;
      const body = h('div', { class: 'dm-stack-sm', 'data-delete-contents': String(c.count) },
        h('p', { text: t('model.delete.contents.text', { name: c.name, cls: c.cls, n: n(c.count), classes: c.classes }) }));
      if (!c.count) body.replaceChildren();
      if (c.planned) body.append(h('p', { class: 'dm-help dm-small', 'data-delete-contents-planned': String(c.planned), text: t('model.delete.contents.planned', { n: n(c.planned), name: c.name }) }));
      const sel = /** @type {any} */ (h('dm-select', { label: t('model.delete.contents.to'), 'data-delete-contents-to': '' }));
      sel.options = (c.nearest === null ? [{ value: '-', label: t('model.delete.contents.choose') }] : []).concat(c.targets.map((x, i) => ({ value: x.value, label: i === 0 && c.nearest !== null ? t('model.delete.contents.nearest', { name: x.label }) : x.label })));
      sel.value = c.nearest === null ? '-' : c.nearest;
      if (c.targets.length) body.append(sel, h('p', { class: 'dm-help dm-small', text: t('model.delete.contents.stays') }));
      else body.append(h('p', { class: 'dm-help dm-small', 'data-delete-contents-none': '', text: t('model.delete.contents.none') }));
      if (c.taken.length) body.append(h('p', { class: 'dm-help dm-small', 'data-delete-contents-taken': String(c.taken.length), text: t('model.delete.contents.taken', { names: c.taken.join(', ') }) }));
      /** @type {any[]} */ const actions = [{ label: t('common.cancel'), value: null }, { label: t('model.delete.contents.all'), variant: 'danger', value: 'delete' }];
      if (c.targets.length) actions.push({ label: t('model.delete.contents.move'), variant: 'primary', value: 'move', primary: true });
      const answer = overlays.dialog.open({ title: t('model.delete.contents.title', { name: c.name }), body, actions });
      const dlg = body.closest('dialog'); const move = dlg && dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"]');
      const stand = () => { if (move) { if (sel.value === '-') move.setAttribute('disabled', ''); else move.removeAttribute('disabled'); } };
      sel.addEventListener('change', stand); stand();
      const how = await answer;
      if (how === 'delete') return { contents: 'delete' };
      if (how !== 'move' || sel.value === '-') return null;
      return sel.value ? { contents: 'move', container: sel.value } : { contents: 'move' };
    }
    /** Whether a class is a flight of a stair or a ramp. @param {string} cls */
    const isFlight = (cls) => /^Ifc(Stair|Ramp)Flight$/i.test(String(cls || ''));
    /**
     * The stair or the ramp that is left without a flight when this one goes (G389), asked at the last of its flights deleted together.
     * @param {any} read data/ifc-step `structures` @param {number} id @param {number[]} [along] all that is deleted now @param {any[]} [ops] the change set's steps
     * @returns {{id: number, name: string, ramp: boolean}|null}
     */
    function emptied(read, id, along = [], ops = []) {
      const nodes = (read && read.nodes) || {}; if (!nodes[id] || !isFlight(nodes[id].c)) return null;
      const spatial = ((read.structures || {}).spatial || []).filter((/** @type {any[]} */ x) => x[2] !== 'referenced'); const up = spatial.find((/** @type {any[]} */ x) => x[1] === id); const whole = up && nodes[up[0]];
      if (!whole || !/^Ifc(Stair|Ramp)$/i.test(whole.c)) return null;
      const gone = new Set(ops.filter((op) => op.tool === 'delete_elements').flatMap((op) => op.ids || []).map(String)); const has = (/** @type {number} */ k) => gone.has(String(k)) || gone.has(String(nodes[k].g));
      if (has(up[0]) || along.map(Number).includes(up[0])) return null;
      const flights = spatial.filter((/** @type {any[]} */ x) => x[0] === up[0] && nodes[x[1]] && isFlight(nodes[x[1]].c) && !has(x[1])).map((/** @type {any[]} */ x) => x[1]); const now = along.map(Number).filter((k) => flights.includes(k)); if (!now.includes(id)) now.push(id);
      return flights.every((/** @type {number} */ k) => now.includes(k)) && now[now.length - 1] === id ? { id: up[0], name: whole.n || '#' + up[0], ramp: /Ramp/i.test(whole.c) } : null;
    }
    /** @param {{id: number, name: string, ramp: boolean}} whole @returns {Promise<any>} what delete_elements takes: the whole, or {} for the flight alone; null when nothing is to be deleted */
    async function askWhole(whole) {
      const body = h('div', { class: 'dm-stack-sm', 'data-delete-whole': String(whole.id) }, h('p', { text: t('model.delete.whole.text', { name: whole.name }) }));
      const how = await overlays.dialog.open({ title: t(whole.ramp ? 'model.delete.whole.title.ramp' : 'model.delete.whole.title'), body, actions: [{ label: t('common.cancel'), value: null }, { label: t('model.delete.whole.part'), value: 'part' }, { label: t(whole.ramp ? 'model.delete.whole.go.ramp' : 'model.delete.whole.go'), variant: 'danger', value: 'whole', primary: true }] });
      return how === 'whole' ? { ids: [whole.id] } : how === 'part' ? {} : null;
    }
    /** Whether a class stands in a hole of its own. @param {string} cls */
    const fills = (cls) => /^Ifc(Door|Window)/i.test(String(cls || ''));
    /**
     * The openings left empty when these elements go: those that only they fill. @param {Array<[number, number]>} rels opening and what fills it
     * @param {number[]} ids @param {number[]} [gone] what the change set deletes already @returns {number[]}
     */
    function holesOf(rels, ids, gone = []) {
      const go = new Set(ids.concat(gone).map(Number)); const own = new Set(ids.map(Number));
      const left = new Set(rels.filter(([, e]) => !go.has(e)).map(([o]) => o));
      return Array.from(new Set(rels.filter(([o, e]) => own.has(e) && !left.has(o) && !go.has(o)).map(([o]) => o)));
    }
    /** @param {number[]} holes @returns {Promise<number[]|null>} the holes that go along, none when they stay; null when nothing is to be deleted */
    async function askHoles(holes) {
      const n = holes.length; const along = /** @type {any} */ (h('dm-switch', { label: t('model.delete.holes.along', { n }), checked: '', 'data-delete-holes-along': '' }));
      const body = h('div', { class: 'dm-stack-sm', 'data-delete-holes': String(n) }, h('p', { text: t('model.delete.holes.text', { n }) }), along);
      const ok = await overlays.dialog.open({ title: t('model.delete.holes.title', { n }), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('model.delete.holes.go'), variant: 'danger', value: true, primary: true }] });
      return ok ? (along.checked ? holes : []) : null;
    }
    return { holds, contentsOf, ask, isFlight, emptied, askWhole, fills, holesOf, askHoles };
  });
})();
