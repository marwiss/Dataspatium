// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Längdprofil in the drawings' form (P-1940): the button that adds a profile of the model's first line, and a profile's choices: which
 * line, the stretch, the scale, how many times larger the heights are and whether the pipes that go along the line are drawn (viz/long-profile).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/profile-fields', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    /** @param {{id: string, say: (text: string) => void, render: () => void, changed: () => void, choose: (...a: any[]) => HTMLElement, number: (...a: any[]) => HTMLElement, add: (list: any[]) => void}} form */
    function create(form) {
      let lines = /** @type {any[]|null} */ (null); let reading = /** @type {Promise<any[]>|null} */ (null);
      /** The model's lines, read once. */
      function read() { if (!reading) reading = D.ensure(['kontrollera'], () => D.require('data/long-profile').linesOf(form.id)).then((/** @type {any[]} */ l) => (lines = l)).catch((/** @type {any} */ err) => { reading = null; throw err; }); return reading; }
      const fail = (/** @type {any} */ err) => { form.say(String((err && err.message) || err)); };
      function button() {
        const el = /** @type {any} */ (basic.button({ label: t('longprofile.title'), icon: 'chart-line', size: 'sm', title: t('longprofile.add.tip'), 'data-drawing-profile': '', onClick: async () => {
          el.loading = true; try { const l = await read(); if (!l.length) { form.say(t('across.none')); return; } form.add([{ kind: 'schedule', profile: { line: l[0].guid, name: l[0].name } }]); } catch (err) { fail(err); } finally { el.loading = false; }
        } })); return el;
      }
      /** @param {any} d the drawing @returns {HTMLElement[]} */
      function fields(d) {
        const x = d.profile; if (!lines) read().then(form.render, fail); const long = D.has && D.has('viz/long-profile') ? D.require('viz/long-profile') : null; const known = (lines || []).slice(); if (!known.some((l) => l.guid === x.line)) known.push({ guid: x.line, name: x.name });
        const scale = (/** @type {number} */ s) => ({ value: String(s), label: '1:' + i18n.formatNumber(s) }); const some = (/** @type {number[]} */ list, /** @type {any} */ own) => (own && !list.includes(own) ? list.concat(own).sort((a, b) => a - b) : list);
        const put = (/** @type {string} */ key) => (/** @type {number|undefined} */ v) => { if (v === undefined || !Number.isFinite(v)) delete x[key]; else x[key] = v; }; const pick = (/** @type {string} */ key) => (/** @type {string} */ v) => { if (v) x[key] = Number(v); else delete x[key]; };
        const pipes = /** @type {any} */ (h('dm-switch', { label: t('longprofile.pipes'), title: t('longprofile.pipes.tip'), 'data-profile-field': 'pipes' })); pipes.checked = !!x.pipes; pipes.addEventListener('change', () => { if (pipes.checked) x.pipes = true; else delete x.pipes; form.changed(); });
        // Asked for backwards or beyond the line's end it is drawn to the end, and the field says so (G762).
        const own = known.find((l) => l.guid === x.line); const whole = own && own.line ? own.line.length : Infinity; const m = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
        const tell = () => { from.error = (x.from || 0) >= whole ? t('longprofile.beyond', { m: m(whole) }) : (x.from || 0) < 0 ? t('longprofile.before') : ''; to.error = x.to !== undefined && !(x.to > (x.from || 0)) ? t('longprofile.turned') : ''; };
        const told = (/** @type {string} */ key) => { const set = put(key); return (/** @type {number|undefined} */ v) => { set(v); tell(); }; };
        const from = /** @type {any} */ (form.number(t('longprofile.from'), x.from, told('from'), { min: '0', title: t('longprofile.from.tip'), 'data-profile-field': 'from' })); const to = /** @type {any} */ (form.number(t('longprofile.to'), x.to, told('to'), { min: '0', title: t('longprofile.to.tip'), 'data-profile-field': 'to' })); tell();
        return [form.choose(t('across.line'), known.map((l) => ({ value: l.guid, label: l.name })), x.line, (/** @type {string} */ v) => { const l = known.find((y) => y.guid === v); if (l) { x.line = l.guid; x.name = l.name; delete x.from; delete x.to; form.render(); } }, { title: t('longprofile.line.tip'), 'data-profile-field': 'line' }),
          from, to,
          form.choose(t('longprofile.scale'), [{ value: '', label: t('longprofile.scale.fit') }].concat(some(long ? long.SCALES : [], x.scale).map(scale)), x.scale ? String(x.scale) : '', pick('scale'), { title: t('longprofile.scale.tip'), 'data-profile-field': 'scale' }),
          form.choose(t('longprofile.ratio'), some(long ? long.RATIOS : [10], x.ratio).map((n) => ({ value: String(n), label: t('longprofile.ratio.n', { n: i18n.formatNumber(n) }) })), String(x.ratio || 10), pick('ratio'), { title: t('longprofile.ratio.tip'), 'data-profile-field': 'ratio' }), pipes];
      }
      return { button, fields };
    }
    return { create };
  });
})();
