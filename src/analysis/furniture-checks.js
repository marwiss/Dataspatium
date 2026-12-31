// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Möbelkontroll (P-429): an IFC model's furniture and fittings against its walls, doors and rooms, without Python. The bodies come from the IFC
 * engine and are tried by analysis/furniture-core in a worker of its own; the answer is in model health's form (ui/kinds/check-list).
 * A chair is told by its PredefinedType, its own or its type's, and where there is none by its name; it is taken as something moved
 * aside. The free depths are the app's own values and the person's to change, also for one kind of piece (analysis/furniture-rules).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/furniture-checks', ['data/datasets', 'data/model', 'analysis/schedule', 'analysis/model-health', 'engines/ifc-said', 'analysis/furniture-core', 'platform/worker-parts', 'analysis/furniture-rules', 'data/ifc-places', 'data/wall-parts'], (datasets, model, schedule, health, ifc, core, workerParts, own, places, wallParts) => {
    const CHECKS = [{ id: 'M01', severity: 'minor' }, { id: 'M02', severity: 'major' }, { id: 'M03', severity: 'minor' }];
    /** The free depth at a piece and at a door, in metres. */
    const FRONT = 0.7; const PASS = 0.8;
    const EXAMPLES = 20;
    const FURNITURE = ['IFCFURNITURE', 'IFCFURNISHINGELEMENT', 'IFCSYSTEMFURNITUREELEMENT'];
    const FITTINGS = ['IFCSANITARYTERMINAL', 'IFCELECTRICAPPLIANCE'];
    const TYPES = ['IFCFURNITURETYPE', 'IFCSYSTEMFURNITUREELEMENTTYPE', 'IFCSANITARYTERMINALTYPE', 'IFCELECTRICAPPLIANCETYPE'];
    const KIND = Object.assign(Object.fromEntries(FURNITURE.map((c) => [c, 'furniture'])), {
      IFCSPACE: 'room', IFCDOOR: 'door', IFCDOORSTANDARDCASE: 'door', IFCOPENINGELEMENT: 'opening', IFCOPENINGSTANDARDCASE: 'opening',
      IFCWALL: 'block', IFCWALLSTANDARDCASE: 'block', IFCWALLELEMENTEDCASE: 'block', IFCCURTAINWALL: 'block', IFCPLATE: 'block', IFCCOLUMN: 'block', IFCCOLUMNSTANDARDCASE: 'block',
      IFCRAILING: 'block', IFCSTAIR: 'block', IFCSTAIRFLIGHT: 'block', IFCSANITARYTERMINAL: 'fitting', IFCELECTRICAPPLIANCE: 'fitting', IFCFLOWTERMINAL: 'block',
    });
    /** What a fitting stands against. */
    const WALL = /^IFC(WALL|CURTAINWALL)/;
    const CHAIR = /(^|[^a-zåäö])(\S*stol|pall|chair|stool)/i;
    /** The enumerations' words that say no kind of furniture. */
    const NO_KIND = ['NOTDEFINED', 'USERDEFINED'];

    async function facts(id) {
      const { engine } = await datasets.ensureOpen(id);
      const all = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const rows = new Map((await all('select id, guid, typ, namn, vaning, typnamn, objekttyp from data')).map((r) => [Number(r[0]), { id: Number(r[0]), guid: String(r[1] || ''), typ: String(r[2] || ''), namn: String(r[3] || ''), storey: String(r[4] || ''), names: [r[3], r[5], r[6]] }]));
      const refOf = (v) => (v && v.r !== undefined ? Number(v.r) : null);
      const kinds = new Map(); const skip = new Set(); const types = new Map(); const typed = [];
      const kindOf = (cls, a) => { const w = places.predefinedOf(cls, a); return w && !NO_KIND.includes(w) ? w : null; };
      const list = FURNITURE.concat(FITTINGS, TYPES, ['IFCRELDEFINESBYTYPE', 'IFCRELFILLSELEMENT', 'IFCSPACE']).map((c) => `'${c}'`).join(', ');
      for (const r of await all(`select id, upper(typ), attribut from _entities where upper(typ) in (${list})`)) {
        const eid = Number(r[0]); const a = schedule.argsOf(String(r[2] || ''));
        if (r[1] === 'IFCRELDEFINESBYTYPE') typed.push([refOf(a[5]), (Array.isArray(a[4]) ? a[4] : []).map(refOf)]);
        else if (r[1] === 'IFCRELFILLSELEMENT') skip.add(refOf(a[4]));
        else if (TYPES.includes(r[1])) types.set(eid, kindOf(r[1], a));
        // A room for a storey's gross area holds the others.
        else if (r[1] === 'IFCSPACE') { if (places.predefinedOf(r[1], a) === 'GFA') skip.add(eid); } else if (kindOf(r[1], a)) kinds.set(eid, kindOf(r[1], a));
      }
      for (const [type, ids] of typed) if (types.get(type)) for (const x of ids) if (!kinds.has(x)) kinds.set(x, types.get(type));
      const loose = new Set();
      for (const row of rows.values()) if (FURNITURE.includes(row.typ.toUpperCase()) && (kinds.has(row.id) ? kinds.get(row.id) === 'CHAIR' : CHAIR.test(row.namn))) loose.add(row.id);
      return { rows, loose, skip, kinds };
    }
    /** The core in a worker of its own, which ends with the answer. @param {any} input @param {ArrayBuffer[]} transfer @returns {Promise<any>} */
    const compute = (input, transfer) => workerParts.compute('furniture-checks', core.source, 'dataspatiumFurnitureCore', input, transfer);

    /**
     * Try a model's furniture. @param {string} datasetId @param {{front?: number, pass?: number, rules?: Array<{what: string, front: number}>}} [options] metres; rules: the person's own
     * @returns {Promise<any>} as analysis/model-health `run`, with `furniture`, `fittings`, `doors` and `rooms` counted and `unread`: what could not be
     *   tried and why ('furniture', 'doors' or 'rooms': the model has none)
     */
    async function run(datasetId, options = {}) {
      const ds = await datasets.get(datasetId);
      const original = ds ? await model.original(datasetId) : null;
      if (!original) throw new Error(D.t('clash.err.nofile', { name: ds ? ds.name : datasetId }));
      const t0 = performance.now();
      const f = await facts(datasetId);
      const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const items = []; const transfer = []; const byRule = new Map(); const rules = own.clean({ rules: options.rules }).rules;
      for (const b of await wallParts.bodies(ifc, bytes, Object.keys(KIND))) {
        if (f.skip.has(b.id)) continue;
        const kind = f.loose.has(b.id) ? 'loose' : KIND[b.type]; const row = f.rows.get(b.id);
        const rule = rules.length && row && (kind === 'furniture' || kind === 'fitting') ? own.of(rules, { typ: row.typ, kind: f.kinds.get(b.id), names: row.names }) : null;
        if (rule) byRule.set(b.id, rule.what);
        items.push({ id: b.id, kind, wall: WALL.test(b.type), front: rule ? rule.front : undefined, pos: b.pos, ix: b.ix });
        transfer.push(b.pos.buffer, b.ix.buffer);
      }
      const raw = await compute({ items, front: Number(options.front) || FRONT, pass: Number(options.pass) || PASS }, transfer);
      const unread = !raw.furniture && !raw.fittings ? [{ why: 'furniture', checks: ['M01', 'M02', 'M03'] }] : !raw.furniture ? [{ why: 'pieces', checks: ['M03'] }].concat(raw.doors ? [] : [{ why: 'doors', checks: ['M02'] }]) : !raw.doors ? [{ why: 'doors', checks: ['M02', 'M03'] }] : !raw.rooms ? [{ why: 'rooms', checks: ['M03'] }] : [];
      const checks = {};
      for (const c of CHECKS) {
        const list = raw.findings[c.id];
        checks[c.id] = { count: list.length, ids: list.map((x) => x.id), examples: list.slice(0, EXAMPLES).map((x) => {
          const r = f.rows.get(x.id) || { guid: '', typ: '', namn: '', storey: '' };
          const others = (x.others || []).map((id) => f.rows.get(id)).filter(Boolean).map((y) => y.namn || y.typ);
          return { id: x.id, guid: r.guid, typ: r.typ, namn: [r.namn, r.storey].filter(Boolean).join(', '), others: Array.from(new Set(others)), size: x.size, door: x.door, front: x.front, rule: byRule.get(x.id) || '' };
        }) };
      }
      const out = health.resultOf({ checks }, { datasetId, name: ds.name, seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS);
      const skipped = new Set(unread.flatMap((u) => u.checks));
      for (const c of out.checks) if (skipped.has(c.id) && c.status === 'pass') c.status = 'unread';
      return Object.assign(out, { furniture: raw.furniture, fittings: raw.fittings, doors: raw.doors, rooms: raw.rooms, ruled: byRule.size, unread });
    }
    return { CHECKS, FRONT, PASS, KIND, run };
  });
})();
