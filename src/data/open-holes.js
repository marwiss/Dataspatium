// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The holes in the walls when steps delete a door or a window: the opening is an object of its own, which the core leaves when what
 * filled it goes. As in the interface it goes along unless the call says that it stays (B-456), and the answer says which (P-3024). Read
 * from the file's own relations; one whose wall goes, that a later step names or that something else fills is let be, and so is every
 * opening that no deleted door or window stood in.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/open-holes', ['data/datasets', 'analysis/schedule'], (datasets, schedule) => {
    const refOf = (/** @type {any} */ v) => (v && v.r !== undefined ? Number(v.r) : null);
    /**
     * @param {string} datasetId @param {any[]} ops the steps in order @param {boolean} [withNamed] also those the step itself names with what was in them, with `goes`
     * @returns {Promise<Array<Array<{id: string, name: string, of: string, wall: string, fits: boolean, goes?: boolean}>>>} per step the openings it leaves: `id` the GlobalId, `of` what was in it, `wall` the element it goes through, `fits` whether a door or a window was in it
     */
    async function left(datasetId, ops, withNamed = false) {
      const none = ops.map(() => /** @type {any[]} */ ([])); const goes = (/** @type {any} */ op) => op.tool === 'delete_elements';
      if (!ops.some(goes)) return none;
      const { engine } = await datasets.ensureOpen(datasetId); const all = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const lines = (await all("select id, upper(typ), attribut from _entities where upper(typ) in ('IFCRELFILLSELEMENT', 'IFCRELVOIDSELEMENT', 'IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE')")).map((/** @type {any[]} */ r) => ({ id: Number(r[0]), cls: String(r[1]), a: schedule.argsOf(String(r[2] || '')) }));
      const fills = lines.filter((/** @type {any} */ x) => x.cls === 'IFCRELFILLSELEMENT').map((/** @type {any} */ x) => ({ opening: refOf(x.a[4]), fill: refOf(x.a[5]) })); if (!fills.length) return none;
      const hosts = new Map(lines.filter((/** @type {any} */ x) => x.cls === 'IFCRELVOIDSELEMENT').map((/** @type {any} */ x) => [refOf(x.a[5]), refOf(x.a[4])]));
      const openings = new Map(lines.filter((/** @type {any} */ x) => /^IFCOPENING/.test(x.cls)).map((/** @type {any} */ x) => [x.id, { id: String(x.a[0] || ''), name: String(x.a[2] || '') }]));
      const rows = await all('select id, guid, namn, typ from data'); const classes = new Map(rows.map((/** @type {any[]} */ r) => [Number(r[0]), String(r[3] || '')])); const own = new Map(rows.map((/** @type {any[]} */ r) => [String(r[1] || ''), Number(r[0])])); const names = new Map(rows.map((/** @type {any[]} */ r) => [Number(r[0]), String(r[2] || '')]));
      for (const [id, x] of openings) own.set(x.id, id);
      const idOf = (/** @type {any} */ v) => { const s = String(v).replace(/^#/, ''); return /^\d+$/.test(s) ? Number(s) : own.get(s) || null; };
      const gone = new Set(ops.filter(goes).flatMap((op) => (op.ids || []).map(idOf)));
      // A step after it that names the opening does something with it: closes it, or puts another door in it.
      const named = (/** @type {any} */ v, /** @type {string} */ guid, /** @type {number} */ id) => { const seen = (/** @type {any} */ x) => (x && typeof x === 'object' ? Object.values(x).some(seen) : typeof x === 'string' && (x === guid || x === '#' + id)); return seen(v) || [v.id, v.opening, v.into, ...(Array.isArray(v.ids) ? v.ids : [])].some((x) => typeof x === 'number' && x === id); };
      return ops.map((op, i) => (!goes(op) ? [] : (op.ids || []).flatMap((/** @type {any} */ v) => {
        const id = idOf(v); const fill = id === null ? null : fills.find((/** @type {any} */ x) => x.fill === id); const o = fill ? openings.get(fill.opening) : null; if (!o || !o.id) return [];
        const host = hosts.get(fill.opening); const itself = withNamed && op.ids.some((/** @type {any} */ x) => idOf(x) === fill.opening); if (gone.has(fill.opening) && !itself || gone.has(host) || !itself && ops.slice(i + 1).some((x) => named(x, o.id, fill.opening))) return [];
        // Another door or window in the same opening keeps it in use; a piece of wall in it goes with the last of them (P-2546).
        if (fills.some((/** @type {any} */ x) => x.opening === fill.opening && !gone.has(x.fill) && !/^IfcWall/i.test(classes.get(x.fill) || ''))) return [];
        return [{ id: o.id, name: o.name, of: names.get(/** @type {number} */ (id)) || '', wall: names.get(host) || '', fits: /^Ifc(Door|Window)/i.test(classes.get(/** @type {number} */ (id)) || ''), ...(itself ? { goes: true } : {}) }];
      })));
    }
    /**
     * The doors and windows that a step draws, with their hole, and a later one deletes: their ref names what stands in the hole and
     * nothing names the hole, so it stays, unless its wall goes too. One step may name the wall by its number and another by its
     * GlobalId (P-3278). @param {string} datasetId @param {any[]} ops @returns {Promise<string[][]>} per step the refs it deletes so
     */
    async function drawn(datasetId, ops) {
      const walls = new Map(); const bare = (/** @type {any} */ v) => String(v).replace(/^#/, ''); const idsOf = (/** @type {any} */ op) => /** @type {string[]} */ (op.tool === 'delete_elements' ? (op.ids || []).map(bare) : []);
      const hits = ops.map((op) => { if (op.tool === 'create_opening' && op.ref && (op.fill || op.type)) walls.set(String(op.ref), bare(op.wall_id)); return idsOf(op).filter((x) => walls.has(x)); });
      if (!hits.some((x) => x.length)) return hits;
      const all = new Set(ops.flatMap(idsOf)); const asked = new Set(hits.flat().map((x) => /** @type {string} */ (walls.get(x))).filter((x) => !all.has(x) && !walls.has(x) && !/^new-/.test(x)));
      if (asked.size) {
        const { engine } = await datasets.ensureOpen(datasetId);
        for (const wall of asked) { const r = await engine.exec('select id, guid from data where guid = ? or id = ?', [wall, /^\d+$/.test(wall) ? Number(wall) : -1]); if (r[0] && r[0].values.flat().some((/** @type {any} */ x) => all.has(String(x)))) all.add(wall); }
      }
      return hits.map((x) => x.filter((ref) => !all.has(/** @type {string} */ (walls.get(ref)))));
    }
    /**
     * The holes named in the steps that delete what stood in them, the last of them when there are several. A step whose call said keep
     * (`app.opening`), or that has no room for more, leaves them. @param {string} datasetId @param {any[]} ops the steps in order, whose `ids` grow
     * @param {any} [only] the one step to do it for @returns {Promise<Array<{gone: any[], stay: any[], drawn: string[]}>>} per step
     */
    async function take(datasetId, ops, only) {
      const lists = await left(datasetId, ops); const most = D.has('ai/model-ops') ? Number(D.require('ai/model-ops').LIMITS.max_ids) || 500 : 500;
      const kept = new Set(ops.flatMap((op, i) => (op.app && op.app.opening === 'keep' ? lists[i].map((x) => x.id) : []))); const seen = new Set();
      const made = await drawn(datasetId, ops); const out = ops.map((_op, i) => ({ gone: /** @type {any[]} */ ([]), stay: /** @type {any[]} */ ([]), drawn: made[i] }));
      for (let i = ops.length - 1; i >= 0; i--) {
        if (only && ops[i] !== only) continue;
        for (const x of lists[i]) {
          if (seen.has(x.id)) continue;
          seen.add(x.id);
          const goes = x.fits && !kept.has(x.id) && ops[i].ids.length + out[i].gone.length < most; (goes ? out[i].gone : out[i].stay).push(x);
        }
        if (out[i].gone.length) ops[i].ids = ops[i].ids.concat(out[i].gone.map((x) => x.id));
      }
      return out;
    }
    /** Steps that code made ({tool, args}), the same way, with the words for the person. @param {string} datasetId @param {any[]} steps @returns {Promise<{steps: any[], words: string[]}>} */
    async function wide(datasetId, steps) {
      const ops = steps.map((s) => { const a = (s && s.args) || {}; return { ...a, ids: Array.isArray(a.ids) ? a.ids : [], tool: String((s && s.tool) || ''), app: { opening: a.opening } }; });
      const got = await take(datasetId, ops);
      return { steps: steps.map((s, i) => (got[i].gone.length ? Object.assign({}, s, { args: Object.assign({}, s.args, { ids: ops[i].ids }) }) : s)), words: Array.from(new Set(got.map((x) => words(told(x))).filter(Boolean))) };
    }
    /** The same for the core's own steps as the operation ifc_changeset has them, one object a step; they are as they were when they cannot be read. @param {string} datasetId @param {string} text its `changes` @returns {Promise<{changes: string, words: string[]}>} */
    async function inText(datasetId, text) {
      let list; try { list = JSON.parse(text); } catch (_e) { list = null; }
      if (!Array.isArray(list) || !list.some((x) => x && x.tool === 'delete_elements')) return { changes: text, words: [] };
      const got = await wide(datasetId, list.map((x) => { const { tool, ...args } = x || {}; return { tool, args }; }));
      return { changes: JSON.stringify(got.steps.map((s, i) => { const { opening: _o, ...args } = s.args; return s.tool === 'delete_elements' ? { tool: s.tool, ...args } : list[i]; })), words: got.words };
    }
    const listed = (/** @type {any[]} */ holes) => `${holes.slice(0, 12).map((x) => `${x.name || 'the opening'} ${x.id}${x.wall ? ' in ' + x.wall : ''}`).join(', ')}${holes.length > 12 ? ' …' : ''}`;
    /** What a step's answer says of the holes that go with it, and of those it leaves with the step that takes them. @param {{gone: any[], stay: any[], drawn?: string[]}} got @returns {{note: string, next?: any, holes?: any[], openings_deleted?: any[], openings_drawn?: string[]}|null} */
    const told = ({ gone, stay, drawn = [] }) => (!gone.length && !stay.length && !drawn.length ? null : Object.assign({ note: [gone.length ? `the hole goes too: ${listed(gone)}; to leave it open, make the step with opening keep` : '',
      stay.length ? `the hole stays: ${listed(stay)}; to close the wall too, delete the opening as well: add it to ids, or take the step in next` : '',
      drawn.length ? `the hole drawn with ${drawn.join(', ')} in this same change stays in the wall; to have none, leave out both the step that draws it and this one` : ''].filter(Boolean).join('; ') },
    gone.length ? { openings_deleted: gone } : {}, stay.length ? { next: { tool: 'delete_elements', args: { ids: stay.map((x) => x.id), confirm: true } }, holes: stay } : {}, drawn.length ? { openings_drawn: drawn } : {}));
    const named = (/** @type {string} */ key, /** @type {any[]} */ holes) => (holes && holes.length ? D.t(key, { n: holes.length, names: D.require('ui/i18n').listOf(Array.from(new Set(holes.map((x) => x.wall || x.of || x.name || x.id))), 5) }) : '');
    /** The same for the person who approves it. @param {any} said what `told` answered, or a step with it @returns {string} */
    const words = (said) => (said ? [named('holes.gone', said.openings_deleted), named('holes.stay', said.holes), (said.openings_drawn || []).length ? D.t('holes.drawn', { n: said.openings_drawn.length }) : ''].filter(Boolean).join(' ') : '');
    /** What the person reads at each step of a change set as it stands, in the approval's own words, '' where no hole is concerned; the steps are not changed (P-3277). @param {string} datasetId @param {any[]} ops @returns {Promise<string[]>} */
    async function said(datasetId, ops) {
      const lists = await left(datasetId, ops, true); const made = await drawn(datasetId, ops); const seen = new Set();
      const own = lists.map((list) => list.filter((x) => !seen.has(x.id) && seen.add(x.id)));
      return own.map((list, i) => words(told({ gone: list.filter((x) => x.goes), stay: list.filter((x) => !x.goes), drawn: made[i] })));
    }
    return { left, take, wide, inText, told, words, said };
  });
})();
