// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The foldable section *Installationer* of a plan's form (ui/viz/drawing-form; P-1616): whether the plan is a drawing of the
 * installations, of which trade, with double lines or one, and what is written along them, drawn by viz/sheet-services; and the choices of
 * a riser or a flow diagram of them (viz/diagram-sheet), which the section also adds.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-services', ['ui/base', 'ui/basic', 'data/model-drawings'], (base, basic, drawings) => {
    const { h, t } = base;
    /** `form`: the model's id, changed() after a setting, render() to draw the form again, choose() a field of it and add(drawings) after the one shown. @param {any} form @returns {{sections: (d: any) => HTMLElement[], diagram: (d: any) => HTMLElement[]}} */
    function create(form) {
      let last = /** @type {any} */ (null);
      const done = () => { form.changed(); form.render(); };
      const toggle = (label, on, set, attrs) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label }, attrs))); el.checked = !!on; el.addEventListener('change', () => { set(el.checked); done(); }); return el; };
      const choose = (key, s) => basic.select(t('drawing.services.' + key), drawings.SERVICES[key].map((v) => ({ value: v, label: t(`drawing.services.${key}.${v}`) })), s[key], (v) => { s[key] = v; done(); }, { ['data-drawing-services-' + key]: '' });
      /** On, the walls' measures give way unless the person has chosen some. @param {any} d @param {boolean} on */
      function turn(d, on) {
        if (!on) { delete d.services; if (d.measures === 'none') delete d.measures; return; }
        d.services = { show: 'all', lines: 'double', say: ['system', 'size'], flow: true }; if (!d.measures) d.measures = 'none';
      }
      const fields = (s) => [h('div', { class: 'dm-form-grid' }, choose('show', s), choose('lines', s)),
        ...drawings.SERVICES.say.map((v) => toggle(t('drawing.services.say.' + v), s.say.includes(v), (on) => { s.say = drawings.SERVICES.say.filter((x) => (x === v ? on : s.say.includes(x))); }, { 'data-drawing-services-say': v, title: t(`drawing.services.say.${v}.tip`) })),
        toggle(t('drawing.services.flow'), s.flow !== false, (on) => { s.flow = on; }, { title: t('drawing.services.flow.tip'), 'data-drawing-services-flow': '' })];
      const added = () => h('div', { class: 'dm-row-wrap' }, drawings.DIAGRAM.form.map((v) => basic.button({ label: t('drawing.diagram.add.' + v), icon: 'plus', size: 'sm', title: t(`drawing.diagram.${v}.tip`), 'data-drawing-diagram-add': v, onClick: () => form.add([{ kind: 'schedule', diagram: { form: v, show: 'all' } }]) })));
      /** The systems of the model by name, read once and only for a diagram's form. */
      let systems = /** @type {string[]|null} */ (null); let reading = false;
      async function read() {
        if (reading) return; reading = true;
        try { const got = await (await D.ensure(['draw'], () => D.require('analysis/service-parts'))).read(form.id); systems = got ? got.systems.map((s) => s.name).filter(Boolean) : []; } catch (err) { console.warn('service systems', err); systems = []; }
        form.render();
      }
      /** The choices of a diagram: which trade and which system. @param {any} d */
      function diagram(d) {
        const x = d.diagram; if (!systems) void read(); const names = [...new Set((systems || []).concat(x.system || []))];
        return [form.choose(t('drawing.services.show'), drawings.DIAGRAM.show.map((v) => ({ value: v, label: t('drawing.diagram.show.' + v) })), x.show, (v) => { x.show = v; }, { 'data-drawing-diagram-show': '' }),
          form.choose(t('drawing.diagram.system'), [{ value: '', label: t('drawing.diagram.system.all') }].concat(names.map((v) => ({ value: v, label: v }))), x.system || '', (v) => { if (v) x.system = v; else delete x.system; }, { 'data-drawing-diagram-system': '' })];
      }
      const section = (d) => (last = h('details', { class: 'dm-more', open: last && last.open ? true : null, 'data-drawing-section': 'services' }, h('summary', { text: t('drawing.services') }),
        h('div', { class: 'dm-stack-sm' }, toggle(t('drawing.services.on'), d.services, (on) => turn(d, on), { title: t('drawing.services.on.tip'), 'data-drawing-services': '' }), h('p', { class: 'dm-help dm-xs', text: t('drawing.services.about') }), ...(d.services ? fields(d.services) : []), added())));
      return { sections: (d) => (d.kind === 'plan' ? [section(d)] : []), diagram };
    }
    return { create };
  });
})();
