// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Uppgifter om biblioteket in the panel Typer (P-3059, B-423.1): the name, version, day, publisher, address and licence that a library's file
 * says of itself, so that the file can be shared as it stands. They are read from the file (data/type-library factsOf) and written into it as a
 * step (set_library_information). People's names and contact details in the file can be taken out in the same step, before they are written, so
 * that the review before sharing has nothing left to change and the file has the same sum here and where it is put.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/library-facts', ['ui/base', 'ui/basic', 'ui/overlays', 'data/type-library', 'data/credit', 'data/datasets'], (base, basic, overlays, typeLibrary, credit, datasets) => {
    const { h, t, replace } = base;
    const TEXTS = ['name', 'description', 'version', 'date', 'publisher', 'location'];
    /** The licences to choose from, by their SPDX ids: those the app knows the text's address of. */
    const LICENSES = [{ id: 'CC0-1.0', name: 'CC0 1.0' }, { id: 'CC-BY-4.0', name: 'CC BY 4.0' }, { id: 'CC-BY-SA-4.0', name: 'CC BY-SA 4.0' }].map((x) => Object.assign(x, { location: credit.TEXTS[x.name] || '' }));
    const OTHER = 'other';
    const plain = (/** @type {any} */ v) => String(v === null || v === undefined ? '' : v).trim();

    /** What is missing in what a library says, in words; '' when nothing is. @param {any} row a row of factsOf */
    const missing = (row) => (row ? row.missing : ['version', 'date', 'publisher', 'license']).map((/** @type {string} */ k) => t('library.facts.' + k).toLowerCase()).join(', ');

    /** Whether the file says more than one thing of the library, which no step can change. @param {any} r */
    const several = (r) => !!r && ((r.information || []).length > 1 || (r.licenses || []).length > 1);

    /** The step's arguments: what was changed alone, so that the rest stays. @param {any} row @param {Record<string, string>} v @param {{id: string, name: string, location: string}|null} license */
    function argsOf(row, v, license) {
      const out = /** @type {any} */ ({}); const was = row || {};
      for (const k of TEXTS) if (plain(v[k]) !== plain(was[k])) out[k] = plain(v[k]);
      const old = was.license || null; const same = !license ? !old && !(was.licenses || []).length : !!old && ['id', 'name', 'location'].every((k) => plain(old[k]) === plain(license[k]));
      if (!same) out.license = license ? Object.fromEntries(Object.entries(license).filter(([, x]) => x)) : {};
      return out;
    }

    /**
     * The form. @param {{name: string, rows: any[], schema: string, people: string[]}} o people: the names and details found in the file
     * @returns {Promise<{args: any, clean: boolean}|null>} what to write, or null when the person cancels
     */
    async function ask(o) {
      let at = 0; let clean = o.people.length > 0; let v = /** @type {Record<string, string>} */ ({}); let pick = ''; let own = { id: '', name: '', location: '' };
      const old = /^IFC2X/i.test(o.schema); const body = h('div', { class: 'dm-stack-sm', 'data-library-facts': '' });
      const row = () => o.rows[at] || null;
      function take() {
        const r = row() || {}; v = Object.fromEntries(TEXTS.map((k) => [k, plain(r[k])])); if (!v.name) v.name = o.name;
        const lic = r.license; const known = lic && LICENSES.find((x) => x.id === lic.id && x.name === lic.name && x.location === plain(lic.location));
        pick = known ? known.id : lic ? OTHER : ''; own = lic && !known ? { id: plain(lic.id), name: plain(lic.name), location: plain(lic.location) } : { id: '', name: '', location: '' };
      }
      const field = (/** @type {string} */ key, /** @type {string} */ value, /** @type {(x: string) => void} */ set, /** @type {any} */ more = {}) => {
        const el = /** @type {any} */ (h('dm-input', Object.assign({ label: t('library.facts.' + key), 'data-library-facts-field': key }, more))); el.value = value;
        for (const kind of ['input', 'change']) el.addEventListener(kind, () => { set(String(el.value || '')); el.removeAttribute('error'); }); return el;
      };
      const license = () => (pick === OTHER ? { id: plain(own.id), name: plain(own.name), location: plain(own.location) } : LICENSES.filter((x) => x.id === pick).map((x) => ({ id: x.id, name: x.name, location: x.location }))[0] || null);
      function draw() {
        const text = (/** @type {string} */ k, /** @type {any} */ more) => field(k, v[k], (x) => { v[k] = x; }, more); const r = row();
        replace(body, h('p', { class: 'dm-help', text: t('library.facts.hint') }),
          o.rows.length > 1 ? basic.select(t('library.facts.which'), o.rows.map((x, i) => ({ value: String(i), label: x.name || x.global_id })), String(at), (x) => { at = Number(x) || 0; take(); draw(); }, { 'data-library-facts-which': '' }) : null,
          several(r) ? h('p', { class: 'dm-warn dm-small', 'data-library-facts-several': '', text: t('library.facts.several') }) : null,
          text('name', {}), old ? null : text('description', {}), text('version', { help: t('library.facts.version.help') }), text('date', { type: 'date' }),
          text('publisher', { help: t(r && r.publisher_is_person ? 'library.facts.publisher.person' : 'library.facts.publisher.help') }), text('location', { help: t('library.facts.location.help') }),
          basic.select(t('library.facts.license'), [{ value: '', label: t('library.facts.license.none') }].concat(LICENSES.map((x) => ({ value: x.id, label: x.name })), [{ value: OTHER, label: t('library.facts.license.other') }]), pick, (x) => { pick = x; draw(); }, { 'data-library-facts-license': '' }),
          pick === '' ? h('p', { class: 'dm-help dm-small', 'data-library-facts-nolicense': '', text: t('library.facts.license.missing') }) : null,
          ...(pick === OTHER ? ['id', 'name', 'location'].map((k) => field('license.' + k, own[/** @type {'id'} */ (k)], (x) => { own[/** @type {'id'} */ (k)] = x; }, k === 'id' ? { help: t('library.facts.license.id.help') } : {})) : []),
          o.people.length ? people() : null);
      }
      /** The people found in the file, and whether they are taken out in the same step. */
      function people() {
        const sw = /** @type {any} */ (h('dm-switch', { label: t('library.facts.clean', { n: o.people.length }), 'data-library-facts-clean': '' })); sw.checked = clean; sw.addEventListener('change', () => { clean = !!sw.checked; });
        const shown = o.people.slice(0, 5).join(', ') + (o.people.length > 5 ? ' …' : '');
        return h('div', { class: 'dm-stack-xs' }, sw, h('p', { class: 'dm-help dm-small', text: t('library.facts.clean.help', { who: shown }) }));
      }
      const wrong = (/** @type {string} */ key, /** @type {string} */ say) => { const el = /** @type {any} */ (body.querySelector(`[data-library-facts-field="${key}"]`)); if (el) { el.setAttribute('error', t(say)); el.focus(); } return false; };
      function check() {
        const l = license();
        if (several(row())) return Object.keys(argsOf(row(), v, l)).length === 0;  // the core refuses it: which one is meant cannot be known
        if (!plain(v.name)) return wrong('name', 'library.facts.err.name');
        if (plain(v.location) && !typeLibrary.ADDRESS.test(plain(v.location))) return wrong('location', 'library.facts.err.location');
        if (l && !/^[A-Za-z0-9][A-Za-z0-9.+-]*$/.test(l.id)) return wrong('license.id', 'library.facts.err.id');
        if (l && !l.name) return wrong('license.name', 'library.facts.err.license');
        if (l && l.location && !typeLibrary.ADDRESS.test(l.location)) return wrong('license.location', 'library.facts.err.location');
        return true;
      }
      take(); draw();
      const ok = await overlays.dialog.open({ title: t('library.facts.title', { name: o.name }), body, actions: [{ label: t('common.cancel'), value: false }, { label: t('library.facts.go'), variant: 'primary', value: true, primary: true, attrs: { 'data-library-facts-go': '' }, check }] });
      if (ok !== true) return null;
      const args = argsOf(row(), v, license()); if (o.rows.length > 1 && row().ifc_class === 'IfcProjectLibrary') args.project_library = row().global_id;
      return { args, clean: clean && o.people.length > 0 };
    }

    /** What is needed for the form, read from the library's file. @param {string} id */
    async function read(id) {
      const rows = await typeLibrary.factsOf(id); const bytes = await typeLibrary.fileOf(id); const found = bytes ? await D.require('data/ifc-step').personal(bytes) : null;
      const label = (/** @type {any} */ x) => plain(x && x.label !== undefined ? x.label : x);
      return { rows, schema: typeLibrary.schemaOf(id), people: found ? Array.from(new Set([].concat(found.persons, found.header, found.owner.users).map(label).filter(Boolean))) : [] };
    }

    /** The steps the form's answer makes: the people out first, and then what the library says. @param {{args: any, clean: boolean}} got @returns {Array<[string, any]>} */
    function stepsOf(got) {
      const said = Object.keys(got.args).some((k) => k !== 'project_library');
      return /** @type {Array<[string, any]>} */ ([]).concat(got.clean ? [['tidy_owner_history', { anonymise: true, confirm: true }]] : [], said ? [['set_library_information', got.args]] : []);
    }

    /**
     * Asks for a library's facts and writes them in its file, as a step that undo takes back. @param {string} id the library's dataset
     * @returns {Promise<string|null>} what was done, in words, or null when nothing was
     */
    async function edit(id) {
      const meta = await datasets.get(id); const got = await ask(Object.assign({ name: String(meta.name || '') }, await read(id))); if (!got) return null;
      const steps = stepsOf(got); if (!steps.length) return t('library.facts.same');
      await D.ensure(['ai-tools', 'recipes']); const tools = D.require('ai/write-tools'); const cs = tools.create(id);
      for (const [tool, args] of steps) { const r = tools.call(cs, tool, args); if (r && r.error) throw new Error(await D.ensure(['ai'], () => D.require('ai/core-words').refusalOf(new Error(String(r.error))))); }
      await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)), provenance: JSON.stringify({ card: 'library-facts', at: new Date().toISOString() }), changeset_id: cs.id });
      return t('library.facts.done', { name: meta.name });
    }
    return { LICENSES, ask, read, edit, stepsOf, argsOf, missing };
  });
})();
