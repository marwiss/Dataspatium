// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tryckfall among the model tools in Analysera (P-1611, analysis/pressure-drop), for air and for water: what the person gives with its
 * source, the worst way from each fan or pump part by part, what is left to throttle on the other ways, what is not counted and why, and
 * proposed sizes, of which the chosen go as steps to Ändringar. A sum with something missing is called "at least" and is never green.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/pressure-panel', ['ui/base', 'analysis/pressure-drop', 'ui/analysis/flow-parts'], (base, drop, parts) => {
    const { h, t, replace } = base; const { n, nameOf, fullName, capital, named } = parts; const SHOWN = 100;
    const say = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { class: 'dm-help dm-small', ['data-pdrop-' + key]: '', text }); const headOf = (/** @type {string} */ key) => t('pdrop.col.' + key);
    const whyOf = (/** @type {any} */ x) => capital([].concat(x.why).map((w) => t('pdrop.why.' + w)).join('; '));

    /** The ways part by part as a table to save. @param {any} r */
    function tableOf(r) {
      const col = (/** @type {string} */ name, /** @type {string} */ type) => ({ name, type, label: headOf(name) }); const round = (/** @type {number|null} */ v, /** @type {number} */ k) => (v === null ? null : Math.round(v * k) / k);
      return { columns: [col('fran', 'text'), col('till', 'text'), col('del', 'text'), col('flode', 'number'), col('tryckfall', 'number'), col('anmarkning', 'text')],
        rows: r.roots.flatMap((/** @type {any} */ g) => g.paths.flatMap((/** @type {any} */ p) => p.parts.map((/** @type {any} */ x) => [nameOf(g.root), nameOf(p), nameOf(x), round(x.flow * 1000, 1e4), round(x.loss, 1e3), x.why ? whyOf(x) : null]))) };
    }

    /**
     * @param {any} ctx @param {any} ds the model's record @param {HTMLElement} host
     * @param {{isCurrent: () => boolean, save: (out: any) => void, mark: (ids: number[], label: string) => void}} hooks
     */
    async function show(ctx, ds, host, hooks) {
      const { ui } = ctx; replace(host, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
      const got = await drop.load(ds.id); if (!hooks.isCurrent()) return;
      const has = (/** @type {RegExp} */ re) => !!got && Array.from(got.net.nodes.values()).some((x) => re.test(x.typ)); const air = has(/^IFC(DUCT|AIRTERMINAL)/i); const water = has(/^IFCPIPE/i);
      if (!air && !water) { replace(host, h('p', { class: 'dm-help', 'data-pdrop-none': '', text: t('pdrop.none') })); return; }
      const media = [{ value: 'air', label: t('pdrop.air') }, { value: 'water', label: t('pdrop.water') }].filter((x) => (x.value === 'air' ? air : water)); const old = /^IFC2/i.test(got.said.schema);
      const listed = parts.lists(ui, hooks.mark, 'pdrop'); const list = (/** @type {string} */ key, /** @type {any[]} */ items, /** @type {(x: any) => string} */ line) => listed(key, t('pdrop.' + key), t(`pdrop.${key}.help`), items, line);
      const body = h('div', { class: 'dm-stack-sm' }); let key = media[0].value; let r = /** @type {any} */ (null);
      const save = ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('pdrop.save.tip'), 'data-pdrop-save': '', onClick: () => hooks.save(Object.assign(tableOf(r), { name: `${ds.name}: ${t('model.tool.pressure')}` })) });
      const medium = /** @type {any} */ (h('dm-select', { label: t('pdrop.medium'), 'data-pdrop-medium': '' })); medium.options = media; medium.value = key; medium.addEventListener('change', () => { key = medium.value; void open(); });

      /** One fluid: its fields, and what is drawn anew when one of them changes. */
      async function open() {
        const mine = key; const c = await drop.choice(ds.id, mine); if (!hooks.isCurrent() || mine !== key) return;
        const chosen = /** @type {Set<number>} */ (new Set()); const answers = h('div', { class: 'dm-stack-sm', 'data-pdrop': ds.id }); const losses = h('div'); const sizing = h('div', { class: 'dm-stack-sm' }); let askedNow = '';
        const again = () => { drop.keep(ds.id, mine, c).catch((err) => D.log('pressure-drop', err)); steady(draw); };
        /** Draws the answers with the field in focus still where it was: what stands above it grows and shrinks (P-2884). @param {() => void} go */
        const steady = (go) => {
          const el = body.contains(document.activeElement) ? document.activeElement : null; const was = el ? el.getBoundingClientRect().top : 0; go(); if (!el || !el.isConnected) return;
          let box = /** @type {any} */ (body.parentElement); while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
          if (box) box.scrollTop += el.getBoundingClientRect().top - was;
        };
        const input = (/** @type {string} */ label, /** @type {string} */ title, /** @type {any} */ value, /** @type {any} */ attrs, /** @type {(el: any) => void} */ set) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label, title, value: value === null ? '' : String(value) }, attrs))); el.addEventListener('change', () => { set(el); again(); }); return el; };
        /** A figure of the person's, null when it is empty or outside what it may be. */
        const number = (/** @type {string} */ name, /** @type {number} */ min, /** @type {number} */ max, more = {}) => input(t('pdrop.' + name), t(`pdrop.${name}.tip`), /** @type {any} */ (c)[name], Object.assign({ type: 'number', step: 'any', min: String(min), max: String(max), ['data-pdrop-' + name]: '' }, more),
          (el) => { const v = el.value === '' ? NaN : Number(el.value); const ok = v >= min && v <= max; if (!ok) el.value = ''; /** @type {any} */ (c)[name] = ok ? v : null; });
        const text = (/** @type {string} */ name) => input(t('pdrop.' + name), t(`pdrop.${name}.tip`), /** @type {any} */ (c)[name], { ['data-pdrop-' + name]: '' }, (el) => { /** @type {any} */ (c)[name] = String(el.value || '').trim().slice(0, 500); });
        const coefficient = /** @type {any} */ (h('dm-select', { label: t('pdrop.coefficient'), title: t('pdrop.coefficient.tip'), 'data-pdrop-coefficient': '' })); coefficient.options = ['', 'kv', 'cv'].map((value) => ({ value, label: t('pdrop.coefficient.' + (value || 'unknown')) })); coefficient.value = c.coefficient; coefficient.addEventListener('change', () => { c.coefficient = coefficient.value; again(); });

        /** The parts whose loss the file does not say, one line for each kind. The fields stay while the kinds are the same, so that the focus does. */
        function drawAsked() {
          const now = r.asked.map((/** @type {any} */ a) => a.key).join('\n'); if (now === askedNow) return; askedNow = now;
          replace(losses, !r.asked.length ? null : h('dm-collapsible', { heading: t('pdrop.asked'), count: n(r.asked.length), 'data-pdrop-asked': String(r.asked.length), closed: r.asked.every((/** @type {any} */ a) => c.losses[a.key]) ? '' : null }, h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('pdrop.asked.help') }), r.asked.map((/** @type {any} */ a) => {
            const was = c.losses[a.key]; const name = [a.typ, a.kind, a.typeName].filter(Boolean).join(' · ') + (a.side ? ', ' + t('pdrop.side.' + a.side) : ''); const set = (/** @type {any} */ more) => { const v = Object.assign({ value: null, source: '' }, c.losses[a.key], more); if (v.value === null) delete c.losses[a.key]; else c.losses[a.key] = v; };
            const source = input(t('pdrop.source'), t('pdrop.source.tip'), was ? was.source : '', { 'data-pdrop-loss-source': a.key }, (el) => set({ source: String(el.value || '').trim().slice(0, 200) }));
            const value = input(t(a.factor ? 'pdrop.zeta' : 'pdrop.pa'), t(a.factor ? 'pdrop.zeta.tip' : 'pdrop.pa.tip'), was ? was.value : null, { type: 'number', step: 'any', 'data-pdrop-loss': a.key }, (el) => { const v = el.value === '' ? NaN : Number(el.value); const ok = Number.isFinite(v) && (a.factor || v >= 0); if (!ok) el.value = ''; set({ value: ok ? v : null, source: String(source.value || '').trim().slice(0, 200) }); });
            return h('div', { role: 'group', 'aria-label': name }, h('div', { class: 'dm-small', text: `${name} (${t('pdrop.count', { n: n(a.ids.length) })})` }), a.coefficient ? h('p', { class: 'dm-help dm-xs', text: t('pdrop.hascoefficient') }) : null, h('div', { class: 'dm-row-end' }, value, source));
          }))));
        }

        /** The worst way of a fan or a pump, the other ways, and where to throttle. @param {any} g */
        function group(g) {
          const worst = g.paths[0]; const sum = { n: n(g.total, 1), to: nameOf(worst) }; const over = g.pressure !== null && g.total > g.pressure;
          const kind = over ? 'error' : !g.sure ? 'warn' : g.pressure === null ? undefined : 'ok';  // more than the fan gives is so even when only a part is counted
          return h('div', { class: 'dm-stack-sm', 'data-pdrop-root': String(g.root.id) }, h('h3', { text: fullName(g.root) }),
            h('div', { class: 'dm-row-wrap' }, h('dm-badge', { kind, 'data-pdrop-total': '', text: t(g.least ? 'pdrop.least' : 'pdrop.total', sum) }), g.pressure === null ? null : h('dm-badge', { kind, text: t(over ? 'pdrop.over' : 'pdrop.within', { n: n(g.pressure, 1) }) })),
            g.sure ? null : say('unsure', t('pdrop.unsure')),
            parts.table({ 'data-pdrop-way': '' }, worst.parts, [{ head: headOf('del'), cell: (x) => named(x, x.why ? whyOf(x) : '') }, { head: headOf('flode'), right: true, cell: (x) => n(x.flow * 1000, 3) }, { head: headOf('tryckfall'), right: true, cell: (x) => (x.loss === null ? '?' : n(x.loss, 1)) }]),
            g.paths.length > 1 ? h('dm-collapsible', { heading: t('pdrop.ways'), count: n(g.paths.length), 'data-pdrop-ways': '' }, h('div', { class: 'dm-stack-sm' }, g.sure ? null : h('p', { class: 'dm-help dm-small', text: t('pdrop.ways.unsure') }),
              parts.table({}, g.paths.slice(0, SHOWN), [{ head: headOf('till'), cell: (x) => named(x, x.missing ? t('pdrop.missing.n', { n: n(x.missing) }) : '') }, { head: headOf('flode'), right: true, cell: (x) => n(x.flow * 1000, 3) }, { head: headOf('tryckfall'), right: true, cell: (x) => (x.missing ? '≥ ' : '') + n(x.total, 1) }, { head: headOf('kvar'), right: true, cell: (x) => (x.left < 0.05 ? n(0) : n(x.left, 1)) }]),
              g.paths.length > SHOWN ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: n(g.paths.length - SHOWN) }) }) : null,
              g.branches.length ? parts.table({ 'data-pdrop-branches': '' }, g.branches.slice(0, SHOWN), [{ head: headOf('gren'), cell: (x) => (x.to ? t('pdrop.branch', { from: nameOf(x), to: nameOf(x.to) }) : nameOf(x)) }, { head: headOf('antal'), right: true, cell: (x) => n(x.ends) }, { head: headOf('strypa'), right: true, cell: (x) => n(x.throttle, 1) }]) : null)) : null);
        }

        /** The proposed sizes. The chosen that can be steps go to Ändringar; the others say why. */
        function drawSizes() {
          const unread = drop.sizesOf(c.sizes).unread; const asked = !!(c.velocity || c.loss); const all = drop.propose(r, c); const nameById = new Map(r.runs.map((/** @type {any} */ x) => [x.id, x])); for (const id of Array.from(chosen)) if (!all.some((x) => x.id === id && !x.why)) chosen.delete(id);
          const never = drop.cannot(r, all); for (const id of never.keys()) chosen.delete(id); const { steps, held } = drop.stepsOf(r, all, chosen); const heldBy = new Map(Array.from(never).concat(held.map((x) => [x.id, x])));
          const noteOf = (/** @type {any} */ x) => { const y = heldBy.get(x.id); return x.why ? t('pdrop.size.' + x.why) : y ? t('pdrop.size.' + y.why, { name: y.to ? nameOf(y.to) : '?' }) : ''; };
          const box = (/** @type {any} */ x) => { const el = /** @type {any} */ (h('input', { type: 'checkbox', disabled: !!x.why || never.has(x.id), 'data-pdrop-size': String(x.id), 'aria-label': t('pdrop.size.choose', { name: nameOf(nameById.get(x.id)) }) })); el.checked = chosen.has(x.id); el.addEventListener('change', () => { if (el.checked) chosen.add(x.id); else chosen.delete(x.id); drawSizes(); const next = sizing.querySelector(`[data-pdrop-size="${x.id}"]`); if (next) /** @type {any} */ (next).focus(); }); return el; };
          const free = all.filter((x) => !x.why && !never.has(x.id)); const go = ui.button({ label: t('pdrop.size.go'), icon: 'list-checks', size: 'sm', title: got.other ? t('airflow.write.other') : steps.length ? t('pdrop.size.go.tip') : t('pdrop.size.go.none'), disabled: got.other || !steps.length, 'data-pdrop-size-go': '', onClick: () => parts.hand(ctx, ds.id, steps) });
          replace(sizing, unread.length ? say('unread', t('pdrop.size.unread', { list: unread.slice(0, 10).join(', ') })) : null, !asked ? null : !all.length ? say('enough', t(r.runs.every((/** @type {any} */ x) => x.velocity !== null && (!c.loss || x.perMetre !== null)) ? 'pdrop.size.enough' : 'pdrop.size.some')) : null,
            !all.length ? null : h('div', { class: 'dm-row-end' }, free.length ? ui.button({ label: t(chosen.size === free.length ? 'pdrop.size.noneofthem' : 'pdrop.size.all'), size: 'sm', title: t('pdrop.size.all.tip'), 'data-pdrop-size-all': '', onClick: () => { const full = chosen.size === free.length; chosen.clear(); if (!full) for (const x of free) chosen.add(x.id); drawSizes(); } }) : null, go),
            !all.length ? null : parts.table({ 'data-pdrop-sizes': '' }, all.slice(0, 300), [{ head: headOf('valj'), cell: box }, { head: headOf('del'), cell: (x) => named(nameById.get(x.id), noteOf(x)) }, { head: headOf('nu'), cell: (x) => x.now || '–' }, { head: headOf('forslag'), cell: (x) => x.size || '–' }, { head: headOf('hastighet'), right: true, cell: (x) => n(x.velocity, 2) }, { head: headOf('permeter'), right: true, cell: (x) => n(x.perMetre, 2) }]),
            all.length > 300 ? h('p', { class: 'dm-help dm-xs', text: t('kontrollera.classes.more', { n: n(all.length - 300) }) }) : null);
        }

        function draw() {
          r = drop.count(got.net, got.said, mine, c, got.more); save.toggleAttribute('disabled', !r.roots.length); const f = r.fluid;
          const bare = [[c.temperature !== null || (c.density && c.viscosity), c.fluidSource, 'temperature'], [c.rough !== null, c.roughSource, 'rough'], [r.asked.some((/** @type {any} */ a) => c.losses[a.key]), r.asked.every((/** @type {any} */ a) => !c.losses[a.key] || c.losses[a.key].source), 'asked'], [c.velocity || c.loss, c.sizeSource, 'sizing']].filter(([given, from]) => given && !from).map((x) => t('pdrop.' + x[2]));
          replace(answers, old ? say('old', t('pdrop.old')) : null,
            f ? say('fluid', t(r.fromFile && !(c.density && c.viscosity) ? 'pdrop.fluid.file' : 'pdrop.fluid', { d: n(f.density, 3), v: n(f.viscosity * 1e6, 3), t: n(r.temperature, 1) })) : say('nofluid', t('pdrop.nofluid')),
            bare.length ? say('unsourced', t('pdrop.unsourced', { list: bare.join(', ') })) : null, !r.roots.length && !old ? say('noway', r.noway ? t(`pdrop.noway.${r.noway}.${mine}`, { n: n(r.terminals) }) : t('pdrop.noway')) : null, r.roots.map(group),
            list('missing', r.missing, (x) => `${fullName(x)}: ${t('pdrop.why.' + x.why)}`), list('apart', r.apart, (x) => `${fullName(x)}: ${x.why.map((/** @type {string} */ w) => t('pdrop.why.' + w)).join('; ')}`));
          drawAsked(); drawSizes();
        }
        const fluid = h('dm-collapsible', { heading: t('pdrop.given'), 'data-pdrop-given': '', closed: c.rough !== null && (c.temperature !== null || (c.density && c.viscosity)) ? '' : null }, h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-form-grid' }, number('temperature', mine === 'air' ? -50 : 0, 100), text('fluidSource'), number('rough', 0, 10), text('roughSource'), mine === 'water' ? coefficient : null),
          h('dm-collapsible', { heading: t('pdrop.own'), closed: '' }, h('div', { class: 'dm-form-grid' }, number('density', 0.01, 5000), number('viscosity', 0.01, 1000)))));
        const sizes = h('dm-collapsible', { heading: t('pdrop.sizing'), 'data-pdrop-sizing': '', closed: c.velocity || c.loss ? null : '' }, h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('pdrop.sizing.help') }), h('div', { class: 'dm-form-grid' }, number('velocity', 0.01, 100), number('loss', 0.001, 100000), text('sizeSource'), text('sizes')), sizing));
        replace(body, fluid, losses, answers, sizes); draw();
      }
      replace(host, h('div', { class: 'dm-row-end' }, media.length > 1 ? medium : null, save), body); await open();
    }
    return { show, tableOf };
  });
})();
