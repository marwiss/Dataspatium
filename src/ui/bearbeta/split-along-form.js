// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela vid sektion under Väg och spår (Väg 15, core 1.112.0's split_along): what is swept along a line, such as a course, a whole
 * pavement, a kerb or a rail, cut at one or several stations or in even stretches, so that every part has its own status, phase and
 * time. The marked elements are cut on the line they follow in the model, never on the one nearest; a click on it adds the station
 * there. What `line-tools` lends it: its fields, lines and the elements marked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/split-along-form', ['ui/base', 'ui/basic', 'data/alignment', 'data/split-along'], (base, basic, alignment, splits) => {
    const { t, i18n } = base;
    const STATE = () => ({ by: 'at', at: '', step: 100 });

    /** @param {any} kit build-tools' @param {any} lent line-tools': st, lines, here, ops, attr, label, num, choose, note, old, blocked, nearest, curve, flat, world, tidy, fmt */
    function create(kit, lent) {
      const { s } = kit; const o = lent.st.splitalong; const { fmt, tidy } = lent;
      let got = /** @type {{key: string, busy: boolean, runs: Map<string, any>}} */ ({ key: '', busy: false, runs: new Map() });
      const station = (/** @type {any} */ line, /** @type {number} */ d) => alignment.stationText(line.station(d), (/** @type {number} */ v) => fmt(v));
      /** Reads once for each file and choice where the marked elements are swept. */
      function load() {
        const ids = lent.here().map(String); const src = kit.options.alignments ? kit.options.alignments() : null; const own = ids.filter((/** @type {string} */ id) => /^\d+$/.test(id)).map(Number);
        const key = `${src ? src.key : ''}|${own.join()}`; if (key === got.key) return;
        const mine = got = { key, busy: !!(own.length && src && src.swept), runs: new Map() }; if (!mine.busy) return;
        void (async () => {
          try { for (const [id, line, from, to] of await src.swept(own)) mine.runs.set(String(id), { line, from, to }); } catch (err) { D.log('split-along', err); }
          mine.busy = false; if (got === mine) kit.render();
        })();
      }
      /** The marked elements that follow a line, each with its line and stretch. */
      function runs() {
        load(); const known = splits.after(lent.ops(), got.runs); const list = lent.lines().filter((/** @type {any} */ x) => x.line);
        return lent.here().map((/** @type {any} */ id) => {
          const r = known.get(String(id)); const x = r && list.find((/** @type {any} */ y) => y.names.includes(String(r.line)));
          return x ? { id, x, from: r.from, to: r.to === null ? x.line.length : r.to } : null;
        }).filter(Boolean);
      }
      const oneLine = (/** @type {any[]} */ all) => (all.length && all.every((r) => r.x.ref === all[0].x.ref) ? all[0].x : null);
      /** The distances to cut at, over all that is marked, or why there are none. @param {any[]} all @returns {{cuts: number[]}|{error: string, more?: any}} */
      function cutsOf(all) {
        const x = oneLine(all); if (!x) return { error: 'lines' };
        const a = Math.min(...all.map((r) => r.from)); const b = Math.max(...all.map((r) => r.to));
        if (o.by === 'even') { const cuts = splits.even(o.step, a, b); return !cuts ? { error: 'step' } : cuts.length ? { cuts } : { error: 'short', more: { from: station(x.line, a), to: station(x.line, b) } }; }
        const { stations, odd } = splits.read(o.at); if (odd.length) return { error: 'odd', more: { text: odd[0] } }; if (!stations.length) return { error: 'empty' };
        const cuts = new Set();
        for (const v of stations) {
          const at = splits.distancesAt(x.line, x.draft.referents || [], v, a, b); const said = alignment.stationText(v, (w) => fmt(w));
          if (at.length > 1) return { error: 'twice', more: { station: said } };
          if (!at.length) return { error: 'outside', more: { station: said, from: station(x.line, a), to: station(x.line, b) } };
          cuts.add(at[0]);
        }
        return { cuts: Array.from(cuts).sort((p, q) => p - q) };
      }
      /** A step for each marked element that a cut falls within. */
      function split() {
        s.error = ''; if (lent.blocked()) return;
        const all = runs(); if (got.busy) { s.error = t('model.edit.splitalong.reading'); return; }
        if (!lent.here().length) { s.error = t('model.edit.splitalong.nomarked'); return; }
        if (!all.length) { s.error = t('model.edit.splitalong.noline'); return; }
        const out = cutsOf(all); if ('error' in out) { s.error = t('model.edit.splitalong.wrong.' + out.error, out.more); return; }
        const steps = all.map((/** @type {any} */ r) => ({ tool: 'split_along', args: { id: r.id, at: out.cuts.filter((d) => d > r.from + splits.LEAST && d < r.to - splits.LEAST) } })).filter((/** @type {any} */ y) => y.args.at.length);
        if (steps.length && kit.addAll(steps)) o.at = '';
      }
      const at = (/** @type {any} */ x, /** @type {number[]} */ q) => tidy(lent.nearest(x.line, lent.world(q)).at, 2);
      return {
        /** A click on the line adds the station there to those written. @param {number[]} q */
        place(q) {
          if (lent.blocked()) return; const all = runs(); const x = oneLine(all);
          if (!x) { s.error = t('model.edit.splitalong.' + (got.busy ? 'reading' : !lent.here().length ? 'nomarked' : all.length ? 'wrong.lines' : 'noline')); return; }
          const d = at(x, q); if (!all.some((/** @type {any} */ r) => d > r.from + splits.LEAST && d < r.to - splits.LEAST)) { s.error = t('model.edit.splitalong.beside'); return; }
          o.by = 'at'; o.at = [o.at.trim().replace(/;$/, ''), station(x.line, d)].filter(Boolean).join('; ');
        },
        end() { split(); },
        sketch() {
          const all = runs(); const x = oneLine(all); if (!x) return [];
          const out = /** @type {any[]} */ (all.map((/** @type {any} */ r) => ({ pts: lent.curve(x.line, r.from, r.to), high: true }))); const cuts = cutsOf(all);
          // A line across at each cut, a metre to each side.
          if ('cuts' in cuts) for (const d of cuts.cuts.slice(0, 100)) { const p = x.line.at(d); const [c, n] = [Math.cos(p.heading), Math.sin(p.heading)]; const ends = [1, -1].map((k) => lent.flat(Object.assign({}, p, { x: p.x - n * k, y: p.y + c * k }))); out.push({ pts: ends, high: true, at: lent.flat(p), label: station(x.line, d) }); }
          if (s.hover) { const d = at(x, s.hover); const p = lent.flat(x.line.at(d)); out.push({ pts: [p, s.hover], at: p, label: station(x.line, d) }); }
          return out;
        },
        fields() {
          const old = lent.old(); if (old) return old;
          const { attr, label, choose, note, num } = lent; const all = runs(); const n = lent.here().length; const x = oneLine(all);
          const said = !n ? note('nomarked', t('model.edit.splitalong.nomarked')) : got.busy ? note('reading', t('model.edit.splitalong.reading')) : !all.length ? note('noline', t('model.edit.splitalong.noline')) : !x ? note('lines', t('model.edit.splitalong.wrong.lines'))
            : note('marked', t('model.edit.splitalong.marked', { n: all.length, line: x.name, from: station(x.line, Math.min(...all.map((/** @type {any} */ r) => r.from))), to: station(x.line, Math.max(...all.map((/** @type {any} */ r) => r.to))) }));
          const cuts = x ? cutsOf(all) : null;
          return [said, choose('by', ['at', 'even']), o.by === 'at' ? kit.textField(label('at'), o, 'at', attr('at')) : num('step', { step: '10' }),
            cuts && 'cuts' in cuts ? note('parts', t('model.edit.splitalong.parts', { n: i18n.formatNumber(cuts.cuts.length + 1) })) : null,
            basic.button({ label: label('go'), icon: 'check', size: 'sm', title: t('model.edit.splitalong.go.tip'), disabled: x ? null : '', 'data-model-tools-build': 'splitalong.go', onClick: () => { split(); kit.render(); } })].filter(Boolean);
        },
        step: () => (lent.here().length ? 'model.edit.splitalong.pick' : 'model.edit.splitalong.nomarked'),
        choices: () => [t('model.edit.splitalong.by.' + o.by)],
      };
    }
    return { create, STATE };
  });
})();
