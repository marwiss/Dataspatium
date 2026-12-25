// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Luftflöde among the model tools in Analysera (P-1610, analysis/air-flow): the ducts with the flow from the terminals and the velocity,
 * held against the highest one the person or the model gives; the units and fans with what they carry; and what could not be counted,
 * with why. The count is made from the model each time and written to it only as steps in Ändringar, on the ducts' ports.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/air-panel', ['ui/base', 'analysis/air-flow', 'ui/analysis/flow-parts'], (base, air, parts) => {
    const { h, t, replace } = base; const { n, litres, nameOf, fullName, capital, named } = parts; const SHOWN = 300;
    const whyOf = (/** @type {any} */ x) => capital(x.why.map((/** @type {string} */ w) => t('airflow.why.' + w)).join('; ')); const headOf = (/** @type {string} */ key) => t('airflow.col.' + key);
    /** The ducts as a table to save, flows in l/s. @param {any} r */
    function tableOf(r) {
      const col = (name, type) => ({ name, type, label: t('airflow.col.' + name) });
      return { columns: [col('kanal', 'text'), col('system', 'text'), col('dimension', 'text'), col('flode', 'number'), col('hastighet', 'number'), col('hogst', 'number'), col('anmarkning', 'text')],
        rows: r.ducts.map((x) => [nameOf(x), x.system || null, x.size, x.flow === null ? null : Math.round(x.flow * 1e6) / 1e3, x.velocity === null ? null : Math.round(x.velocity * 1e3) / 1e3, x.limit, noteOf(x) || null]) };
    }
    /** What is said of a duct beside its figures. @param {any} x */
    const noteOf = (x) => (x.flow === null ? whyOf(x) : x.over ? t('airflow.over') : !x.area ? t('airflow.nosize') : x.inner ? '' : t('airflow.outer'));

    /**
     * @param {any} ctx @param {any} ds the model's record @param {HTMLElement} host
     * @param {{isCurrent: () => boolean, save: (out: any) => void, mark: (ids: number[], label: string) => void}} hooks
     */
    async function show(ctx, ds, host, hooks) {
      const { ui } = ctx; replace(host, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
      const c = await air.choice(ds.id); let r = await air.read(ds.id, c.velocity);
      if (!hooks.isCurrent()) return;
      if (!r) { replace(host, h('p', { class: 'dm-help', 'data-air-none': '', text: t('airflow.none') })); return; }
      const out = h('div', { class: 'dm-stack-sm', 'data-air': ds.id });
      const field = (key, attrs, value, set) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('airflow.' + key), title: t(`airflow.${key}.tip`), value, ['data-air-' + key]: '' }, attrs)));
        el.addEventListener('change', () => { set(el); air.keep(ds.id, c).catch((err) => D.require('ui/overlays').failed(null, err)); void again(); }); return el;
      };
      const own = r.limits.map((x) => `${x.name || '?'}: ${n(x.velocity, 2)} m/s`).join(', ');
      const velocity = field('velocity', { type: 'number', min: '0.1', max: '100', step: '0.1', placeholder: r.limits.length === 1 ? n(r.limits[0].velocity, 2) : '' }, c.velocity ? String(c.velocity) : '',
        (el) => { const v = Number(el.value); c.velocity = v > 0 && v <= 100 ? v : null; if (!c.velocity) el.value = ''; });
      const source = field('source', {}, c.source, (el) => { c.source = String(el.value || '').trim().slice(0, 200); });
      const write = ui.button({ label: t('airflow.write'), icon: 'save', size: 'sm', title: t('airflow.write.tip'), 'data-air-write': '', onClick: () => parts.hand(ctx, ds.id, air.stepsOf(r)) });
      const save = ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('airflow.save.tip'), 'data-air-save': '', onClick: () => hooks.save(Object.assign(tableOf(r), { name: `${ds.name}: ${t('model.tool.air')}` })) });
      /** Counted again with the highest velocity as it now is. */
      async function again() { const got = await air.read(ds.id, c.velocity).catch((err) => { D.log('air-flow', err); return null; }); if (got && hooks.isCurrent()) { r = got; draw(); } }

      const listed = parts.lists(ui, hooks.mark, 'air'); const list = (key, items, line) => listed(key, t('airflow.' + key), t(`airflow.${key}.help`), items, line);

      function draw() {
        const counted = r.ducts.filter((x) => x.flow !== null); const over = r.ducts.filter((x) => x.over); const without = r.terminals.filter((x) => x.why); const old = /^IFC2/i.test(r.schema);
        const unjudged = r.ducts.filter((x) => x.velocity !== null && !x.limit).length; const sizeless = r.ducts.filter((x) => x.flow !== null && x.velocity === null).length;
        write.toggleAttribute('disabled', old || r.other || !r.writes.length); write.title = old ? t('airflow.write.old') : r.other ? t('airflow.write.other') : r.writes.length ? t('airflow.write.tip') : t('airflow.write.none');
        save.toggleAttribute('disabled', !r.ducts.length);
        const say = (key, text, kind = 'help') => h('p', { class: `dm-${kind} dm-small`, ['data-air-' + key]: '', text });
        replace(out,
          h('div', { class: 'dm-row-wrap', 'data-air-counts': [counted.length, r.ducts.length, over.length, without.length, sizeless].join(',') },
            h('dm-badge', { kind: counted.length < r.ducts.length || !r.ducts.length ? 'warn' : sizeless || unjudged || without.length ? undefined : 'ok', text: t('airflow.counted', { n: n(counted.length), of: n(r.ducts.length) }) }),
            sizeless ? h('dm-badge', { kind: 'warn', text: t('airflow.sizeless', { n: n(sizeless) }) }) : null,
            over.length ? h('dm-badge', { kind: 'error', text: t('airflow.toofast', { n: n(over.length) }) }) : null,
            without.length ? h('dm-badge', { kind: 'warn', text: t('airflow.unused', { n: n(without.length) }) }) : null),
          old ? say('old', t('airflow.old')) : null,
          unjudged ? say('unjudged', t('airflow.unjudged', { n: n(unjudged) })) : null,
          c.velocity && !c.source ? say('unsourced', t('airflow.unsourced')) : null,
          !c.velocity && own ? say('own', t('airflow.own', { list: own })) : null,
          r.stale ? say('stale', t('airflow.stale', { n: n(r.stale) })) : null,
          r.unfit ? say('unfit', t('airflow.unfit', { n: n(r.unfit) })) : null,
          r.ducts.length ? parts.table({ 'data-air-ducts': '' }, r.ducts.slice(0, SHOWN), [{ head: headOf('kanal'), cell: (x) => named(x, noteOf(x), x.over) }, { head: headOf('system'), cell: (x) => x.system || '–' }, { head: headOf('dimension'), cell: (x) => x.size || '–' },
            { head: headOf('flode'), right: true, cell: (x) => litres(x.flow) }, { head: headOf('hastighet'), right: true, cell: (x) => n(x.velocity, 2) }, { head: headOf('hogst'), right: true, cell: (x) => n(x.limit, 2) }], (x) => ({ 'data-air-duct': String(x.id) })) : null,
          r.ducts.length > SHOWN ? say('more', t('airflow.more', { n: n(SHOWN), of: n(r.ducts.length) })) : null,
          r.units.length ? h('h3', { text: t('airflow.units') }) : null,
          r.units.length ? parts.table({ 'data-air-units': '' }, r.units, [{ head: headOf('del'), cell: (x) => named(x, x.over ? t('airflow.overnominal') : x.out === null ? whyOf(x) : '', x.over) }, { head: headOf('ut'), right: true, cell: (x) => litres(x.out) },
            { head: headOf('in'), right: true, cell: (x) => litres(x.into) }, { head: headOf('nominellt'), right: true, cell: (x) => litres(x.nominal) }], (x) => ({ 'data-air-unit': String(x.id) })) : null,
          list('without', without, (x) => `${fullName(x)}: ${t('airflow.why.' + x.why)}`),
          list('differs', r.terminals.filter((x) => x.other !== null), (x) => t('airflow.differs.line', { name: fullName(x), a: litres(x.flow), b: litres(x.other) })),
          list('uneven', r.uneven, (x) => t('airflow.uneven.line', { name: fullName(x), d: litres(x.by) })),
          list('against', r.against, fullName), list('bare', r.bare, fullName));
      }
      replace(host, h('div', { class: 'dm-row-end' }, velocity, source, write, save), out); draw();
    }
    return { show, tableOf };
  });
})();
