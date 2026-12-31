// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rooms after a merge of two versions (P-259): where both sides changed what bounds a room, neither side's boundary surfaces
 * (IfcRelSpaceBoundary) are right in the merged model, though the merge itself is clean. data/ifc-merge says what each side touched
 * (`touched`); here the elements' bodies in the merged file say which rooms lie next to both sides' changes, and those rooms'
 * surfaces are worked out anew by the core as a step of its own that can be undone: naming a room what it is already called makes
 * the core go through its boundaries. A wall of one side straight through a room of the other's is pointed out: the room has to be
 * divided by the person.
 * The quantities measured on a form both sides changed (P-3108) are worked out in the same step: a wall one made lower and one put a door
 * in has a net area that neither side wrote. The merged body tells whether the stated volume holds; where it does not, the core measures the element anew.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/merge-rooms', ['data/datasets'], (datasets) => {
    /** How near a room a changed element lies to bound it, in metres (the core's BOUND_TOUCH, with the engines' rounding). */
    const NEAR = 0.05;
    /** The types whose bodies are read. */
    const TYPES = ['IFCSPACE', 'IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCWALLELEMENTEDCASE', 'IFCSLAB', 'IFCSLABSTANDARDCASE', 'IFCDOOR', 'IFCDOORSTANDARDCASE', 'IFCWINDOW', 'IFCWINDOWSTANDARDCASE', 'IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE', 'IFCVIRTUALELEMENT'];

    /** A body's enclosing box [x0, y0, z0, x1, y1, z1]. @param {{pos: ArrayLike<number>}} body */
    function boxOf(body) {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 2 < body.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = body.pos[i + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
      return b;
    }
    /** The volume of a closed body in cubic metres. @param {{pos: ArrayLike<number>, ix: ArrayLike<number>}} body */
    function volumeOf(body) {
      let v = 0; const p = body.pos; const at = (/** @type {number} */ i) => { const j = body.ix[i] * 3; return [p[j] - p[0], p[j + 1] - p[1], p[j + 2] - p[2]]; };
      for (let i = 0; i + 2 < body.ix.length; i += 3) { const [a, b, c] = [at(i), at(i + 1), at(i + 2)]; v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
      return Math.abs(v) / 6;
    }
    /** Whether the volume an element states is its body's, so that nothing has to be measured. @param {any} x data/ifc-merge's `measured` @param {any} body */
    const holds = (x, body) => { if (!body || !(x.volume > 0)) return false; return Math.abs(volumeOf(body) - x.volume) <= 1e-4 * x.volume; };
    const near = (a, b) => [0, 1, 2].every((k) => a[k] <= b[k + 3] + NEAR && b[k] <= a[k + 3] + NEAR);
    /** Whether a point is inside a closed body: a line straight up from it goes out through the surface an odd number of times. */
    function inside(body, p) {
      const zs = [];
      for (let i = 0; i + 2 < body.ix.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => { const j = body.ix[i + k] * 3; return [body.pos[j], body.pos[j + 1], body.pos[j + 2]]; });
        const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
        if (Math.abs(d) < 1e-12) continue;
        const u = ((b[1] - c[1]) * (p[0] - c[0]) + (c[0] - b[0]) * (p[1] - c[1])) / d;
        const v = ((c[1] - a[1]) * (p[0] - c[0]) + (a[0] - c[0]) * (p[1] - c[1])) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = u * a[2] + v * b[2] + (1 - u - v) * c[2];
        // Two triangles that share the edge the line hits count once.
        if (z > p[2] && !zs.some((x) => Math.abs(x - z) < 1e-6)) zs.push(z);
      }
      return zs.length % 2 === 1;
    }
    /**
     * The rooms next to what both sides changed, and the walls of one side that go through a room of the other's.
     * @param {{id: number, type: string, pos: ArrayLike<number>, ix: ArrayLike<number>}[]} bodies of the merged file
     * @param {{ours: number[], theirs: number[], rooms: number[]}} touched data/ifc-merge's
     * @returns {{rooms: number[], through: {wall: number, room: number}[]}}
     */
    function between(bodies, touched) {
      const byId = new Map(bodies.map((b) => [b.id, Object.assign({ box: boxOf(b) }, b)]));
      const sides = [touched.ours, touched.theirs].map((ids) => ({ ids: new Set(ids), list: ids.map((id) => byId.get(id)).filter(Boolean) }));
      const out = { rooms: /** @type {number[]} */ ([]), through: /** @type {{wall: number, room: number}[]} */ ([]) };
      for (const id of touched.rooms) {
        const room = byId.get(id);
        if (!room) continue;
        if (sides.every((s) => s.ids.has(id) || s.list.some((x) => x.type !== 'IFCSPACE' && near(x.box, room.box)))) out.rooms.push(id);
        sides.forEach((s, i) => {
          if (!s.ids.has(id)) return;
          for (const w of sides[1 - i].list) {
            if (!w.type.startsWith('IFCWALL') || s.ids.has(w.id)) continue;
            const mid = [0, 1].map((k) => (w.box[k] + w.box[k + 3]) / 2);
            const z = (Math.max(w.box[2], room.box[2]) + Math.min(w.box[5], room.box[5])) / 2;
            if (near(w.box, room.box) && inside(room, [mid[0], mid[1], z]) && !out.through.some((x) => x.wall === w.id && x.room === id)) out.through.push({ wall: w.id, room: id });
          }
        });
      }
      return out;
    }
    /**
     * What a merge that became the model left to do with its rooms and with what has to be measured anew, or null when there is nothing.
     * @param {string} datasetId the merged model @param {any} result data/ifc-merge's
     * @returns {Promise<{rooms: {id: number, guid: string, name: string, bounds?: boolean, measure?: boolean}[], nameless: number, through: {wall: string, room: string}[], state: 'due'|'busy'|'done'|'failed', detail: string}|null>}
     *   rooms: the rooms whose boundaries do not fit (`bounds`) and the elements whose quantities do not (`measure`); nameless: rooms without a name, which the core cannot be asked about
     */
    async function find(datasetId, result) {
      const touched = (result && result.touched) || { ours: [], theirs: [], rooms: [] }; const measured = (result && result.measured) || [];
      if (!result || !result.bytes || !(touched.rooms.length || measured.length)) return null;
      const ids = Array.from(new Set([].concat(touched.ours, touched.theirs, touched.rooms, measured.map((/** @type {any} */ x) => x.id))));
      await D.ensure(['draw']);
      const drawn = await D.require('data/wall-parts').bodies(D.require('engines/ifc-said'), result.bytes, Array.from(new Set(TYPES.concat(measured.map((/** @type {any} */ x) => x.type)))), { ids });
      const got = between(drawn, touched); const anew = measured.filter((/** @type {any} */ x) => !holds(x, drawn.find((/** @type {any} */ b) => b.id === x.id)));
      if (!got.rooms.length && !got.through.length && !anew.length) return null;
      const { engine } = await datasets.ensureOpen(datasetId);
      const wanted = Array.from(new Set(got.rooms.concat(got.through.flatMap((x) => [x.wall, x.room]), anew.map((/** @type {any} */ x) => x.id))));
      const r = await engine.exec(`select id, guid, namn from data where id in (${wanted.map(Number).join(',')})`);
      const rows = new Map(((r[0] && r[0].values) || []).map((v) => [Number(v[0]), { id: Number(v[0]), guid: String(v[1] || ''), name: String(v[2] || '') }]));
      const rooms = got.rooms.map((id) => rows.get(id)).filter((x) => x && x.guid);
      const word = (id) => { const x = rows.get(id); return (x && x.name) || '#' + id; };
      const list = rooms.filter((x) => x.name).map((x) => Object.assign({ bounds: true }, x));
      for (const x of anew) { const had = list.find((y) => y.guid === x.guid); if (had) had.measure = true; else list.push({ id: x.id, guid: x.guid, name: word(x.id), measure: true }); }
      return { rooms: list, nameless: rooms.filter((x) => !x.name).length, through: got.through.map((x) => ({ wall: word(x.wall), room: word(x.room) })), state: 'due', detail: '' };
    }
    /**
     * What a merge left (find's) together with what an earlier one left before it, or null when there is nothing.
     * @param {string} datasetId @param {any} result data/ifc-merge's, or null when nothing was merged now @param {{id: number, guid: string, name: string}[]} before `due`'s from before the merge
     */
    async function gather(datasetId, result, before) {
      const got = await find(datasetId, result); if (!before.length) return got;
      const all = got || { rooms: [], nameless: 0, through: [], state: /** @type {'due'} */ ('due'), detail: '' };
      for (const x of before) { const same = all.rooms.find((/** @type {any} */ y) => y.guid === x.guid); if (!same) all.rooms.push(x); else for (const k of ['bounds', 'measure']) if (x[k]) same[k] = true; }
      return all;
    }
    /** Whether an entry is a room whose boundaries do not fit; what an older version of the app kept says neither. @param {any} x */
    const bounded = (x) => !!x.bounds || !x.measure;
    /** The names of a list as they are said, at most five. @param {any[]} list */
    const namesOf = (list) => list.slice(0, 5).map((x) => x.name).join(', ') + (list.length > 5 ? ' …' : '');
    /**
     * What is said of what is left (`due`, `done`, `failed`, `ask`, `ask.note`): of the rooms' boundaries, of the quantities, or of both.
     * @param {any[]} list @param {string} key @param {string} [detail] @returns {string}
     */
    function say(list, key, detail = '') {
      const parts = [['mergerooms.', list.filter(bounded)], ['mergeqty.', list.filter((x) => x.measure)]];
      return parts.filter(([, of]) => of.length).map(([word, of]) => D.t(word + key, { n: of.length, names: namesOf(/** @type {any[]} */ (of)), detail })).join(' ');
    }
    /** The words of the button and of the question, which are the boundaries' own when nothing else is left. @param {any[]} list @param {string} key */
    const label = (list, key) => D.t((list.some((x) => x.measure) ? 'mergeqty.' : 'mergerooms.') + key, { n: list.length });
    /** How it stands with the rooms after a merge, in words; what is left to do with the way to do it. @param {any} left @returns {string} */
    function words(left) {
      if (!left) return ''; const t = D.t; const list = left.rooms;
      return [list.length ? say(list, left.state === 'done' ? 'done' : left.state === 'failed' ? 'failed' : 'due', left.detail) + (left.state === 'done' ? '' : ' ' + label(list, 'where')) : left.state === 'failed' ? t('mergerooms.unread', { detail: left.detail }) : '',
        left.nameless ? t('mergerooms.nameless', { n: left.nameless }) : '', ...left.through.slice(0, 5).map((/** @type {any} */ x) => t('mergerooms.through', x))].filter(Boolean).join(' ');
    }
    /** Whether Python runs already, so that the surfaces can be worked out without starting it. */
    const ready = () => { const b = D.has('data/python-bridge') ? D.require('data/python-bridge').bridge : null; return !!b && b.state === 'ready'; };
    /**
     * Work out the rooms' boundary surfaces and the quantities anew, as a step in the model's history. The state says how it went; the model stays as
     * the merge left it when it fails. @param {string} datasetId @param {any} left find's @param {any} mark the merge's undo mark
     */
    async function recompute(datasetId, left, mark) {
      if (!left || !left.rooms.length || left.state === 'done' || left.state === 'busy') return;
      left.state = 'busy';
      try {
        const bounds = left.rooms.filter(bounded).map((/** @type {any} */ x) => ({ tool: 'edit_element', id: x.guid, name: x.name }));
        const measure = left.rooms.filter((/** @type {any} */ x) => x.measure).map((/** @type {any} */ x) => x.guid);
        await D.ensure(['recipes']);
        const recipes = D.require('data/recipes');
        const work = (/** @type {any[]} */ changes, /** @type {string} */ description) => recipes.apply(datasetId, 'ifc_changeset', { changes: JSON.stringify(changes), provenance: JSON.stringify({ card: 'merge-rooms', at: new Date().toISOString() }) }, { description });
        let missed = /** @type {any} */ (null);
        try { await work(measure.length ? bounds.concat([{ tool: 'compute_quantities', ids: measure }]) : bounds, label(left.rooms, 'step')); } catch (err) {
          // Measuring takes a package more (ifc5d): without it the rooms' boundaries are worked out all the same, and the quantities wait.
          if (!measure.length || !bounds.length) throw err;
          await work(bounds, D.t('mergerooms.step', { n: bounds.length })); missed = err;
        }
        // The step belongs to the merge: taking the merge back takes it back first.
        if (mark) D.require('data/ifc-merge').follows(mark, recipes.undoMark(datasetId));
        if (missed) { left.rooms = left.rooms.filter((/** @type {any} */ x) => x.measure).map((/** @type {any} */ x) => ({ id: x.id, guid: x.guid, name: x.name, measure: true })); const kept = ((await datasets.get(datasetId)).source || {}).roomsDue; if (kept) await keepDue(datasetId, left, kept.version); throw missed; }
        left.state = 'done'; await keepDue(datasetId, left);
      } catch (err) {
        D.log('merge-rooms', err);
        left.state = 'failed'; left.detail = String((err && err.message) || err);
      }
    }
    /** The rooms whose surfaces a merge left to be worked out, kept in the model's source until it is done or another version stands there. @param {string} datasetId @returns {Promise<{id: number, guid: string, name: string}[]>} */
    async function due(datasetId) { return left(await datasets.get(datasetId)); }
    /** The same of a dataset's record. @param {any} meta @returns {{id: number, guid: string, name: string}[]} */
    function left(meta) { const kept = meta && meta.source && meta.source.roomsDue; const cde = (meta && meta.source && meta.source.cde) || {}; return kept && Array.isArray(kept.rooms) && (kept.version === null || kept.version === Number(cde.versionIndex)) ? kept.rooms : []; }
    /** Keep what a merge left (find's), or let go of it when it is done. @param {string} datasetId @param {any} left @param {number|null} [version] the server's version the merge stands on */
    async function keepDue(datasetId, left, version = null) {
      const meta = await datasets.get(datasetId); const source = Object.assign({}, meta.source || {});
      if (left.state === 'done') delete source.roomsDue; else source.roomsDue = { version, rooms: left.rooms.map((/** @type {any} */ x) => ({ id: x.id, guid: x.guid, name: x.name, ...(x.bounds ? { bounds: true } : {}), ...(x.measure ? { measure: true } : {}) })) };
      await datasets.updateMeta(datasetId, { source });
    }
    return { NEAR, between, find, gather, words, say, label, ready, recompute, due, left, keepDue };
  });
})();
