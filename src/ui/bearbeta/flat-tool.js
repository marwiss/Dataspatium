// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Upprepa lägenhet (P-2446), one of ui/bearbeta/build-tools' tools: the rooms of a flat, a bathroom or any others are chosen, as a zone
 * or by clicks in them, and laid again with their inner walls, doors, windows, fixtures and furniture where one clicks, turned or
 * mirrored, or at the same place on other storeys. data/flat-copy settles what goes along, what the building keeps and the steps, which
 * lie in Ändringar as one change that Ångra takes back whole. What was left out is said in the form, never passed over.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/flat-tool', ['ui/base', 'ui/basic', 'data/flat-copy', 'data/model-wholes'], (base, basic, flats, wholes) => {
    const { h, t, i18n } = base;
    const CORNERS = /** @type {Record<string, number[]>} */ ({ sw: [0, 1], se: [2, 1], ne: [2, 3], nw: [0, 3] });
    const fmt = (/** @type {number} */ v, /** @type {number} */ d = 10) => i18n.formatNumber(Math.round(v * d) / d);
    /** Names in a line of text, the first ones when there are many. @param {any[]} list */
    const named = (list) => { const all = [...new Set(list.map((x) => (typeof x === 'string' ? x : [x.name, x.called].filter(Boolean).join(' ') || x.type || '')).filter(Boolean))]; return all.slice(0, 6).join(', ') + (all.length > 6 ? ' ' + t('flat.more', { n: all.length - 6 }) : ''); };

    /** @param {any} kit build-tools' */
    function create(kit) {
      const { s } = kit;
      const o = { from: 'pick', rooms: /** @type {string[]} */ ([]), corner: 'sw', angle: 0, mirror: false, where: 'point', storeys: /** @type {string[]} */ ([]), replace: false, shell: false, structure: false, first: '', name: '', type: '', picking: true };
      /** What the file says, by its key. @type {{key: string, facts: any, error: string, busy: boolean}} */
      let held = { key: '', facts: null, error: '', busy: false }; let said = { lines: /** @type {string[]} */ ([]), refs: /** @type {string[]} */ ([]) }; let marks = '';
      /** The copies laid whose steps the plan has not yet. @type {Array<{storey: string, rings: number[][][], ref: string}>} */
      let laid = [];
      const ops = () => (kit.options.ops ? kit.options.ops() || [] : []);
      const source = () => (kit.options.flatSource ? kit.options.flatSource() : null);
      /** The facts of the file shown, read when they are not. @returns {any} null while they are read or cannot be */
      function facts() {
        const src = source(); if (!src) return null;
        if (held.key !== src.key) {
          const mine = held = { key: src.key, facts: null, error: '', busy: true };
          Promise.resolve().then(() => src.read()).then((got) => { mine.facts = got; mine.error = got ? '' : t('flat.err.read'); }, (err) => { D.log('flat-tool', err); mine.error = t('flat.err.read'); }).then(() => { mine.busy = false; if (held === mine && s.tool === 'flat') { begin(); kit.render(); } });
        }
        return held.facts;
      }
      /** The rooms marked when the tool was taken are the first choice; a whole zone of them is that zone. */
      function begin() {
        const f = held.facts; if (!f) return; const marked = new Set((kit.options.marked ? kit.options.marked() : []).map(Number)); const key = [...marked].sort().join(); if (key === marks) return; marks = key;
        const guids = rooms().filter((x) => marked.has(x.room.id)).map((x) => x.room.guid); if (!guids.length) return;
        const zone = f.zones.find((/** @type {any} */ z) => z.rooms.length === guids.length && z.rooms.every((/** @type {number} */ r) => marked.has(r))); choose(zone ? String(zone.id) : 'pick'); if (!zone) { o.rooms = guids; o.picking = false; }
      }
      const plans = () => kit.storeys().map((/** @type {any} */ x) => { const key = kit.keyOf(x); return { key, storey: x, plan: kit.options.planOf ? kit.options.planOf(key) : null }; });
      /** Every room of the model with its storey. */
      const rooms = () => plans().flatMap((/** @type {any} */ p) => ((p.plan && p.plan.outlines) || []).filter((/** @type {any} */ x) => /^IfcSpace$/i.test(x.type) && x.rings && x.rings.length).map((/** @type {any} */ room) => ({ room, home: p })));
      /** @param {string} from */
      function choose(from) {
        o.from = from; said = { lines: [], refs: [] }; const zone = held.facts && held.facts.zones.find((/** @type {any} */ z) => String(z.id) === from); o.picking = !zone;
        const all = rooms(); o.rooms = zone ? all.filter((/** @type {any} */ x) => zone.rooms.includes(x.room.id)).map((/** @type {any} */ x) => x.room.guid) : [];
      }
      /** The flat as it is chosen: {flat, home}, or {key} of why there is none. */
      function now() {
        const f = facts(); if (!f) return null;
        const mine = rooms().filter((/** @type {any} */ x) => o.rooms.includes(x.room.guid)); if (!mine.length) return null; const home = mine[0].home;
        if (mine.some((/** @type {any} */ x) => x.home.key !== home.key)) return { home, flat: null, key: 'storeys' };
        return { home, key: '', flat: flats.pick(home.plan, mine.map((/** @type {any} */ x) => x.room.id), f, { shell: o.shell }) };
      }
      /** How many storeys a storey lies over another in its building. @param {any} a @param {any} b */
      function upFrom(a, b) { const list = kit.storeys().filter((/** @type {any} */ x) => String(x.building || '') === String(a.building || '')).sort((/** @type {any} */ x, /** @type {any} */ y) => (Number(x.elevation) || 0) - (Number(y.elevation) || 0)); const i = list.indexOf(a); const j = list.indexOf(b); return i < 0 || j < 0 ? 0 : j - i; }
      const lower = (/** @type {any[]} */ list) => new Set(list.map((v) => String(v || '').trim().toLowerCase()).filter(Boolean));
      /** The names taken in the model and by the steps. */
      function taken() {
        const nodes = Object.values(held.facts.read.nodes); const of = (/** @type {RegExp} */ re) => nodes.filter((/** @type {any} */ x) => re.test(x.c)).map((/** @type {any} */ x) => x.n); const made = ops();
        const attributes = made.flatMap((/** @type {any} */ x) => (x.tool === 'set_attributes' ? (x.items || []).map((/** @type {any} */ i) => i.name) : []));
        return { rooms: lower((kit.options.roomNames ? kit.options.roomNames() || [] : []).concat(of(/^IfcSpace$/i), attributes, made.flatMap((/** @type {any} */ x) => (x.tool === 'create_spaces' ? (x.rooms || []).flatMap((/** @type {any} */ r) => [r.name, r.number]) : x.tool === 'create_spatial' ? [x.name] : [])))),
          zones: lower(of(/^IfcZone$/i).concat(made.filter((/** @type {any} */ x) => x.tool === 'set_group' && !x.remove).map((/** @type {any} */ x) => x.name))),
          assemblies: lower(of(/^IfcElementAssembly$/i).concat(attributes, made.map((/** @type {any} */ x) => (x.tool === 'create_assembly' ? x.name : '')))),
          types: lower(of(/^IfcElementAssemblyType$/i).concat(made.map((/** @type {any} */ x) => (x.tool === 'create_assembly' ? x.type_name : '')))) };
      }
      /** The typed assembly the flat is already: the one with its walls, or all there is of it; and what stands loose beside it. @param {any} flat */
      function assemblyOf(flat) {
        const ix = wholes.indexOf(held.facts.read); const typed = flat.parts.filter((/** @type {number} */ x) => ix.nodes[x] && /^IfcElementAssembly$/i.test(ix.nodes[x].c) && ix.typeOf.has(x));
        const one = typed.length === 1 && (flat.parts.length === 1 || flat.inner.concat(flat.shell).some((/** @type {any} */ w) => w.top === typed[0])) ? typed[0] : null;
        return { id: one, name: one === null ? '' : ix.nodes[one].n || '', loose: one === null ? [] : flat.parts.filter((/** @type {number} */ x) => x !== one) };
      }
      /**
       * The same with the steps that wait: the assembly a copy laid before made of the flat is not in the file read until that is shown or
       * saved, and a second one of the same parts would leave the first empty. @param {any} flat @param {any} asm @param {any[]} pending @param {(x: any) => any} id
       */
      function waiting(flat, asm, pending, id) {
        const has = (/** @type {any} */ op, /** @type {any[]} */ list) => { const ids = new Set((op.ids || []).map(String)); return list.every((x) => ids.has(String(id(x)))); };
        if (asm.id !== null) return asm.loose.length && pending.some((op) => op.tool === 'add_to_assembly' && String(op.whole) === String(id(asm.id)) && has(op, asm.loose)) ? Object.assign({}, asm, { loose: [] }) : asm;
        const op = pending.find((x) => x.tool === 'create_assembly' && x.type_name && (x.ids || []).length === flat.parts.length && has(x, flat.parts)); const ref = op && ((op.refs || [])[0] || op.ref);
        return ref ? { id: ref, name: op.name || '', loose: [] } : asm;
      }
      const baseName = (/** @type {any} */ flat) => { const z = flat.zones.find((/** @type {any} */ x) => x.whole); const r = flat.rooms[0] || {}; return (z && z.name) || (flat.rooms.length === 1 ? r.called || r.name : '') || t('flat.name'); };
      const grip = (/** @type {any} */ flat) => CORNERS[o.corner].map((i) => flat.box[i]);
      const cornerOf = (/** @type {any} */ flat, /** @type {number[]} */ q) => ({ from: grip(flat), to: q, angle: o.angle, mirror: o.mirror });

      /** A point: a room of the storey is added or taken away while the rooms are chosen, else the flat is laid there. @param {number[]} q */
      function place(q) {
        s.error = ''; const f = facts(); const here = kit.storey(); if (!here) { s.error = t('flat.err.nostorey'); return; }
        if (!f) { s.error = source() ? held.error || t('model.edit.flat.reading') : t('flat.err.none'); return; }
        if (o.picking) {
          const key = kit.keyOf(here); const hit = rooms().find((/** @type {any} */ x) => x.home.key === key && flats.inside(q, flats.open(x.room.rings[0])));
          if (!hit) { s.error = t('flat.err.noroom'); return; }
          o.rooms = o.rooms.includes(hit.room.guid) ? o.rooms.filter((x) => x !== hit.room.guid) : o.rooms.concat([hit.room.guid]); o.from = 'pick'; return;
        }
        lay([{ storey: here, to: q }]);
      }
      /** The flat laid in one change. @param {Array<{storey: any, to: number[]|null}>} spots to: null for the place it has on its own storey */
      function lay(spots) {
        const got = now(); if (!got || !got.flat) { s.error = t('flat.err.' + ((got && got.key) || 'norooms')); return; }
        const { flat, home } = got; const src = source(); const no = (/** @type {any} */ x) => { s.error = t('flat.err.' + x.key, { names: named(x.names || []) }); };
        const early = flats.wrong(flat, null); if (early) { no(early); return; }
        if (!spots.length) { s.error = t('flat.err.nowhere'); return; }
        const names = taken(); const list = []; const told = /** @type {string[]} */ ([]); const pending = (kit.options.pending ? kit.options.pending() : ops()) || [];
        laid = laid.filter((x) => pending.some((/** @type {any} */ op) => (op.refs || []).includes(x.ref)));
        // What a step of the change set makes is named by its ref, as the file shown gives it a number that the saved one has not.
        const lost = new Set(); const id = (/** @type {any} */ x) => { if (typeof x !== 'number' || !src || !src.nameOf) return x; const ref = src.nameOf(x); if (ref === null || ref === undefined) lost.add(x); return ref === null || ref === undefined ? x : ref; };
        const asm = waiting(flat, assemblyOf(flat), pending, id); lost.clear();
        const plain = o.type.trim() || baseName(flat); const type = names.types.has(plain.toLowerCase()) ? flats.nextName(plain, names.types) : plain; const own = asm.id === null ? (names.assemblies.has(plain.toLowerCase()) ? flats.nextName(plain, names.assemblies) : plain) : asm.name || plain; names.assemblies.add(own.toLowerCase());
        const zone = flat.zones.find((/** @type {any} */ x) => x.whole);
        for (const spot of spots) {
          const key = kit.keyOf(spot.storey); const there = kit.options.planOf ? kit.options.planOf(key) : null; const place = spot.to ? cornerOf(flat, spot.to) : { from: grip(flat), to: grip(flat), angle: 0, mirror: false };
          const met = flats.meet(flat, place, there || {}, { structure: o.structure, laid: laid.filter((x) => x.storey === key).flatMap((x) => x.rings) });
          const bad = flats.wrong(flat, met, { replace: o.replace }); if (bad) { no(bad); return; }
          const room = flats.numbers(flat.rooms.map((/** @type {any} */ x) => x.name), names.rooms, { first: spots.length === 1 ? o.first : '', up: upFrom(home.storey, spot.storey) });
          if (room.taken) { no({ key: 'taken', names: [room.taken] }); return; }
          const wanted = spots.length === 1 ? o.name.trim() : ''; const name = wanted || flats.nextName(own, names.assemblies);
          list.push({ storey: key === home.key ? null : key, key, place, met, numbers: room.names, name, zone: zone ? wanted || flats.nextName(zone.name, names.zones) : null });
          told.push(t('flat.done', { rooms: named(room.names), storey: String(spot.storey.name || key) }));
          if (met.holes.length || met.same) told.push([met.holes.length ? t('flat.done.holes', { n: met.holes.length }) : '', met.same ? t('flat.done.same', { n: met.same }) : ''].filter(Boolean).join(' '));
          if (met.missing.length || met.partly.length) told.push(t('flat.done.missing', { names: named(met.missing.concat(met.partly)) }));
          if (met.crowded.length) told.push(t('flat.done.crowded', { names: named(met.crowded.map((/** @type {any} */ x) => x.name || t('flat.' + x.kind))) }));
        }
        const steps = flats.stepsOf(flat, list, { assembly: asm.id, name: own, type }); if (asm.loose.length) steps.unshift({ tool: 'add_to_assembly', args: { whole: asm.id, ids: asm.loose, move: true } });
        const nameAll = (/** @type {any} */ a) => Object.assign({}, a, a.ids ? { ids: a.ids.map(id) } : {}, ...['wall_id', 'type', 'id', 'whole'].filter((k) => typeof a[k] === 'number').map((k) => ({ [k]: id(a[k]) })));
        const copies = steps.map((x, i) => (x.tool === 'copy_elements' ? i : -1)).filter((i) => i >= 0); const refs = /** @type {string[]} */ ([]);
        const ready = steps.map((x, i) => ({ tool: x.tool, args: (/** @type {any[]} */ all, /** @type {string[]} */ prior) => { if (copies.includes(i - 1)) refs.push(prior[0]); return nameAll(typeof x.args === 'function' ? x.args(asm.loose.length ? all.slice(1) : all, prior) : x.args); } }));
        flat.parts.concat(flat.beside, flat.rooms.map((/** @type {any} */ x) => x.id), flat.zones.map((/** @type {any} */ x) => x.id), list.flatMap(({ met }) => met.rooms.concat(met.copies).map((/** @type {any} */ x) => x.id).concat(met.holes.flatMap((/** @type {any} */ x) => [x.args.wall_id, x.args.type]))), asm.id === null ? [] : [asm.id]).forEach(id);
        if (lost.size) { s.error = t('step.edit.new'); return; }
        if (!kit.addAll(ready)) return;
        refs.forEach((ref, i) => laid.push({ storey: list[i].key, rings: list[i].met.rings, ref })); said = { lines: told, refs }; o.first = ''; o.name = ''; if (spots.length === 1 && spots[0].to) s.drawn.push(spots[0].to);
        D.require('ui/overlays').toast.show(t('flat.added', { n: list.length }), { kind: 'ok' });
      }
      /** The flat where the pointer is, or the rooms chosen. */
      function sketch() {
        const got = held.facts ? now() : null; if (!got || !got.flat || !got.flat.box) return []; const { flat } = got; const here = kit.storey();
        if (o.picking || o.where !== 'point') return here && kit.keyOf(here) === got.home.key ? flat.rooms.map((/** @type {any} */ r) => ({ pts: r.ring.concat([r.ring[0]]) })) : [];
        if (!s.hover) return []; const { point } = flats.laid(cornerOf(flat, s.hover.slice(0, 2)));
        return flat.rooms.map((/** @type {any} */ r, /** @type {number} */ i) => ({ pts: r.ring.concat([r.ring[0]]).map(point), ...(i ? {} : { at: point(flats.middle(r.ring)), label: `${fmt(flat.area)} m²` }) })).concat(flat.inner.concat(flat.shell, flat.edges.filter((/** @type {any} */ x) => !x.long)).map((/** @type {any} */ w) => ({ pts: w.pts.map(point) })));
      }

      const attr = (/** @type {string} */ key, /** @type {any} */ more) => Object.assign({ title: t(`flat.${key}.tip`), 'data-model-tools-build': 'flat.' + key }, more || {});
      const yes = (/** @type {string} */ key, /** @type {boolean} */ on, /** @type {(v: boolean) => void} */ set, /** @type {any} */ label = t('flat.' + key), /** @type {any} */ more = attr(key)) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label }, more))); el.checked = on; el.addEventListener('change', () => { set(!!el.checked); s.error = ''; kit.render(); }); return el; };
      const pick = (/** @type {string} */ key, /** @type {string[]} */ list, /** @type {string} */ value, /** @type {(v: string) => void} */ set) => basic.select(t('flat.' + key), list.map((v) => ({ value: v, label: t(`flat.${key}.${v}`) })), value, (/** @type {string} */ v) => { set(v); s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      const line = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { class: 'dm-small', 'data-flat-line': key, text });
      /** What goes along and what the building keeps, in words. @param {any} flat */
      function lines(flat) {
        const counted = (/** @type {string} */ key, /** @type {number} */ n) => (n ? t('flat.takes.' + key, { n }) : ''); const along = [counted('walls', flat.inner.length + flat.shell.length), counted('things', flat.things.length + flat.beside.length)].filter(Boolean);
        const out = [line('takes', [t('flat.takes', { n: flat.rooms.length, area: fmt(flat.area) }), along.length ? t('flat.takes.with', { what: along.length > 1 ? t('flat.takes.both', { a: along[0], b: along[1] }) : along[0] }) : ''].filter(Boolean).join(' '))];
        const own = flat.edges.filter((/** @type {any} */ x) => x.ext || x.bears || x.long); if (own.length) out.push(line('building', t('flat.building', { names: named(own) })));
        const light = flat.edges.filter((/** @type {any} */ x) => !own.includes(x)); if (light.length) out.push(line('light', t('flat.light', { names: named(light) })));
        if (flat.kept.length) out.push(line('kept', t('flat.kept', { names: named(flat.kept) }))); if (flat.passing.length) out.push(line('passing', t('flat.passing', { names: named(flat.passing) })));
        if (flat.bare) out.push(line('bare', t('flat.bare', { n: flat.bare }))); if (flat.things.some((/** @type {any} */ x) => x.run)) out.push(line('runs', t('flat.runs')));
        return out;
      }
      /** Whether every copy told of is still in Ändringar: Ångra takes what was said of it too (G769). @param {string[]} refs */
      const there = (refs) => { const pending = (kit.options.pending ? kit.options.pending() : ops()) || []; return refs.every((ref) => pending.some((/** @type {any} */ op) => (op.refs || []).includes(ref))); };
      function fields() {
        const f = facts(); if (!f) return [h('p', { class: held.error ? 'dm-error dm-small' : 'dm-help dm-xs', 'data-flat-line': 'reading', text: !source() ? t('flat.err.none') : held.error || t('model.edit.flat.reading') })];
        begin(); const got = now(); const flat = got && got.flat; const here = kit.storey(); const all = rooms(); const zones = f.zones.filter((/** @type {any} */ z) => z.rooms.some((/** @type {number} */ r) => all.some((/** @type {any} */ x) => x.room.id === r)));
        const bad = got && got.key ? { key: got.key } : flat ? flats.wrong(flat, null) : null; const others = got ? kit.storeys().filter((/** @type {any} */ x) => kit.keyOf(x) !== got.home.key) : [];
        return [basic.select(t('flat.from'), [{ value: 'pick', label: t('flat.from.pick') }].concat(zones.map((/** @type {any} */ z) => ({ value: String(z.id), label: t('flat.from.zone', { name: z.name || t('flat.name'), n: z.rooms.length }) }))), zones.some((/** @type {any} */ z) => String(z.id) === o.from) ? o.from : 'pick', (/** @type {string} */ v) => { choose(v); s.error = ''; kit.render(); }, Object.assign({ inline: '' }, attr('from'))),
          o.from === 'pick' ? basic.button({ label: o.picking ? t('flat.picked') : t('flat.pickmore'), icon: o.picking ? 'check' : 'pencil', size: 'sm', disabled: o.picking && !o.rooms.length ? '' : null, title: t(o.picking ? 'flat.picked.tip' : 'flat.pickmore.tip'), 'data-model-tools-build': 'flat.picking', onClick: () => { o.picking = !o.picking; s.error = ''; kit.render(); } }) : null,
          bad ? h('p', { class: 'dm-error dm-small', 'data-model-tools-build': 'flat.wrong', text: t('flat.err.' + bad.key, { names: '' }) }) : null, ...(flat && !bad ? lines(flat) : []),
          ...(o.picking || !flat || bad ? [] : [pick('where', ['point', 'same'], o.where, (v) => { o.where = v; }),
            ...(o.where === 'point' ? [yes('mirror', o.mirror, (v) => { o.mirror = v; }), kit.num(t('flat.angle'), o.angle, attr('angle', { step: '90', signed: true }), (/** @type {number} */ v) => { o.angle = v; kit.render(); }, 'signed'), pick('corner', Object.keys(CORNERS), o.corner, (v) => { o.corner = v; })]
              : [...others.map((/** @type {any} */ x) => { const key = kit.keyOf(x); return yes('storey', o.storeys.includes(key), (on) => { o.storeys = on ? o.storeys.concat([key]) : o.storeys.filter((v) => v !== key); }, String(x.name || key), { title: t('flat.storey.tip'), 'data-flat-storey': key }); }),
                others.length ? basic.button({ label: t('flat.lay'), icon: 'plus', size: 'sm', disabled: others.some((/** @type {any} */ x) => o.storeys.includes(kit.keyOf(x))) ? null : '', title: t('flat.lay.tip'), 'data-model-tools-build': 'flat.lay', onClick: () => { s.error = ''; lay(others.filter((/** @type {any} */ x) => o.storeys.includes(kit.keyOf(x))).map((/** @type {any} */ storey) => ({ storey, to: null }))); kit.render(); } }) : line('single', t('flat.single'))]),
            yes('replace', o.replace, (v) => { o.replace = v; })]),
          ...(there(said.refs) ? said.lines : []).map((text, i) => line('said.' + i, text)), here ? null : line('nostorey', t('flat.err.nostorey'))].filter(Boolean);
      }
      function more() {
        if (!held.facts || o.picking) return [];
        const text = (/** @type {'first'|'name'|'type'} */ key, /** @type {string} */ say = key) => kit.textField(t('flat.' + say), o, key, attr(say));
        return [yes('shell', o.shell, (v) => { o.shell = v; }), yes('structure', o.structure, (v) => { o.structure = v; }), text('first'), text('name', 'called'), text('type')];
      }
      return { state: o, place, sketch, fields, more, lay, step: () => (!held.facts ? 'model.edit.flat.reading' : o.picking ? (o.rooms.length ? 'model.edit.flat.pickmore' : 'model.edit.flat.pick') : o.where === 'point' ? 'model.edit.flat.place' : 'model.edit.flat.storeys'),
        choices: () => [o.mirror ? t('flat.mirror') : '', o.angle ? `${fmt(o.angle)}°` : ''] };
    }
    return { create };
  });
})();
