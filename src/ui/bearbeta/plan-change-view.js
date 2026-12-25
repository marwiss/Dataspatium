// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Ändring av planen* in a comprehensive plan's inspector (P-1269; data/plan-change has the rules and the law behind them): for a plan in
 * force the button that begins a change as a copy with its own matter, and for such a change what it is, how long the granskning is, what
 * it must tell, what differs from the plan in force with the areas to go to, and the matter's facts and decision.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-change-view', ['ui/base', 'ui/basic', 'data/plan-change', 'data/plan-stages', 'data/op-model'], (base, basic, changes, stages, model) => {
    const { h, t, i18n } = base;
    /** At most this many lines of each sort of difference. */
    const SHOWN = 25;
    const LABELS = { tema: 'plan.field.tema', innehallstyp: 'plan.field.innehallstyp', namn: 'common.name', precisering: 'plan.field.precisering', anvandningsstatus: 'plan.field.anvandningsstatus',
      kompletterande: 'plan.field.kompletterande', utbyggnadsordning: 'plan.prop.utbyggnadsordning', egenskaper: 'planchange.field.egenskaper', geometri: 'planchange.field.geometri' };
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    /** What was last read of each change: {stamp, base, now, diff}, {stamp, error}, or {stamp, waiting}. @type {Map<string, any>} */
    const read = new Map();
    const grounds = () => Object.keys(changes.GROUNDS).map((v) => ({ value: v, label: t('planchange.ground.' + v) }));
    const timeOf = (ground) => t('planchange.time.' + (changes.GROUNDS[ground] || changes.GROUNDS.del));
    const field = (key, value, attrs = {}) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('planchange.' + key), 'data-plan-change-field': key }, attrs))); el.value = str(value); return el; };
    const choice = (key, options, value) => { const el = /** @type {any} */ (h('dm-select', { label: t('planchange.' + key), 'data-plan-change-field': key })); el.options = options; el.value = value; return el; };
    const given = (el) => { el.error = str(el.value) ? '' : t('field.err.required'); return !el.error; };

    /** The dialog that begins a change. @param {any} ctx @param {any} ds @param {any} info */
    async function begin(ctx, ds, info) {
      const ground = choice('ground', grounds(), 'del'); const about = field('about', '', { help: t('planchange.about.help') }); const name = field('name', t('planchange.name.of', { name: ds.name }));
      const time = h('p', { class: 'dm-help dm-small', text: timeOf('del') }); ground.addEventListener('change', () => { time.textContent = timeOf(ground.value); });
      const check = () => [given(about), given(name)].every(Boolean);
      const ok = await ctx.ui.dialog.open({ title: t('planchange.start'), body: h('div', { class: 'dm-stack', 'data-plan-change-begin': '' }, h('p', { class: 'dm-help', text: t('planchange.start.how') }), ground, time, about, name),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('planchange.start.ok'), variant: 'primary', value: true, primary: true, check }] });
      if (ok !== true) return;
      const copy = await changes.begin(ds, info, { name: str(name.value), grund: ground.value, galler: str(about.value) });
      ctx.ui.toast.show(t('planchange.started', { name: str(name.value) }), { kind: 'ok' });
      ctx.store.set({ selectedId: copy.id });
    }

    /** The dialog with the matter's facts. @param {any} ctx @param {any} change @returns {Promise<any|null>} the change as it becomes */
    async function facts(ctx, change) {
      const days = Object.assign({}, change.dagar);
      const ground = choice('ground', grounds(), change.grund); const about = field('about', change.galler); const stage = choice('stage', stages.STAGES.map((v) => ({ value: v, label: t('planstages.' + v) })), change.skede);
      const isDay = (el) => { const v = str(el.value); el.error = !v || model.dayOf(v) === v ? '' : t('plan.facts.err.date'); return !el.error; };
      const day = field('day', '', { type: 'date' }); const decided = field('decided', days.antagen, { type: 'date' }); const number = field('number', change.diarienummer);
      const relation = field('relation', change.samband, { type: 'textarea', rows: '3', help: t('planchange.relation.help') }); const effects = field('effects', change.konsekvenser, { type: 'textarea', rows: '3', help: t('planchange.effects.help') });
      let at = '';
      // Each stage keeps its own day; a change that has gained legal force has the day it was adopted too.
      const byStage = () => {
        if (at) days[at] = str(day.value);
        if (at === 'lagakraft') days.antagen = str(decided.value);
        at = stage.value; day.value = str(days[at]); decided.value = str(days.antagen); day.setAttribute('label', t('planchange.day.' + at));
        decided.hidden = at !== 'lagakraft'; number.hidden = !changes.adopted(at);
      };
      stage.addEventListener('change', byStage); byStage();
      const check = () => [given(about), isDay(day), decided.hidden || isDay(decided)].every(Boolean);
      const ok = await ctx.ui.dialog.open({ title: t('planchange.facts'), body: h('div', { class: 'dm-stack', 'data-plan-change-facts': '' }, stage, day, decided, number, ground, about, relation, effects),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true, check }] });
      if (ok !== true) return null;
      byStage();
      return Object.assign({}, change, { grund: ground.value, galler: str(about.value), skede: at, dagar: Object.fromEntries(Object.entries(days).filter(([, v]) => str(v))), diarienummer: str(number.value), samband: str(relation.value), konsekvenser: str(effects.value) });
    }

    /**
     * The section's parts, or null for a plan that is neither in force nor a change.
     * @param {any} ctx @param {any} ds @param {any} info @param {{rows: any[], pick: (rows: any[]) => void, change: (steps: any[], said: string) => any, redraw: () => void}} o
     * @returns {HTMLElement[]|null}
     */
    function parts(ctx, ds, info, o) {
      if (!ds) return null;
      const guard = (fn) => () => Promise.resolve().then(fn).catch((err) => ctx.ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }));
      const start = changes.canBegin(info) ? h('div', {}, basic.button({ label: t('planchange.start'), icon: 'copy', size: 'sm', title: t('planchange.start.hint'), 'data-plan-change-start': '', onClick: guard(() => begin(ctx, ds, info)) })) : null;
      const change = changes.changeOf(info);
      if (!change) return start ? [start] : null;
      const list = ctx.store.get().datasets || []; const alive = (d) => d && !d.trashed && d.kind === 'plan' && d.id !== ds.id;
      const from = list.find((d) => alive(d) && d.id === change.fran) || list.find((d) => alive(d) && stages.samePlan(info, d.plan) && changes.canBegin(d.plan)) || null;
      const kv = /** @type {any} */ (h('dm-kv')); const day = stages.dayOf(info, change.skede);
      kv.items = [{ label: t('planchange.of'), value: from ? from.name : str(change.avNamn) }, { label: t('planchange.ground'), value: t('planchange.ground.' + (changes.GROUNDS[change.grund] ? change.grund : 'del')) }, { label: t('planchange.about'), value: str(change.galler) },
        { label: t('planchange.stage'), value: [t('planstages.' + (change.skede || 'arbete')), day].filter(Boolean).join(', ') }, change.diarienummer ? { label: t('planchange.number'), value: change.diarienummer } : null].filter(Boolean);
      const out = [kv, h('p', { class: 'dm-help dm-small', 'data-plan-change-time': str(change.grund), text: timeOf(change.grund) })];
      const lacks = [change.samband ? '' : t('planchange.lacks.relation'), change.konsekvenser ? '' : t('planchange.lacks.effects')].filter(Boolean);
      if (lacks.length) out.push(h('ul', { class: 'dm-stack-xs dm-warn dm-small', 'data-plan-change-lacks': String(lacks.length) }, lacks.map((x) => h('li', { text: x }))));
      if (!from) return out.concat(h('p', { class: 'dm-warn dm-small', 'data-plan-change-gone': '', text: t('planchange.gone', { name: str(change.avNamn) }) }), start || []);

      const stamp = [ds.id, from.id].map((id) => { const d = list.find((x) => x.id === id); return id + (d ? d.updatedAt : ''); }).join('|') + JSON.stringify(change);
      const load = async () => { const [was, now] = await Promise.all([changes.read(from.id), changes.read(ds.id)]); return { stamp, base: was, now, diff: changes.compare(was, now) }; };
      let got = read.get(ds.id);
      if (!got || got.stamp !== stamp) {
        got = { stamp, waiting: true }; read.set(ds.id, got);
        load().catch((err) => ({ stamp, error: String((err && err.message) || err) })).then((r) => { if ((read.get(ds.id) || {}).stamp === stamp) { read.set(ds.id, r); o.redraw(); } });
      }
      out.push(h('div', { class: 'dm-row-wrap' },
        basic.button({ label: t('planchange.facts.open'), icon: 'pencil', size: 'sm', title: t('planchange.facts.hint'), 'data-plan-change-edit': '', onClick: guard(async () => {
          const next = await facts(ctx, change); if (!next) return;
          const r = await load(); await keep(info, next, r, o);
        }) }),
        basic.button({ label: t('planchange.open'), size: 'sm', variant: 'ghost', title: t('planchange.open.hint'), 'data-plan-change-from': from.id, onClick: () => ctx.store.set({ selectedId: from.id }) })));
      out.push(got.waiting ? h('p', { class: 'dm-help dm-small', text: t('common.loading') }) : got.error ? h('p', { class: 'dm-warn dm-small', text: got.error }) : differs(info, change, got, o));
      if (start) out.push(start);
      return out;
    }
    const keep = (info, change, r, o) => o.change(changes.stepsFor(info, change, r.now.rows, r.base.rows, r.diff, (names) => t('planchange.removed.words', { names })), t('planchange.saved'));

    /** What the change does to the plan in force, and what the areas still lack of the matter's own. */
    function differs(info, change, r, o) {
      const d = r.diff; const byId = new Map(o.rows.map((x) => [str(x.objektid), x]));
      const go = (row, words) => { const here = byId.get(str(row.objektid)); return here ? basic.button({ label: words, size: 'sm', variant: 'ghost', title: t('planchange.go.hint'), 'data-plan-change-area': str(row.objektid), onClick: () => o.pick([here]) }) : h('span', { class: 'dm-small', text: words }); };
      const section = (how) => (x) => h('span', { class: 'dm-small', text: t('planchange.section.' + how, { name: str(x.rubrik) || str(x.avsnitt) }) });
      const SORTS = /** @type {Array<[string, HTMLElement[]]>} */ ([['changed', d.changed.map((c) => go(c.row, t('planchange.changed.line', { name: changes.nameOf(c.row), what: c.fields.map((k) => t(LABELS[k]).toLowerCase()).join(', ') })))],
        ['added', d.added.map((x) => go(x, changes.nameOf(x)))], ['removed', d.removed.map((x) => h('span', { class: 'dm-small', text: changes.nameOf(x) }))],
        ['sections', d.sections.changed.map(section('changed')).concat(d.sections.added.map(section('added')), d.sections.removed.map(section('removed')))]]);
      const some = SORTS.filter(([, lines]) => lines.length); const marks = changes.markSteps(change, r.now.rows, r.base.rows, d);
      return h('div', { class: 'dm-stack-sm', 'data-plan-change-result': some.map(([sort, lines]) => `${sort}:${lines.length}`).join(' ') },
        some.length ? some.map(([sort, lines]) => h('div', { class: 'dm-stack-xs' }, h('strong', { class: 'dm-small', text: t('planchange.' + sort) }),
          h('ul', { class: 'dm-stack-xs' }, lines.slice(0, SHOWN).map((x) => h('li', {}, x)), lines.length > SHOWN ? h('li', { class: 'dm-help dm-small', text: t('planstages.more', { n: i18n.formatNumber(lines.length - SHOWN) }) }) : null)))
          : h('p', { class: 'dm-help dm-small', text: t('planchange.nothing') }),
        // The areas changed since the matter's facts were kept have not got its event and decision yet.
        marks.length ? h('div', { class: 'dm-row-wrap' }, h('span', { class: 'dm-warn dm-small', 'data-plan-change-unmarked': String(marks.length), text: t('planchange.unmarked', { n: marks.length }) }),
          basic.button({ label: t('planchange.mark'), icon: 'check', size: 'sm', title: t('planchange.mark.hint'), 'data-plan-change-mark': '', onClick: () => keep(info, change, r, o) })) : null);
    }
    return { parts };
  });
})();
