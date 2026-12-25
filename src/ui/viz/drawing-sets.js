// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Two foldable sections of a drawing's form (ui/viz/drawing-form; P-433): *Ritmall*, where the settings of the drawing shown are given to
 * others, or kept as a template by name for every model, and *Utskriftsset*, where drawings are gathered under a name and come out
 * as one PDF or a ZIP with a PDF each (data/drawing-templates, viz/drawing-set).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/drawing-sets', ['ui/base', 'ui/basic', 'ui/overlays', 'data/drawing-templates', 'platform/files'], (base, basic, overlays, templates, files) => {
    const { h, t } = base;
    /**
     * `form`: all() the definition's drawings, titleOf(d), changed() after a change, render(), say(text), definition() and id of the model.
     * @param {any} form @returns {{sections: (d: any) => HTMLElement[], load: () => Promise<void>}}
     */
    function create(form) {
      const open = {}; let groups = ['sheet']; const chosen = new Set(); let saved = []; let template = ''; let set = ''; const named = new Set(); let busy = '';
      const section = (name, title, ...content) => h('details', { class: 'dm-more', open: open[name] ? true : null, 'data-drawing-section': name, ontoggle: (ev) => { open[name] = ev.target.open; } },
        h('summary', { text: title }), h('div', { class: 'dm-stack-sm' }, ...content));
      const small = (options) => basic.button(Object.assign({ size: 'sm' }, options));
      const check = (text, on, set, attrs) => h('label', { class: 'dm-check' }, h('input', Object.assign({ type: 'checkbox', checked: on ? true : null, onchange: (ev) => set(ev.target.checked) }, attrs)), h('span', { text }));

      function templateSection(d) {
        const others = form.all().filter((x) => x !== d && x.kind !== 'schedule');
        for (const x of chosen) if (!others.includes(x)) chosen.delete(x);
        const made = () => templates.from(d, groups);
        const use = (list, given) => { const n = list.filter((x) => templates.apply(given, x)).length; form.changed(); form.render(); overlays.toast.show(t('drawing.template.used', { n }), { kind: n ? 'ok' : 'info' }); };
        const now = saved.find((x) => x.name === template);
        return section('template', t('drawing.template.group'), h('p', { class: 'dm-help dm-xs', text: t('drawing.template.about') }),
          h('fieldset', { class: 'dm-stack-xs' }, h('legend', { class: 'dm-small', text: t('drawing.template.what') }),
            Object.keys(templates.GROUPS).map((g) => check(t('drawing.template.what.' + g), groups.includes(g), (on) => { groups = on ? groups.concat([g]) : groups.filter((x) => x !== g); form.render(); }, { 'data-drawing-template-group': g }))),
          others.length ? h('fieldset', { class: 'dm-stack-xs' }, h('legend', { class: 'dm-small', text: t('drawing.template.to') }),
            h('div', { class: 'dm-drawing-rows dm-stack-xs' }, others.map((x) => check(form.titleOf(x), chosen.has(x), (on) => { if (on) chosen.add(x); else chosen.delete(x); form.render(); }, { 'data-drawing-template-to': String(form.all().indexOf(x)) })))) : null,
          h('div', { class: 'dm-row-wrap' },
            small({ label: t('drawing.template.use'), icon: 'copy', title: t('drawing.template.use.hint'), disabled: !groups.length || !chosen.size, 'data-drawing-template-use': '', onClick: () => use(Array.from(chosen), made()) }),
            small({ label: t('drawing.template.save'), icon: 'save', title: t('drawing.template.save.hint'), disabled: !groups.length, 'data-drawing-template-save': '',
              onClick: async () => { const name = await overlays.dialog.prompt(t('drawing.template.name'), { title: t('drawing.template.save'), value: form.titleOf(d) }); if (!name || !name.trim()) return; const made = templates.from(d, groups, name); await templates.save(made); template = made.name; await load(); } })),
          saved.length ? basic.select(t('drawing.template.saved'), [{ value: '', label: t('drawing.template.saved.none') }].concat(saved.map((x) => ({ value: x.name, label: x.name }))), now ? template : '', (v) => { template = v; form.render(); }, { 'data-drawing-template': '' }) : null,
          now ? h('div', { class: 'dm-row-wrap' },
            small({ label: t('drawing.template.apply'), icon: 'check', title: t('drawing.template.apply.hint'), 'data-drawing-template-apply': '', onClick: () => use([d], now) }),
            small({ label: t('drawing.template.remove'), icon: 'trash-2', title: t('drawing.template.remove.hint'), 'data-drawing-template-remove': '', onClick: async () => { if (!(await overlays.dialog.confirm(t('drawing.template.remove.confirm', { name: now.name }), { okLabel: t('drawing.template.remove'), danger: true }))) return; await templates.remove(now.name); template = ''; await load(); } })) : null);
      }

      function setSection() {
        const all = form.all(); const sets = templates.setsOf(all);
        for (const s of named) if (sets.has(s)) named.delete(s);
        const names = Array.from(new Set([...sets.keys(), ...named])).sort((a, b) => a.localeCompare(b));
        if (!names.includes(set)) set = names[0] || '';
        const members = sets.get(set) || [];
        const out = async (format) => {
          if (busy) return;
          busy = format; form.render(); form.say(t('drawing.form.busy'));
          try {
            const mod = await D.ensure(['kontrollera'], () => D.require('viz/drawing-set'));
            const got = await mod.make(form.id, form.definition(), set, { format, nameOf: form.titleOf, onProgress: (n, of) => form.say(t('drawing.sets.progress', { n, of })) });
            files.download(got.blob, got.name);
            form.say(t('drawing.sets.done', { n: got.sheets, file: got.name }));
          } catch (err) { form.say(String((err && err.message) || err)); } finally { busy = ''; form.render(); }
        };
        return section('sets', t('drawing.sets.group'), h('p', { class: 'dm-help dm-xs', text: t('drawing.sets.about') }),
          names.length ? basic.select(t('drawing.sets.set'), names.map((n) => ({ value: n, label: `${n} (${(sets.get(n) || []).length})` })), set, (v) => { set = v; form.render(); }, { 'data-drawing-set': '' }) : null,
          set ? h('fieldset', { class: 'dm-stack-xs' }, h('legend', { class: 'dm-small', text: t('drawing.sets.members') }),
            h('div', { class: 'dm-drawing-rows dm-stack-xs' }, all.map((x, i) => check(form.titleOf(x), members.includes(i), (on) => { named.add(set); templates.member(x, set, on); form.changed(); form.render(); }, { 'data-drawing-set-member': String(i) })))) : null,
          h('div', { class: 'dm-row-wrap' },
            small({ label: t('drawing.sets.new'), icon: 'plus', title: t('drawing.sets.new.hint'), 'data-drawing-set-new': '',
              onClick: async () => { const name = await overlays.dialog.prompt(t('drawing.sets.name'), { title: t('drawing.sets.new'), value: '' }); const clean = String(name || '').trim().slice(0, 60); if (!clean) return; named.add(clean); set = clean; open.sets = true; form.render(); } }),
            set ? small({ label: t('drawing.sets.pdf'), icon: 'download', title: t('drawing.sets.pdf.hint'), disabled: !members.length || !!busy, loading: busy === 'pdf', 'data-drawing-set-pdf': '', onClick: () => out('pdf') }) : null,
            set ? small({ label: t('drawing.sets.zip'), icon: 'package', title: t('drawing.sets.zip.hint'), disabled: !members.length || !!busy, loading: busy === 'zip', 'data-drawing-set-zip': '', onClick: () => out('zip') }) : null));
      }
      async function load() { saved = await templates.list(); form.render(); }
      return { sections: (d) => [d.kind === 'schedule' ? null : templateSection(d), setSection()].filter(Boolean), load };
    }
    return { create };
  });
})();
