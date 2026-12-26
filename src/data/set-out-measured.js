// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Points measured in back against the setting-out points (P-430): a table of the workspace with a number and coordinates (a total
 * station's or a GNSS receiver's list, by its columns' names), each point beside the one of the same number, with the differences in
 * millimetres and whether they are within the tolerance given. A column X is north in a Swedish surveyor's list and east in other
 * programs': the reading that lies nearest the points set out is taken, and it is said which. Points without a match are counted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/set-out-measured', ['data/datasets'], (datasets) => {
    /** The columns that may hold the number, the surest first. */
    const NUMBER = [/^(punkt|punkt[ -]?nr\.?|punktnummer|punkt-?id|pnr|pkt|point|point[ _]?(id|no|nr|number))$/i, /^(nr|nummer|no|number|id)$/i, /^(name|namn)$/i];
    const NORTH = /^(n|nord|north|northing|norr|nordwert|hochwert)$/i; const EAST = /^(e|ö|o|öst|ost|east|easting|ostwert|rechtswert)$/i;
    const X = /^x$/i; const Y = /^y$/i; const HEIGHT = /^(z|h|höjd|hojd|höhe|hoehe|height|elevation|elev)$/i;
    /** The most rows read of a list. */
    const MOST = 50000;
    const numberOf = (v) => { const s = String(v === null || v === undefined ? '' : v).replace(/\s/g, '').replace(',', '.'); return /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN; };
    const key = (v) => String(v === null || v === undefined ? '' : v).trim().toLowerCase();

    /** Which columns of a list hold its points; null when it is no list of points. @param {Array<{name: string}>} columns */
    function columnsOf(columns) {
      const at = (re) => columns.findIndex((c) => re.test(String(c.name).trim()));
      const no = NUMBER.map(at).find((i) => i >= 0); const n = at(NORTH); const e = at(EAST);
      const named = n >= 0 && e >= 0; const x = at(X); const y = at(Y);
      if (no === undefined || (!named && (x < 0 || y < 0))) return null;
      return { no, a: named ? e : x, b: named ? n : y, z: at(HEIGHT), named };
    }
    /**
     * The tables of the workspace that may be such a list, the newest first; what the app made of the model itself is none.
     * @param {any[]} all @param {string} own the model's id @returns {Promise<any[]>}
     */
    async function candidates(all, own) {
      const out = [];
      for (const d of all || []) {
        if (!d || (d.kind && d.kind !== 'table') || d.rowCount > MOST || (d.source && d.source.kind === 'derived' && d.source.from === own)) continue;
        try { if (columnsOf(await datasets.columns(d.id))) out.push(d); } catch (err) { D.log('set-out', err); }
      }
      return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    }

    /**
     * The points set out beside those measured. @param {Array<{no: string, name: string, storey: string, at: number[]}>} points data/set-out's
     * @param {number[][]|null} mapped their [north, east, height] on the map, or null for the model's own coordinates
     * @param {{columns: Array<{name: string}>, rows: any[][]}} list @param {number} tolerance in millimetres
     * @returns {{rows: Array<{no: string, name: string, storey: string, want: number[], got: number[], off: number[], plan: number, ok: boolean}>, without: number, unknown: number, swapped: boolean, outside: number}}
     *   want, got and off: east (or x), north (or y) and height, off in millimetres and measured less set out; without: points not measured; unknown: measured ones no point has
     */
    function compare(points, mapped, list, tolerance) {
      const c = columnsOf(list.columns);
      if (!c) throw new Error(D.t('setout.back.err'));
      const measured = new Map();
      for (const r of list.rows) { const k = key(r[c.no]); const a = numberOf(r[c.a]); const b = numberOf(r[c.b]); if (k && Number.isFinite(a) && Number.isFinite(b)) measured.set(k, [a, b, c.z >= 0 ? numberOf(r[c.z]) : NaN]); }
      const pairs = points.map((p, i) => { const m = mapped ? mapped[i] : null; return { p, want: m ? [m[1], m[0], m[2]] : p.at, got: measured.get(key(p.no)) }; });
      const met = pairs.filter((x) => x.got);
      const far = (turn) => met.map((x) => Math.hypot((turn ? x.got[1] : x.got[0]) - x.want[0], (turn ? x.got[0] : x.got[1]) - x.want[1])).sort((a, b) => a - b)[Math.floor(met.length / 2)];
      const swapped = !c.named && met.length > 0 && far(true) < far(false);
      const mm = (v) => Math.round(v * 1e4) / 10;
      const rows = met.map(({ p, want, got }) => {
        const g = swapped ? [got[1], got[0], got[2]] : got; const off = g.map((v, i) => mm(v - want[i])); const plan = mm(Math.hypot(g[0] - want[0], g[1] - want[1]));
        return { no: p.no, name: p.name, storey: p.storey, want, got: g, off, plan, ok: plan <= tolerance && !(Math.abs(off[2]) > tolerance) };
      });
      return { rows, without: pairs.length - met.length, unknown: measured.size - new Set(met.map((x) => key(x.p.no))).size, swapped, outside: rows.filter((r) => !r.ok).length };
    }

    /** The comparison as a table. @param {any} got compare's @param {any} table data/set-out tableOf's, for its coordinates' names @param {(key: string) => string} t */
    function tableOf(got, table, t) {
      const col = (name, type, label, unit) => ({ name, type, label, unit: unit || null });
      const [a, b, z] = table.mapped ? ['ost', 'nord', 'hojd'] : ['x', 'y', 'z']; const word = (k) => t('setout.col.' + k);
      const columns = [col('punkt', 'text', word('punkt')), col('namn', 'text', word('namn')), col('vaning', 'text', word('vaning')),
        ...[a, b, z].map((k) => col(k, 'number', word(k), 'm')), ...[a, b, z].map((k) => col('matt_' + k, 'number', t('setout.back.measured', { col: word(k) }), 'm')),
        ...[a, b, z].map((k) => col('avvikelse_' + k, 'number', t('setout.back.off', { col: word(k) }), 'mm')), col('avvikelse_plan', 'number', t('setout.back.plan'), 'mm'), col('inom', 'boolean', t('setout.back.within'))];
      const own = (v) => (Number.isFinite(v) ? v : null);
      return { columns, rows: got.rows.map((r) => [r.no, r.name, r.storey, ...r.want.map(own), ...r.got.map(own), ...r.off.map(own), r.plan, r.ok]) };
    }

    /** A list of the workspace, its rows in its columns' order. @param {string} id */
    async function read(id) {
      const { engine, columns } = await datasets.ensureOpen(id);
      const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
      const r = await engine.exec(`select ${columns.map((c) => q(c.name)).join(', ')} from data limit ${MOST}`);
      return { columns, rows: r[0] ? r[0].values : [] };
    }
    return { columnsOf, candidates, compare, tableOf, read };
  });
})();
