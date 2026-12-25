// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Elgrupper among the model tools in Analysera (P-1612, analysis/electrical-load): what the person gives, the list of circuits of each
 * board with load, current and voltage drop, what is not counted and why, and the steps to Ändringar that make the circuits the model
 * has not named and write the current on the cables' ports. A value with something missing is called "at least" and is never green.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/electric-panel', ['ui/base', 'analysis/electrical-load', 'ui/analysis/flow-parts'], (base, electric, parts) => {
    const { h, t, replace } = base; const { n, nameOf, capital } = parts; const SHOWN = 300; const headOf = (/** @type {string} */ key) => t('elload.col.' + key);
    const PLAIN = ['factor'];  // said below the table for all, not on each circuit
    const whyOf = (/** @type {any} */ k) => capital(k.why.filter((/** @type {string} */ w) => !PLAIN.includes(w)).map((/** @type {string} */ w) => t('elload.why.' + w)).join('; '));
    const least = (/** @type {boolean} */ is, /** @type {string} */ s) => (is && s !== '–' ? '≥ ' + s : s); const part = (/** @type {number|null} */ v) => (v === null ? null : v * 100);
    const circuitName = (/** @type {any} */ k) => k.name || t('elload.unnamed'); const phasesOf = (/** @type {any} */ k) => (k.lines.length ? k.lines.join(', ') : k.phases ? t('elload.phase.' + k.phases) : '–');
    const cableOf = (/** @type {any} */ k) => (!k.cable ? '–' : [k.cable.name, k.cable.area ? n(k.cable.area * 1e6, 2) + ' mm²' : ''].filter(Boolean).join(', ') || '–');
    const boardOf = (/** @type {any} */ k) => (k.from ? nameOf(k.from) : t('elload.nowhere'));
    const overOf = (/** @type {any} */ k) => k.over.map((/** @type {string} */ w) => t('elload.over.' + w, { a: n(k.current, 1), b: n(w === 'breaker' ? k.breaks : k.cable && k.cable.holds, 1), v: n(k.volts, 2), most: n(k.most, 2), p: n(part(k.total), 2) }));

    /** The list of circuits as a table to save. @param {any} r */
    function tableOf(r) {
      const col = (/** @type {string} */ name, /** @type {string} */ type) => ({ name, type, label: headOf(name) }); const round = (/** @type {number|null} */ v, d = 3) => (v === null ? null : Number(v.toFixed(d)));
      return { columns: [col('central', 'text'), col('grupp', 'text'), col('fas', 'text'), col('sakring', 'number'), col('kabel', 'text'), col('area', 'number'), col('langd', 'number'), col('antal', 'integer'), col('last', 'number'), col('strom', 'number'), col('fall', 'number'), col('totalt', 'number'), col('anmarkning', 'text')],
        rows: r.circuits.map((/** @type {any} */ k) => [k.from ? nameOf(k.from) : null, circuitName(k), k.phases ? phasesOf(k) : null, k.breaks, k.cable ? k.cable.name : null, k.cable && k.cable.area ? round(k.cable.area * 1e6) : null, round(k.length), k.count, round(k.demand), round(k.current), round(part(k.drop)), round(part(k.total)),
          [k.least ? t('elload.note.load') : '', k.dropLeast && k.drop !== null ? t('elload.note.drop') : '', ...overOf(k), k.unprotected ? t('elload.unprotected') : '', whyOf(k)].filter(Boolean).join('. ') || null]) };
    }

    /**
     * @param {any} ctx @param {any} ds the model's record @param {HTMLElement} host
     * @param {{isCurrent: () => boolean, save: (out: any) => void, mark: (ids: number[], label: string) => void}} hooks
     */
    async function show(ctx, ds, host, hooks) {
      const { ui } = ctx; replace(host, h('dm-progress', { indeterminate: true, label: t('model.loading') }));
      const got = await electric.load(ds.id); const c = await electric.choice(ds.id); if (!hooks.isCurrent()) return;
      if (!got) { replace(host, h('p', { class: 'dm-help', 'data-elload-none': '', text: t('elload.none') })); return; }
      const old = /^IFC2/i.test(got.said.schema); const out = h('div', { class: 'dm-stack-sm', 'data-elload': ds.id }); const cables = h('div'); let r = /** @type {any} */ (null); let askedNow = '';
      const again = () => { electric.keep(ds.id, c).catch((err) => D.log('electrical-load', err)); draw(); };
      const input = (/** @type {string} */ key, /** @type {any} */ value, /** @type {any} */ attrs, /** @type {(el: any) => void} */ set) => { const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('elload.' + key), title: t(`elload.${key}.tip`), value: value === null ? '' : String(value) }, attrs))); el.addEventListener('change', () => { set(el); again(); }); return el; };
      const read = (/** @type {any} */ el, /** @type {number} */ min, /** @type {number} */ max) => { const v = el.value === '' ? NaN : Number(el.value); const ok = v >= min && v <= max; if (!ok) el.value = ''; return ok ? v : null; };
      const number = (/** @type {'voltage'|'outlet'|'temperature'|'limit'} */ key, /** @type {number} */ min, /** @type {number} */ max) => input(key, c[key], { type: 'number', step: 'any', min: String(min), max: String(max), ['data-elload-' + key]: '' }, (el) => { c[key] = read(el, min, max); });
      const pick = (/** @type {string} */ key, /** @type {string[]} */ values, /** @type {string} */ value, /** @type {any} */ attrs, /** @type {(v: string) => void} */ set) => { const el = /** @type {any} */ (h('dm-select', Object.assign({ label: t('elload.' + key), title: t(`elload.${key}.tip`) }, attrs))); el.options = values.map((v) => ({ value: v, label: t(`elload.${key}.${v || 'unsaid'}`) })); el.value = value; el.addEventListener('change', () => { set(el.value); again(); }); return el; };
      const phases = pick('phases', ['', '1', '3'], c.phases ? String(c.phases) : '', { 'data-elload-phases': '' }, (v) => { c.phases = v ? Number(v) : null; });
      const source = input('source', c.source, { 'data-elload-source': '' }, (el) => { c.source = String(el.value || '').trim().slice(0, 500); });

      /** The cables whose conductor the model does not say, one line for each type; the fields stay while the types are the same. */
      function drawCables() {
        const now = r.asked.map((/** @type {any} */ a) => [a.key, a.area, a.metal].join('|')).join('\n'); if (now === askedNow) return; askedNow = now;
        replace(cables, !r.asked.length ? null : h('dm-collapsible', { heading: t('elload.asked'), count: n(r.asked.length), 'data-elload-asked': String(r.asked.length), closed: r.asked.every((/** @type {any} */ a) => { const g = c.cables[a.key]; return g && (!a.area || g.area) && (!a.metal || g.metal); }) ? '' : null }, h('div', { class: 'dm-stack-sm' }, h('p', { class: 'dm-help dm-small', text: t('elload.asked.help') }), r.asked.map((/** @type {any} */ a) => {
          const name = a.key || t('elload.cable.unnamed'); const set = (/** @type {any} */ more) => { const v = Object.assign({ area: null, metal: '' }, c.cables[a.key], more); if (!v.area && !v.metal) delete c.cables[a.key]; else c.cables[a.key] = v; }; const was = c.cables[a.key] || { area: null, metal: '' };
          return h('div', { role: 'group', 'aria-label': name }, h('div', { class: 'dm-small', text: `${name} (${t('pdrop.count', { n: n(a.ids.length) })})` }), h('div', { class: 'dm-row-end' },
            a.area ? input('area', was.area, { type: 'number', step: 'any', min: '0.1', max: '2000', 'data-elload-area': a.key }, (el) => set({ area: read(el, 0.1, 2000) })) : null, a.metal ? pick('metal', ['', 'copper', 'aluminium'], was.metal, { 'data-elload-metal': a.key }, (v) => set({ metal: v })) : null));
        }))));
      }

      const make = ui.button({ label: t('elload.make'), icon: 'list-checks', size: 'sm', title: t('elload.make.tip'), 'data-elload-make': '', onClick: () => parts.hand(ctx, ds.id, electric.groupSteps(r, (from, no) => t('elload.groupname', { from: from || t('elload.board'), n: no }))) });
      const write = ui.button({ label: t('elload.write'), icon: 'save', size: 'sm', title: t('elload.write.tip'), 'data-elload-write': '', onClick: () => parts.hand(ctx, ds.id, electric.writeSteps(r)) });
      const save = ui.button({ label: t('text.create.dataset'), icon: 'table', size: 'sm', title: t('elload.save.tip'), 'data-elload-save': '', onClick: () => hooks.save(Object.assign(tableOf(r), { name: `${ds.name}: ${t('model.tool.electric')}` })) });
      const listed = parts.lists(ui, hooks.mark, 'elload'); const list = (/** @type {string} */ key, /** @type {any[]} */ items, /** @type {(x: any) => string} */ line) => listed(key, t('elload.' + key), t(`elload.${key}.help`), items, line);
      const say = (/** @type {string} */ key, /** @type {string} */ text) => h('p', { class: 'dm-help dm-small', ['data-elload-' + key]: '', text });

      /** A circuit's name with what is over, what the breaker does not protect, and what is not known. @param {any} k */
      function namedOf(k) { const over = overOf(k); const why = whyOf(k); return [h('div', { text: circuitName(k) }), ...over.map((/** @type {string} */ x) => h('div', { class: 'dm-error dm-xs', text: x })), k.unprotected ? h('dm-badge', { kind: 'warn', text: t('elload.unprotected') }) : null, why ? h('div', { class: 'dm-help dm-xs', text: why }) : null]; }
      /** The circuits of one board. @param {any[]} rows @param {any} board */
      function table(rows, board) {
        const by = board && board.lines; const total = board ? t(board.least ? 'elload.board.least' : 'elload.board.total', { n: n(board.demand) }) : '';
        return h('div', { class: 'dm-stack-sm', 'data-elload-board': board ? String(board.id) : '' }, h('h3', { text: board ? nameOf(board) : t('elload.nowhere') }), board ? say('board-total', [total, by ? t('elload.board.lines', { a: n(by.L1), b: n(by.L2), c: n(by.L3) }) : '', board.fed ? t('elload.board.fed', { name: nameOf(board.fed) }) : ''].filter(Boolean).join(' ')) : say('nowhere-help', t('elload.nowhere.help')),
          parts.table({ 'data-elload-circuits': '' }, rows.slice(0, SHOWN), [{ head: headOf('grupp'), cell: namedOf }, { head: headOf('fas'), short: true, cell: phasesOf }, { head: headOf('sakring'), right: true, cell: (k) => n(k.breaks, 1) }, { head: headOf('kabel'), short: true, cell: cableOf }, { head: headOf('langd'), right: true, cell: (k) => n(k.length, 1) }, { head: headOf('antal'), right: true, cell: (k) => n(k.count) },
            { head: headOf('last'), right: true, cell: (k) => least(k.least, k.least && !k.demand ? '–' : n(k.demand)) }, { head: headOf('strom'), right: true, cell: (k) => least(k.least || k.why.includes('factor') || k.why.includes('spread'), k.least && !k.demand ? '–' : n(k.current, 1)) }, { head: headOf('fall'), right: true, cell: (k) => least(k.dropLeast, n(part(k.drop), 2)) }, { head: headOf('totalt'), right: true, cell: (k) => least(k.totalLeast, n(part(k.total), 2)) }], (k) => ({ 'data-elload-circuit': k.key })),
          rows.length > SHOWN ? say('more', t('kontrollera.classes.more', { n: n(rows.length - SHOWN) })) : null);
      }

      function draw() {
        r = electric.count(got.net, got.said, c, got.lengths); const over = r.circuits.filter((/** @type {any} */ k) => k.over.length); const open = r.circuits.filter((/** @type {any} */ k) => k.least || k.current === null || k.totalLeast); const unnamed = r.circuits.filter((/** @type {any} */ k) => !k.group).length;
        const steps = electric.groupSteps(r, (_f, no) => String(no)); const able = (/** @type {any} */ el, /** @type {string} */ key, /** @type {boolean} */ any) => { el.toggleAttribute('disabled', old || got.other || !any); el.title = old ? t(`elload.${key}.old`) : got.other ? t('airflow.write.other') : t(any ? `elload.${key}.tip` : `elload.${key}.none`); };
        able(make, 'make', steps.length > 0); able(write, 'write', r.writes.length > 0); save.toggleAttribute('disabled', !r.circuits.length);
        const unknown = r.circuits.flatMap((/** @type {any} */ k) => k.unknown.map((/** @type {any} */ x) => Object.assign({ circuit: circuitName(k) }, x))); const judged = c.limit || r.circuits.some((/** @type {any} */ k) => k.most);
        const nowhere = r.circuits.filter((/** @type {any} */ k) => !k.from);
        replace(out, h('div', { class: 'dm-row-wrap', 'data-elload-counts': [r.circuits.length, over.length, open.length, unnamed, r.loose.length].join(',') },
          h('dm-badge', { kind: r.circuits.length && !open.length && !over.length && judged ? 'ok' : undefined, text: t('elload.counted', { n: n(r.circuits.length) }) }), over.length ? h('dm-badge', { kind: 'error', text: t('elload.toomuch', { n: n(over.length) }) }) : null, open.length ? h('dm-badge', { kind: 'warn', text: t('elload.open', { n: n(open.length) }) }) : null, r.loose.length ? h('dm-badge', { kind: 'warn', text: t('elload.outside', { n: n(r.loose.length) }) }) : null),
        !r.circuits.length ? say('noway', t('elload.noway')) : null, old ? say('old', t('elload.old')) : null, c.temperature === null && r.circuits.some((/** @type {any} */ k) => k.drop !== null) ? say('cold', t('elload.cold')) : null, (c.voltage || c.outlet || c.limit || c.temperature !== null || Object.keys(c.cables).length) && !c.source ? say('unsourced', t('elload.unsourced')) : null,
        r.circuits.length && !judged ? say('unjudged', t('elload.unjudged')) : null, r.stale ? say('stale', t('airflow.stale', { n: n(r.stale) })) : null, unnamed && r.circuits.length ? say('unnamed-help', t('elload.unnamed.help', { n: n(unnamed) })) : null,
        r.boards.map((/** @type {any} */ b) => table(r.circuits.filter((/** @type {any} */ k) => k.from && k.from.id === b.id), b)), nowhere.length ? table(nowhere, null) : null,
        r.circuits.some((/** @type {any} */ k) => k.why.includes('factor')) ? say('factor', t('elload.factor')) : null, r.circuits.some((/** @type {any} */ k) => k.why.includes('spread')) ? say('spread', t('elload.spread')) : null, r.circuits.length ? say('how', t('elload.how')) : null,
        list('unknown', unknown, (x) => `${nameOf(x)} · ${x.circuit}`), list('loose', r.loose, (x) => `${nameOf(x)}: ${t('elload.loose.' + x.why)}`), list('strays', r.strays, (x) => `${nameOf(x)} · ${x.circuit}`));
        drawCables();
      }
      const given = h('dm-collapsible', { heading: t('pdrop.given'), 'data-elload-given': '', closed: c.voltage ? '' : null }, h('div', { class: 'dm-form-grid' }, number('voltage', 1, 100000), phases, number('outlet', 0.1, 100000), number('temperature', -50, 250), number('limit', 0.01, 100), source));
      replace(host, h('div', { class: 'dm-row-end' }, make, write, save), given, cables, out); draw();
    }
    return { show, tableOf };
  });
})();
