// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Inmätta punkter och ytor under Väg och spår (P-2528, core 1.128.0's create_annotation, every IFC schema): points clicked or taken from a
 * table, each with its height and, when the first has a name, a name of its own that counts up, or an area drawn by its corners, such as
 * the ground a vehicle takes. They tell of something and are no part that is built (IfcAnnotation). What `line-tools` lends it: its
 * fields, what is marked and the terrain. The steps are data/survey's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/survey-tool', ['ui/base', 'ui/basic', 'data/survey'], (base, basic, survey) => {
    const { t, i18n } = base;
    const STATE = () => ({ way: 'points', name: '', what: '', first: '1', at: 'site', height: 'level', level: 0 });
    /** The points of the change set's own steps that are drawn with their names; more would hide what lies under them. */
    const NAMED = 300;

    /** What a step draws in a plan before the preview: its points, with their name when it has one point, or the rim of its area. @param {any} op create_annotation's @param {(p: number[]) => number[]} plane */
    function draftOf(op, plane) {
      const own = (/** @type {number[]} */ p) => plane(p).slice(0, 2);
      if (op.points) return op.points.map((/** @type {number[]} */ p) => ({ point: own(p), label: op.points.length === 1 ? op.name : '', ref: op.ref || null }));
      return D.require('data/road-marking').edgesOf(op.faces).slice(0, NAMED).map((/** @type {number[][]} */ f) => ({ outline: f.map(own), site: true, ref: op.ref || null }));
    }

    /** @param {any} kit build-tools' @param {any} lent line-tools': st, here, ground, attr, label, num, choose, note, same, world, fmt */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.survey; const { label, attr, choose, num, note, same } = lent;
      const heights = new WeakMap(); // the height of each point of the chain, in the model's coordinates
      let asking = false;
      const area = () => o.way === 'area'; const at = (/** @type {number[]} */ p) => lent.world(p).concat(heights.get(p) || 0);
      const ops = () => { const got = kit.options.ops ? kit.options.ops() || [] : []; return D.require('ai/many-steps').each(got); };
      /** The point in the plane drawn in, with its height over it. @param {number[]} p */
      const raised = (p) => { const [x, y] = kit.toModel([p[0], p[1], 0]); return kit.fromModel([x, y, heights.get(p) || 0]); };
      /** What they belong to: null for the site, undefined when nothing is marked, which is said. */
      function owner() { if (o.at !== 'marked') return null; const id = lent.here()[0]; if (id) return id; s.error = t('model.edit.survey.nomarked'); return undefined; }
      /** The points as steps. @param {Array<{name: string, at: number[]}>} points @param {string} name */
      function put(points, name) {
        const element = owner(); if (element === undefined) return false;
        const same = ops().find((/** @type {any} */ op) => op.tool === 'create_group' && op.name === name && op.ref && !op.ifc_class);
        return kit.addAll(survey.stepsOf({ name, what: o.what.trim() || null, element, points, group: same ? same.ref : null }));
      }
      /** The area drawn, as one step. @param {string} name */
      function lay(name) {
        const element = owner(); if (element === undefined) return false;
        if (survey.crossed(s.chain)) { s.error = t('model.edit.survey.crossed'); return false; }
        return kit.add('create_annotation', { name, kind: null, points: null, faces: survey.facesOf(s.chain.map(at)), element, description: null, object_type: o.what.trim() || null });
      }
      /** Ur tabell …: a table's points, each with its height and its name. */
      async function fromTable() {
        s.error = ''; if (asking) return;
        asking = true; kit.render();
        try {
          const form = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/survey-form')); const tables = form.tables(kit.options.datasets ? kit.options.datasets() || [] : []);
          if (!tables.length) { s.error = t('linefit.notable'); return; }
          const underlay = await D.ensure(['kontrollera'], () => D.require('data/plan-underlay'));
          await form.open({ tables, name: o.name.trim(), place: kit.options.placement ? await kit.options.placement() : null, underlay, extent: kit.options.extent ? kit.options.extent() : null,
            save: (/** @type {any} */ got) => { s.error = ''; const ok = put(got.points, got.name); const error = ok ? '' : s.error; s.error = ''; return error; } });
        } catch (err) { D.log('survey-tool', 'table', err); s.error = String((err && /** @type {any} */ (err).message) || err); } finally { asking = false; kit.render(); }
      }
      const tool = {
        place(/** @type {number[]} */ q) {
          const last = s.chain[s.chain.length - 1];
          if (same(last, q) || (area() && s.chain.length >= 3 && same(s.chain[0], q))) { tool.end(); return; }
          const [x, y, z] = kit.toModel([q[0], q[1], o.level]); let high = z;
          if (o.height === 'ground') { const soil = lent.ground(); const got = soil ? soil(x, y) : null; if (got === null) { s.error = t(soil ? 'model.edit.spaceline.outside' : 'model.edit.spaceline.reading'); return; } high = got; }
          const p = [q[0], q[1]]; heights.set(p, lent.tidy(high)); s.chain.push(p);
        },
        end() {
          const n = s.chain.length; const name = o.name.trim(); if (n < (area() ? 3 : 1)) return;
          if (!name) { s.error = t('model.edit.survey.noname'); return; }
          if (!(area() ? lay(name) : put(s.chain.map((/** @type {number[]} */ p, /** @type {number} */ i) => ({ name: survey.named(o.first, i), at: at(p) })), name))) return;
          if (!area()) o.first = survey.named(o.first, n);
          s.drawn.push(...s.chain); s.chain = [];
        },
        /** The points where they lie, each at its own height, in place of a line through them. */
        dots: () => s.chain.map(raised),
        sketch() {
          const pts = s.chain.map(raised); const h2 = s.hover ? kit.toModel([s.hover[0], s.hover[1], o.level]) : null;
          if (!area()) return pts.map((/** @type {number[]} */ p, /** @type {number} */ i) => ({ pts: [p, p], high: true, at: p, label: survey.named(o.first, i) }));
          const ring = s.hover && pts.length && h2 ? pts.concat([kit.fromModel(h2)]) : pts; if (ring.length < 2) return [];
          const size = Math.abs(ring.reduce((/** @type {number} */ sum, /** @type {number[]} */ p, /** @type {number} */ i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
          return [Object.assign({ pts: ring.concat([ring[0]]), high: true }, ring.length > 2 ? { at: [0, 1, 2].map((k) => ring.reduce((/** @type {number} */ sum, /** @type {number[]} */ p) => sum + p[k], 0) / ring.length), label: `${i18n.formatNumber(size, { maximumFractionDigits: 1 })} m²` } : {})];
        },
        fields() {
          const ground = lent.ground(true); if (!ground) o.height = 'level'; const n = lent.here().length;
          return [choose('way', ['points', 'area']), kit.textField(label('name'), o, 'name', attr('name')), kit.textField(label('what'), o, 'what', attr('what')), area() ? null : kit.textField(label('first'), o, 'first', attr('first')),
            choose('at', ['site', 'marked']), o.at === 'marked' && !n ? note('nomarked', t('model.edit.survey.nomarked')) : null, ground ? choose('height', ['level', 'ground']) : null, o.height === 'level' ? num('level', { step: '0.1' }, 'signed') : null,
            area() ? null : basic.button({ label: label('table'), icon: 'table', size: 'sm', disabled: asking ? '' : null, ...attr('table'), onClick: () => { void fromTable(); } })].filter(Boolean);
        },
        step: () => `model.edit.survey.${area() ? (s.chain.length >= 3 ? 'close' : s.chain.length ? 'corner' : 'corner.first') : s.chain.length ? 'next' : 'first.click'}`,
        choices: () => [t('model.edit.survey.way.' + o.way), o.what.trim()].filter(Boolean),
      };
      return tool;
    }
    return { create, draftOf, STATE, NAMED };
  });
})();
