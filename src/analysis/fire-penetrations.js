// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Genomföringar i brandklassade väggar och bjälklag (P-3093): every pipe, duct and cable of a model and its linked models that goes
 * through a wall or a slab with a fire rating, whether the hole is drawn (IfcOpeningElement) and whether the model shows a seal.
 * IFC has no class and no property set of its own for a fire seal. What the standard gives is read, and nothing is asked for beside it:
 * - the requirement: FireRating of the opening (Pset_OpeningElementCommon, IFC 4.3), else of the wall or the slab (its own, then its type's);
 * - the seal: what fills the opening (IfcRelFillsElement) and is no door, window, pipe or duct, an IfcDiscreteAccessory with FILLER, an
 *   IfcFastener with MORTAR, or an accessory, a fastener, a covering or a proxy whose name says that it is a fire seal, where it lies;
 * - the seal's own class: FireRating in any of its sets. An accessory and a fastener have none in the standard, so it is often unknown.
 * Insulation and a sleeve are no seal by themselves, and a fire damper is named but does not close the gap round the duct.
 * The geometry is analysis/void-provision-core's; the answer has model health's form (ui/kinds/check-list).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/fire-penetrations', ['data/datasets', 'data/model-links', 'analysis/clash', 'analysis/schedule', 'analysis/model-health', 'analysis/void-provisions', 'analysis/void-provision-core', 'platform/worker-parts', 'engines/ifc-said', 'data/ifc-places', 'analysis/clash-wholes'],
    (datasets, links, clash, schedule, health, voids, core, workerParts, ifc, places, wholes) => {
      const CHECKS = [{ id: 'B01', severity: 'major' }, { id: 'B02', severity: 'major' }, { id: 'B03', severity: 'minor' }, { id: 'B04', severity: 'minor' }, { id: 'B05', severity: 'info' }];
      const EXAMPLES = 200;
      const HOST = /^IFC(WALL|SLAB|ROOF)(STANDARDCASE|ELEMENTEDCASE)?$/;
      /** Pipes, ducts and cables, and what sits in their line. */
      const LINE = /^IFC(\w*(SEGMENT|FITTING)|DAMPER|VALVE|DUCTSILENCER|FLOWCONTROLLER|FLOWTREATMENTDEVICE|DISTRIBUTION(FLOW)?ELEMENT)$/;
      const SEALS = ['IFCDISCRETEACCESSORY', 'IFCFASTENER', 'IFCCOVERING', 'IFCBUILDINGELEMENTPROXY', 'IFCBUILDINGELEMENTPART'];
      /** What names a fire seal in Swedish, English and German, and the standard's own word for a seal in a penetration (Grommet). */
      const NAMED = /brand\s?(tät|manschett|stopp|fog)|(genomförings|rör|kabel)tät|fire[\s_-]*(stop|seal|collar|sleeve|barrier)|intumescent|penetration[\s_-]*seal|grommet|brandschott|abschott|rohrschott|kabelschott|brandschutz-?(manschette|kitt|mörtel|masse|dichtung)/i;
      const DAMPERS = ['FIREDAMPER', 'FIRESMOKEDAMPER'];
      const NOTHING = /^(-+|–|x|0|none|no|n\/?a|nej|ingen|inga|inget|saknas|nein|kein|keine|ohne|unknown|unset|null|(not|user)[ _]?defined)$/i;
      const q = (s) => `'${String(s).replace(/'/g, "''")}'`; const idOf = (v) => (v && v.r !== undefined ? Number(v.r) : 0);
      const ratingOf = (v) => { const s = String(v === null || v === undefined ? '' : v).trim(); return NOTHING.test(s) ? '' : s; };

      /** The minutes of a fire class as national classes write them (EI 60, REI120-M, F 90, A60, 2 h); null when it says none. @param {string} s @returns {number|null} */
      function minutesOf(s) {
        const h = /(\d+(?:[.,]\d+)?)\s*(h|hr|hrs|hours?|tim(mar|me)?|std|stunden?)\b/i.exec(String(s)); if (h) return Number(h[1].replace(',', '.')) * 60;
        const m = /(?:^|\D)(\d{2,3})(?!\d)/.exec(String(s)); return m ? Number(m[1]) : null;
      }

      /** What a file says of its elements and openings. @param {string} id */
      async function facts(id) {
        const { engine } = await datasets.ensureOpen(id); const all = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
        const list = (/** @type {string[]} */ names) => names.map(q).join(', ');
        const rows = new Map((await all('select id, guid, typ, namn, vaning, objekttyp, typnamn from data')).map((r) => [Number(r[0]), { id: Number(r[0]), guid: String(r[1] || ''), typ: String(r[2] || ''), namn: String(r[3] || ''), vaning: String(r[4] || ''), names: [r[3], r[5], r[6]].filter(Boolean).join(' ') }]));
        const rating = new Map(); for (const [eid, value] of await all("select id, varde from _properties where namn = 'FireRating' order by coalesce(kalla, '') = 'typ'")) { const v = ratingOf(value); if (v && !rating.has(Number(eid))) rating.set(Number(eid), v); }
        const kinds = new Map(); const typeKinds = new Map(); const typed = []; const holes = new Map(); const hosts = new Map(); const fills = new Map(); const sets = [];
        const KINDED = ['IFCDISCRETEACCESSORY', 'IFCFASTENER', 'IFCDAMPER']; const TYPES = KINDED.map((x) => x + 'TYPE');
        for (const [no, cls, text] of await all(`select id, upper(typ), attribut from _entities where upper(typ) in (${list(KINDED.concat(TYPES, voids.OPENINGS, ['IFCRELDEFINESBYTYPE', 'IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT', 'IFCRELDEFINESBYPROPERTIES']))})`)) {
          const a = schedule.argsOf(String(text || ''));
          if (cls === 'IFCRELVOIDSELEMENT') hosts.set(idOf(a[5]), idOf(a[4])); else if (cls === 'IFCRELFILLSELEMENT') fills.set(idOf(a[4]), (fills.get(idOf(a[4])) || []).concat(idOf(a[5])));
          else if (cls === 'IFCRELDEFINESBYPROPERTIES') sets.push([idOf(a[5]), (Array.isArray(a[4]) ? a[4] : []).map(idOf)]); else if (cls === 'IFCRELDEFINESBYTYPE') typed.push([idOf(a[5]), (Array.isArray(a[4]) ? a[4] : []).map(idOf)]);
          else if (voids.OPENINGS.includes(cls)) { if (places.predefinedOf(cls, a) !== 'RECESS') holes.set(Number(no), { id: Number(no), guid: String(a[0] || ''), typ: 'IfcOpeningElement', namn: String(a[2] || ''), vaning: '', rating: '' }); }
          else (TYPES.includes(cls) ? typeKinds : kinds).set(Number(no), places.predefinedOf(cls, a));
        }
        for (const [type, ids] of typed) { const k = typeKinds.get(type); if (k) for (const x of ids) if (!kinds.get(x) || kinds.get(x) === 'NOTDEFINED') kinds.set(x, k); }
        // An opening is no row of the model's table: its FireRating is read from the file's own lines.
        const about = sets.filter(([, ids]) => ids.some((/** @type {number} */ x) => holes.has(x)));
        if (about.length) {
          const read = async (/** @type {string} */ cls, /** @type {string} */ more) => new Map((await all(`select id, attribut from _entities where upper(typ) = '${cls}' and ${more}`)).map((r) => [Number(r[0]), schedule.argsOf(String(r[1] || ''))]));
          const own = await read('IFCPROPERTYSET', "attribut like '%Pset_OpeningElementCommon%'"); const values = own.size ? await read('IFCPROPERTYSINGLEVALUE', "attribut like '''FireRating''%'") : new Map();
          for (const [set, ids] of about) for (const p of own.has(set) ? own.get(set)[4] || [] : []) { const a = values.get(idOf(p)); const v = a && ratingOf(a[2] && typeof a[2] === 'object' ? a[2].v : a[2]); if (v) for (const x of ids) if (holes.has(x)) holes.get(x).rating = v; }
        }
        for (const [x, h] of holes) { h.host = hosts.get(x) || 0; h.fills = fills.get(x) || []; h.door = h.fills.some((/** @type {number} */ y) => /^Ifc(Door|Window)/.test((rows.get(y) || { typ: '' }).typ)); }
        /** Whether an element is a seal by what it is or by its name. @param {number} eid @param {string} cls */
        const seals = (eid, cls) => SEALS.includes(cls) && ((cls === 'IFCDISCRETEACCESSORY' && kinds.get(eid) === 'FILLER') || (cls === 'IFCFASTENER' && kinds.get(eid) === 'MORTAR') || NAMED.test((rows.get(eid) || { names: '' }).names));
        return { rows, rating, kinds, holes, seals };
      }

      /**
       * The penetrations of a model and its linked models. @param {string} datasetId
       * @returns {Promise<any>} as analysis/model-health `run`, with `passes` (all of them in rated walls and slabs: host, through, hole, shape, demand, seals, dampers, rating), `empty`, and counted
       *   `hosts` (walls and slabs), `rated` (those with a class), `lines` (pipes, ducts and cables), `through` and `plain` (penetrations with and without a requirement); `unread`: what could not be tried and why ('lines', 'rating', 'plain')
       */
      async function run(datasetId) {
        const ds = await datasets.get(datasetId); const t0 = performance.now(); const files = await clash.filesOf(datasetId, [datasetId].concat(await links.read(datasetId)));
        const said = new Map(); const items = /** @type {any[]} */ ([]); const asked = new Map(); let hosts = 0; let lines = 0;
        try {
          for (const f of files) {
            const got = await facts(f.id); said.set(f.id, got); const bytes = await voids.bytesOf(f.id); const key = (/** @type {number} */ x) => f.id + ':' + x;
            const tree = await wholes.read(f.id); const layers = new Map(); const wallOf = (/** @type {number} */ x) => wholes.hostOf(tree, x);
            const inWalls = Array.from(tree.up.keys()).filter((x) => { const w = wallOf(x); return w !== null && !tree.body.has(w); }).map((x) => String(tree.cls.get(x)));
            const types = (await voids.typesOf(f.id)).filter((x) => HOST.test(x.toUpperCase()) || LINE.test(x.toUpperCase()) || SEALS.includes(x.toUpperCase()) || voids.goes(x)).map((x) => x.toUpperCase());
            for (const b of await ifc.bodies(bytes, Array.from(new Set(types.concat(inWalls, got.holes.size ? voids.OPENINGS : []))))) {
              const item = (/** @type {string} */ role, more = {}) => items.push(Object.assign({ key: key(b.id), role, pos: voids.placed(b.pos, f.placed.matrix), ix: b.ix }, more)); const cls = b.type;
              if (voids.OPENINGS.includes(cls)) { const h = got.holes.get(b.id); if (h && h.host) { const w = wallOf(h.host); item('hole', { of: key(w !== null && !tree.body.has(w) ? w : h.host), door: h.door }); } continue; }
              if (got.seals(b.id, cls)) { item('seal'); continue; }
              const wall = wallOf(b.id); if (wall !== null) { if (!tree.body.has(wall)) layers.set(wall, (layers.get(wall) || []).concat({ pos: voids.placed(b.pos, f.placed.matrix), ix: b.ix })); continue; }
              if (HOST.test(cls)) { item('host'); hosts++; } else if (LINE.test(cls)) { item('other'); lines++; } else if (!SEALS.includes(cls) || cls === 'IFCBUILDINGELEMENTPROXY') item('thing');
            }
            for (const [w, l] of layers) { items.push(Object.assign({ key: key(w), role: 'host' }, wholes.oneBody(l))); hosts++; }
            // A wall made of parts may have its class on a part.
            for (const x of items) if (x.role === 'host' && x.key.startsWith(f.id + ':')) { const w = Number(x.key.slice(f.id.length + 1)); const own = got.rating.get(w) || wholes.partsOf(tree, w).map((/** @type {number} */ y) => got.rating.get(y)).find(Boolean); if (own) asked.set(x.key, own); }
          }
        } finally { ifc.release(); }
        const raw = lines ? await workerParts.compute('fire-penetrations', core.source, 'dataspatiumVoidProvisionCore', { items, cross: true }, items.flatMap((x) => [x.pos.buffer, x.ix.buffer])) : { passes: [], empty: [] };
        const elementOf = (/** @type {string} */ key) => { const i = key.lastIndexOf(':'); const from = key.slice(0, i); const id = Number(key.slice(i + 1)); const got = said.get(from); const x = got.holes.get(id) || got.rows.get(id) || { id, guid: '', typ: '', namn: '', vaning: '' }; return { id, guid: x.guid, typ: x.typ, namn: x.namn, vaning: x.vaning, datasetId: from, rating: got.rating.get(id) || x.rating || '' }; };
        // The pipe or the duct stands for the penetration, not the damper or the valve in it, whichever order they are drawn in.
        const first = (/** @type {any} */ a, /** @type {any} */ b) => Number(!/Segment$/.test(a.typ)) - Number(!/Segment$/.test(b.typ)) || a.id - b.id;
        const kindOf = (/** @type {any} */ x) => said.get(x.datasetId).kinds.get(x.id) || '';
        /** What fills an opening and is no door, window, pipe or duct is there to close it, whatever class it has. @param {string|null} key @returns {any[]} */
        const filling = (key) => { if (!key) return []; const i = key.lastIndexOf(':'); const from = key.slice(0, i); const got = said.get(from); return got.holes.get(Number(key.slice(i + 1))).fills.map((/** @type {number} */ x) => elementOf(from + ':' + x)).filter((/** @type {any} */ x) => x.typ && !/^Ifc(Door|Window)/.test(x.typ) && !LINE.test(x.typ.toUpperCase())); };
        const whole = (/** @type {any} */ x) => {
          const hole = x.hole ? elementOf(x.hole) : null; const seals = filling(x.hole); for (const k of x.seals) { const s = elementOf(k); if (!seals.some((y) => y.id === s.id && y.datasetId === s.datasetId)) seals.push(s); }
          return { host: elementOf(x.host), hole, seals, demand: (hole && hole.rating) || asked.get(x.host) || '', width: x.width, height: x.height };
        };
        const every = raw.passes.map((/** @type {any} */ x) => { const through = x.keys.map(elementOf).sort(first); const p = Object.assign(whole(x), { through, shape: x.shape, dampers: through.filter((/** @type {any} */ y) => DAMPERS.includes(kindOf(y))) }); return Object.assign(p, { state: stateOf(p) }); });
        const passes = every.filter((/** @type {any} */ p) => p.demand); const plain = every.length - passes.length; const empty = raw.empty.map(whole).filter((/** @type {any} */ x) => x.demand && !x.seals.length);
        const lists = { B01: passes.filter((/** @type {any} */ p) => p.state === 'open'), B02: passes.filter((/** @type {any} */ p) => p.state === 'weaker'), B03: passes.filter((/** @type {any} */ p) => !p.hole && !p.shape), B04: empty, B05: passes.filter((/** @type {any} */ p) => p.state === 'unknown') };
        const checks = Object.fromEntries(Object.entries(lists).map(([id, list]) => [id, { count: list.length, level: id === 'B05' ? 'info' : undefined,
          ids: list.map((/** @type {any} */ p) => [p.through && p.through[0], p.host].find((x) => x && x.datasetId === datasetId)).filter(Boolean).map((/** @type {any} */ x) => x.id),
          examples: list.slice(0, EXAMPLES).map((/** @type {any} */ p) => { const x = p.through ? p.through[0] : p.hole; return Object.assign({}, p, { id: x.id, guid: x.guid, typ: x.typ, namn: x.namn, file: x.datasetId === datasetId ? '' : (files.find((f) => f.id === x.datasetId) || { name: '' }).name }); }) }]));
        const out = health.resultOf({ checks }, { datasetId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS);
        const rated = asked.size; const all = CHECKS.map((c) => c.id); const holed = Array.from(said.values()).some((x) => Array.from(x.holes.values()).some((/** @type {any} */ h) => h.rating && !h.door));
        const unread = !lines ? [{ why: 'lines', n: 0, checks: all }] : !rated && !holed ? [{ why: 'rating', n: plain, checks: all }] : plain ? [{ why: 'plain', n: plain, checks: [] }] : [];
        if (unread.length && unread[0].checks.length) for (const c of out.checks) c.status = 'unread';
        return Object.assign(out, { passes, empty, hosts, rated, lines, through: passes.length, plain, unread });
      }
      /** How a penetration stands: 'open' with no seal in the model, 'unknown' when the seal's class is not told or cannot be compared, 'weaker' when it is told and has fewer minutes, else 'sealed'. @param {any} p */
      function stateOf(p) {
        if (!p.seals.length) return 'open'; const need = minutesOf(p.demand); const has = p.seals.map((/** @type {any} */ x) => minutesOf(x.rating)).filter((/** @type {any} */ x) => x !== null);
        return need === null || !has.length ? 'unknown' : Math.max(...has) < need ? 'weaker' : 'sealed';
      }
      const nameOf = (/** @type {any} */ x) => [x.typ, x.namn].filter(Boolean).join(' ') || x.guid || '#' + x.id;
      /** What a check found, in words. @param {any} c @param {any} x an example @returns {string} */
      function detailOf(c, x) {
        const t = D.t; const seals = x.seals.map((/** @type {any} */ s) => nameOf(s) + (s.rating ? ' ' + s.rating : ''));
        return [t('firepen.in', { name: nameOf(x.host), rating: x.demand }), x.host.vaning, c.id === 'B04' ? t('firepen.size', { w: Math.round(x.width * 1000), h: Math.round(x.height * 1000) }) : x.hole ? t('firepen.hole', { name: x.hole.namn || x.hole.guid }) : t(x.shape ? 'firepen.shape' : 'firepen.nohole'),
          seals.length ? t('firepen.seal', { names: seals.join(', ') }) : c.id === 'B03' ? t('firepen.open') : '', x.dampers && x.dampers.length ? t('firepen.damper', { names: x.dampers.map(nameOf).join(', ') }) : '', x.file].filter(Boolean).join(' · ');
      }
      /** @param {any} r @returns {string} */
      const summaryOf = (r) => D.t('firepen.summary', { n: r.through, rated: r.rated, hosts: r.hosts, sealed: r.passes.filter((/** @type {any} */ p) => p.seals.length).length, s: D.require('ui/i18n').formatNumber(r.seconds) });
      return { CHECKS, minutesOf, ratingOf, stateOf, run, detailOf, summaryOf };
    });
})();
