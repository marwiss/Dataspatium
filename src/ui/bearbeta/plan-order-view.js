// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Etapper* in a comprehensive plan's inspector (P-1268): the stages the plan is built out in, in their order, each choosing its areas on
 * the map; while the plan is edited a stage can be moved, renamed and given the areas chosen, and a new one made of them. `touch` is the
 * dialog *Berör annat innehåll* for the areas chosen (data/plan-order has the rules for both).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-order-view', ['ui/base', 'ui/basic', 'data/plan-order'], (base, basic, order) => {
    const { h, t, i18n } = base;
    /** At most this many lines in the dialog's list at a time; the search finds the rest. */
    const SHOWN = 100;
    const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
    const nameOf = (r) => [str(r.innehallstyp), str(r.namn)].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' ') || str(r.objektid);

    /**
     * The section's parts, or null for a plan without stages that is not being edited.
     * @param {any} ctx @param {{rows: any[], picked: any[], editing: boolean, pick: (rows: any[]) => void, change: (steps: any[], said: string) => any}} o
     * @returns {HTMLElement[]|null}
     */
    function parts(ctx, o) {
      const { stages, without } = order.stagesOf(o.rows);
      if (!stages.length && !o.editing) return null;
      const chosen = o.picked.filter(order.content); const movable = order.movable(stages);
      const rename = (/** @type {Map<string, string>} */ names) => o.change(stages.flatMap((s) => (names.has(s.name) ? order.steps(s.rows, () => names.get(s.name) || '') : [])), t('planorder.done'));
      const ask = async (title, name) => { const v = await ctx.ui.dialog.prompt(t('planorder.name'), { title: t(title), value: name, required: true }); return v === null ? '' : str(v); };
      const icon = (key, name, more) => basic.button(Object.assign({ label: t(key), icon: name, 'icon-only': true, variant: 'ghost', size: 'sm' }, more));
      const line = (s, i) => h('li', { class: 'dm-row-wrap', 'data-plan-order-stage': s.name },
        basic.button({ label: t('planorder.stage', { name: s.name, n: s.rows.length }), size: 'sm', variant: 'ghost', title: t('planorder.stage.hint'), 'data-plan-order-pick': '', onClick: () => o.pick(s.rows) }),
        o.editing ? [
          icon('planorder.up', 'arrow-up', { title: t(movable || stages.length < 2 ? 'planorder.up.hint' : 'planorder.years'), disabled: !movable || !i, 'data-plan-order-up': '', onClick: () => rename(order.moved(stages, i, -1)) }),
          icon('planorder.down', 'arrow-down', { title: t(movable || stages.length < 2 ? 'planorder.down.hint' : 'planorder.years'), disabled: !movable || i === stages.length - 1, 'data-plan-order-down': '', onClick: () => rename(order.moved(stages, i, 1)) }),
          icon('planorder.rename', 'pencil', { title: t('planorder.rename.hint'), 'data-plan-order-rename': '', onClick: async () => { const name = await ask('planorder.rename', s.name); if (name && name !== s.name) await rename(new Map([[s.name, name]])); } }),
          chosen.some((r) => !s.rows.includes(r)) ? basic.button({ label: t('planorder.put'), icon: 'plus', size: 'sm', variant: 'ghost', title: t('planorder.put.hint', { name: s.name }), 'data-plan-order-put': '', onClick: () => o.change(order.steps(chosen, () => s.name), t('planorder.done')) }) : null,
        ] : null);
      return [
        stages.length ? h('ol', { class: 'dm-stack-xs' }, stages.map(line)) : h('p', { class: 'dm-help dm-small', text: t('planorder.none') }),
        stages.length && without.length ? h('div', {}, basic.button({ label: t('planorder.without', { n: without.length }), size: 'sm', variant: 'ghost', title: t('planorder.stage.hint'), 'data-plan-order-without': String(without.length), onClick: () => o.pick(without) })) : null,
        o.editing ? h('div', { class: 'dm-row-wrap' },
          basic.button({ label: t('planorder.new'), icon: 'plus', size: 'sm', title: t(chosen.length ? 'planorder.new.hint' : 'planorder.new.none'), disabled: !chosen.length, 'data-plan-order-new': '',
            onClick: async () => { const name = await ask('planorder.new', order.nextName(stages) || (stages.length ? '' : i18n.tIn('sv', 'planorder.first'))); if (name) await o.change(order.steps(chosen, () => name), t('planorder.done')); } }),
          chosen.some((r) => str(r.utbyggnadsordning)) ? basic.button({ label: t('planorder.out'), icon: 'x', size: 'sm', variant: 'ghost', title: t('planorder.out.hint'), 'data-plan-order-out': '', onClick: () => o.change(order.steps(chosen, () => ''), t('planorder.done')) }) : null) : null,
      ].filter(Boolean);
    }

    /**
     * The dialog *Berör annat innehåll*. @param {any} ui
     * @param {{rows: any[], all: any[], near: (row: any) => boolean}} o the areas chosen, the plan's, and which share the chosen ones' place
     * @returns {Promise<any[]|null>} the edits, or null when it was left
     */
    async function touch(ui, o) {
      const own = new Set(o.rows.map((r) => order.key(r.objektid)));
      const had = new Map(); for (const r of o.rows) for (const x of order.touches(r)) had.set(order.key(x), (had.get(order.key(x)) || 0) + 1);
      const list = o.all.filter((r) => order.content(r) && (o.rows.length > 1 || !own.has(order.key(r.objektid)))).map((r) => { const k = order.key(r.objektid); return { id: str(r.objektid), k, name: nameOf(r), near: !own.has(k) && o.near(r) }; });
      // What the areas concern first, then what shares their place, then the rest by name.
      const rank = (x) => (had.has(x.k) ? 0 : x.near ? 1 : 2);
      list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'sv', { numeric: true }));
      const on = new Set(list.filter((x) => had.has(x.k)).map((x) => x.k)); const said = new Set();
      const find = /** @type {any} */ (h('dm-input', { label: t('planorder.touch.find'), type: 'search', 'data-plan-touch-find': '' }));
      const box = h('ul', { class: 'dm-plan-provisions', 'data-plan-touch-list': '' }); const more = h('p', { class: 'dm-help dm-small', role: 'status' });
      const draw = () => {
        const want = str(find.value).toLowerCase(); const hits = list.filter((x) => !want || x.name.toLowerCase().includes(want));
        box.replaceChildren(...hits.slice(0, SHOWN).map((x) => {
          const tick = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', checked: on.has(x.k) ? true : null, 'data-plan-touch-area': x.id, onchange: () => { said.add(x.k); if (tick.checked) on.add(x.k); else on.delete(x.k); } }));
          // Some of the areas chosen concern it and some do not: neither, until the person says.
          tick.indeterminate = !said.has(x.k) && had.has(x.k) && had.get(x.k) < o.rows.filter((r) => order.key(r.objektid) !== x.k).length;
          return h('li', {}, h('label', { class: 'dm-check' }, tick, h('span', { text: x.near ? t('planorder.touch.near', { name: x.name }) : x.name })));
        }));
        more.textContent = !hits.length ? t('planorder.touch.nohit') : hits.length > SHOWN ? t('planorder.touch.more', { n: i18n.formatNumber(hits.length - SHOWN) }) : '';
      };
      find.addEventListener('input', draw); draw();
      const ok = await ui.dialog.open({ title: t('planorder.touch'), body: h('div', { class: 'dm-stack', 'data-plan-touch-dialog': '' }, h('p', { class: 'dm-help', text: o.rows.length === 1 ? t('planorder.touch.one', { name: nameOf(o.rows[0]) }) : t('planorder.touch.many', { n: o.rows.length }) }), find, box, more),
        actions: [{ label: t('common.cancel'), value: false }, { label: t('common.save'), variant: 'primary', value: true, primary: true }] });
      if (ok !== true) return null;
      const changed = list.filter((x) => said.has(x.k));
      return order.touchSteps(o.rows, changed.filter((x) => on.has(x.k)).map((x) => x.id), changed.filter((x) => !on.has(x.k)).map((x) => x.id));
    }
    return { parts, touch };
  });
})();
