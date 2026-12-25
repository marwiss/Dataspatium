// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rad eller rutnät (P-721), in *Ändra de markerade*: the marked elements read as a row or a grid from where they stand
 * (data/pattern), with the number and the distance in each direction to change. The change becomes ordinary steps of the change set:
 * deletions, moves and copies. Nothing about the pattern is kept in the model, so it is read anew from any program's file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/pattern-edit', ['ui/base', 'ui/basic', 'data/pattern', 'data/model', 'data/ifc-step', 'ai/model-ops', 'ui/bearbeta/wall-gap', 'data/measure-text', 'ui/bearbeta/measure-input', 'ai/many-steps'], (base, basic, pattern, model, step, catalogue, wallGap, measureText, measureInput, many) => {
    const { h, t, i18n, replace } = base;
    const size = (v) => Math.hypot(...v);

    /**
     * The marked elements' places in their storey's plane, in metres. @param {string} datasetId @param {number[]} ids
     * @returns {Promise<{error?: string, items?: any[], guids?: Map<number, string>}>}
     */
    async function placesOf(datasetId, ids) {
      const rows = await model.rowsOf(datasetId, `select id, guid, typ, vaning from data where id in (${ids.map(Number).join(',')})`);
      if (rows.length < 2 || rows.length !== ids.length) return { error: 'few' };
      if (rows.some((r) => String(r.typ) !== String(rows[0].typ))) return { error: 'classes' };
      const storey = String(rows[0].vaning || '');
      if (!storey || rows.some((r) => String(r.vaning || '') !== storey)) return { error: 'storeys' };
      const storeys = (await model.rowsOf(datasetId, "select guid, namn from data where typ = 'IfcBuildingStorey'")).filter((r) => String(r.namn || '') === storey);
      const file = await model.original(datasetId);
      if (!file || !file.bytes) return { error: 'places' };
      const at = await step.placements(file.bytes);
      const frames = storeys.map((r) => at[r.guid]).filter(Boolean);
      // Two buildings can have a storey of the same name; only when they stand turned alike is the plane certain.
      if (!frames.length || frames.some((f) => size([3, 4, 5, 6, 7, 8].map((k) => f[k] - frames[0][k])) > 1e-6)) return { error: 'places' };
      const f = frames[0]; const x = [f[3], f[4], f[5]]; const z = [f[6], f[7], f[8]];
      const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      const into = (v) => [x, y, z].map((e) => e[0] * v[0] + e[1] * v[1] + e[2] * v[2]);
      const items = []; const guids = new Map();
      for (const r of rows) {
        const m = at[r.guid];
        if (!m) return { error: 'places' };
        items.push({ id: Number(r.id), p: into([m[0] - f[0], m[1] - f[1], m[2] - f[2]]), x: into([m[3], m[4], m[5]]), z: into([m[6], m[7], m[8]]) }); guids.set(Number(r.id), String(r.guid));
      }
      return { items, guids };
    }

    /**
     * @param {{datasetId: string, ids: number[], ops: () => any[], add: (tool: string, args: any) => any, onDone: (steps: number) => void}} options
     * @returns {{el: HTMLElement, state: any, read: () => Promise<void>, apply: () => Promise<number>}}
     */
    function create(options) {
      const el = h('div', { class: 'dm-stack-sm', 'data-pattern': '' });
      const s = { open: false, busy: false, error: '', found: /** @type {any} */ (null), counts: /** @type {number[]} */ ([]), spacing: /** @type {number[]} */ ([]) };
      const say = (key, extra) => t('pattern.err.' + key, extra);

      /** Reads the pattern of the elements as the file has them. */
      async function read() {
        s.open = true; s.busy = true; s.error = ''; s.found = null; render();
        try {
          const got = await placesOf(options.datasetId, options.ids);
          const moved = got.guids ? options.ids.some((id) => { const by = wallGap.movedBy(options.ops(), [id, /** @type {any} */ (got.guids).get(id)]); return !by || by[0] || by[1]; }) : false;
          const found = got.error ? got : moved ? { error: 'waiting' } : pattern.find(got.items || []);
          if (found.error) s.error = say(found.error);
          else { s.found = found; s.counts = /** @type {any} */ (found).counts.slice(); s.spacing = /** @type {any} */ (found).steps.map((v) => Math.round(size(v) * 1e4) / 1e4); }
        } catch (err) { s.error = String((err && err.message) || err); }
        s.busy = false; render();
      }
      /** The distances typed; one left as it was read keeps the file's own measure, which the field rounds. */
      const spacing = () => s.spacing.map((v, k) => { const was = size(s.found.steps[k]); return Math.abs(v - was) < 1e-4 ? was : v; });
      const change = () => pattern.steps(s.found, { counts: s.counts, spacing: spacing() }, catalogue.LIMITS.max_ids);
      const summary = () => { const c = change(); return c.error ? say(c.error, { max: pattern.MAX }) : c.steps.length ? t('pattern.change', { added: i18n.formatNumber(c.added), removed: i18n.formatNumber(c.removed), moved: i18n.formatNumber(c.moved) }) : t('pattern.same'); };

      /** The change into the change set, whole or not at all. @returns {Promise<number>} the steps added */
      async function apply() {
        if (s.busy || !s.found) return 0;
        const c = change();
        if (c.error || !c.steps.length) { s.error = c.error ? say(c.error, { max: pattern.MAX }) : t('pattern.same'); render(); return 0; }
        s.busy = true; s.error = ''; render();
        const refs = []; let added = 0;
        for (const one of c.steps) {
          const { tool, args } = one(refs); let before = []; const all = [];
          // A row of more copies than a step makes goes on in the next step (P-894).
          for (const part of many.parts(tool, args) || [() => args]) {
            const out = (await options.add(tool, part(before))) || {};
            if (out.error) {
              for (let i = 0; i < added; i++) await options.add('manage_changeset', { action: 'remove_last' });
              s.busy = false; s.error = String(out.error); render();
              return 0;
            }
            before = out.refs || []; all.push(...before); added++;
          }
          refs.push(all);
        }
        s.busy = false; s.open = false; s.found = null; render();
        options.onDone(added);
        return added;
      }

      function render() {
        if (!s.open) { replace(el, basic.button({ label: t('pattern.open'), icon: 'repeat', size: 'sm', variant: 'ghost', title: t('pattern.open.tip'), 'data-pattern-open': '', onClick: () => { void read(); } })); return; }
        const parts = [h('strong', { class: 'dm-small', text: t('pattern.open') })];
        if (s.busy) parts.push(h('dm-progress', { indeterminate: true, label: t('pattern.reading') }));
        if (s.found) {
          const line = h('p', { class: 'dm-help dm-xs', role: 'status', 'data-pattern-change': '', text: summary() });
          // Nothing to do, or a number that cannot be: the line says it, and the button rests (G475).
          const able = () => { const c = change(); return !s.busy && !c.error && c.steps.length > 0; };
          const go = /** @type {any} */ (basic.button({ label: t('pattern.apply'), icon: 'plus', size: 'sm', disabled: able() ? null : true, title: t('pattern.apply.tip'), 'data-pattern-apply': '', onClick: () => { void apply(); } }));
          const field = (key, k, list, whole) => {
            const label = t(s.counts.length > 1 ? `pattern.${key}.of` : `pattern.${key}`, { n: k + 1 });
            const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value: String(list[k]), inline: '', ['data-pattern-' + key]: String(k) }, whole ? { type: 'number', step: '1', min: '1' } : { inputmode: 'decimal' })));
            if (!whole) measureInput.wire(input, { step: 0.1, min: 0.01 });
            const keep = () => { list[k] = whole ? Number(input.value) : measureText.valueOf(input.value); line.textContent = summary(); go.disabled = !able(); };
            input.addEventListener('input', keep); input.addEventListener('change', keep);
            return input;
          };
          parts.push(h('p', { class: 'dm-help dm-xs', 'data-pattern-found': s.counts.length > 1 ? 'grid' : 'row', text: s.found.counts.length > 1 ? t('pattern.grid', { m: s.found.counts[0], n: s.found.counts[1] }) : t(s.found.even ? 'pattern.row' : 'pattern.row.uneven', { n: s.found.counts[0] }) }),
            ...s.counts.map((_, k) => h('div', { class: 'dm-row-wrap' }, field('count', k, s.counts, true), field('spacing', k, s.spacing, false))), line, go);
        }
        if (s.error) parts.push(h('p', { class: 'dm-error dm-small', role: 'alert', 'data-pattern-error': '', text: s.error }));
        replace(el, ...parts);
      }
      render();
      return { el, state: s, read, apply };
    }
    return { create, placesOf };
  });
})();
