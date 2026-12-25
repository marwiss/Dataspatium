// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The forms of a structural analysis model (P-764): the model itself, a node with its support, a line and a surface member, a load
 * group, case or combination, and a load, new or changed. Struktur's Ny … and Ny struktur and the inspector's Analysmodell use the same;
 * each makes one step in Ändringar, a change with only what differs. Points are three numbers with spaces between, in metres in the
 * model's own axes, and forces kN. No value is proposed: the person gives them. What IFC2X3 cannot say is not asked for, and is told.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/analysis-forms', ['ui/base', 'data/model-analysis', 'ai/write-analysis', 'ui/bearbeta/op-form'], (base, analysis, words, opForm) => {
    const { t, i18n } = base; const { DOFS } = analysis;
    const TOOLS = { model: 'create_structural_model', node: 'create_structural_connection', line: 'create_structural_member', surface: 'create_structural_member', group: 'create_load_group', load: 'create_structural_load' };
    const key = (k) => 'analysis.' + k; const word = (k) => t('ai.change.analysis.' + k);
    const text = (v) => String(v === null || v === undefined ? '' : v).trim();
    const show = (v) => i18n.formatNumber(v, { maximumFractionDigits: 6, useGrouping: false });
    /** Numbers with spaces between, each with a comma or a point; null when one is no number. @param {any} v @returns {number[]|null} */
    function numbers(v) { const list = text(v).replace(/−/g, '-').split(/\s+/).filter(Boolean).map((x) => opForm.number(x.replace(/[,;]$/, ''))); return list.every(Number.isFinite) ? list : null; }
    const three = (v) => { const list = numbers(v); return list && list.length === 3 ? list : null; };
    const said = (p) => (p ? p.map(show).join(' ').replace(/−/g, '-') : '');
    const corners = (v) => { const list = text(v).split(';').map((x) => x.trim()).filter(Boolean).map(three); return list.length >= 3 && list.every(Boolean) ? /** @type {number[][]} */ (list) : null; };
    const HINGES = { hinge: ['ry', 'rz'], ball: ['rx', 'ry', 'rz'] };
    const hingeOf = (free) => (!free || !free.length ? '' : Object.keys(HINGES).find((k) => HINGES[k].join() === free.join()) || 'own');
    /** A part of the model in a list: its name and what it is. @param {any} p */
    const partText = (p) => `${p.name || p.id} (${t(key('kind.' + (p.kind || 'node')))})`;

    /**
     * The fields of a form, the values it starts with, and `argsOf`, which gives the step's fields or {error} in the person's words.
     * @param {{what: string, item?: any, state: any, model: string|null, on?: string|null, element?: {guid: string, name: string}|null}} o
     *   item: what is changed, none for a new one; state: data/model-analysis' stateOf; model: the analysis model's id; on: the part a new
     *   load is on; element: the only element marked
     * @returns {{fields: any[], values: Record<string, any>, argsOf: (v: any) => any, old?: string, missing?: string}}
     */
    function specOf(o) {
      const { what, state } = o; const x = o.item || {}; const old = /^IFC2X/.test(state.schema || ''); const mine = analysis.under(state, o.model);
      const field = (k, more) => Object.assign({ key: k, label: t(key(k)), tip: t(key(k) + '.tip') }, more);
      const select = (k, values, say, none, more) => field(k, Object.assign({ type: 'select', options: () => opForm.choices(values, say, none) }, more));
      /** @type {Record<string, any>} */ const values = { name: text(x.name), description: text(x.description) };
      const fail = (k, p) => ({ error: t(key('err.' + k), p) });
      const name = field('name', what === 'model' || what === 'group' ? {} : { tip: t(key('name.free.tip')) }); const about = field('description');
      if (what === 'model') {
        Object.assign(values, { type: text(x.predefined_type) || 'LOADING_3D', building: text(x.building) || (state.buildings[0] ? state.buildings[0].id : '') });
        return { values, fields: [name, select('type', words.MODELS, (v) => word('model.' + v), undefined, { label: t(key('model.type')), tip: t(key('model.type.tip')) }),
          select('building', state.buildings.map((b) => b.id), (v) => state.buildings.find((b) => b.id === v).name || v, undefined, { shown: () => !o.item && state.buildings.length > 1 }), about],
        argsOf: (v) => (text(v.name) ? { predefined_type: v.type, building: o.item ? null : v.building || null } : fail('name')) };
      }
      if (what === 'node') {
        const s = x.support || {}; Object.assign(values, { at: said(x.at), support: analysis.supportOf(x.support) });
        for (const d of DOFS) values['dof.' + d] = typeof s[d] === 'number' ? show(s[d]) : s[d] ? word('rigid') : '';
        return { values, fields: [name, field('at'), select('support', ['fixed', 'pinned', 'height', 'own'], (v) => t(key('support.' + v)), t(key('support.none')), { redraw: true }),
          ...DOFS.map((d) => ({ key: 'dof.' + d, label: t(key('dof.' + d)), tip: t(key(d[0] === 'r' ? 'dof.turn.tip' : 'dof.move.tip')), shown: (v) => v.support === 'own' })), about],
        argsOf: (v) => {
          const at = three(v.at); if (!at) return fail('point');
          let support = v.support ? Object.assign({}, analysis.SUPPORTS[v.support]) : null;
          if (v.support === 'own') {
            support = {};
            for (const d of DOFS) {
              const given = text(v['dof.' + d]); const n = opForm.number(given);
              if (given && given.toLowerCase() !== word('rigid').toLowerCase() && !(n > 0)) return fail('dof', { dof: t(key('dof.' + d)), word: word('rigid') });
              support[d] = !given ? false : n > 0 ? n : true;
            }
          }
          return { at, support };
        } };
      }
      if (what === 'line' || what === 'surface') {
        const line = what === 'line'; const kinds = line ? words.LINES : words.SURFACES;
        Object.assign(values, { type: text(x.predefined_type) || kinds[0], stands: false }, line ? { start: said(x.start), end: said(x.end), axis: said(x.axis) } : { outline: (x.outline || []).map(said).join('; '), thickness: x.thickness ? show(x.thickness) : '' });
        for (const k of ['start_release', 'end_release']) { values[k] = hingeOf(x[k]); values[k + '.own'] = (x[k] || []).join(' '); }
        const release = (k) => [select(k, ['hinge', 'ball', 'own'], (v) => t(key('release.' + v)), t(key('release.none')), { redraw: true }), field(k + '.own', { label: t(key('release.free')), tip: t(key('release.free.tip')), shown: (v) => v[k] === 'own' })];
        const shape = o.item ? [] : line ? [field('start'), field('end')] : [field('outline')];
        return { values, fields: [name, ...shape, select('type', kinds.concat(x.predefined_type && !kinds.includes(x.predefined_type) ? [x.predefined_type] : []), (v) => (i18n.has('ai.change.analysis.member.' + v) ? word('member.' + v) : v), undefined, { label: t(key('member.type')), tip: t(key('member.type.tip')) }),
          ...(line ? [...release('start_release'), ...release('end_release'), field('axis', { shown: () => !old })] : [field('thickness')]),
          field('stands', { type: 'switch', label: t(key('stands'), { name: o.element ? o.element.name : '' }), shown: () => !!o.element }), about],
        argsOf: (v) => {
          const out = /** @type {any} */ ({ predefined_type: v.type, element: v.stands && o.element ? o.element.guid : null });
          if (!line) {
            if (!o.item) { out.outline = corners(v.outline); if (!out.outline) return fail('outline'); }
            out.thickness = null; if (text(v.thickness)) { out.thickness = opForm.number(v.thickness); if (!(out.thickness > 0)) return fail('thickness'); }
            return out;
          }
          if (!o.item) { out.start = three(v.start); out.end = three(v.end); if (!out.start || !out.end) return fail('point'); }
          out.axis = null; if (text(v.axis)) { out.axis = three(v.axis); if (!out.axis) return fail('axis'); }
          for (const k of ['start_release', 'end_release']) {
            const free = v[k] === 'own' ? text(v[k + '.own']).toLowerCase().split(/[\s,;]+/).filter(Boolean) : HINGES[v[k]] || [];
            if (free.some((d) => !DOFS.includes(d))) return fail('release');
            out[k] = free;
          }
          return out;
        } };
      }
      if (what === 'group') {
        const others = mine.load_groups.filter((g) => g.id !== x.id); const type = (v) => (o.item ? x.type : v.type);
        const holds = (v, g) => (type(v) === 'LOAD_COMBINATION' ? g.type !== 'LOAD_COMBINATION' : type(v) === 'LOAD_CASE' && g.type === 'LOAD_GROUP');
        const given = (list, k) => list.filter((y) => y !== 'NOTDEFINED').concat(x[k] && !list.includes(x[k]) ? [x[k]] : []); const say = (k) => (v) => (i18n.has(`ai.change.analysis.${k}.${v}`) ? word(k + '.' + v) : v);
        const first = (v) => (v === 'NOTDEFINED' ? '' : text(v)); const single = (v) => type(v) !== 'LOAD_COMBINATION';
        Object.assign(values, { type: x.type || 'LOAD_CASE', action_type: first(x.action_type), action_source: first(x.action_source), coefficient: typeof x.coefficient === 'number' ? show(x.coefficient) : '', purpose: text(x.purpose), weight: !!(x.self_weight && x.self_weight.some(Boolean)) });
        for (const g of others) { const has = (x.groups || []).find((y) => y.id === g.id); values['held:' + g.id] = !!has; values['factor:' + g.id] = has ? show(typeof has.factor === 'number' ? has.factor : 1) : ''; }
        return { values, old: old ? t(key('old.group')) : '', fields: [name, select('type', ['LOAD_CASE', 'LOAD_GROUP', 'LOAD_COMBINATION'], (v) => t(key('group.' + v)), undefined, { redraw: true, label: t(key('group.type')), tip: t(key('group.type.tip')), shown: () => !o.item }),
          select('action_type', given(words.ACTIONS, 'action_type'), say('action'), word('action.NOTDEFINED'), { shown: single }), select('action_source', given(words.SOURCES, 'action_source'), say('source'), word('source.NOTDEFINED'), { shown: single }),
          field('weight', { type: 'switch', shown: (v) => !old && type(v) === 'LOAD_CASE' }), field('coefficient'), field('purpose'),
          ...others.map((g) => field('factor:' + g.id, { label: t(key('factor'), { name: g.name || g.id }), tip: t(key('factor.tip')), shown: (v) => !old && !single(v) && holds(v, g) })),
          ...others.map((g) => field('held:' + g.id, { type: 'switch', label: t(key('held'), { name: g.name || g.id }), tip: t(key('held.tip')), shown: (v) => holds(v, g) && (old || single(v)) })), about],
        argsOf: (v) => {
          if (!text(v.name)) return fail('name');
          const out = /** @type {any} */ ({ type: o.item ? null : v.type, action_type: single(v) ? v.action_type || 'NOTDEFINED' : null, action_source: single(v) ? v.action_source || 'NOTDEFINED' : null, purpose: text(v.purpose), coefficient: null, self_weight: null, groups: [] });
          if (text(v.coefficient)) { out.coefficient = opForm.number(v.coefficient); if (!Number.isFinite(out.coefficient)) return fail('number'); }
          if (!old && type(v) === 'LOAD_CASE' && (v.weight || x.self_weight)) out.self_weight = v.weight ? (x.self_weight && x.self_weight.some(Boolean) ? x.self_weight : [0, 0, -1]) : [0, 0, 0];
          for (const g of others.filter((y) => holds(v, y))) {
            if (old || single(v)) { if (v['held:' + g.id]) out.groups.push({ id: g.id, factor: null }); continue; }
            if (!text(v['factor:' + g.id])) continue;
            const factor = opForm.number(v['factor:' + g.id]); if (!Number.isFinite(factor)) return fail('number');
            out.groups.push({ id: g.id, factor });
          }
          return !single(v) && !out.groups.length ? fail('groups') : out;
        } };
      }
      // ---- a load
      const parts = mine.nodes.concat(mine.members).filter((p) => p.id); const groups = mine.load_groups.filter((g) => g.type !== 'LOAD_COMBINATION' && g.id);
      const kind = (v) => { const p = parts.find((y) => y.id === v.on); return (p && p.kind) || 'node'; }; const lies = (v) => kind(v) !== 'node';
      // The unit goes with what the load is on, and a surface has no length and is no member (G422).
      const per = (v) => (kind(v) === 'surface' ? '/m²' : kind(v) === 'line' && !text(v.distance) ? '/m' : ''); const named = (say) => ({ label: say(values), named: say }); const of = (k) => (v) => t(key(k + (kind(v) === 'surface' ? '.surface' : '')));
      Object.assign(values, { on: text(x.on || o.on) || (parts[0] ? parts[0].id : ''), group: text(x.group) || (groups[0] ? groups[0].id : ''), force: said(x.force), end_force: said(x.end_force), moment: said(x.moment), distance: typeof x.distance === 'number' ? show(x.distance) : '', local: x.coordinates === 'local', projected: !!x.projected });
      return { values, old: old ? t(key('old.load')) : '', missing: !parts.length ? 'noparts' : !groups.length ? 'nogroups' : '',
        fields: [select('on', parts.map((p) => p.id), (v) => partText(parts.find((p) => p.id === v)), undefined, { redraw: true, shown: () => !o.item }), select('group', groups.map((g) => g.id), (v) => groups.find((g) => g.id === v).name || v),
          field('force', named((v) => t(key('force'), { unit: 'kN' + per(v) }))), field('end_force', { shown: (v) => !old && kind(v) === 'line' }), field('moment', { ...named((v) => t(key('moment'), { unit: 'kNm' + per(v) })), shown: (v) => kind(v) !== 'surface' }), field('distance', { shown: (v) => kind(v) === 'line' }),
          field('local', { type: 'switch', ...named(of('local')), shown: lies }), field('projected', { type: 'switch', ...named(of('projected')), shown: lies }), name, about],
        argsOf: (v) => {
          if (!v.on || !v.group) return fail(v.on ? 'nogroups' : 'noparts');
          const out = /** @type {any} */ ({ on: o.item ? null : v.on, group: v.group, force: null, end_force: null, moment: null, distance: null, coordinates: lies(v) && v.local ? 'local' : 'global', projected: lies(v) && !!v.projected });
          const takes = { force: true, end_force: kind(v) === 'line' && !old, moment: kind(v) !== 'surface' };
          for (const k of Object.keys(takes)) if (takes[k] && text(v[k])) { out[k] = three(v[k]); if (!out[k]) return fail('force'); }
          if (kind(v) === 'line' && text(v.distance)) { out.distance = opForm.number(v.distance); if (!(out.distance >= 0)) return fail('number'); }
          if (out.end_force && out.distance !== null) return fail('oneload');
          if (out.projected && (out.distance !== null || out.coordinates === 'local')) return fail('projected');
          return Object.keys(takes).some((k) => out[k] && out[k].some(Boolean)) ? out : fail('zero');
        } };
    }

    const MEMBER = ['model', 'name', 'description', 'start', 'end', 'axis', 'start_release', 'end_release', 'outline', 'thickness', 'predefined_type', 'element'];
    const FIELDS = { model: ['name', 'description', 'predefined_type', 'building'], node: ['model', 'name', 'description', 'at', 'support', 'members'], line: MEMBER, surface: MEMBER,
      group: ['model', 'name', 'description', 'type', 'action_type', 'action_source', 'coefficient', 'purpose', 'self_weight', 'groups'], load: ['on', 'group', 'name', 'description', 'force', 'end_force', 'moment', 'distance', 'coordinates', 'projected'] };
    const EDITS = ['id', 'name', 'description', 'at', 'support', 'predefined_type', 'axis', 'start_release', 'end_release', 'thickness', 'element', 'force', 'end_force', 'moment', 'distance', 'coordinates', 'projected', 'group', 'action_type', 'action_source', 'coefficient', 'purpose', 'self_weight', 'groups'];
    /** The parts that get a name in the person's language when none is written. */ const NAMED = ['node', 'line', 'surface', 'load'];
    const none = (list) => Object.fromEntries(list.map((k) => [k, null]));
    /** Every field of a new part's step, null where nothing is given. @param {string} what @param {any} args */
    const stepNew = (what, args) => ({ tool: TOOLS[what], args: Object.assign(none(FIELDS[what]), args) });
    /**
     * The step of a form's values, {tool, args}, or {error}. A change holds only what differs; what a step cannot take off (null keeps it)
     * is said. @param {any} o specOf's @param {any} spec specOf's answer @param {Record<string, any>} v @returns {{tool: string, args: any}|{error: string}}
     */
    function stepOf(o, spec, v) {
      const got = spec.argsOf(v);
      if (got.error) return got;
      if (!o.item) {
        const args = Object.assign(FIELDS[o.what].includes('model') ? { model: o.model } : {}, got, { name: text(v.name) || (NAMED.includes(o.what) ? analysis.freeName(o.state, o.model, o.what) : null), description: text(v.description) || null });
        for (const k of ['groups', 'start_release', 'end_release', 'purpose']) if (args[k] && !args[k].length) args[k] = null;
        if (args.purpose === '') args.purpose = null;
        if (o.what === 'line') { const [names] = analysis.endNames(o.state, o.model, [args]); if (names) args.node_names = names; }
        return stepNew(o.what, args);
      }
      const was = spec.argsOf(specOf(o).values); const args = Object.assign(none(EDITS), { id: o.item.id });
      const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
      for (const k of Object.keys(got)) {
        if (!EDITS.includes(k) || same(got[k], was[k])) continue;
        if (got[k] === null && k !== 'support') return { error: t(key('err.keep'), { field: t(key(k)) }) };
        args[k] = got[k] === null ? Object.fromEntries(DOFS.map((d) => [d, false])) : got[k];
      }
      if (text(v.name) !== text(o.item.name)) { if (!text(v.name)) return { error: t(key('err.name')) }; args.name = text(v.name); }
      if (text(v.description) !== text(o.item.description)) args.description = text(v.description);
      return Object.keys(args).some((k) => k !== 'id' && args[k] !== null) ? { tool: 'edit_structural_item', args } : { error: t(key('err.same')) };
    }

    /**
     * A form, of the shape of ui/bearbeta/op-form's.
     * @param {any} o specOf's, with `add` (a step into the change set, {error} when refused) and `onDone`
     */
    function create(o) {
      const spec = specOf(o);
      const form = opForm.create({ name: 'analysis-' + o.what, title: o.item ? t(key('edit.title'), { name: o.item.name || o.item.id }) : t(key('new.' + o.what)), label: t(key(o.item ? 'edit.go' : 'new.go')), icon: o.item ? 'pencil' : 'plus',
        tip: t(key(o.item ? 'edit.go.tip' : 'new.go.tip')), values: spec.values, fields: spec.fields,
        go: async (v) => {
          const step = stepOf(o, spec, v);
          if ('error' in step) return step.error;
          let out = o.add(step.tool, step.args) || {};
          if (out.pending && typeof out.pending.then === 'function') { await out.pending; out = o.add(step.tool, step.args) || {}; }
          out = (await out) || {};
          if (out.error) return out.error;
          if (o.onDone) o.onDone(out);
          return '';
        } });
      const help = spec.missing ? t(key('err.' + spec.missing)) : spec.old || '';
      const el = base.h('div', { class: 'dm-stack-xs', 'data-analysis-form': o.what, 'data-analysis-item': o.item ? o.item.id : null }, form.el, help ? base.h('p', { class: 'dm-help dm-xs', 'data-analysis-help': '', text: help }) : null);
      return { el, state: form.state, make: form.go, destroy: () => { form.destroy(); el.remove(); } };
    }
    return { TOOLS, partText, specOf, stepOf, stepNew, create, numbers, show };
  });
})();
