// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The card Regler och standarder (Hantera's workspace page, beside Nationellt paket; P-1502, F664): per subject the rule set the
 * workspace uses, its edition, the days it holds, where it is read and whether its text was read for the app; the other editions there
 * are, and the person's own figures with their source (data/ruleset-choice). The subjects most ask for stand first and the rest under
 * Fler alternativ. A subject the app holds no rules for in the country says so. Only an edition with figures in the register can be
 * chosen: with another the checks would have nothing to try.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/rulesets', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/collapsible', 'data/country', 'data/rulesets', 'data/ruleset-choice', 'ui/settings/rows'], (base, basic, overlays, collapsible, country, rulesets, choice, rows) => {
    const { h, t, i18n, replace } = base;
    const FIRST = ['access', 'safety', 'fire', 'energy', 'climate'];
    const shown = (v) => i18n.formatNumber(v, { maximumFractionDigits: 3 });
    const failed = (/** @type {any} */ err) => { overlays.toast.show(String((err && err.message) || err), { kind: 'error' }); };

    /** The days a set holds between, in words. @param {any} s */
    function days(s) {
      const from = s.from ? i18n.formatDate(s.from) : ''; const before = s.before ? i18n.formatDate(s.before) : '';
      return from && before ? t('rulesets.days.both', { from, before }) : from ? t('rulesets.days.from', { from }) : before ? t('rulesets.days.before', { before }) : t('rulesets.days.none');
    }
    /** Where a set is read: its acts with their addresses. @param {any} s */
    function source(s) {
      if (s.terms === 'app') return t('rulesets.source.app');
      const acts = (s.acts || []).filter((/** @type {any} */ a) => !a.from || a.from <= choice.today() || (s.from && a.from <= s.from)); // an amendment is named from its day
      if (!acts.length) return choice.options(s.subject).filter((x) => x.country === s.country && !(x.acts || []).length).map((x) => x.name).join(', ');
      return h('span', null, acts.flatMap((/** @type {any} */ a, /** @type {number} */ i) => [i ? ', ' : null, a.url ? h('a', { href: a.url, target: '_blank', rel: 'noopener', text: a.name }) : a.name, a.amended ? ' ' + t('rulesets.amended', { act: a.amended }) : null]).filter(Boolean));
    }
    const read = (/** @type {any} */ s) => (s.terms === 'app' ? t('rulesets.read.app') : s.terms === 'name' ? t('rulesets.read.name') : s.read ? t('rulesets.read.yes', { day: i18n.formatDate(s.read) }) : t('rulesets.read.no'));
    /** What the app does with a set: nothing without figures. @param {any} s */
    const used = (s) => (choice.held(s) ? null : { label: t('rulesets.use'), value: t('rulesets.use.name') });

    /** The facts of the sets that hold for a subject: one, or for a subject of names alone (the classification systems) all. @param {string} subject */
    function facts(subject) {
      const got = choice.figures(subject);
      const unused = !got.set && rulesets.OPTIONAL.includes(subject) && choice.options(subject).length > 0;
      if (!got.set) return h('p', { class: 'dm-help', 'data-rulesets-none': '', text: unused ? t('rulesets.unused.text') : t('rulesets.none', { country: country.nameOf(t) }) });
      const names = got.set.terms === 'name' ? choice.options(subject).map((s) => s.name).join(', ') : got.set.name;
      const kv = /** @type {any} */ (h('dm-kv'));
      kv.items = [
        { label: t('rulesets.edition'), value: names + (got.chosen ? ` (${t('rulesets.chosen')})` : '') },
        { label: t('rulesets.country'), value: country.nameOf(t, got.set.country, got.set.state || null) },
        { label: t('rulesets.days'), value: days(got.set) },
        got.set.cases ? { label: t('rulesets.cases'), value: t('rulesets.cases.' + got.set.cases) } : null,
        got.set.coming ? { label: t('rulesets.coming'), value: t('rulesets.coming.' + got.set.coming) } : null,
        got.set.standards ? { label: t('rulesets.standards'), value: t('rulesets.standards.text', { names: got.set.standards.join(', ') }) } : null,
        ((rulesets.UNTRIED[country.current()] || {})[subject] || []).length ? { label: t('rulesets.standards'), value: rulesets.UNTRIED[country.current()][subject].join(', ') } : null,
        { label: t('rulesets.source'), value: source(got.set) },
        { label: t('rulesets.read'), value: [read(got.set)].concat([...new Set((got.set.acts || []).map((/** @type {any} */ a) => a.wording).filter(Boolean))].map((w) => t('rulesets.wording.' + w))).join(' ') },
        used(got.set),
        Object.keys(got.own).length ? { label: t('rulesets.own'), value: (choice.FIGURES[subject] || []).filter((f) => got.own[f.path] !== undefined).map((f) => `${t(f.label)} ${shown(got.own[f.path] * (f.times || 1))} ${f.unit}`).join('; ') + '. ' + t('rulesets.own.from', { source: got.source }) } : null,
      ].filter(Boolean);
      return kv;
    }
    /** The heading of a subject: its name and what holds. @param {string} subject */
    function heading(subject) {
      const got = choice.figures(subject); const names = got.set && got.set.terms === 'name' ? choice.options(subject).map((s) => s.name).join(', ') : got.set ? got.set.terms === 'app' ? t('rulesets.app') : got.set.name : t(rulesets.OPTIONAL.includes(subject) && choice.options(subject).length ? 'rulesets.unused' : 'rulesets.nothing');
      return `${t('rulesets.s.' + subject)}: ${names}${Object.keys(got.own).length ? ', ' + t('rulesets.own.short') : ''}`;
    }

    /** The person's own figures for a subject. @param {string} subject @param {() => void} changed */
    function ownPart(subject, changed) {
      const list = choice.FIGURES[subject]; if (!list) return null;
      const got = choice.figures(subject); const has = Object.keys(got.own).length > 0;
      const fields = list.map((f) => {
        const std = got.set && got.set.values ? choice.at(got.set.values, f.path) : undefined;
        const el = /** @type {any} */ (h('dm-input', { inputmode: 'decimal', label: `${t(f.label)} (${f.unit})`, 'data-rulesets-figure': f.path, placeholder: typeof std === 'number' ? shown(std * (f.times || 1)) : null, title: t(typeof std === 'number' ? 'rulesets.own.blank' : 'rulesets.own.noset') }));
        if (got.own[f.path] !== undefined) el.value = shown(got.own[f.path] * (f.times || 1));
        return el;
      });
      const from = /** @type {any} */ (h('dm-input', { label: t('rulesets.own.source'), 'data-rulesets-source': '', maxlength: '300', help: t('rulesets.own.source.help') }));
      from.value = got.source;
      const save = async () => {
        const own = /** @type {Record<string, number>} */ ({}); let wrong = false;
        list.forEach((f, i) => {
          const text = String(fields[i].value || '').replace(/[\s\u00a0]/g, '').replace(',', '.'); const v = Number(text); fields[i].error = '';
          if (!text) return;
          if (Number.isFinite(v) && v >= 0 && v < 1e4) own[f.path] = v / (f.times || 1); else { fields[i].error = t('rulesets.own.err.number'); wrong = true; }
        });
        from.error = '';
        if (wrong) return;
        if (!Object.keys(own).length) { fields[0].error = t('rulesets.own.err.none'); return; }
        if (!String(from.value || '').trim()) { from.error = t('rulesets.own.err.source'); return; }
        try { await choice.setOwn(subject, own, from.value); overlays.toast.show(t('rulesets.own.saved'), { kind: 'ok' }); changed(); } catch (err) { failed(err); }
      };
      const drop = async () => {
        try { await choice.setOwn(subject, null); for (const f of fields.concat(from)) { f.value = ''; f.error = ''; } overlays.toast.show(t('rulesets.own.dropped'), { kind: 'ok' }); changed(); } catch (err) { failed(err); }
      };
      return collapsible.create({ heading: t('rulesets.own'), closed: !has, tip: t('rulesets.own.hint'), attrs: { 'data-rulesets-own': subject } },
        h('div', { class: 'dm-stack-sm' }, h('div', { class: 'dm-form-grid' }, fields), from,
          h('div', { class: 'dm-row-wrap' }, h('dm-button', { label: t('common.save'), title: t('rulesets.own.save.hint'), 'data-rulesets-save': '', onclick: save }), h('dm-button', { label: t('rulesets.own.drop'), title: t('rulesets.own.drop.hint'), 'data-rulesets-drop': '', onclick: drop }))));
    }

    /** What an older edition asks for: the older ones of the other subjects as well. @param {string} subject @param {() => void} changed */
    function togetherPart(subject, changed) {
      const { set, chosen } = choice.current(subject); const rest = chosen ? choice.apart(set) : [];
      if (!rest.length) return null;
      return h('div', { class: 'dm-stack-xs', 'data-rulesets-apart': rest.join(' ') }, h('p', { class: 'dm-warn dm-small', text: t('rulesets.apart', { subjects: rest.map((s) => t('rulesets.s.' + s)).join(', ') }) }),
        h('div', null, h('dm-button', { label: t('rulesets.together'), size: 'sm', title: t('rulesets.together.hint'), 'data-rulesets-together': '', onclick: async () => { try { await choice.chooseTogether(set.together); changed(); } catch (err) { failed(err); } } })));
    }

    /** One subject. @param {string} subject @param {any} ctx @param {Array<() => void>} all what draws each subject anew */
    function section(subject, ctx, all) {
      const say = () => { all[0](); if (ctx && ctx.shell) ctx.shell.log(heading(subject), 'ok'); };
      const box = h('div', { 'data-rulesets-facts': '' }); const el = /** @type {any} */ (h('div'));
      const redraw = () => { for (const f of all) f(); };
      const draw = () => { const now = choice.current(subject); if (pick) pick.value = now.chosen ? now.set.id : ''; replace(box, facts(subject), togetherPart(subject, () => { redraw(); say(); })); if (el.section) el.section.setAttribute('heading', heading(subject)); };
      const sets = choice.options(subject); const usable = sets.filter((s) => s.values);
      const plain = choice.current(subject); const std = () => { const now = choice.current(subject); return now.chosen ? null : now.set; };
      const pick = usable.length > (rulesets.OPTIONAL.includes(subject) ? 0 : 1) ? basic.select(t('rulesets.choose'), [{ value: '', label: t(rulesets.OPTIONAL.includes(subject) ? 'rulesets.unused.choice' : 'rulesets.default') }].concat(usable.map((s) => ({ value: s.id, label: s.name }))), plain.chosen ? plain.set.id : '',
        async (v) => { try { await choice.choose(subject, v || null); redraw(); say(); } catch (err) { failed(err); } }, { 'data-rulesets-choice': subject, title: t('rulesets.choose.hint') }) : null;
      const other = sets.filter((s) => !s.values && s.terms !== 'name' && s !== std());
      draw(); all.push(draw);
      el.section = collapsible.create({ heading: heading(subject), closed: true, memory: 'rulesets.card', fold: subject, attrs: { 'data-rulesets-subject': subject } },
        h('div', { class: 'dm-stack-sm' }, box, pick,
          other.length ? h('p', { class: 'dm-help dm-small', 'data-rulesets-other': '', text: t('rulesets.other', { names: other.map((s) => `${s.name} (${days(s)})`).join('; ') }) }) : null,
          ownPart(subject, () => { draw(); say(); })));
      return el.section;
    }

    /** The card Regler och standarder. @param {any} ctx @returns {HTMLElement} */
    function rulesetsCard(ctx) {
      const code = country.current(); const value = () => { const own = rulesets.SUBJECTS.filter((s) => choice.current(s).chosen || Object.keys(choice.figures(s).own).length).length; return own ? t('rulesets.now.own', { n: own }) : t('rulesets.now.latest'); };
      /** What draws each subject anew, and first of all what the row says. */
      const all = /** @type {Array<() => void>} */ ([() => el.setAttribute('count', value())]); const rest = rulesets.SUBJECTS.filter((s) => !FIRST.includes(s));
      const el = rows.row({ name: 'rulesets', title: t('rulesets.title'), value: value(), attrs: { 'data-rulesets-country': code } },
        h('p', { class: 'dm-help', text: t('rulesets.hint', { country: country.nameOf(t) }) }),
        h('div', null, FIRST.map((s) => section(s, ctx, all))),
        collapsible.create({ heading: t('common.more'), closed: true, memory: 'rulesets.card', fold: 'more', attrs: { 'data-rulesets-more': '' } }, h('div', null, rest.map((s) => section(s, ctx, all)))));
      return el;
    }
    return { rulesetsCard, heading };
  });
})();
