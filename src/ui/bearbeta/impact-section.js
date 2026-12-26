// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Klimat och avfall, a section of the model view's inspector (P-415): the element chosen in the climate declaration and in the
 * material inventory (analysis/element-impact), with the database and the choices of Analysera's tools, and the environmental
 * product declaration (EPD) the model gives it. The model is read when the section is unfolded and kept while it is unchanged.
 * *Skriv in en EPD* makes steps in Ändringar: Pset_EnvironmentalImpactIndicators and a reference to the declaration. Nothing is
 * fetched: the climate database is the one kept on the computer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/impact-section', ['ui/base', 'ui/basic', 'data/model', 'data/datasets', 'data/ruleset-choice'], (base, basic, model, datasets, choice) => {
    const { h, t, i18n, replace } = base;
    /** Whether what a declaration has follows the Swedish rules; elsewhere every material counts and no category is told of (P-1554). */
    const swedish = () => choice.ruledBy('climate', 'SE');
    const word = (/** @type {string} */ key, /** @type {any} */ p) => t(key + (swedish() ? '' : '.plain'), p);
    const KILO = { KILO: 1, MEGA: 1000 };
    /** The declared units offered, as an EPD writes them. */
    const UNITS = ['kg', 'm3', 'm2', 'st'];
    const numberOf = (v) => { const x = String(v || '').replace(/[\s\u00a0\u202f]/g, '').replace('\u2212', '-').replace(',', '.'); return /^-?\d*\.?\d+$/.test(x) ? Number(x) : null; };

    /**
     * @param {{dataset: () => any, element: () => number|null, add: (steps: any[]) => void}} o the model shown, the element chosen
     *   alone and the steps into the change set
     */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-impact-section': '' });
      /** What the tools read of the model, once per version of it. @type {{key: string, load: Promise<any>, waste: Promise<any>|null, docs: Promise<any>|null}|null} */ let facts = null;
      let shown = ''; let error = ''; let seq = 0;
      const form = { open: false, number: '', link: '', unit: 'kg', phase: 'PRODUCTION', gwp: '', error: '' };
      const keyOf = (ds) => ds.id + ':' + (ds.updatedAt || '');
      const n = (v, digits = 1) => i18n.formatNumber(v, { maximumFractionDigits: digits });
      const kv = (items) => { const x = /** @type {any} */ (h('dm-kv')); x.items = items.filter(Boolean); return x; };

      function read(ds) {
        if (facts && facts.key === keyOf(ds)) return facts;
        const load = D.ensure(['analysera'], () => D.require('analysis/climate')).then((climate) => climate.gather(ds.id));
        const mine = { key: keyOf(ds), load, waste: null, docs: null };
        facts = mine;
        load.catch(() => { if (facts === mine) facts = null; });
        return mine;
      }
      /** The file's unit of mass in kilograms: a value of mass is written in it. @param {string} id */
      async function massFactor(id) {
        const handle = await datasets.ensureOpen(id);
        const r = await handle.engine.exec("select attribut from _entities where upper(typ) = 'IFCSIUNIT' and attribut like '%MASSUNIT%'").catch(() => []);
        const text = r[0] && r[0].values.length === 1 ? String(r[0].values[0][0]) : '';
        const prefix = /"(KILO|MEGA)"/.exec(text) || /\.(KILO|MEGA)\./.exec(text);
        return !text || !/GRAM/.test(text) ? 1 : prefix ? KILO[/** @type {'KILO'} */ (prefix[1])] : 0.001;
      }

      /** The model's documents, what they belong to and the elements' types, for the declarations referred to. @param {string} id */
      async function documents(id) {
        const { engine } = await datasets.ensureOpen(id); const schedule = D.require('analysis/schedule');
        const ask = async (names) => { const r = await engine.exec(`select id, typ, attribut from _entities where upper(typ) in (${names.map((x) => `'${x}'`).join(',')})`).catch(() => []); return (r[0] ? r[0].values : []).map((x) => ({ id: Number(x[0]), typ: String(x[1]), args: schedule.argsOf(String(x[2] || '')) })); };
        const rels = await ask(['IFCRELASSOCIATESDOCUMENT']);
        return rels.length ? rels.concat(await ask(['IFCDOCUMENTREFERENCE', 'IFCDOCUMENTINFORMATION', 'IFCRELDEFINESBYTYPE'])) : [];
      }
      /** What the chosen element gives, drawn when it is read; nothing while the section is folded. */
      async function sync() {
        const ds = o.dataset(); const id = o.element();
        const fold = /** @type {any} */ (el.closest('dm-collapsible'));
        if (!ds || id === null || (fold && !fold.open)) return;
        const from = await D.ensure(['analysera'], () => D.require('analysis/climate-source')).catch(() => null);
        const key = [keyOf(ds), id, swedish(), from ? await from.stamp(ds.id) : ''].join(':');
        if (shown === key) return;
        const my = ++seq; shown = key; error = '';
        replace(el, h('p', { class: 'dm-help dm-small', text: t('impact.reading') }));
        try {
          const mine = read(ds);
          const [data, rows, impact, { db, basis }, climate] = await Promise.all([mine.load, model.properties(ds.id, id), D.ensure(['analysera'], () => D.require('analysis/element-impact')), D.ensure(['analysera'], () => D.require('analysis/climate-source').current(ds.id)), D.ensure(['analysera'], () => D.require('analysis/climate'))]);
          const chosen = data.elements.find((e) => e.id === id);
          // A door or a window is one product in the declaration and its materials in the inventory; what is not new is in the inventory only (P-2483).
          const apart = !!chosen && (!!chosen.left || /^Ifc(Door|Window)/i.test(chosen.typ)); if (apart && !mine.waste) mine.waste = D.require('analysis/inventory').gather(ds.id);
          const [choices, settled, waste] = await Promise.all([climate.choices(ds.id, basis), climate.settled(ds.id), apart ? mine.waste : null]);
          const declaration = D.require('analysis/climate-declaration');
          const [specific, transport] = await Promise.all([declaration.specificFor(ds.id, data.posts, basis), declaration.transportFor(ds.id, db)]);
          const external = D.require('analysis/climate-external'); external.watch(ds.id, el, { alive: () => my === seq && el.isConnected && (!fold || !!fold.open), done: () => { void sync(); } }); const { derived, outside } = await external.decide(ds.id, data, settled);
          if (!mine.docs) mine.docs = documents(ds.id);
          const entities = await mine.docs;
          if (my !== seq) return;
          const epd = impact.epdOf(rows);
          draw({ ds, id, impact, climate, db, basis, source: db ? D.require('analysis/climate-source').shortText(db) : '', epd, documents: impact.epdDocuments(entities, id, epd ? epd.source : ''), got: impact.of(id, { data, waste, db, choices, settled, specific, transport, derived, every: !swedish() }), untold: external.note(outside), guid: chosen ? chosen.guid : null });
        } catch (err) {
          if (my !== seq) return;
          shown = ''; error = String((err && err.message) || err);
          D.log('impact', err);
          replace(el, h('p', { class: 'dm-error dm-small', text: error }));
        }
      }
      function draw(x) {
        const { got, epd, impact } = x;
        const parts = [];
        if (epd) {
          const sum = impact.epdTotal(epd, got ? got.amounts : {});
          parts.push(h('h4', { text: t('impact.epd') }), h('div', { 'data-impact-epd': epd.source }, kv([
            epd.source ? { label: t('impact.epd.number'), value: epd.source } : null,
            epd.perUnit !== null ? { label: t('impact.epd.gwp'), value: t('impact.epd.per', { value: n(epd.perUnit, 3), unit: epd.unit || '–' }) + (epd.fromType ? ' ' + t('model.from.type') : '') } : null,
            epd.phase ? { label: t('impact.epd.phase'), value: i18n.has('impact.phase.' + epd.phase) ? t('impact.phase.' + epd.phase) : epd.phase } : null,
            { label: t('impact.epd.total'), value: sum ? t('impact.co2', { value: n(sum.value) }) : t('impact.epd.uncounted') }])));
        }
        if (x.documents.length) {
          if (!epd) parts.push(h('h4', { text: t('impact.epd') }));
          parts.push(h('ul', { class: 'dm-stack-xs', 'data-impact-epd-documents': String(x.documents.length) }, x.documents.map((d) => {
            const said = [d.name, d.number].filter((v, i, all) => v && all.indexOf(v) === i).join(', ') || d.link || t('impact.epd');
            return h('li', { class: 'dm-small' }, d.link ? h('a', { href: d.link, target: '_blank', rel: 'noopener noreferrer', text: said }) : said, d.fromType ? ' ' + t('model.from.type') : '');
          })));
        }
        if (!got) parts.push(h('p', { class: 'dm-help dm-small', 'data-impact-none': '', text: word('impact.none') }));
        else {
          parts.push(h('h4', { text: word('impact.climate') }), h('div', { 'data-impact-climate': swedish() ? got.category : '', 'data-impact-total': got.total === null ? '' : String(Math.round(got.total * 1000) / 1000) }, kv([
            swedish() ? { label: t('impact.category'), value: t('climate.cat.' + got.category) + (got.uncertain ? ' ' + t('impact.uncertain') : '') } : null,
            got.parts ? { label: t('impact.parts'), value: n(got.parts) } : null,
            { label: t('impact.total'), value: got.total === null ? '–' : t('impact.co2', { value: n(got.total) }) },
            ...got.posts.slice(0, 20).map((p) => ({ label: p.label, value: p.resource ? `${p.gwp ? t('impact.co2', { value: n(p.gwp.total) }) + ' · ' : ''}${p.resource.name}${p.chosen ? '' : ' ' + t('impact.proposed')}${p.undivided ? ' · ' + t('climate.composite.whole') : ''}${p.specific ? ' · ' + t('climate.epd.of', { number: p.epd.number }) : ''}` : t('impact.noresource') }))])),
            got.left ? h('p', { class: 'dm-small', 'data-impact-left': got.left, text: [t('standing.one.' + got.left), got.hosted ? t('standing.one.hosted') : ''].filter(Boolean).join(' ') }) : h('p', { class: 'dm-help dm-xs', text: swedish() ? got.ruleText : t('impact.every') }));
          if (!x.db) parts.push(h('p', { class: 'dm-help dm-small', 'data-impact-nodb': '', text: x.basis ? t('board.missing.climate' + x.basis) : word('impact.nodb') }));
          else parts.push(h('p', { class: 'dm-help dm-small', 'data-impact-source': x.basis || 'boverket', text: t('livefig.source', { source: x.source }) }));
          if (x.db && x.untold) parts.push(h('p', { class: 'dm-help dm-small', 'data-climate-untold': '', text: x.untold + '.' }));
          if (x.db && got.missing) parts.push(h('p', { class: 'dm-help dm-small', text: word('impact.missing', { n: got.missing }) }));
          parts.push(h('h4', { text: t('impact.waste') }), h('div', { 'data-impact-waste': got.fractions.map((f) => f.fraction).join(' ') }, got.fractions.length ? kv(got.fractions.map((f) => ({ label: t('inventory.fraction.' + f.fraction),
            value: [f.label, f.mass !== null ? n(f.mass) + ' kg' : f.volume !== null ? n(f.volume, 3) + ' m³' : f.area !== null ? n(f.area, 2) + ' m²' : ''].filter(Boolean).join(' · ') }))) : h('p', { class: 'dm-small', text: t('inventory.rule.nomaterial', { fraction: '' }) })),
            ...(got.fractions.some((f) => f.fraction === 'ovrigt') ? [h('p', { class: 'dm-help dm-xs', text: got.fractions.filter((f) => f.fraction === 'ovrigt').map((f) => f.text).join(' ') })] : []));
        }
        if (!(o.look && o.look())) parts.push(epdForm(x));
        replace(el, ...parts);
      }
      /** *Skriv in en EPD*: what the declaration says, as steps in Ändringar. */
      function epdForm(x) {
        const schema = (x.ds.model && x.ds.model.schema) || '';
        const has = !!x.impact.unitProperty(schema);
        const field = (key, attrs = {}) => { const f = /** @type {any} */ (h('dm-input', Object.assign({ label: t('impact.form.' + key), value: form[key], title: t('impact.form.' + key + '.tip'), 'data-impact-form': key }, attrs))); f.addEventListener('input', () => { form[key] = String(f.value || ''); }); return f; };
        const said = h('p', { class: 'dm-error dm-small', hidden: true });
        const box = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-impact-epd-form': '', open: form.open ? true : null }, h('summary', { text: t('impact.form'), 'data-tip': t('impact.form.tip') }),
          h('div', { class: 'dm-stack-sm' }, field('number'), field('link', { type: 'url', placeholder: 'https://' }),
            ...(has ? [field('gwp', { inputmode: 'decimal' }), basic.select(t('impact.form.unit'), UNITS.map((u) => ({ value: u, label: t('impact.unit.' + u) })), form.unit, (v) => { form.unit = v; }, { title: t('impact.form.unit.tip'), 'data-impact-form': 'unit' }),
              basic.select(t('impact.epd.phase'), x.impact.PHASES.map((p) => ({ value: p, label: t('impact.phase.' + p) })), form.phase, (v) => { form.phase = v; }, { title: t('impact.form.phase.tip'), 'data-impact-form': 'phase' })]
              : [h('p', { class: 'dm-help dm-small', text: t('impact.form.schema', { schema }) })]),
            said, h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('impact.form.add'), icon: 'plus', size: 'sm', title: t('impact.form.add.tip'), 'data-impact-epd-add': '', onClick: async () => {
              const gwp = has && form.gwp.trim() ? numberOf(form.gwp) : null; const link = form.link.trim();
              const wrong = has && form.gwp.trim() && gwp === null ? 'number' : link && !/^https?:\/\/\S+$/i.test(link) ? 'link' : !form.number.trim() && !link ? 'empty' : '';
              said.hidden = !wrong; said.textContent = wrong ? t('impact.form.err.' + wrong) : '';
              if (wrong) return;
              const factor = await massFactor(x.ds.id);
              o.add(x.impact.epdSteps({ target: x.guid || x.id, schema, massFactor: factor, values: { number: form.number.trim(), link, gwp, unit: gwp === null ? '' : form.unit, phase: gwp === null ? '' : form.phase } }));
            } })))));
        box.addEventListener('toggle', () => { form.open = box.open; });
        return box;
      }
      return { el, sync, form, massFactor };
    }
    return { create, UNITS };
  });
})();
