// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Kopiera typen (P-498), from Redigera typ to Ny typ (ui/bearbeta/type-maker): the type chosen, as it stands in the form, becomes the
 * start of a new one with a name of its own. The steps are the core's own: define_type, and one set_properties per set of
 * buildingSMART's that the type carries (the core knows their measures by its templates). What no step can carry over (sets of the
 * file's own, other kinds of values, another program's layer roles, layers without a thickness, a PredefinedType the file's schema has
 * deprecated, classes and the shape) is named, never dropped without a word.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/type-copy', ['ui/base'], (base) => {
    const { h, t, i18n } = base;
    /** A name no type of the list has: "YV-10 kopia", "YV-10 kopia 2" … @param {string} name @param {Iterable<string>} taken */
    function nameOf(name, taken) {
      const used = new Set(Array.from(taken, (x) => String(x || '').trim().toLowerCase()));
      for (let n = 1; ; n++) { const out = t('model.typecopy.name', { name }) + (n > 1 ? ' ' + n : ''); if (!used.has(out.toLowerCase())) return out; }
    }
    /**
     * Whether a schema has deprecated a type's PredefinedType, so that the model's check refuses a new one (the core's DEPRECATED_VALUES): a
     * wall's STANDARD and POLYGONAL since IFC4, and ELEMENTEDWALL in IFC4 alone. @param {string} kind @param {string} value @param {string} schema the file's
     */
    const deprecated = (kind, value, schema) => kind === 'wall' && !/^IFC2X3/i.test(schema || '') && (value === 'STANDARD' || value === 'POLYGONAL' || (value === 'ELEMENTEDWALL' && !/^IFC4X3/i.test(schema || '')));
    /**
     * The PredefinedType a new type like one that has it can have (G831): none for a deprecated one, and none for USERDEFINED, which needs a
     * name of its own. @param {string} kind @param {string|null} value @param {string} schema
     */
    const takenKind = (kind, value, schema) => (!value || value === 'USERDEFINED' || deprecated(kind, value, schema) ? '' : value);
    /**
     * A type read (type-maker's layeredTypes) and its form as the start of Ny typ. @param {any} x @param {{name: string, predefined: string, layers: any[], profile: any}} edit
     * @param {string[]} taken the names of the types there are @param {string} [schema] the file's; without one a deprecated PredefinedType is left out
     * @returns {{form: any, copied: {from: string, sets: Array<{pset: string, properties: Array<{name: string, value: any}>}>, left: string[]}}} form: type-maker's fields
     */
    function start(x, edit, taken, schema = '') {
      const left = []; const predefined = takenKind(x.kind, edit.predefined, schema);
      if (edit.predefined && !predefined) left.push(t('model.typecopy.left.kind', { kind: edit.predefined }));
      const form = /** @type {any} */ ({ kind: x.kind, name: nameOf(edit.name || x.name || '', taken), predefined });
      if (x.profile) {
        Object.assign(form, edit.profile.sizes, { profile: x.profile.kind, material: edit.profile.material || '', category: edit.profile.category || '', section: edit.profile.section || '' });
      } else {
        form.layers = edit.layers.map((l) => ({ material: l.material, thickness: l.thickness, category: l.category || '', role: l.role === 'own' ? '' : l.role || '' }));
        const roles = edit.layers.filter((l) => l.role === 'own').map((l) => l.raw);
        if (roles.length) left.push(t('model.typecopy.left.roles', { roles: roles.join(', ') }));
        if (x.thin) left.push(t('model.typecopy.left.thin'));
      }
      const sets = [];
      for (const set of x.sets || []) {
        const known = /^Pset_/.test(set.name);
        if (known && set.properties.length) sets.push({ pset: set.name, properties: set.properties.map((p) => ({ name: p.name, value: p.value })) });
        const other = known ? set.left : set.left.concat(set.properties.map((p) => p.name));
        if (other.length) left.push(`${set.name}: ${other.join(', ')}`);
      }
      return { form, copied: { from: edit.name || x.name || x.id, sets, left } };
    }
    /** What follows the copy and what does not, under the form. @param {{from: string, sets: any[], left: string[]}|null} copied @returns {HTMLElement|null} */
    function note(copied) {
      if (!copied) return null;
      const line = (key, params) => h('p', { class: 'dm-help dm-xs', text: t(key, params) });
      return h('div', { class: 'dm-stack-xs', 'data-type-maker-copied': copied.from }, line('model.typecopy.from', { name: copied.from }),
        copied.sets.length ? line('model.typecopy.sets', { sets: copied.sets.map((x) => `${x.pset} (${i18n.formatNumber(x.properties.length)})`).join(', ') }) : null,
        copied.left.length ? line('model.typecopy.left', { left: copied.left.join('; ') }) : null, line('model.typecopy.never', {}));
    }
    return { nameOf, deprecated, takenKind, start, note };
  });
})();
