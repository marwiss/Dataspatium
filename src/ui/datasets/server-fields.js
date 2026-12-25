// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The fields of a server's container that the project's template (Dataregium's ADR 0035, `container-template`) gives the values of:
 * the container type and the classification, chosen when a container is created or changed, and the revision's status, chosen when a
 * revision is shared or published (the server writes a status only with such a move). A field the template has nothing for is not shown;
 * a value the container already has stays among the choices also when the template no longer has it, so that saving something else does
 * not change it.
 *
 *   serverFields.details(template, held)  -> { els, map, check(), values(), changes() }
 *   serverFields.status(template, held)   -> { el, value() } or null 
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/datasets/server-fields', ['ui/base', 'ui/datasets/server-views'], (base, serverViews) => {
    const { h, t } = base;
    const { typeName } = serverViews;
    /** A classification code as the server takes it: letters, digits and dots, at most 20 without the dots. */
    const CODE = /^[A-Za-z0-9]{1,20}$/;
    const codeLabel = (c) => (c.title ? `${c.code} – ${c.title}` : String(c.code));
    const codesOf = (list) => (Array.isArray(list) ? list.filter((c) => c && c.code) : []);

    function select(label, options, value, attr) {
      const el = /** @type {any} */ (h('dm-select', Object.assign({ label }, attr)));
      el.options = options.some((o) => o.value === value) ? options : options.concat([{ value, label: value }]);
      el.value = value;
      return el;
    }

    /**
     * The container type and the classification as inputs.
     * @param {any} template the project's template, or null @param {{container_type?: string|null, classification?: string|null}} [held]
     */
    function details(template, held = {}) {
      const tpl = template || {};
      const had = { container_type: String(held.container_type || ''), classification: String(held.classification || '') };
      const none = { value: '', label: t('cde.container.field.none') };
      const types = Array.isArray(tpl.container_types) ? tpl.container_types.map(String) : [];
      const type = types.length || had.container_type
        ? select(t('cde.container.type'), [none].concat(types.map((k) => ({ value: k, label: typeName(k) }))), had.container_type, { 'data-server-type': '' }) : null;
      const system = tpl.classification && tpl.classification.system ? String(tpl.classification.system) : '';
      const codes = codesOf(tpl.classification && tpl.classification.codes);
      const label = system ? t('cde.container.classification.of', { system }) : t('cde.container.classification');
      let cls = /** @type {any} */ (null);
      if (system && !codes.length) {
        cls = h('dm-input', { label, 'data-server-classification': '', help: t('cde.container.classification.free', { system }) });
        cls.value = had.classification;
      } else if (system || had.classification) {
        cls = select(label, [none].concat(codes.map((c) => ({ value: String(c.code), label: codeLabel(c) }))), had.classification, { 'data-server-classification': '' });
      }
      const now = () => ({ container_type: type ? String(type.value || '') : had.container_type, classification: cls ? String(cls.value || '').trim() : had.classification });
      return {
        els: [type, cls].filter(Boolean),
        map: { container_type: type, classification: cls },
        /** False, said at the field, when the classification is no code the server takes. */
        check() {
          const v = now().classification;
          const ok = !cls || !v || v === had.classification || CODE.test(v.replace(/\./g, ''));
          if (cls) cls.error = ok ? '' : t('cde.container.classification.err');
          return ok;
        },
        /** What was chosen, for a new container. */
        values() { const v = now(); return Object.fromEntries(Object.entries(v).filter(([, x]) => x)); },
        /** What differs from what the container has; null clears. */
        changes() { const v = now(); return Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== had[k]).map(([k, x]) => [k, x || null])); },
      };
    }

    /**
     * The status a revision gets as it is shared or published, among the template's codes; null when the template has none.
     * @param {any} template @param {string} held the revision's status now
     * @param {string} [keep] the words for keeping it @returns {{el: any, value: () => string}|null}
     */
    function status(template, held, keep) {
      const codes = codesOf(template && template.status_codes);
      if (!codes.length) return null;
      const el = select(t('cde.search.status'), [{ value: '', label: keep || (held ? t('cde.container.status.keep', { status: held }) : t('cde.container.field.none')) }].concat(codes.filter((c) => c.code !== held).map((c) => ({ value: String(c.code), label: codeLabel(c) }))), '', { 'data-server-status': '', help: t('cde.container.status.help') });
      return { el, value: () => String(el.value || '') };
    }

    return { details, status };
  });
})();
