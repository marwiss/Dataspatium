// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Summa för de markerade (P-956): how many elements are marked and their length, area and volume together, in the inspector under the
 * list of the marked, and their weight when the file says any (P-1005). Each element gives one value of a kind, from the file's quantity sets, and where the file has none what the
 * geometry drawn answers (analysis/element-quantities), with the volume before the openings beside it (P-1516); how many were measured so and how many have no value stand beside each sum, and those without can be marked by themselves.
 * A linked file's elements are read from its own table. Nothing is written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/marked-sum', ['ui/base', 'ui/basic', 'analysis/element-quantities', 'data/counted-once'], (base, basic, quantities, once) => {
    const { h, t, i18n } = base;
    const KINDS = /** @type {Array<'langd'|'area'|'volym'|'brutto'|'vikt'>} */ (['langd', 'area', 'volym', 'brutto', 'vikt']);
    const UNITS = { langd: 'm', area: 'm²', volym: 'm³', brutto: 'm³', vikt: 'kg' };

    /**
     * @param {Array<{id: number, typ: string|null, file: any, hal?: boolean, delar?: number[]}>} rows an element each: file, its values from the file (null without); hal, whether it has openings; delar: the parts it is counted in, when they are its body told once more
     * @param {(id: number) => any} stats what is measured of an element drawn
     * @returns {any} per kind {sum, measured, lacking}, without: the elements lacking each kind, and gross: how many of a kind the file gives only gross, without openings to take out
     */
    function sums(rows, stats) {
      const out = /** @type {any} */ ({ without: {}, gross: { area: 0, volym: 0 } }); const volumes = new Map(); const covers = new Map(rows.filter((r) => r.delar).map((r) => /** @type {[number, number[]]} */ ([r.id, r.delar])));
      for (const kind of KINDS) {
        const one = { sum: /** @type {number|null} */ (null), measured: 0, lacking: 0 }; const without = /** @type {number[]} */ (out.without[kind] = []); const values = new Map();
        for (const r of rows) {
          let v = r.file && typeof r.file[kind] === 'number' ? r.file[kind] : null;
          if (kind === 'brutto') { if (v === null && r.hal === false && volumes.has(r.id)) v = volumes.get(r.id); }
          else if (v === null && r.typ && kind !== 'vikt') { v = quantities.kindOf(r.typ, stats(r.id), kind); if (v !== null) one.measured++; }
          else if (v !== null && r.file.bara && r.file.bara[kind]) out.gross[kind]++;
          if (kind === 'volym' && v !== null) volumes.set(r.id, v);
          if (v === null) { one.lacking++; without.push(r.id); } else values.set(r.id, v);
        }
        // A whole and the parts it is counted in are marked both, and summed once.
        const left = once.leftOut(values.keys(), covers); for (const [id, v] of values) if (!left.has(id)) one.sum = (one.sum || 0) + v;
        out[kind] = one;
      }
      return out;
    }

    /**
     * @param {{key?: string, got?: any, turn?: number}} st kept between drawings: the marked summed last, so that the same are not read again
     * @param {{ids: number[], version: string, read: (ids: number[]) => Promise<Array<{id: number, typ: string|null, file: any, hal?: boolean, delar?: number[]}>>, stats: (id: number) => any, mark?: (ids: number[]) => void}} o
     *   version: the file's, so that a changed one is read again; read: the elements marked with what their files say; mark: marks others instead
     */
    function part(st, o) {
      const el = h('div', { class: 'dm-stack-xs', 'data-model-marked-sum': String(o.ids.length) });
      const list = /** @type {any} */ (h('dm-kv')); const key = o.version + '|' + o.ids.join();
      const n = (v) => i18n.formatNumber(v);
      const draw = (got) => {
        const items = [{ label: t('model.sum.count'), value: n(o.ids.length) }];
        for (const kind of got ? KINDS : []) {
          const x = got[kind]; if ((kind === 'vikt' || kind === 'brutto') && x.sum === null) continue; // few files give a weight, and geometry cannot; nor the volume before openings of what is drawn with them cut
          const lacks = got.without[kind]; const some = kind !== 'brutto' && o.mark && lacks.length && lacks.length < o.ids.length;
          const notes = [x.measured && x.sum !== null ? t('model.sum.measured', { n: x.measured }) : '', got.gross && got.gross[kind] ? t('model.sum.gross', { n: got.gross[kind] }) : '', x.lacking && !some ? t('model.sum.lacking', { n: x.lacking }) : ''].filter(Boolean).join(', ');
          const value = x.sum === null ? t('model.sum.none') : `${n(Math.round(x.sum * 100) / 100)} ${UNITS[kind]}` + (notes ? ` (${notes})` : '');
          items.push({ label: t('model.sum.' + kind), value: some ? h('span', null, value + ' ', basic.button({ label: t('model.sum.lacking', { n: x.lacking }), size: 'sm', variant: 'ghost', title: t('model.sum.lacking.tip'), 'data-sum-mark': kind, onClick: () => /** @type {any} */ (o.mark)(lacks.slice()) })) : value });
          el.setAttribute('data-sum-' + kind, x.sum === null ? '' : String(Math.round(x.sum * 1000) / 1000)); el.setAttribute('data-lacking-' + kind, String(x.lacking));
        }
        list.items = items;
      };
      el.append(h('h4', { 'data-tip': t('model.sum.tip'), tabindex: '0', text: t('model.sum.title') }), list);
      draw(st.key === key ? st.got : null);
      if (st.key !== key) {
        const mine = st.turn = (st.turn || 0) + 1;
        void o.read(o.ids).then((rows) => { if (mine !== st.turn) return; st.key = key; st.got = sums(rows, o.stats); draw(st.got); }).catch((err) => D.log('marked-sum', err));
      }
      return el;
    }
    return { sums, part };
  });
})();
