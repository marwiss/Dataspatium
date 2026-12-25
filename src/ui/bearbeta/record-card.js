// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card in the inspector for an object chosen in Struktur (or Graf) that has no row in the elements table (P-510): a type, a
 * material, a class, a zone, a system, a group, a grid, a port, an opening, a task, a cost item, an actor, a document or the
 * IfcProject. Its attributes come from the file's own record (data/step-text) and the schema (data/step-attr): a text, a number, a
 * list of an enumeration's values, and so on, each a field; what it refers to (a task's time, an actor's organisation, a cost item's
 * values, a grid's axes) opens in the card, with the way back. Placement, shape and owner are left to the tools and STEP-kod.
 * Lägg till i Ändringar checks the values against the schema and, with IFClite, its rules, and puts one set_entity_attributes step
 * into Ändringar. Below stand what belongs to the object's kind: a group's members, which can be let go, and the elements marked
 * before the group was chosen, which can be added; a port's connection; Ta bort where the core can remove it whole
 * (data/record-object).
 *
 *   const card = recordCard.create(ctx, hooks);
 *   card.show({ id, key, bytes: async () => Uint8Array });   // the same id and key keep the card as it is
 *   inspector.append(card.el);
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/record-card', ['ui/base', 'ui/basic', 'data/step-text', 'data/step-attr', 'data/record-object', 'ai/model-ops'], (base, basic, stepText, stepAttr, object, catalogue) => {
    const { h, t, i18n, replace } = base;
    /** Attributes the tools change (a placement, a shape) or that say who wrote the record; STEP-kod shows them. */
    const HIDDEN = new Set(['GlobalId', 'OwnerHistory', 'ObjectPlacement', 'Representation', 'RepresentationMaps', 'RepresentationContexts', 'UnitsInContext', 'AxisCurve', 'Phase']);
    /** Attributes whose change alone would leave the elements as they are: a layer's thickness is changed on the type. */
    const LOCKED = new Set(['IFCMATERIALLAYER.LayerThickness']);
    /** The attributes named in the person's language; any other by its IFC name. */
    const NAMED = ['Name', 'Description', 'LongName', 'ObjectType', 'PredefinedType', 'Tag', 'Identification', 'Status', 'Location', 'Category', 'AxisTag', 'ElementType', 'ApplicableOccurrence',
      'Purpose', 'ScheduleStart', 'ScheduleFinish', 'ScheduleDuration', 'FlowDirection', 'SystemType', 'Edition', 'EditionDate', 'Source', 'LayerSetName', 'TheActor', 'TaskTime', 'CostValues', 'CostQuantities', 'LongDescription', 'WorkMethod', 'IsMilestone', 'Priority', 'UnitType', 'ContextIdentifier', 'ContextType', 'Precision', 'TargetView', 'TargetScale', 'UAxes', 'VAxes', 'WAxes'];
    /** The most members and referred records listed. */
    const MOST = 50;
    /** A value of an enumeration in the app's words, with IFC's own after: a port's flow, and what kind or system something is (G369). @param {string} attr @param {string} x @param {string} cls */
    const enumText = (attr, x, cls) => { const flow = 'model.structure.new.port.flow.' + x; const words = attr === 'FlowDirection' ? (i18n.has(flow) ? t(flow) : x) : attr === 'SystemType' ? D.require('data/model-structure').kindWords('IfcDistributionSystem', x) : attr === 'PredefinedType' ? D.require('data/model-structure').kindWords(cls, x) : x; return words === x || words.includes(x) ? words : `${words} (${x})`; };
    const nameOf = (attr) => (NAMED.includes(attr) ? t('record.attr.' + attr) : attr);

    /**
     * @param {any} ctx shell context
     * @param {{
     *   add: (name: string, args: any) => Promise<any>, ops: () => any[], canEdit?: (id: number) => string|null,
     *   nodeOf?: (id: number) => any, named?: (id: number) => boolean, marked?: () => Array<{id: number, c: string}>,
     *   accepts?: (cls: string, list: any[]) => any[], choose?: (id: number, node: any) => void, changed?: () => void, grid?: (id: number, guid: string) => void
     * }} hooks add: a step into Ändringar; ops: the change set's; nodeOf: Struktur's node of a record; named: whether no other group of
     *   its kind has its name; marked: the elements marked before the object was chosen; accepts: those a group of a class takes; grid:
     *   the grid opened in the tool Rutnät
     */
    function create(ctx, hooks) {
      const { ui } = ctx;
      const el = h('div', { class: 'dm-stack-sm', 'data-record-card': '' });
      const s = { id: 0, key: /** @type {any} */ (null), path: /** @type {number[]} */ ([]), busy: false, error: '', cls: '', gone: false };
      let reader = /** @type {any} */ (null); let readerKey = /** @type {any} */ (null); let session = /** @type {any} */ (null);
      let turn = 0; let bytesOf = /** @type {null|(() => Promise<Uint8Array|null>)} */ (null);
      /** The record shown: its parts, its schema and its fields. @type {any} */ let now = null;

      /** The file as text, read once per version of it. */
      async function readerFor(key) {
        if (reader && readerKey === key) return reader;
        const bytes = bytesOf ? await bytesOf() : null;
        if (!bytes) throw new Error(t('model.structure.nofile'));
        const next = await stepText.open(bytes);
        if (s.gone || s.key !== key) { next.close(); throw new Error('closed'); }
        if (reader) reader.close();
        reader = next; readerKey = key;
        return reader;
      }
      /** An object shown: the same one of the same file stays as it is, with what is typed in it. @param {{id: number, key: any, bytes: () => Promise<Uint8Array|null>}} o */
      function show(o) {
        if (s.id === o.id && s.key === o.key && !s.error) { const old = el.querySelector('[data-record-members-add]'); if (old && now) old.replaceWith(addButton()); return; }
        s.id = o.id; s.key = o.key; s.path = [o.id]; s.error = ''; bytesOf = o.bytes;
        load().catch((err) => D.log('record-card', err));
      }
      async function load() {
        const my = ++turn; const id = s.path[s.path.length - 1]; const key = s.key;
        now = null;
        el.setAttribute('data-record-card', 'reading');
        replace(el, h('p', { class: 'dm-muted dm-small', text: t('model.structure.reading') }));
        try {
          const file = await readerFor(key);
          const release = stepAttr.releaseOf(file.schema);
          if (!release) throw new Error(t('step.edit.noschema', { schema: file.schema || '–' }));
          const got = await file.neighbours([id]);
          const around = object.near(got.text, id);
          if (!around.own) throw new Error(t(around.cut.includes(id) ? 'step.edit.long' : 'step.ref.missing', { id: '#' + id }));
          // What stands by a grid's axes would lose its place with the grid.
          let placed = false;
          if (around.own.cls === 'IFCGRID') {
            const axes = [7, 8, 9].flatMap((i) => object.refsIn(around.own.args[i]));
            placed = !!axes.length && /=\s*IFCVIRTUALGRIDINTERSECTION\b/i.test((await file.neighbours(axes)).text);
          }
          if (!session) session = stepAttr.session();
          const desc = await session.describe(release, around.own.cls);
          if (my !== turn || s.gone) return;
          if (!desc || desc.attrs.length !== around.own.args.length) throw new Error(t('step.edit.unknown', { cls: around.own.cls, schema: release }));
          now = { id, file, release, desc, around, placed, fields: [] };
          s.cls = desc.name;
          render();
        } catch (err) {
          if (my !== turn || s.gone) return;
          s.error = String((err && err.message) || err);
          el.setAttribute('data-record-card', 'error');
          replace(el, h('p', { class: 'dm-error dm-small', text: s.error }));
        }
      }

      /** A record's name for a button: its own Name, Tag or the like, else its class. @param {number} id */
      function labelOf(id) {
        const node = hooks.nodeOf ? hooks.nodeOf(id) : null;
        const rec = now ? now.around.byId.get(id) : null;
        const cls = (node && node.c) || (rec && rec.cls) || '';
        let name = (node && node.n) || '';
        if (!name && rec) name = [2, 0, 1].map((i) => (rec.args[i] && !/^'[0-9A-Za-z_$]{22}'$/.test(rec.args[i].text) ? object.textIn(rec.args[i]) : null)).find(Boolean) || '';
        return { name: name || '#' + id, cls };
      }
      /** The field of an attribute, or null for one shown otherwise. */
      function fieldOf(attr, arg, index) {
        const { desc } = now;
        const kind = stepAttr.kindOf(attr.type, desc);
        let node = null;
        try { node = stepAttr.parseValue(arg.text); } catch (e) { node = null; }
        if (!node || attr.derived) return null;
        const label = nameOf(attr.name);
        const tip = `${attr.name}: ${stepAttr.label(attr.type)}${attr.optional ? ' ' + t('step.edit.optional') : ''}`;
        const attrs = { label, inline: '', title: tip, 'data-record-field': attr.name }; const enumWords = (/** @type {string} */ name, /** @type {string} */ x) => enumText(name, x, now.desc.name);
        const f = { attr, index, was: arg.text, node, read: /** @type {() => any} */ (() => node), el: /** @type {any} */ (null) };
        const input = (value, extra) => { const x = /** @type {any} */ (h('dm-input', Object.assign({}, attrs, extra || {}))); x.value = value; return x; };
        const number = (text, whole) => {
          const clean = text.trim().replace(/^([-+]?\d*),(\d+)$/, '$1.$2');
          if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(clean)) throw new Error(t(whole ? 'step.edit.err.integer' : 'step.edit.err.number', { where: label }));
          return { k: 'num', v: Number(clean), int: !/[.eE]/.test(clean) };
        };
        const empty = (text) => attr.optional && !String(text).trim();
        if (kind === 'text') {
          f.el = input(node.k === 'str' ? node.v : '');
          // An empty text the file has stays one; a field emptied becomes $ where the attribute may be.
          f.read = () => { const v = String(f.el.value || ''); return empty(v) && !(node.k === 'str' && node.v === v) ? { k: 'null' } : { k: 'str', v }; };
        } else if (kind === 'number' || kind === 'integer') {
          f.el = input(node.k === 'num' ? String(node.v) : '', { inputmode: 'decimal' });
          f.read = () => { const v = String(f.el.value || ''); return empty(v) ? { k: 'null' } : node.k === 'num' && v === String(node.v) ? node : number(v, kind === 'integer'); };
        } else if (kind === 'enum' || kind === 'boolean' || kind === 'logical') {
          const items = kind === 'enum' ? stepAttr.resolve(attr.type, desc).base.items : kind === 'logical' ? ['T', 'F', 'U'] : ['T', 'F'];
          const words = { T: t('common.yes'), F: t('common.no'), U: t('record.unknown') };
          const options = (attr.optional ? [{ value: '', label: '–' }] : []).concat(items.map((x) => ({ value: x, label: kind === 'enum' ? enumWords(attr.name, x) : words[x] })));
          f.el = basic.select(label, options, node.k === 'enum' ? node.v : '', () => {}, { inline: '', title: tip, 'data-record-field': attr.name });
          f.read = () => (f.el.value ? { k: 'enum', v: f.el.value } : { k: 'null' });
        } else if (kind === 'select' && node.k === 'typed' && node.v && (node.v.k === 'num' || node.v.k === 'str')) {
          // A typed value in a select (a cost's IfcMonetaryMeasure) keeps its type.
          f.el = input(String(node.v.v), node.v.k === 'num' ? { inputmode: 'decimal' } : {});
          f.read = () => { const v = String(f.el.value || ''); return empty(v) ? { k: 'null' } : v === String(node.v.v) ? node : { k: 'typed', type: node.type, v: node.v.k === 'num' ? number(v, false) : { k: 'str', v } }; };
        } else return null;
        if (LOCKED.has(`${now.around.own.cls}.${attr.name}`)) f.el.setAttribute('disabled', '');
        return f;
      }
      /** The records an attribute refers to, each a button that opens it in the card. */
      function refsOf(attr, arg) {
        const ids = object.refsIn(arg);
        if (!ids.length) return null;
        return h('div', { class: 'dm-stack-xs', 'data-record-refs': attr.name },
          h('span', { class: 'dm-label', text: nameOf(attr.name), 'data-tip': attr.name }),
          h('div', { class: 'dm-row-wrap' }, ids.slice(0, MOST).map((id) => {
            const x = labelOf(id);
            return basic.button({ label: x.name, icon: 'chevron-right', size: 'sm', variant: 'ghost', title: t('record.open.tip', { cls: x.cls, id: '#' + id }), 'data-record-ref': String(id), onClick: () => { s.path.push(id); s.error = ''; void load(); } });
          }), ids.length > MOST ? h('span', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: i18n.formatNumber(ids.length - MOST) }) }) : null));
      }

      function render() {
        if (!now || s.gone) return;
        const { desc, around } = now;
        const why = hooks.canEdit ? hooks.canEdit(s.path[0]) || hooks.canEdit(now.id) : null;
        const rows = []; now.fields = [];
        desc.attrs.forEach((attr, i) => {
          if (HIDDEN.has(attr.name)) return;
          const f = fieldOf(attr, around.own.args[i], i);
          if (f) { if (why) f.el.setAttribute('disabled', ''); now.fields.push(f); rows.push(f.el); return; }
          const refs = refsOf(attr, around.own.args[i]);
          if (refs) rows.push(refs);
          else if (around.own.args[i].text !== '$' && around.own.args[i].text !== '*') rows.push(h('p', { class: 'dm-small', 'data-record-plain': attr.name }, h('strong', { text: nameOf(attr.name) + ': ' }), h('span', { text: around.own.args[i].text.slice(0, 300) })));
        });
        const guid = desc.attrs[0] && desc.attrs[0].name === 'GlobalId' ? object.textIn(around.own.args[0]) : null;
        const back = s.path.length > 1 ? labelOf(s.path[s.path.length - 2]) : null;
        el.setAttribute('data-record-card', String(now.id));
        replace(el, ...[
          back ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('record.back'), icon: 'chevron-left', size: 'sm', variant: 'ghost', title: t('record.back.tip', { name: back.name }), 'data-record-back': '', onClick: () => { s.path.pop(); s.error = ''; void load(); } })) : null,
          h('p', { class: 'dm-small dm-muted', 'data-record-class': desc.name, text: `${desc.name} · ${guid ? t('model.field.guid') + ' ' + guid : '#' + now.id}` }),
          h('div', { class: 'dm-model-tool-fields' }, rows.length ? rows : h('p', { class: 'dm-help dm-small', text: t('record.none') })),
          why ? h('p', { class: 'dm-help dm-small', 'data-record-locked': '', text: why }) : null,
          now.fields.length && !why ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('step.edit.apply'), icon: 'plus', size: 'sm', title: t('record.apply.tip'), 'data-record-apply': '', onClick: () => { void apply(); } })) : null,
          ...(s.path.length === 1 && !why ? kindPart() : []),
          errorEl()].filter(Boolean));
      }
      const errorEl = () => h('p', { class: 'dm-error dm-small', role: 'alert', 'data-record-error': '', hidden: s.error ? null : true, text: s.error });
      function fail(text) { s.error = text; const x = el.querySelector('[data-record-error]'); if (x) { x.textContent = text; x.toggleAttribute('hidden', !text); } }

      /** What belongs to the object's kind: a group's members, a port's connection, a grid's axes and Ta bort. */
      function kindPart() {
        const { around, id } = now;
        const out = [];
        const actions = [];
        if (object.isGroup(around.own.cls)) out.push(...membersPart());
        const other = around.own.cls === 'IFCDISTRIBUTIONPORT' ? object.connectedTo(id, around.users) : null;
        if (other) {
          const x = labelOf(other);
          out.push(h('p', { class: 'dm-small', 'data-record-connected': String(other), text: t('record.port.connected', { name: x.name }) }));
          actions.push(basic.button({ label: t('record.port.disconnect'), icon: 'x', size: 'sm', variant: 'ghost', title: t('record.port.disconnect.tip'), 'data-record-disconnect': '',
            onClick: () => { void put([{ tool: 'connect_ports', args: { port: id, other, realizing_element: null, remove: true } }], t('record.port.disconnected')); } }));
        }
        const flow = around.own.cls === 'IFCDISTRIBUTIONPORT' ? now.fields.find((/** @type {any} */ f) => f.attr.name === 'FlowDirection') : null;
        if (flow) {
          actions.push(basic.button({ label: t('record.port.flow'), icon: 'route', size: 'sm', variant: 'ghost', title: t('record.port.flow.tip'), 'data-record-flow-along': '',
            onClick: () => {
              const { v } = flow.read(); if (!['SINK', 'SOURCE', 'SOURCEANDSINK'].includes(v)) { fail(t('record.port.flow.none')); return; }
              void put([{ tool: 'edit_port', args: { port: id, name: null, flow_direction: v, predefined_type: null, system_type: null, object_type: null, at: null, connected: null, along: true } }], t('record.port.flow.done'));
            } }));
        }
        if (around.own.cls === 'IFCGRID' && hooks.grid) actions.push(basic.button({ label: t('record.grid.edit'), icon: 'layout-grid', size: 'sm', title: t('record.grid.edit.tip'), 'data-record-grid': '', onClick: () => hooks.grid(id, object.textIn(around.own.args[0]) || '') }));
        if (around.own.cls === 'IFCGRID' && hooks.gridHome) {
          const line = h('p', { class: 'dm-help dm-small', 'data-record-grid-home': '', hidden: true });
          out.push(line);
          void hooks.gridHome(id).then((text) => { line.textContent = text || ''; line.hidden = !text; });
        }
        const gone = removalNow();
        if (gone) {
          actions.push(basic.button({ label: t('record.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', disabled: gone.why ? '' : null, title: gone.why ? t('record.remove.no.' + gone.why, { rel: relWords(gone.rel) }) : t('record.remove.tip.' + gone.kind), 'data-record-remove': gone.why || gone.kind,
            onClick: () => { const r = removalNow(); if (r && !r.why) void put(r.steps, t('record.removed', { name: labelOf(id).name })); } }));
          if (gone.why) out.push(h('p', { class: 'dm-help dm-xs', 'data-record-remove-why': gone.why, text: t('record.remove.no.' + gone.why, { rel: relWords(gone.rel) }) }));
        }
        if (actions.length) out.push(h('div', { class: 'dm-row-wrap' }, actions));
        return out;
      }
      const relWords = (rel) => { const m = /(CLASSIFICATION|DOCUMENT|LIBRARY|APPROVAL|CONSTRAINT|CONTROL|PROCESS|ACTOR|RESOURCE)$/.exec(String(rel || '')); return m ? t('record.rel.' + m[1].toLowerCase()) : String(rel || ''); };
      function removalNow() {
        const { around, id, desc } = now;
        const at = desc.attrs.findIndex((a) => a.name === 'ObjectType');
        return object.removal({ id, cls: around.own.cls, users: around.users, ops: hooks.ops(), cut: around.cut, placed: now.placed, objectType: at >= 0 ? object.textIn(around.own.args[at]) || '' : '' });
      }
      function group() {
        const { around, id } = now;
        return { id, cls: around.own.cls, name: object.textIn(around.own.args[2]) || '', named: hooks.named ? hooks.named(id) : false, users: around.users, ops: hooks.ops(), cut: around.cut };
      }
      /** Lägg till markerade, with those marked before the group was chosen: what is marked changes while the card stays (G371). */
      function addButton() {
        const { around, id } = now; const { ids } = object.membersOf(id, around.users, hooks.ops());
        const kept = (hooks.marked ? hooks.marked() : []).filter((m) => !ids.includes(m.id) && m.id !== id);
        const fits = hooks.accepts ? hooks.accepts(now.desc.name, kept) : kept;
        return basic.button({ label: t('record.members.add', { n: i18n.formatNumber(fits.length) }), icon: 'plus', size: 'sm', disabled: fits.length ? null : '', title: t(fits.length ? 'record.members.add.tip' : 'record.members.add.none'), 'data-record-members-add': String(fits.length),
          onClick: () => { void members({ add: fits.map((m) => m.id) }); } });
      }
      function membersPart() {
        const { around, id } = now;
        const { ids } = object.membersOf(id, around.users, hooks.ops());
        const n = i18n.formatNumber;
        const memberRow = (m) => {
          const x = labelOf(Number(m));
          return h('div', { class: 'dm-row-wrap', 'data-record-member': String(m) },
            basic.button({ label: x.name, size: 'sm', variant: 'ghost', title: t('record.member.choose.tip', { cls: x.cls }), onClick: () => { if (hooks.choose) hooks.choose(Number(m), hooks.nodeOf ? hooks.nodeOf(Number(m)) : null); } }),
            basic.button({ label: t('record.member.remove', { name: x.name }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('record.member.remove.tip'), 'data-record-member-remove': String(m), onClick: () => { void members({ remove: [m] }); } }));
        };
        return [h('h4', { text: t('record.members', { n: n(ids.length) }), 'data-record-members': String(ids.length) }),
          ids.length ? h('div', { class: 'dm-stack-xs' }, ids.slice(0, MOST).map(memberRow), ids.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('kontrollera.classes.more', { n: n(ids.length - MOST) }) }) : null) : h('p', { class: 'dm-help dm-small', text: t('record.members.none') }),
          h('div', { class: 'dm-row-wrap' }, addButton())];
      }
      async function members(change) {
        const got = object.memberSteps(group(), change);
        if (got.why) { fail(t('record.' + got.why)); return false; }
        return put(got.steps, t('record.members.done'));
      }

      /** Steps into Ändringar, whole or not at all. @param {Array<{tool: string, args: any}>} steps @param {string} said */
      async function put(steps, said) {
        if (s.busy) return false;
        s.busy = true; fail('');
        let done = 0;
        try {
          for (const step of steps) {
            const out = (await hooks.add(step.tool, step.args)) || {};
            if (out.error) throw new Error(D.has('ai/core-words') ? D.require('ai/core-words').wordsOf(String(out.error)) : String(out.error));
            done++;
          }
          ui.toast.show(said, { kind: 'ok' });
          if (now && !s.gone) render();
          if (hooks.changed) hooks.changed();
          return true;
        } catch (err) {
          for (let i = 0; i < done; i++) await hooks.add('manage_changeset', { action: 'remove_last' });
          fail(String((err && err.message) || err));
          return false;
        } finally { s.busy = false; }
      }

      /** The fields changed, checked against the schema and its rules, as one step. @returns {Promise<boolean>} */
      async function apply() {
        if (s.busy || !now) return false;
        const { desc, around, id, release, file } = now;
        fail('');
        try {
          /** @type {Record<string, any>} */ const attributes = {};
          let line = around.line;
          for (const f of now.fields) {
            const node = f.read();
            const value = stepAttr.checkAttribute(node, f.attr, desc, { id, classOf: () => null, isA: () => false, textMost: catalogue.LIMITS.entity_text_length });
            const written = stepAttr.format(value, f.attr.type, desc);
            if (written === f.was || (node === f.node)) continue;
            // A text the file writes in another way (\X\ beside \X2\) is the same text.
            if (node.k === 'str' && f.node.k === 'str' && node.v === f.node.v) continue;
            attributes[f.attr.name] = value;
            line = stepAttr.replaceArg(line, stepAttr.parseRecord(line), f.index, written);
          }
          if (!Object.keys(attributes).length) { fail(t('element.edit.err.none')); return false; }
          s.busy = true;
          const broken = await rulesBroken(file, release, id, line);
          s.busy = false;
          if (broken.length) throw new Error(broken.slice(0, 3).map((f) => t(f.instance && f.instance !== id ? 'step.edit.err.rule.on' : 'step.edit.err.rule', { rule: f.rule || f.category, on: f.instance, source: String(f.message || '').replace(/ is (FALSE|UNKNOWN) for .*$/, '') })).join(' '));
          return await put([{ tool: 'set_entity_attributes', args: { id, attributes } }], t('record.changed', { name: labelOf(id).name }));
        } catch (err) {
          s.busy = false;
          fail(String((err && err.message) || err));
          return false;
        }
      }
      /** The schema's rules the changed record breaks (IFClite, as STEP-kod tries them); none when they cannot be tried here. */
      async function rulesBroken(file, release, id, line) {
        try {
          const small = await file.ruleFile(id, [], stepAttr.RULE_RECORDS);
          if (!small.lines.length) return [];
          return await session.rules(release, file.schema || release, small.lines, [line].concat(small.lines.slice(1)), [id].concat(small.referrers), small.complete);
        } catch (err) { D.log('record-card', err); return []; }
      }

      function destroy() {
        s.gone = true; turn++;
        if (reader) { reader.close(); reader = null; }
        if (session) { session.close(); session = null; }
        el.remove();
      }
      return { el, state: s, show, apply, members, render, destroy, get now() { return now; } };
    }

    return { create, HIDDEN };
  });
})();
