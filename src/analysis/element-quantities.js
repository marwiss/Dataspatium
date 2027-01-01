// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Quantities per element (P-134): what the file's quantity sets give, and what is measured on the geometry where the file has none.
 * A measured value never replaces one of the file's and is never written to the model (that is the step compute_quantities in the
 * change set); the tables that use it say so, with the number of elements measured (`beraknade`) or the columns measured
 * (analysis/schedule's *Ur geometrin*). Only measures that the geometry answers for the class are given, under the names of IFC4's
 * base quantities: net values, since both engines cut an element's openings (IfcRelVoidsElement) from its triangles, and a body that
 * already is without them loses nothing twice; an area only for a wall's one side and for what lies flat or stands upright; nothing for
 * doors and windows, whose sizes are attributes; a room's floor seen from above.
 *
 * Net and gross are kept apart (P-1516). The file's gross volume or area is the net one only of an element without openings, and is
 * then told (`coverage.gross`); an element with openings and only a gross value lacks the net one, which is measured. The gross volume
 * is the file's, that of an element without openings its net one, and else measured on the body before its openings are cut.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/element-quantities', ['data/datasets', 'platform/turns', 'data/counted-once'], (datasets, turns, once) => {
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const round = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
    /** The kinds a take-off sums, with the measured names that answer for each, the most fitting first. */
    const KINDS = { langd: ['Length'], area: ['NetSideArea', 'NetArea', 'NetFloorArea'], volym: ['NetVolume'] };
    /** The volume's column is called net where the gross one stands beside it. @param {string} name */
    const labelOf = (name) => (name === 'volym_m3' ? D.t('model.col.volym_netto_m3') : name);
    /** The columns of the element table a take-off groups by (analysis/model's IFC_GROUPS). */
    const GROUPS = ['typ', 'vaning', 'material', 'typnamn', 'klassificering'];
    /** The straight segments of pipes and ducts, measured as a member is. */
    const RUNS = new Set(['IFCPIPESEGMENT', 'IFCDUCTSEGMENT']);
    /** A class without IFC2X3's and IFC4's StandardCase and ElementedCase. @param {any} cls */
    const classOf = (cls) => String(cls || '').toUpperCase().replace(/(STANDARD|ELEMENTED)CASE$/, '');

    /**
     * The base quantities the geometry answers for an element. Lengths in metres, areas in m², volumes in m³.
     * @param {string} cls @param {any} st viz/model-draw's stats of the element (area, volume, length, side, plan, height), or a room's {plan, height}
     * @returns {Record<string, number>}
     */
    function measuresOf(cls, st) {
      const c = classOf(cls); const out = /** @type {Record<string, number>} */ ({});
      if (!st || c === 'IFCDOOR' || c === 'IFCWINDOW') return out;
      const put = (name, v) => { if (typeof v === 'number' && Number.isFinite(v) && v > 1e-6) out[name] = v; };
      if (c === 'IFCSPACE') { put('NetFloorArea', st.plan); put('Height', st.height); return out; }
      put('NetVolume', st.volume);
      if (c === 'IFCWALL') { put('Length', st.length); put('Height', st.height); put('NetSideArea', st.side); }
      // Flat: what is seen from above times the height is the volume, holes and all.
      const flat = st.plan > 0 && st.height > 0 && st.volume >= 0.95 * st.plan * st.height;
      if (c === 'IFCSLAB' && flat) put('NetArea', st.plan);
      if (c === 'IFCCOVERING' || c === 'IFCPLATE') { if (flat && st.plan > st.side) put('NetArea', st.plan); else if (st.side > 5 * st.plan) put('NetArea', st.side); }
      // A layer of the ground: in a borehole a thin upright core with its thickness as its length, else a body with its volume.
      if (c === 'IFCGEOTECHNICALSTRATUM') { if (flat && st.plan < 1) put('Length', st.height); else { put('Volume', st.volume); put('PlanArea', st.plan); } }
      // The length of what lies or stands straight; a sloping member's extent is not its length.
      if (c === 'IFCBEAM' || c === 'IFCMEMBER' || RUNS.has(c)) { if (st.height <= st.length / 5) put('Length', st.length); }
      if (c === 'IFCCOLUMN' || c === 'IFCMEMBER' || RUNS.has(c)) { if (st.length <= st.height / 5) put('Length', st.height); }
      return out;
    }
    /** Whether the geometry can answer for a class's quantity of that name at all. @param {string} cls @param {string} name */
    function answers(cls, name) {
      const c = classOf(cls);
      if (c === 'IFCDOOR' || c === 'IFCWINDOW') return false;
      if (c === 'IFCSPACE') return name === 'NetFloorArea' || name === 'Height';
      if (name === 'NetVolume') return true;
      return ({ IFCWALL: ['Length', 'Height', 'NetSideArea'], IFCSLAB: ['NetArea'], IFCCOVERING: ['NetArea'], IFCPLATE: ['NetArea'], IFCBEAM: ['Length'], IFCCOLUMN: ['Length'], IFCMEMBER: ['Length'], IFCPIPESEGMENT: ['Length'], IFCDUCTSEGMENT: ['Length'], IFCGEOTECHNICALSTRATUM: ['Length', 'Volume', 'PlanArea'] }[c] || []).includes(name);
    }

    /**
     * The geometry measured per element, by STEP id: the drawn elements, and the rooms (which are not drawn) when asked for.
     * @param {string} id the model dataset @param {{spaces?: boolean, onProgress?: (n: number) => void}} [options]
     * @returns {Promise<Map<number, any>>}
     */
    async function measured(id, options = {}) {
      return D.ensure(['draw'], async () => {
        const meshes = await D.require('viz/model-draw').meshesOf(id, { onProgress: options.onProgress });
        const out = new Map(meshes.stats);
        if (options.spaces) {
          const file = await D.require('data/model').original(id);
          for (const r of file ? await D.require('engines/ifc-said').spaces(file.bytes) : []) {
            let plan = 0;
            for (let i = 0; i + 5 < r.tris.length; i += 6) plan += Math.abs((r.tris[i + 2] - r.tris[i]) * (r.tris[i + 5] - r.tris[i + 1]) - (r.tris[i + 4] - r.tris[i]) * (r.tris[i + 3] - r.tris[i + 1])) / 2;
            out.set(Number(r.id), { plan, height: Array.isArray(r.z) ? r.z[1] - r.z[0] : null });
          }
        }
        return out;
      });
    }

    /** SQL: the elements with openings, by the last but one argument of IfcRelVoidsElement, as the table `voided`. */
    const VOIDED = `voided as (select distinct cast(substr(y, length(rtrim(y, '0123456789')) + 1) as integer) as id
          from (select rtrim(rtrim(rtrim(attribut, ') ' || char(9, 10, 13)), '0123456789'), '#, ' || char(9, 10, 13)) as y from _entities where upper(typ) = 'IFCRELVOIDSELEMENT'))`;
    /**
     * SQL: each element's length, area, volume and weight from the file's quantity sets, one value per kind (net before plain, and the ground's own volume before the loose one, so that
     * a wall is not counted twice), as the table `picked`: a gross area or volume only of an element without openings (`bara_area` and
     * `bara_volym` say it, also where it was left out), the gross volume `brutto`, `hal` for an element with openings, and `lika` for
     * one whose net volume is no less than its gross one; `only` narrows the quantities read.
     */
    const pickedOf = (only) => `${VOIDED},
        ranked as (select id, slag, varde, row_number() over (partition by id, slag order by
            case when namn in ('NetSideArea', 'NetArea', 'NetFloorArea', 'NetSurfaceArea', 'Area', 'GrossSideArea', 'GrossArea', 'GrossFloorArea', 'GrossSurfaceArea') then 0
                 when namn like 'Net%' then 1 when namn like 'Gross%' then 3 when namn like 'Loose%' then 4 else 2 end, namn) as rn
          from (select id, namn, varde, case when slag in ('area', 'volym') and namn like 'Gross%' then 'brutto' || slag else slag end as slag
            from _quantities where ${only}(slag in ('area', 'volym', 'vikt') or (slag = 'langd' and namn like '%Length%')))),
        said as (select id, max(case when slag = 'langd' then varde end) as langd, max(case when slag = 'area' then varde end) as area,
            max(case when slag = 'volym' then varde end) as volym, max(case when slag = 'vikt' then varde end) as vikt,
            max(case when slag = 'bruttoarea' then varde end) as bruttoarea, max(case when slag = 'bruttovolym' then varde end) as bruttovolym from ranked where rn = 1 group by id),
        picked as (select s.id, s.langd, coalesce(s.area, case when v.id is null then s.bruttoarea end) as area,
            coalesce(s.volym, case when v.id is null then s.bruttovolym end) as volym, s.vikt, coalesce(s.bruttovolym, case when v.id is null then s.volym end) as brutto,
            v.id is not null as hal, s.area is null and s.bruttoarea is not null as bara_area, s.volym is null and s.bruttovolym is not null as bara_volym,
            v.id is not null and s.volym >= s.bruttovolym * 0.9999 as lika
          from said s left join voided v on v.id = s.id)`;
    const PICKED = pickedOf('');
    /**
     * The pavements (IfcPavement, IFC 4.3) whose courses have quantities of their own: theirs are those together, so a sum over the model
     * leaves them out. @param {any} engine the model's, opened @returns {Promise<Set<number>>}
     */
    async function summedOf(engine) {
      const all = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const own = new Set((await all("select id from _entities where upper(typ) = 'IFCPAVEMENT'")).map((/** @type {any[]} */ x) => Number(x[0]))); const out = new Set();
      if (!own.size) return out;
      const counted = new Set((await all('select distinct id from _quantities')).map((/** @type {any[]} */ x) => Number(x[0])));
      for (const [text] of await all("select attribut from _entities where upper(typ) = 'IFCRELAGGREGATES'")) {
        const m = /#(\d+)\s*,\s*\(([^()]*)\)\s*\)?\s*$/.exec(String(text));
        if (m && own.has(Number(m[1])) && (m[2].match(/\d+/g) || []).some((x) => counted.has(Number(x)))) out.add(Number(m[1]));
      }
      return out;
    }
    /**
     * The wholes that are counted in their parts, with those parts (data/counted-once), for the sums (P-2650): by the volumes the file says, and
     * with `measure` by the geometry's for the wholes and parts it says none of. @param {string} id @param {{engine?: any, measure?: boolean, among?: Iterable<number>}} [options] engine: a saved version, opened; among: only the wholes among these are asked for
     * @returns {Promise<Map<number, number[]>>}
     */
    async function wholesOf(id, options = {}) {
      const engine = options.engine || (await datasets.ensureOpen(id)).engine;
      const all = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const list = await once.read(all, async (ids) => new Map((await all(`with ${pickedOf(`id in (${ids.join(',')}) and `)} select id, coalesce(volym, brutto) from picked`)).filter((/** @type {any[]} */ r) => typeof r[1] === 'number').map((/** @type {any[]} */ r) => [Number(r[0]), r[1]])));
      if (options.measure) {
        // Only the wholes with a body, and what is in them, are told apart by their volumes.
        const by = new Map(list.map((e) => [e.id, e])); const inBody = (/** @type {any} */ e) => { const seen = new Set(); for (let x = e; x && !seen.has(x.id); x = by.get(x.parent)) { if (x.hasParts && x.body && (!asked || asked.has(x.id))) return true; seen.add(x.id); } return false; };
        const asked = options.among ? new Set(options.among) : null;
        const lack = list.filter((e) => e.body && e.volume === null && inBody(e)); const got = lack.length ? await some(id, lack.map((e) => e.id)).catch((err) => { D.log('element-quantities', err); return new Map(); }) : new Map();
        for (const e of lack) { const st = got.get(e.id); if (st && st.volume > 0) e.volume = st.volume; }
      }
      return once.countedElsewhere(list).covers;
    }
    /**
     * The provisions for void of a model, an IfcVirtualElement in IFC 4.3 and a proxy before: questions of where a hole may be made, which have
     * a body but are nothing built, so no quantity is theirs (P-2379). @param {any} engine the model's, opened @returns {Promise<Set<number>>}
     */
    async function provisionsOf(engine) {
      const ids = async (/** @type {string} */ sql) => { try { const r = await engine.exec(sql); return r[0] ? r[0].values.map((/** @type {any[]} */ x) => Number(x[0])) : []; } catch (_err) { return []; } };
      return new Set((await ids("select id from _entities where upper(typ) in ('IFCVIRTUALELEMENT', 'IFCBUILDINGELEMENTPROXY') and upper(attribut) like '%.PROVISIONFORVOID.%'"))
        .concat(await ids("select id from _properties where uppsattning in ('Pset_ProvisionForVoid', 'Pset_BuildingElementProxyProvisionForVoid')")));
    }
    /**
     * Each element's quantities from the file; `volym` and `area` are net, `brutto` the volume before its openings, `hal` whether it has
     * any, `bara` the kinds the file gives only gross. @param {string} id @param {number[]} [ids] only these
     * @returns {Promise<Map<number, {langd: number|null, area: number|null, volym: number|null, vikt: number|null, brutto: number|null, hal: boolean, bara: {area: boolean, volym: boolean}}>>}
     */
    async function fromFile(id, ids) {
      const { engine } = await datasets.ensureOpen(id);
      const r = await engine.exec(`with ${ids ? pickedOf(`id in (${ids.map(Number).join(',') || 'null'}) and `) : PICKED} select id, langd, area, volym, vikt, brutto, hal, bara_area, bara_volym from picked`);
      const out = new Map(); const pace = turns.pace(turns.SHORT);
      for (const x of r[0] ? r[0].values : []) { if (pace.due()) await pace.rest(); out.set(Number(x[0]), { langd: x[1], area: x[2], volym: x[3], vikt: x[4], brutto: x[5], hal: !!x[6], bara: { area: !!x[7], volym: !!x[8] } }); }
      return out;
    }
    /** How many elements of a category have no length, area, volume or weight in the file. @param {string} id @param {string} [category] */
    async function lacking(id, category) {
      const { engine } = await datasets.ensureOpen(id);
      const r = await engine.exec(`with ${PICKED} select count(*) from data d left join picked p on p.id = d.id where d.id not in (${Array.from(await provisionsOf(engine)).join(',')}) and coalesce(p.langd, p.area, p.volym, p.vikt) is null${category ? ' and d.kategori = ?' : ''}`, category ? [category] : []);
      return r[0] ? Number(r[0].values[0][0]) : 0;
    }
    /**
     * What the file's own net and gross values of a category say (analysis/quantity-coverage): how many gross ones stand for net ones
     * of elements without openings, how many elements with openings have only gross ones, and those with openings whose net volume is
     * no less than the gross one. @param {string} id @param {string} [category] @returns {Promise<{used: number, only: number, same: string[]}>}
     */
    async function grossOf(id, category) {
      const { engine } = await datasets.ensureOpen(id); const where = category ? ' and d.kategori = ?' : ''; const with_ = category ? [category] : [];
      const r = await engine.exec(`with ${PICKED} select p.hal, p.lika, p.bara_area or p.bara_volym, d.namn, d.typ from data d join picked p on p.id = d.id where (p.lika or p.bara_area or p.bara_volym)${where} order by d.id`, with_);
      const rows = r[0] ? r[0].values : [];
      return { used: rows.filter((x) => x[2] && !x[0]).length, only: rows.filter((x) => x[2] && x[0]).length, same: rows.filter((x) => x[1]).map((x) => String(x[3] || x[4])) };
    }
    /**
     * The elements with openings, each with whether all its openings have a form that can be cut. @param {string} id
     * @param {any} [engine] a saved version of the model, opened @returns {Promise<Map<number, boolean>>}
     */
    async function voidsOf(id, engine) {
      const e = engine || (await datasets.ensureOpen(id)).engine; const out = new Map(); const bare = new Set();
      const all = async (sql) => { const r = await e.exec(sql); return r[0] ? r[0].values : []; };
      const rels = await all("select attribut from _entities where upper(typ) = 'IFCRELVOIDSELEMENT'");
      if (!rels.length) return out;
      // The representation is the argument before the Tag, which only IFC4's PredefinedType follows.
      for (const [no, text] of await all("select id, attribut from _entities where upper(typ) in ('IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE')")) {
        const m = /,\s*(\$|#\d+)\s*,\s*(?:\$|'(?:[^']|'')*')(?:\s*,\s*(?:\$|\.\w+\.))?\s*\)?\s*$/.exec(String(text));
        if (m && m[1] === '$') bare.add(Number(no));
      }
      for (const [text] of rels) {
        const m = /#(\d+)\s*,\s*#(\d+)\s*\)?\s*$/.exec(String(text));
        if (m) out.set(Number(m[1]), out.get(Number(m[1])) !== false && !bare.has(Number(m[2])));
      }
      return out;
    }

    /**
     * The file as it is before any opening is cut: in a copy of the bytes each IfcRelVoidsElement is an IfcRelFillsElement, a word as
     * long with as many arguments, so that every byte keeps its place and no engine cuts. @param {Uint8Array} bytes @returns {Promise<Uint8Array>}
     */
    async function uncut(bytes) {
      const turn = turns.pace(); const copy = await turns.copy(bytes); const word = 'IFCRELVOIDSELEMENT'; const other = new TextEncoder().encode('IFCRELFILLSELEMENT'); const dec = new TextDecoder('latin1'); const PART = 2 * 1024 * 1024;
      for (let base = 0; base < bytes.length; base += PART) {
        if (turn.due()) await turn.rest();
        const s = dec.decode(bytes.subarray(base, Math.min(bytes.length, base + PART + word.length - 1)));
        for (let i = s.indexOf(word); i >= 0; i = s.indexOf(word, i + 1)) copy.set(other, base + i);
      }
      return copy;
    }
    /** What `some` has measured, by the model, its version and whether before the openings; the latest few. @type {Map<string, Map<number, any>>} */
    const kept = new Map();
    /**
     * Some elements measured, without the rest being meshed, by STEP id; one that gives nothing is left out.
     * @param {string} id the model dataset @param {number[]} ids
     * @param {{gross?: boolean, from?: {engine: any, bytes?: Uint8Array|null}|null}} [options] gross: before their openings are cut; from: a saved version, opened
     * @returns {Promise<Map<number, any>>}
     */
    async function some(id, ids, options = {}) {
      if (!ids.length) return new Map();
      const handle = options.from || await datasets.ensureOpen(id);
      const key = options.from ? '' : [id, (handle.meta.updatedAt || '') + datasets.waits(id), options.gross ? 'gross' : 'net'].join('|');
      const have = kept.get(key) || new Map(); const want = ids.map(Number).filter((x) => !have.has(x));
      if (want.length) {
        const file = options.from ? options.from : await D.require('data/model').original(id);
        if (!file || !file.bytes) return new Map();
        const mine = new Set(want); const r = await handle.engine.exec('select id from data');
        const leave = (r[0] ? r[0].values : []).map((x) => Number(x[0])).filter((x) => !mine.has(x));
        const bytes = file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes);
        const read = options.gross ? await uncut(bytes) : bytes;
        const meshes = await D.ensure(['draw'], () => D.require('viz/model-draw').meshesOf(options.gross || options.from ? null : id, { bytes: read, left: { key: '', ids: leave } }));
        const got = new Map(meshes.stats);
        for (const x of want) have.set(x, got.get(x) || null);
        if (key) { kept.delete(key); kept.set(key, have); while (kept.size > 4) kept.delete(/** @type {string} */ (kept.keys().next().value)); }
      }
      return new Map(ids.map((x) => [Number(x), have.get(Number(x))]).filter((x) => x[1]));
    }
    /** A kind's value measured on the geometry, or null. @param {string} cls @param {any} st @param {'langd'|'area'|'volym'} kind */
    function kindOf(cls, st, kind) {
      const m = measuresOf(cls, st);
      const name = KINDS[kind].find((n) => m[n] !== undefined);
      return name ? m[name] : null;
    }
    /** Whether the geometry can answer for a class's kind at all. @param {string} cls @param {'langd'|'area'|'volym'} kind */
    const answersKind = (cls, kind) => KINDS[kind].some((n) => answers(cls, n));

    /**
     * A take-off per group from the file's quantities, with those an element lacks measured on the geometry where it can answer. The
     * column `beraknade` counts the elements with a measured value; the geometry is read only when something is missing, or to compare
     * the net volumes of elements with openings with it: `differs` names those the file says otherwise, whose values stand.
     * @param {string} id @param {{groups: string[], category?: string, plain?: boolean, onProgress?: (n: number) => void}} options plain: neither compared nor the gross volume measured
     */
    async function takeoff(id, options) {
      const groups = Array.from(new Set((options.groups || []).filter((g) => GROUPS.includes(g))));
      const { engine } = await datasets.ensureOpen(id);
      const res = await engine.exec(`select id, typ${groups.map((g) => ', ' + q(g)).join('')} from data${options.category ? ' where kategori = ?' : ''} order by id`, options.category ? [options.category] : []);
      const asked = await provisionsOf(engine); const rows = (res[0] ? res[0].values : []).filter((/** @type {any[]} */ r) => !asked.has(Number(r[0])));
      const file = await fromFile(id); const summed = await summedOf(engine); const covers = await wholesOf(id, { measure: true }); const members = new Set(Array.from(covers).flat(2));
      const kinds = /** @type {Array<'langd'|'area'|'volym'>} */ (Object.keys(KINDS));
      const lacks = (eid, cls) => { const f = file.get(eid); return kinds.some((k) => (!f || f[k] === null || f[k] === undefined) && answersKind(cls, k)); };
      const holes = await voidsOf(id); const values = (eid) => file.get(eid) || /** @type {any} */ ({});
      const pace = turns.pace(turns.SHORT); const need = /** @type {any[][]} */ ([]); const asks = (/** @type {any[]} */ r) => lacks(Number(r[0]), r[1]) || (!options.plain && holes.get(Number(r[0])) && typeof values(Number(r[0])).volym === 'number' && answersKind(r[1], 'volym'));
      for (const r of rows) { if (pace.due()) await pace.rest(); if (asks(r)) need.push(r); }
      const stats = need.length ? await measured(id, { spaces: need.some((r) => classOf(r[1]) === 'IFCSPACE'), onProgress: options.onProgress }) : new Map();
      const before = options.plain ? new Map() : await some(id, rows.filter((r) => holes.has(Number(r[0])) && typeof values(Number(r[0])).brutto !== 'number' && answersKind(r[1], 'volym')).map((r) => Number(r[0])), { gross: true });
      const names = new Map(need.length && !options.plain && holes.size ? (await engine.exec('select id, namn from data')).flatMap((x) => x.values).map((x) => [Number(x[0]), String(x[1] || '')]) : []);
      const tell = (/** @type {any} */ g, /** @type {string} */ k, /** @type {number} */ eid, /** @type {number} */ v) => { if (!g.told.has(k)) g.told.set(k, new Map()); g.told.get(k).set(eid, v); };
      const out = new Map(); let calculated = 0; let without = 0; let used = 0; let only = 0; let cut = 0; const differs = /** @type {string[]} */ ([]);
      for (const r of rows) {
        if (pace.due()) await pace.rest();
        const eid = Number(r[0]); const key = JSON.stringify(r.slice(2));
        let g = out.get(key);
        if (!g) { g = { group: r.slice(2), n: 0, langd: null, area: null, volym: null, vikt: null, brutto: null, calculated: 0, told: new Map() }; out.set(key, g); }
        g.n++;
        if (summed.has(eid)) continue;
        const f = values(eid); let any = false; let own = false; let volume = null;
        for (const k of [...kinds, 'vikt']) {
          let v = typeof f[k] === 'number' ? f[k] : null;
          if (v === null && k !== 'vikt') { v = kindOf(r[1], stats.get(eid), /** @type {any} */ (k)); if (v !== null) own = true; }
          if (v !== null) { g[k] = (g[k] || 0) + v; any = true; if (members.has(eid)) tell(g, k, eid, v); }
          if (k === 'volym') volume = v;
        }
        const whole = before.get(eid); const net = kindOf(r[1], stats.get(eid), 'volym');
        const gross = typeof f.brutto === 'number' ? f.brutto : holes.has(eid) ? (whole ? whole.volume : null) : volume;
        if (gross !== null) { g.brutto = (g.brutto || 0) + gross; any = true; if (members.has(eid)) tell(g, 'brutto', eid, gross); }
        if (f.bara && (f.bara.area || f.bara.volym)) { if (!f.hal) used++; else if ((f.bara.volym && volume === null) || (f.bara.area && !answersKind(r[1], 'area'))) only++; }
        if (whole && net !== null && Math.abs(whole.volume - net) < 1e-3 * net) cut++;
        // A curved wall's triangles miss its volume by less than this.
        if (!options.plain && holes.get(eid) && typeof f.volym === 'number' && net !== null && Math.abs(f.volym - net) > 0.01 * net) differs.push(names.get(eid) || String(r[1]));
        if (own) { g.calculated++; calculated++; }
        if (!any) without++;
      }
      // A whole and the parts it is counted in are not both in a group's sum.
      for (const g of out.values()) for (const [k, told] of g.told) for (const eid of once.leftOut(told.keys(), covers)) g[k] -= told.get(eid);
      const order = (a, b) => { for (let i = 0; i < groups.length; i++) { const c = String(a.group[i] ?? '').localeCompare(String(b.group[i] ?? '')); if (c) return c; } return 0; };
      return {
        columns: groups.map((g) => ({ name: g, type: 'text', label: g })).concat([{ name: 'antal', type: 'integer', label: 'antal' }, ...['langd_m', 'area_m2', 'volym_m3', 'volym_brutto_m3', 'vikt_kg'].map((n) => ({ name: n, type: 'number', label: labelOf(n) })), { name: 'beraknade', type: 'integer', label: 'beraknade' }]),
        rows: Array.from(out.values()).sort(order).map((g) => g.group.concat([g.n, round(g.langd), round(g.area), round(g.volym), round(g.brutto), round(g.vikt), g.calculated])),
        calculated, without, gross: { used, only, cut, differs },
      };
    }
    return { KINDS, PICKED, pickedOf, summedOf, labelOf, classOf, measuresOf, answers, measured, some, voidsOf, provisionsOf, uncut, fromFile, wholesOf, lacking, grossOf, kindOf, answersKind, takeoff };
  });
})();
