// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What differs between two versions of a building model, element by element: the other version is a saved snapshot of the same
 * dataset or another model dataset (a newer version fetched from a CDE, a colleague's file). Elements are matched on GlobalId, and what is
 * then left by place and shape (data/diff-pairs, P-1938); an
 * element is "changed" when an attribute the table shows, one of its class's own (a door's OverallWidth, P-3187) or a property (set.name) differs. Pure logic over two engines, answered in
 * the ids of each file so that the 3D view can colour either: green for what is only here, yellow for changed, red for what is only
 * in the other version. An element's shape is compared surface against surface (P-1829): the file's own marks of the shapes
 * (data/shape-marks) say which cannot differ, and the IFC engine makes and compares the triangles of the rest. Dataregium's diff API (OB-30) is a third source with the same shape, and from its phase 5.1 also names the
 * instances under each element by STEP id.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-diff', ['data/datasets', 'engines/sqlite', 'data/model', 'data/ifc-step', 'data/guid-moves', 'platform/turns', 'data/diff-words', 'data/group-diff', 'data/plan-diff', 'data/diff-pairs', 'analysis/schedule'], (datasets, sqlite, model, ifcStep, guidMoves, turns, words, groupDiff, planDiff, diffPairs, schedule) => {
    const MAX_LIST = 2000;
    const MAX_FIELDS = 20;
    /** The attributes compared, when the table has them; ids, counts and geometry stay out. */
    const FIELDS = ['typ', 'kategori', 'namn', 'beskrivning', 'objekttyp', 'tagg', 'vaning', 'typnamn', 'material', 'klassificering'];
    const same = (a, b) => (a === null || a === undefined || a === '' ? '' : String(a)) === (b === null || b === undefined || b === '' ? '' : String(b));
    /** A move of the placement's origin beyond a millimetre, and a turn of its axes beyond a thousandth of a radian (UL-124). */
    const MOVED = 0.001; const TURNED = 0.001;
    /** Below this share of elements matched on GlobalId, the other version is taken for a new export and matched on Tag or name too. */
    const REMADE = 0.5;

    async function hasTable(engine, name) {
      const r = await engine.exec("select count(*) from sqlite_master where type = 'table' and name = ?", [name]);
      return !!(r[0] && Number(r[0].values[0][0]));
    }
    /** Every element by GlobalId: its id and the attributes compared. */
    async function elementsOf(engine) {
      const has = await engine.exec('select name from pragma_table_info(\'data\')');
      const known = (has[0] ? has[0].values : []).map((v) => String(v[0]));
      const r = await engine.exec(`select ${['id', 'guid'].concat(FIELDS).filter((c) => known.includes(c)).join(', ')} from data where guid is not null`);
      const out = new Map(); const turn = turns.pace();
      if (!r[0]) return out;
      const cols = r[0].columns;
      const idAt = cols.indexOf('id'); const guidAt = cols.indexOf('guid');
      const fieldAt = FIELDS.map((f) => [f, cols.indexOf(f)]).filter(([, i]) => i >= 0);
      for (const row of r[0].values) {
        if (turn.due()) await turn.rest();
        const fields = {};
        for (const [f, i] of fieldAt) fields[f] = row[i];
        out.set(String(row[guidAt]), { id: Number(row[idAt]), fields });
      }
      return out;
    }
    /** Every property by element id: "set.name" → value. */
    async function propertiesOf(engine) {
      const out = new Map();
      if (!(await hasTable(engine, '_properties'))) return out;
      const r = await engine.exec('select id, uppsattning, namn, varde from _properties');
      const turn = turns.pace();
      for (const row of (r[0] ? r[0].values : [])) {
        if (turn.due()) await turn.rest();
        const id = Number(row[0]);
        let props = out.get(id);
        if (!props) { props = new Map(); out.set(id, props); }
        props.set(`${row[1] || ''}.${row[2] || ''}`, row[3]);
      }
      return out;
    }
    /**
     * Reads the attributes that an element's class has of its own (analysis/schedule `ownAttributes`), which no column of the table holds:
     * OverallWidth, NumberOfRisers, Elevation, PredefinedType … @param {any} engine @param {number|null} [only] one element's id
     * @returns {Promise<{facts: {schema: string, units: any}, raw: (id: number) => [string, string]|null, of: (id: number) => any}>}
     */
    async function ownReader(engine, only = null) {
      const rows = new Map(); const facts = { schema: '', units: /** @type {any} */ ({}) };
      if (await hasTable(engine, '_entities')) {
        const m = await engine.exec("select value from _meta where key = 'model'").catch(() => []);
        try { const own = JSON.parse(m[0].values[0][0]); facts.schema = String(own.schema || ''); facts.units = own.units || {}; } catch (_e) { /* a file without facts is read in metres */ }
        const r = await engine.exec(`select e.id, upper(e.typ), e.attribut from _entities e join data d on d.id = e.id where d.guid is not null${only === null ? '' : ' and e.id = ' + Number(only)}`);
        const turn = turns.pace(); for (const row of (r[0] ? r[0].values : [])) { if (turn.due()) await turn.rest(); rows.set(Number(row[0]), [String(row[1]), String(row[2] || '')]); }
      }
      const raw = (/** @type {number} */ id) => rows.get(id) || null;
      return { facts, raw, of: (id) => { const x = raw(id); return x ? schedule.ownAttributes(x[0], x[1], facts) : {}; } };
    }
    /** The own attributes of a pair, none when both files say the same in the same words. @param {any} mine ownReader of this version @param {number} a @param {any} theirs @param {number} b @returns {[any, any]} */
    function ownOf(mine, a, theirs, b) {
      const x = mine.raw(a); const y = theirs.raw(b);
      if (!x || !y || (x[0] === y[0] && x[1] === y[1] && mine.facts.schema === theirs.facts.schema && JSON.stringify(mine.facts.units) === JSON.stringify(theirs.facts.units))) return [{}, {}];
      return [mine.of(a), theirs.of(b)];
    }
    /** An own attribute as it is compared and shown: a length to a tenth of a millimetre, an area to a square millimetre. @param {{value: any, unit: string}} x */
    function shownOwn(x) {
      if (typeof x.value !== 'number') return x.value;
      const digits = x.unit === 'm' ? 4 : 6; const v = Math.round(x.value * 10 ** digits) / 10 ** digits || 0;
      return x.unit ? `${D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: digits })} ${x.unit}` : v;
    }
    const metres = (v) => v.slice(0, 3).map((x) => (Math.round(x * 1000) / 1000).toFixed(3)).join(', ');
    /** The angle between two directions, whatever their lengths: a file's rounded direction is not quite 1 long, and is no turn of itself. */
    const turned = (u, v) => Math.atan2(Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]), u[0] * v[0] + u[1] * v[1] + u[2] * v[2]);
    /**
     * What differs between an element here and there: its GlobalId, the attributes compared, its class's own (`own`, of ownReader), its properties ("set.name") and, when both
     * placements are known, where it lies (`placering`, in metres) and how it is turned (`riktning`).
     * @param {{guid: string, fields: any, own?: any, props?: Map<string, any>, place?: number[]|null}} e @param {{guid: string, fields: any, own?: any, props?: Map<string, any>, place?: number[]|null}} o
     * @returns {Array<{name: string, here: any, there: any}>}
     */
    function fieldsOf(e, o) {
      const fields = [];
      if (e.guid !== o.guid) fields.push({ name: 'GlobalId', here: e.guid, there: o.guid });
      for (const f of Object.keys(e.fields)) if (f in o.fields && !same(e.fields[f], o.fields[f])) fields.push({ name: f, here: e.fields[f], there: o.fields[f] });
      // What only one of the schemas has is no difference between the elements.
      const mine = e.own || {}; const theirs = o.own || {};
      for (const f of Object.keys(mine)) if (f in theirs) { const here = shownOwn(mine[f]); const there = shownOwn(theirs[f]); if (!same(here, there)) fields.push({ name: f, here, there }); }
      const ph = e.props || new Map(); const pt = o.props || new Map();
      for (const [key, v] of ph) if (!same(v, pt.get(key))) fields.push({ name: key, here: v, there: pt.has(key) ? pt.get(key) : null });
      for (const [key, v] of pt) if (!ph.has(key)) fields.push({ name: key, here: null, there: v });
      const mh = e.place; const mt = o.place;
      if (mh && mt) {
        if (Math.hypot(mh[0] - mt[0], mh[1] - mt[1], mh[2] - mt[2]) > MOVED) fields.push({ name: 'placering', here: metres(mh), there: metres(mt) });
        const angle = Math.max(turned(mh.slice(3, 6), mt.slice(3, 6)), turned(mh.slice(6, 9), mt.slice(6, 9)));
        if (angle > TURNED) fields.push({ name: 'riktning', here: `${Math.round(Math.atan2(mh[4], mh[3]) * 1800 / Math.PI) / 10}°`, there: `${Math.round(Math.atan2(mt[4], mt[3]) * 1800 / Math.PI) / 10}°` });
      }
      return fields;
    }
    /** A shape's length, width and height, and its volume when it is closed, in words; '' for no shape. */
    function shapeText(shape) {
      if (!shape) return '';
      const i18n = D.require('ui/i18n'); const n = (v) => i18n.formatNumber(Math.round(v * 1000) / 1000, { maximumFractionDigits: 3 });
      return D.t('compare.form.size', { l: n(shape.size[0]), w: n(shape.size[1]), h: n(shape.size[2]) }) + (shape.volume === null ? '' : ', ' + D.t('compare.form.volume', { v: n(shape.volume) }));
    }
    /**
     * An element's fields with what its triangles say (analysis/shape-compare): the shape as `form` when it has changed, and the move and
     * the turn as they are seen. A file that writes the shape in the building's coordinates moves an element without a new placement,
     * and one that gives it another origin moves the placement and not the element. @param {any[]} fields @param {any} said @param {number[]|null} [there] the placement there
     */
    function withShape(fields, said, there) {
      if (!said || said.how === 'none' || said.how === 'own') return fields;
      const rest = fields.filter((f) => f.name !== 'placering' && f.name !== 'riktning');
      if (said.how === 'same') return rest;
      if (said.how === 'changed') {
        const here = shapeText(said.here); const was = shapeText(said.there);
        return (said.still ? rest : fields).concat([{ name: 'form', here: here && here === was ? `${here} (${D.t('compare.form.inner')})` : here, there: was }]);
      }
      const by = [0, 1, 2].map((q) => said.here[q] - said.there[q]);
      if (Math.hypot(by[0], by[1], by[2]) > MOVED) rest.push({ name: 'placering', here: metres(said.here), there: metres(said.there), by: metres(by) });
      if (said.how === 'turned') { const was = there ? Math.atan2(there[4], there[3]) * 180 / Math.PI : 0; rest.push({ name: 'riktning', here: `${Math.round((was + said.angle) * 10) / 10}°`, there: `${Math.round(was * 10) / 10}°` }); }
      return rest;
    }
    const brief = (guid, e) => ({ guid, id: e.id, typ: e.fields.typ || '', namn: e.fields.namn || '', vaning: e.fields.vaning || '' });
    /**
     * The elements of two versions in pairs [GlobalId here, element, GlobalId there, element, how], as `compare` says below. `remade`
     * when so few have one GlobalId that one of the files is an export made anew.
     * @param {Map<string, any>} a elementsOf this version @param {Map<string, any>} b of the other @param {Record<string, string>} [moves]
     */
    async function matched(a, b, moves) {
      const pairs = []; const pairedHere = new Set(); const pairedThere = new Set(); const rest = turns.pace();
      for (const [guid, e] of a) { if (rest.due()) await rest.rest(); const o = b.get(guid); if (o) { pairs.push([guid, e, guid, o, 'guid']); pairedHere.add(guid); pairedThere.add(guid); } }
      for (const [was, now] of Object.entries(moves || {})) { const e = a.get(now); const o = b.get(was); if (e && o && !pairedHere.has(now) && !pairedThere.has(was)) { pairs.push([now, e, was, o, 'moved']); pairedHere.add(now); pairedThere.add(was); } }
      const smaller = Math.min(a.size, b.size);
      return { pairs, pairedHere, pairedThere, remade: smaller >= 4 && pairs.length < REMADE * smaller ? { matched: pairs.length, tag: 0, name: 0 } : null };
    }
    /**
     * Pairs what `matched` left over (data/diff-pairs), and adds the pairs to it. The rules are those of the core's compare_versions, which
     * takes many times as long in the browser and is therefore not asked, also when Python is on (P-2921). @param {Map<string, any>} a @param {Map<string, any>} b @param {any} got of `matched` @param {any} options of `compare`
     * @returns {Promise<{how: Map<string, {sure: boolean, why: string}>, unmeasured: number}>} by the GlobalId here
     */
    async function sameParts(a, b, got, options) {
      const how = new Map(); const at = options.placements || { here: {}, there: {} }; const marks = options.marks || { here: {}, there: {} };
      const left = (map, had, side) => Array.from(map).filter(([guid]) => !had.has(guid)).map(([guid, e]) => ({ guid, id: e.id, typ: String(e.fields.typ || ''), name: String(e.fields.namn || ''), tag: String(e.fields.tagg || ''), storey: String(e.fields.vaning || ''), mark: marks[side][guid], place: at[side][guid] || null }));
      const mine = left(a, got.pairedHere, 'here'); const theirs = left(b, got.pairedThere, 'there');
      const found = await diffPairs.pair(mine, theirs, options.measure || null, !!got.remade);
      // In the table's order.
      const order = new Map(mine.map((x, i) => [x.guid, i])); const rank = (x) => { const n = order.get(x.here); return n === undefined ? Infinity : n; };
      for (const x of found.pairs.slice().sort((x, y) => rank(x) - rank(y) || 0)) {
        const [e, o] = [a.get(x.here), b.get(x.there)];
        if (!e || !o || got.pairedHere.has(x.here) || got.pairedThere.has(x.there)) continue;
        got.pairs.push([x.here, e, x.there, o, x.why]); got.pairedHere.add(x.here); got.pairedThere.add(x.there); how.set(x.here, { sure: x.sure, why: x.why });
        if (got.remade && (x.why === 'tag' || x.why === 'name')) got.remade[x.why]++;
      }
      return { how, unmeasured: found.unmeasured };
    }
    /**
     * The pairs of two versions by the elements' rows alone, for who has no files to read: on GlobalId, over `moves`, and in an export made
     * anew on Tag and on class, name and storey (docgen/finding-compare). As `matched`, with how 'tag' or 'name'.
     * @param {Map<string, any>} a @param {Map<string, any>} b @param {Record<string, string>} [moves]
     */
    async function paired(a, b, moves) {
      const got = await matched(a, b, moves);
      if (got.remade) await sameParts(a, b, got, {});
      return got;
    }
    /**
     * The elements only here (in `here`), only there (in `there`) and changed, with the fields that differ. Matched on GlobalId; when
     * fewer than half of the smaller version match, the file was most likely exported anew with new GlobalIds, so the rest are matched
     * on a Tag found once in each version, and last on class, name and storey found once in each (`remade` says how many each way). With `placements` (ifc-step's placements of each version), an element whose
     * placement moved or turned lists `placering` or `riktning` as changed (UL-124). `moves` says which GlobalIds this version's
     * elements had before (data/guid-moves), and pairs them with the other version's by those first; that change of GlobalId is not told. What is only there carries its
     * attributes (`values`, by column), so that the table can show it (P-282). With `marks` (ifc-step's shapes) and `judge` the elements
     * whose marks differ are given to `judge`, which answers by this version's id what their triangles say, and a changed shape is the field
     * `form`; `shapes` counts them and those that could not be told. `only` holds the comparison to some elements of this version, and
     * what is only there is then not told; `full` lifts the lists' lengths; `common` is what nearly all changed elements share.
     * With `marks` what is left is paired by place and shape too (data/diff-pairs): `renewed` lists those pairs, the same part with
     * another GlobalId, each `sure` or not, and only one that differs otherwise too is among the changed.
     * @param {any} here the engine of this version @param {any} there the engine of the other version
     * @param {{placements?: {here: Object<string, number[]>, there: Object<string, number[]>}, moves?: Record<string, string>,
     *   measure?: (a: any[], b: any[]) => Promise<{here: Map<number, any>, there: Map<number, any>}>,
     *   marks?: {here: Object<string, string>, there: Object<string, string>}, judge?: (pairs: any[]) => Promise<Map<number, any>>, only?: Set<number>|null, full?: boolean}} [options]
     * @returns {Promise<{ids: {added: number[], moved: number[], changed: number[]}, onlyHere: any[], onlyThere: any[], changed: any[], counts: {here: number, there: number, onlyHere: number, onlyThere: number, changed: number}, truncated: boolean, remade: {matched: number, tag: number, name: number}|null}>}
     */
    async function compare(here, there, options = {}) {
      const [a, b] = await Promise.all([elementsOf(here), elementsOf(there)]);
      const rest = turns.pace(); const got = await matched(a, b, options.moves); const { pairedHere, pairedThere, remade } = got;
      const only = options.only || null;
      // A new GlobalId is told of in one place, also where Tag or name paired the two (G663).
      const again = options.marks || remade ? await sameParts(a, b, got, options) : null; const how = again ? again.how : new Map();
      const pairs = only ? got.pairs.filter(([, e]) => only.has(e.id)) : got.pairs;
      const LIST = options.full ? Infinity : MAX_LIST; const FIELD = options.full ? Infinity : MAX_FIELDS;
      const onlyHere = []; const onlyThere = []; const changed = []; const renewed = /** @type {any[]} */ ([]);
      /** Every element of this version by what happened to it, also beyond MAX_LIST (Välj ändrat sedan …). */
      const ids = { added: /** @type {number[]} */ ([]), moved: /** @type {number[]} */ ([]), changed: /** @type {number[]} */ ([]), shape: /** @type {number[]} */ ([]) };
      let nHere = 0; let nThere = 0; let nChanged = 0;
      for (const [guid, e] of a) if (!pairedHere.has(guid) && (!only || only.has(e.id))) { nHere++; ids.added.push(e.id); if (onlyHere.length < LIST) onlyHere.push(brief(guid, e)); }
      for (const [guid, e] of b) if (!only && !pairedThere.has(guid)) { nThere++; if (onlyThere.length < LIST) onlyThere.push(Object.assign(brief(guid, e), { values: e.fields })); }
      const [pa, pb] = await Promise.all([propertiesOf(here), propertiesOf(there)]); const [oa, ob] = await Promise.all([ownReader(here), ownReader(there)]);
      const place = options.placements || null; const marks = options.marks || null; const tally = words.tally();
      const placed = (side, guid) => (place && place[side][guid]) || null;
      // Only the elements whose file says another shape need their triangles; the same mark is the same shape.
      const unlike = marks ? pairs.filter(([guid, , guidThere]) => marks.here[guid] !== marks.there[guidThere]) : [];
      const said = unlike.length && options.judge ? await options.judge(unlike.map(([guid, e, guidThere, o]) => ({ a: e.id, b: o.id, type: String(e.fields.typ || '').toUpperCase(), pa: placed('here', guid), pb: placed('there', guidThere) }))) : new Map();
      const unsure = unlike.filter(([, e]) => { const r = said.get(e.id); return !r || r.how === 'none'; });
      for (const [guid, e, guidThere, o, kind] of pairs) {
        if (rest.due()) await rest.rest();
        const ph = placed('here', guid); const pt = placed('there', guidThere);
        const anew = how.get(guid); const [mine, theirs] = ownOf(oa, e.id, ob, o.id);
        let fields = withShape(fieldsOf({ guid, fields: e.fields, own: mine, props: pa.get(e.id), place: ph }, { guid: guidThere, fields: o.fields, own: theirs, props: pb.get(o.id), place: pt }), said.get(e.id), pt);
        if (anew) {
          // The GlobalId is told of the part once, among those with a new one.
          fields = fields.filter((f) => f.name !== 'GlobalId');
          // A name alone says less when something else is new too, and no file says what has a shape.
          if (anew.why === 'name' && !marks && fields.length) anew.sure = false;
          renewed.push(Object.assign(brief(guid, e), { idThere: o.id, guidThere, sure: anew.sure, why: anew.why, differs: fields.length > 0 }));
        }
        // One the app itself gave another GlobalId is known for the same: that alone is no change (P-2202).
        if (kind === 'moved') fields = fields.filter((f) => f.name !== 'GlobalId');
        if (!fields.length) continue;
        nChanged++;
        for (const f of fields) if (f.name === 'placering' && f.by === undefined && ph && pt) f.by = metres([0, 1, 2].map((q) => ph[q] - pt[q]));
        tally.add(fields);
        if (fields.some((f) => f.name === 'form')) ids.shape.push(e.id);
        const at = (f) => f.name === 'placering' || f.name === 'riktning';
        if (fields.some(at)) ids.moved.push(e.id);
        if (fields.some((f) => !at(f) && f.name !== 'GlobalId')) ids.changed.push(e.id);
        if (changed.length < LIST) changed.push(Object.assign(brief(guid, e), { idThere: o.id, fields, moreFields: 0 }, anew ? { guidThere, unsure: !anew.sure } : {}));
      }
      const common = tally.common();
      // What is the element's own stands before what nearly all share, so that the cut never hides it.
      for (const e of changed) if (e.fields.length > FIELD) { const shared = (f) => Number(common.some((c) => words.isOf(c, f))); e.moreFields = e.fields.length - FIELD; e.fields = e.fields.slice().sort((x, y) => shared(x) - shared(y)).slice(0, FIELD); }
      const nAnew = { sure: renewed.filter((e) => e.sure).length, unsure: renewed.filter((e) => !e.sure).length };
      return { onlyHere, onlyThere, changed, renewed: renewed.sort((x, y) => Number(x.sure) - Number(y.sure)).slice(0, LIST), anew: Object.assign(nAnew, { unmeasured: again ? again.unmeasured : 0 }), counts: { here: only ? pairs.length + nHere : a.size, there: only ? pairs.length : b.size, onlyHere: nHere, onlyThere: nThere, changed: nChanged }, truncated: nHere > LIST || nThere > LIST || nChanged > LIST || renewed.length > LIST, remade, ids, common, only: only ? pairs.length + nHere : 0,
        shapes: marks ? { looked: unlike.length, changed: ids.shape.length, unsure: unsure.length, unsureIds: unsure.map(([, e]) => e.id) } : null };
    }
    /**
     * The other version as an engine with its IFC file: a saved snapshot of the dataset (`{datasetId, snapshot: n}`) opened from its
     * bytes in a worker of its own, or another model dataset (`{datasetId}`). Call `release()` when done.
     * @param {{datasetId: string, snapshot?: number}} ref
     * @returns {Promise<{engine: any, bytes: Uint8Array|null, label: string, release: () => void}>}
     */
    async function openOther(ref) {
      if (ref.snapshot) {
        const blob = await datasets.versionBytes(ref.datasetId, ref.snapshot);
        if (!blob) throw new Error(D.t('datasets.version.gone'));
        const engine = new sqlite.SqliteEngine();
        await engine.start();
        await engine.open(blob.slice(0));
        let bytes = null;
        if (await hasTable(engine, '_files')) {
          const r = await engine.exec("select bytes from _files where kind = 'original' order by name limit 1");
          const raw = r[0] && r[0].values[0] ? r[0].values[0][0] : null;
          if (raw) bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        }
        const versions = await datasets.listVersions(ref.datasetId);
        const v = versions.find((x) => x.n === ref.snapshot);
        return { engine, bytes, label: v ? v.label : D.t('datasets.version.n', { n: ref.snapshot }), release: () => engine.terminate() };
      }
      const meta = await datasets.get(ref.datasetId);
      if (!meta || !model.isModel(meta) || model.isDxf(meta)) throw new Error(D.t('op.err.ifc.notmodel'));
      const handle = await datasets.ensureOpen(ref.datasetId);
      const file = await model.original(ref.datasetId);
      return { engine: handle.engine, bytes: file ? file.bytes : null, label: meta.name, release: () => {} };
    }
    /**
     * What a model dataset can be compared with: its saved snapshots and the other IFC models in the workspace, the ones with the same
     * file name first.
     * @param {string} datasetId @returns {Promise<Array<{datasetId: string, snapshot?: number, label: string}>>}
     */
    async function choices(datasetId) {
      const meta = await datasets.get(datasetId);
      const out = [];
      for (const v of (await datasets.listVersions(datasetId)).slice().reverse()) out.push({ datasetId, snapshot: v.n, label: D.t('compare.snapshot', { label: v.label, ts: D.require('ui/i18n').formatDateTime(v.ts) }) });
      const file = meta && meta.model ? String(meta.model.file || '') : '';
      const others = (await datasets.list()).filter((d) => d.id !== datasetId && model.isModel(d) && !model.isDxf(d));
      others.sort((x, y) => Number(!!(y.model && y.model.file === file)) - Number(!!(x.model && x.model.file === file)) || String(x.name).localeCompare(String(y.name)));
      for (const d of others) out.push({ datasetId: d.id, label: d.name });
      return out;
    }
    /**
     * What the triangles say of the elements whose files write another shape, by this version's id (engines/ifc `shapes`); none when the
     * engine cannot, and they are then counted as not told. @param {Uint8Array} here @param {Uint8Array} there @param {any[]} pairs @param {any} [onProgress]
     * @returns {Promise<Map<number, any>>}
     */
    async function judge(here, there, pairs, onProgress, signal) {
      const ifc = await D.ensure(['draw'], () => D.require('engines/ifc-said'));
      try { return new Map((await ifc.shapes(here, there, pairs, { onProgress, signal })).map((r) => [r.a, r])); } catch (err) { ended(signal); D.log('model-diff', 'the shapes were not compared', err); return new Map(); } finally { ifc.release(); }
    }
    /** A comparison that the person stopped goes no further. @param {AbortSignal} [signal] */
    function ended(signal) { if (signal && signal.aborted) throw Object.assign(new Error('The comparison was stopped'), { name: 'AbortError' }); }
    /** The boxes, areas and volumes that data/diff-pairs asks for (engines/ifc `measures`); none when the engine cannot. @param {Uint8Array} here @param {Uint8Array} there @param {any[]} a @param {any[]} b @param {any} [onProgress] @param {AbortSignal} [signal] */
    async function measure(here, there, a, b, onProgress, signal) {
      const ifc = await D.ensure(['draw'], () => D.require('engines/ifc-said')); const items = (list) => list.map((x) => ({ id: x.id, type: x.typ.toUpperCase() }));
      try { return await ifc.measures(here, there, items(a), items(b), { onProgress, signal }); } catch (err) { ended(signal); D.log('model-diff', 'the parts were not measured', err); return { here: new Map(), there: new Map() }; } finally { ifc.release(); }
    }
    /**
     * The elements that a change of a group, a task or a cost item leads to (`guids`), as this version's ids (`ids`), so that they can be
     * shown; what this version lacks has no id here (P-2098). @param {string} datasetId @param {any[]} kinds comparisons of data/group-diff
     */
    async function leadTo(datasetId, kinds) {
      const those = kinds.flatMap((g) => g.onlyHere.concat(g.onlyThere, g.changed.flatMap((e) => e.fields))).filter((x) => x.guids);
      const asked = Array.from(new Set(those.flatMap((x) => x.guids))).filter((g) => /^[0-9A-Za-z_$]{22}$/.test(g)); const at = new Map(); const { engine } = await datasets.ensureOpen(datasetId);
      for (let i = 0; i < asked.length; i += 1000) {
        const r = await engine.exec(`select guid, id from data where guid in ('${asked.slice(i, i + 1000).join("','")}')`);
        for (const [guid, id] of r[0] ? r[0].values : []) at.set(String(guid), Number(id));
      }
      for (const x of those) x.ids = x.guids.map((g) => at.get(g)).filter((id) => id !== undefined);
    }
    /**
     * The whole comparison of a model dataset with the other version named by `ref`.
     * @param {string} datasetId @param {{datasetId: string, snapshot?: number}} ref
     * @param {{only?: Set<number>|null, full?: boolean, beside?: boolean, signal?: AbortSignal, onProgress?: (p: {phase: string, done: number, total?: number}) => void}} [options] as `compare`; signal stops it, with an AbortError; beside: what stands beside the elements is asked for, so places and shapes are not read
     */
    async function diff(datasetId, ref, options = {}) {
      const here = await datasets.ensureOpen(datasetId);
      const other = await openOther(ref);
      try {
        // Where each element lies in both versions, when both files are at hand; a file the reader cannot read only leaves it out. What no
        // changed record leads to lies and looks the same in both, and is not read (P-2310).
        const own = await model.original(datasetId).catch(() => null);
        const files = own && own.bytes && other.bytes ? [own.bytes, other.bytes].map((x) => (x instanceof Uint8Array ? x : new Uint8Array(x))) : null;
        const read = files && !options.beside ? await ifcStep.shapesOfTwo(files[0], files[1]).catch((err) => { D.log('model-diff', 'the placements and the shapes were not read', err); return null; }) : null;
        ended(options.signal);
        const result = await compare(here.engine, other.engine, { placements: read ? { here: read.here.places, there: read.there.places } : undefined, marks: read ? { here: read.here.marks, there: read.there.marks } : undefined, judge: (pairs) => judge(files[0], files[1], pairs, options.onProgress, options.signal), measure: (a, b) => measure(files[0], files[1], a, b, options.onProgress, options.signal),
          moves: await guidMoves.of(datasetId), only: options.only || null, full: !!options.full });
        // The groups, zones and systems have no row in the table and are read from the files, one at a time; null when they are not compared (G533).
        // So are the property set templates, the work schedules and the cost schedules: `plans`, a comparison of each kind (P-2093).
        ended(options.signal);
        // `apart`: what the files hold of planning that is not compared, counted here and there (P-2098).
        let groups = null; let plans = null; let apart = null;
        if (files && !options.only) {
          const remade = !!result.remade;
          try {
            const { groups: mine, plans: here } = await planDiff.allOf(files[0]); const { groups: theirs, plans: there } = await planDiff.allOf(files[1]);
            plans = Object.fromEntries(planDiff.KINDS.map((kind) => [kind, groupDiff.compare(here[kind], there[kind], { remade, strict: !remade })]));
            groups = groupDiff.compare(mine, theirs, { remade });
            apart = Object.keys(here.apart).filter((k) => here.apart[k] || there.apart[k]).map((kind) => ({ kind, here: here.apart[kind], there: there.apart[kind] }));
            await leadTo(datasetId, [groups].concat(Object.values(plans)));
          } catch (err) { plans = null; D.log('model-diff', 'the groups, the templates and the schedules were not compared', err); }
        }
        ended(options.signal);
        return Object.assign(result, { groups, plans, apart, other: { label: other.label, bytes: other.bytes, ref } });
      } finally { other.release(); }
    }
    /** A value of the server's diff in words: a reference by GlobalId, an instance by its class, a list in brief, or the scalar. */
    function serverValue(v) {
      if (v === null || v === undefined || v === '') return null;
      if (Array.isArray(v)) { const s = JSON.stringify(v); return s.length > 60 ? s.slice(0, 57) + '…' : s; }
      if (typeof v === 'object') return v.guid !== undefined ? String(v.guid) : String(v.type || JSON.stringify(v).slice(0, 60));
      return String(v);
    }
    /** Metres of a length unit as the facts of a file name it (data/ifc-step); a unit not known leaves the numbers as they are. */
    const METRES = { m: 1, mm: 1e-3, cm: 1e-2, dm: 1e-1, km: 1e3 };
    /** The server's matrix of a placement (four rows, where it lies in the last column) as `fieldsOf` has a placement: where it lies, its x and its z; null when it is none. @param {any} m @param {number} metre */
    function placeOf(m, metre) {
      if (!Array.isArray(m) || m.length !== 4 || !m.every((r) => Array.isArray(r) && r.length === 4 && r.every((v) => typeof v === 'number' && Number.isFinite(v)))) return null;
      return [m[0][3] * metre, m[1][3] * metre, m[2][3] * metre, m[0][0], m[1][0], m[2][0], m[0][2], m[1][2], m[2][2]];
    }
    /**
     * The attributes of an element in the server's diff as fields in words. A placement is told as this app's own comparison tells it
     * (P-1884): where the element lies, x, y and z in metres, and how it is turned; one that differs by less than that keeps every decimal.
     * @param {any} attributes [{path, old, new}] @param {string} [unit] the file's length unit, which the server's numbers are in
     * @param {{scale?: {a?: any, b?: any}|null, moved?: any, back?: boolean}} [more] scale: how many metres each side's unit is, as the server says it, since two
     *   versions may be in different units (P-1908); moved: how the element went from `old` to `new` in metres (P-1885), and with `back` from `new` to `old`
     * @returns {Array<{name: string, here: any, there: any, by?: string}>}
     */
    function serverFields(attributes, unit, more = {}) {
      const own = METRES[String(unit || 'm')] || 1; const scale = more.scale || {}; const known = Number(scale.a) > 0 && Number(scale.b) > 0;
      const way = more.moved && Array.isArray(more.moved.vector) && more.moved.vector.length === 3 && more.moved.vector.every((/** @type {any} */ v) => Number.isFinite(v)) ? more.moved.vector.map((/** @type {number} */ v) => (more.back ? v : -v) || 0) : null;
      return (Array.isArray(attributes) ? attributes : []).flatMap((x) => {
        const name = String(x.path || '');
        const here = name === 'ObjectPlacement' ? placeOf(x.old, known ? Number(scale.a) : own) : null; const there = name === 'ObjectPlacement' ? placeOf(x.new, known ? Number(scale.b) : own) : null;
        // It stands where it stood: the numbers differ with the files' units alone.
        if (here && there && known && !more.moved && Number(scale.a) !== Number(scale.b)) return [];
        if (here && there) {
          const fields = fieldsOf({ guid: '', fields: {}, place: here }, { guid: '', fields: {}, place: there });
          for (const f of fields) if (f.name === 'placering') f.by = metres(way || [0, 1, 2].map((q) => here[q] - there[q]));
          if (fields.length) return fields;
        }
        const said = (v, place) => (place ? place.slice(0, 3).map((n) => String(Math.round(n * 1e6) / 1e6)).join(', ') : serverValue(v));
        return [{ name, here: said(x.old, here), there: said(x.new, there) }];
      });
    }
    /** STEP ids of the server's answer: positive whole numbers only. */
    const stepIdsOf = (v) => (Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
    const CHANGES = new Set(['added', 'removed', 'changed']);
    /** Dataregium's `unplaced` or `shared` instances, with the count the server gives when it cut the list. */
    function instancesOf(list, count) {
      const raw = Array.isArray(list) ? list : [];
      const out = raw.slice(0, MAX_LIST).map((x) => ({ id: Number(x && x.step_id), type: String((x && x.type) || ''), side: x && x.side === 'b' ? 'b' : 'a', change: x && CHANGES.has(x.change) ? x.change : 'changed', objects: Number(x && x.objects) || 0 }))
        .filter((x) => Number.isInteger(x.id) && x.id > 0);
      return { list: out, count: Math.max(raw.length, Number(count) || 0) };
    }
    /** Dataregium's `dangling` (F287 a): the references of either file to an instance it lacks, with the count when the list was cut. */
    function danglingOf(list, count) {
      const raw = Array.isArray(list) ? list : [];
      const text = (v) => (v === null || v === undefined ? '' : String(v));
      const out = raw.slice(0, MAX_LIST).map((x) => ({ id: Number(x && x.step_id), type: text(x && x.entity), side: x && x.side === 'b' ? 'b' : 'a', guid: text(x && x.guid), attribute: text(x && x.attribute), missing: Number(x && x.missing) }))
        .filter((x) => Number.isInteger(x.id) && Number.isInteger(x.missing));
      return { list: out, count: Math.max(raw.length, Number(count) || 0) };
    }
    /**
     * Dataregium's diff (its OB-30) of this version (`a`) against another (`b`) in the shape `compare` gives: removed is only here,
     * added only there, the attributes that differ become fields; the ids of this file come from the table by GlobalId, the other
     * file's ids are unknown (0) and there are no bytes to draw it. Compared `by` "step" (its phase 5.1), every element also names the
     * instances under it that differ: `stepIds` in the other version's file (added or changed) and `stepIdsRemoved` in this one's,
     * with their counts when the server cut the lists, and the instances no object reaches (`unplaced`) or that too many reach
     * (`shared`) come apart; `by` "guid" (a re-export, or another document) has no STEP ids. The server knows nothing of the GlobalIds
     * this version's elements had before (`moves`, data/guid-moves): what it calls removed and added is one element, changed only when
     * the two rows say something else than the GlobalId (`guidThere` the former). The rest are in `renamed`: the server has not said whether they changed otherwise.
     * What the server pairs itself (`replaced`, and `replaced_unsure` as unsure) is in `renewed`, as in `compare` (P-2921).
     * @param {any} here the engine of this version, null when the app does not hold it: a host is then named by its GlobalId @param {any} json the server's answer @param {string} label @param {any} ref
     * @param {Record<string, string>} [moves] {was: now} @param {string} [unit] the file's length unit (its facts' units.LENGTHUNIT)
     */
    async function fromServer(here, json, label, ref, moves = {}, unit = '') {
      const a = here ? await elementsOf(here) : new Map();
      const byStep = json.by === 'step';
      const steps = (e) => {
        if (!byStep) return {};
        const there = stepIdsOf(e.step_ids); const removed = stepIdsOf(e.step_ids_removed);
        return { stepIds: there, stepIdsCount: Math.max(there.length, Number(e.step_ids_count) || 0), stepIdsRemoved: removed, stepIdsRemovedCount: Math.max(removed.length, Number(e.step_ids_removed_count) || 0) };
      };
      const of = (e) => { const own = a.get(String(e.guid)); return Object.assign({ guid: String(e.guid), id: own ? own.id : 0, typ: String(e.type || ''), namn: String(e.name || ''), vaning: String(e.storey || '') }, e.host ? { host: String(e.host), hostName: hostName(String(e.host)) } : {}, steps(e)); };
      // An opening, a door or a window says which element it is in (P-1885), by that one's name here.
      const hostName = (guid) => { const x = a.get(guid); return x ? [x.fields.typ, x.fields.namn].filter(Boolean).map(String).join(' ') : guid; };
      let removed = Array.isArray(json.removed) ? json.removed : []; let added = Array.isArray(json.added) ? json.added : []; const told = (e) => serverFields(e.attributes, unit, { scale: json.unit_scale, moved: e.moved }); const all = Array.isArray(json.changed) ? json.changed : [];
      // What differs only by the numbers of another unit has not changed.
      const changedIn = all.filter((e) => !Array.isArray(e.attributes) || !e.attributes.length || stepIdsOf(e.step_ids).length || stepIdsOf(e.step_ids_removed).length || told(e).length);
      const mine = new Map(removed.map((e) => [String(e.guid), e])); const pairs = [];
      for (const o of added) { const e = mine.get(String(moves[String(o.guid)])); if (e && !mine.has(String(o.guid))) { pairs.push([e, o]); mine.delete(String(e.guid)); } }
      const now = new Map(added.map((e) => [String(e.guid), e])); const known = new Set(pairs.flat()); const said = /** @type {any[]} */ ([]);
      for (const [list, sure] of [[json.replaced, true], [json.replaced_unsure, false]]) for (const x of Array.isArray(list) ? list : []) {
        const [e, o] = [mine.get(String(x.old)), now.get(String(x.new))];
        if (e && o && !known.has(e) && !known.has(o)) { known.add(e); known.add(o); said.push([e, o, sure, ['place', 'tag', 'name', 'moved', 'shape'].includes(x.why) ? x.why : 'place']); }
      }
      if (known.size) { removed = removed.filter((e) => !known.has(e)); added = added.filter((e) => !known.has(e)); }
      const twin = ([e, o]) => {
        const x = of(e); const y = of(o);
        const fields = ['typ', 'namn', 'vaning'].filter((k) => !same(x[k], y[k])).map((k) => ({ name: k, here: x[k], there: y[k] }));
        return Object.assign(x, y.stepIds ? { stepIds: y.stepIds, stepIdsCount: y.stepIdsCount } : {}, { idThere: 0, guidThere: y.guid, fields, moreFields: 0 });
      };
      const twins = pairs.map(twin); const again = said.map(([e, o, sure, why]) => Object.assign(twin([e, o]), { sure, why, unsure: !sure }));
      const renewed = again.map((e) => ({ guid: e.guid, id: e.id, typ: e.typ, namn: e.namn, vaning: e.vaning, idThere: 0, guidThere: e.guidThere, sure: e.sure, why: e.why, differs: e.fields.length > 0 })).sort((x, y) => Number(x.sure) - Number(y.sure));
      const moved = twins.concat(again).filter((e) => e.fields.length); const renamed = twins.filter((e) => !e.fields.length);
      const changed = moved.concat(changedIn.slice(0, MAX_LIST).map((e) => {
        const fields = told(e);
        return Object.assign(of(e), { idThere: 0, fields: fields.slice(0, MAX_FIELDS), moreFields: Math.max(0, fields.length - MAX_FIELDS) });
      })).slice(0, MAX_LIST);
      const tally = words.tally(); for (const e of changed) tally.add(e.fields);
      const equal = (Number(json.same) || 0) + (all.length - changedIn.length) + renamed.length + again.filter((e) => !e.fields.length).length; const nChanged = changedIn.length + moved.length;
      return { onlyHere: removed.slice(0, MAX_LIST).map(of), onlyThere: added.slice(0, MAX_LIST).map(of), changed, renamed, common: tally.common(), shapes: null, server: true, renewed: renewed.slice(0, MAX_LIST),
        anew: { sure: renewed.filter((e) => e.sure).length, unsure: renewed.filter((e) => !e.sure).length, unmeasured: Number(json.undrawn) || 0 }, only: 0,
        counts: { here: removed.length + nChanged + equal, there: added.length + nChanged + equal, onlyHere: removed.length, onlyThere: added.length, changed: nChanged },
        truncated: !!json.truncated || removed.length > MAX_LIST || added.length > MAX_LIST || nChanged > MAX_LIST, other: { label, bytes: null, ref },
        by: byStep ? 'step' : json.by === 'guid' ? 'guid' : null,
        unplaced: byStep ? instancesOf(json.unplaced, json.unplaced_count) : null, shared: byStep ? instancesOf(json.shared, json.shared_count) : null, dangling: danglingOf(json.dangling, json.dangling_count) };
    }
    /** A server's comparison held to some elements of this version, as `compare` with `only`. @param {any} got @param {Set<number>} only */
    function within(got, only) {
      const mine = (list) => list.filter((e) => only.has(e.id)); const onlyHere = mine(got.onlyHere); const changed = mine(got.changed);
      const tally = words.tally(); for (const e of changed) tally.add(e.fields);
      return Object.assign({}, got, { onlyHere, changed, renamed: mine(got.renamed || []), renewed: mine(got.renewed || []), onlyThere: [], common: tally.common(), only: only.size, unplaced: null, shared: null,
        counts: { here: only.size, there: only.size - onlyHere.length, onlyHere: onlyHere.length, onlyThere: 0, changed: changed.length } }, got.anew ? { anew: { sure: mine(got.renewed || []).filter((e) => e.sure).length, unsure: mine(got.renewed || []).filter((e) => !e.sure).length, unmeasured: 0 } } : {});
    }
    return { FIELDS, MAX_LIST, MOVED, TURNED, REMADE, elementsOf, ownReader, fieldsOf, withShape, judge, serverFields, paired, compare, openOther, choices, diff, fromServer, within };
  });
})();
