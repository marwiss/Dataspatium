// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A SQLite file that lies on a server, read a page at a time through a function that reads a span of bytes (an HTTP range on
 * the page, F515 c, PLAN 27): Lantmäteriet's topographic map is one GeoPackage of about 150 GB, of which a view needs a few
 * hundred kilobytes. Only what a lookup needs is read: the header and the schema, the small tables of a GeoPackage in full, and
 * for a tile the path down the index on (zoom_level, tile_column, tile_row) and down the table to its row, with the row's
 * overflow pages read together when they lie in a run. Pages are kept, at most MAX_PAGES of them, so that the upper levels of the
 * trees are read once a session. Read-only, without SQL: the file format's b-trees, records and overflow chains as
 * https://www.sqlite.org/fileformat2.html describes them. Nothing here contacts the net; the caller's `read` does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/sqlite-ranges', [], () => {
    const MAGIC = 'SQLite format 3';
    /** Pages kept per file, newest used last. */
    const MAX_PAGES = 4096;
    /** Bytes read at the start: the header and, for any page size up to 64 KiB, the first page. */
    const FIRST = 65536;
    const LEAF_TABLE = 13; const INNER_TABLE = 5; const LEAF_INDEX = 10; const INNER_INDEX = 2;
    const utf8 = new TextDecoder();

    /** A varint at `at`: [value, length]. Up to 2^53 exactly, which rowids and sizes stay below. @param {Uint8Array} b @param {number} at */
    function varint(b, at) {
      let v = 0;
      for (let i = 0; i < 8; i++) {
        const c = b[at + i];
        v = v * 128 + (c & 0x7f);
        if (!(c & 0x80)) return [v, i + 1];
      }
      return [v * 256 + b[at + 8], 9];
    }
    const u16 = (b, at) => (b[at] << 8) | b[at + 1];
    const u32 = (b, at) => ((b[at] << 24) >>> 0) + (b[at + 1] << 16) + (b[at + 2] << 8) + b[at + 3];
    /** A big-endian two's-complement integer of `len` bytes. */
    function int(b, at, len) {
      let v = 0;
      for (let i = 0; i < len; i++) v = v * 256 + b[at + i];
      return len && b[at] & 0x80 ? v - 2 ** (8 * len) : v;
    }
    const SIZES = [0, 1, 2, 3, 4, 6, 8];
    /**
     * A record's values: null, numbers, text and blobs (Uint8Array views into the payload).
     * @param {Uint8Array} p the whole payload @returns {any[]}
     */
    function record(p) {
      const [size, n] = varint(p, 0);
      const types = [];
      for (let at = n; at < size;) { const [t, k] = varint(p, at); types.push(t); at += k; }
      const out = [];
      let at = size;
      for (const t of types) {
        if (t === 0) out.push(null);
        else if (t <= 6) { out.push(int(p, at, SIZES[t])); at += SIZES[t]; }
        else if (t === 7) { out.push(new DataView(p.buffer, p.byteOffset + at, 8).getFloat64(0)); at += 8; }
        else if (t === 8 || t === 9) out.push(t - 8);
        else if (t >= 12) {
          const len = Math.floor((t - 12) / 2);
          const v = p.subarray(at, at + len);
          out.push(t % 2 ? utf8.decode(v) : v);
          at += len;
        } else throw new Error('sqlite-ranges: reserved serial type ' + t);
      }
      return out;
    }
    /** -1, 0 or 1 for two keys of numbers and text, compared value by value over the shorter. */
    function compare(a, b) {
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const x = a[i]; const y = b[i];
        if (x === y) continue;
        if (x === null) return -1;
        if (y === null) return 1;
        if (typeof x === 'number' && typeof y !== 'number') return -1;
        if (typeof y === 'number' && typeof x !== 'number') return 1;
        return x < y ? -1 : 1;
      }
      return 0;
    }

    /**
     * The names of a table's columns, in order, and which one is the rowid's alias (INTEGER PRIMARY KEY), from its CREATE TABLE;
     * also the column lists of its UNIQUE and PRIMARY KEY constraints in the order SQLite numbers their automatic indexes.
     * @param {string} sql @returns {{columns: string[], rowid: number, keys: string[][]}}
     */
    function tableShape(sql) {
      const open = sql.indexOf('('); const close = sql.lastIndexOf(')');
      const body = open >= 0 && close > open ? sql.slice(open + 1, close) : '';
      const parts = []; let depth = 0; let quote = ''; let cur = '';
      for (const ch of body) {
        if (quote) { cur += ch; if (ch === quote) quote = ''; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { quote = ch; cur += ch; continue; }
        if (ch === '[') { quote = ']'; cur += ch; continue; }
        if (ch === '(') depth++;
        if (ch === ')') depth--;
        if (ch === ',' && !depth) { parts.push(cur.trim()); cur = ''; } else cur += ch;
      }
      if (cur.trim()) parts.push(cur.trim());
      const bare = (s) => s.trim().replace(/^["`[]|["`\]]$/g, '');
      const listOf = (s) => { const m = /\(([^)]*)\)/.exec(s); return m ? m[1].split(',').map((x) => bare(x.trim().split(/\s+/)[0])) : []; };
      const columns = []; const keys = []; let rowid = -1;
      for (const part of parts) {
        if (/^(constraint\b[^(]*?)?\s*(primary\s+key|unique)\s*\(/i.test(part)) { keys.push(listOf(part)); continue; }
        if (/^(constraint|check|foreign)\b/i.test(part)) continue;
        const m = /^("[^"]+"|`[^`]+`|\[[^\]]+\]|\S+)\s*(.*)$/s.exec(part);
        if (!m) continue;
        const name = bare(m[1]); const rest = m[2];
        if (/^integer\s+primary\s+key\b/i.test(rest) && !/\bdesc\b/i.test(rest)) rowid = columns.length;
        else if (/\b(primary\s+key|unique)\b/i.test(rest)) keys.push([name]);
        columns.push(name);
      }
      return { columns, rowid, keys };
    }

    /**
     * Open a SQLite file through `read`.
     * @param {(offset: number, length: number) => Promise<Uint8Array>} read the bytes [offset, offset + length), or fewer at the end
     * @returns {Promise<any>} the reader: {pageSize, pages, stats: {requests, bytes}, schema(), scan(table), find(index, key),
     *   row(table, rowid), tiles(table?)}
     */
    async function open(read) {
      const stats = { requests: 0, bytes: 0 };
      const get = async (offset, length) => { stats.requests++; const b = await read(offset, length); stats.bytes += b.byteLength; return b; };
      const head = await get(0, FIRST);
      if (head.byteLength < 100 || utf8.decode(head.subarray(0, 15)) !== MAGIC) throw new Error('sqlite-ranges: not a SQLite file');
      const pageSize = u16(head, 16) === 1 ? 65536 : u16(head, 16);
      const usable = pageSize - head[20];
      const pages = u32(head, 28);
      if (pageSize < 512 || head.byteLength < Math.min(pageSize, FIRST)) throw new Error('sqlite-ranges: a short first page');
      /** @type {Map<number, Uint8Array|Promise<Uint8Array>>} */
      const kept = new Map();
      kept.set(1, head.slice(0, pageSize));
      // The rest of the first read, when the pages are small: those that follow page 1 (often the schema's and small tables').
      for (let n = 2; n * pageSize <= head.byteLength && n <= 16; n++) kept.set(n, head.slice((n - 1) * pageSize, n * pageSize));

      /** One page, read once and kept. @param {number} n @returns {Promise<Uint8Array>} */
      function page(n) {
        if (!(n >= 1)) return Promise.reject(new Error('sqlite-ranges: no page ' + n));
        const have = kept.get(n);
        if (have) { kept.delete(n); kept.set(n, have); return Promise.resolve(have); }
        const p = get((n - 1) * pageSize, pageSize).then((b) => {
          if (b.byteLength < pageSize) throw new Error('sqlite-ranges: page ' + n + ' cut short');
          kept.set(n, b);
          while (kept.size > MAX_PAGES) kept.delete(kept.keys().next().value);
          return b;
        }, (err) => { kept.delete(n); throw err; });
        kept.set(n, p);
        return p;
      }
      /** The header of a b-tree page. */
      function shape(b, n) {
        const at = n === 1 ? 100 : 0;
        const type = b[at];
        const inner = type === INNER_TABLE || type === INNER_INDEX;
        const cells = u16(b, at + 3);
        const ptrs = at + (inner ? 12 : 8);
        return { type, inner, cells, right: inner ? u32(b, at + 8) : 0, cell: (i) => u16(b, ptrs + 2 * i) };
      }
      /**
       * A cell's whole payload, starting at `at` with `size` bytes, its overflow chain read in runs.
       * @param {Uint8Array} b @param {number} at @param {number} size @param {boolean} table
       */
      async function payload(b, at, size, table) {
        const X = table ? usable - 35 : Math.floor(((usable - 12) * 64) / 255) - 23;
        if (size <= X) return b.subarray(at, at + size);
        const M = Math.floor(((usable - 12) * 32) / 255) - 23;
        const K = M + ((size - M) % (usable - 4));
        const local = K <= X ? K : M;
        const out = new Uint8Array(size);
        out.set(b.subarray(at, at + local), 0);
        let filled = local; let next = u32(b, at + local);
        // The overflow pages, read as one run from the first onwards; a page outside the run starts a new one.
        let run = null; let runStart = 0;
        while (filled < size) {
          if (!next) throw new Error('sqlite-ranges: an overflow chain ends early');
          if (!run || next < runStart || next >= runStart + run.byteLength / pageSize) {
            const count = Math.ceil((size - filled) / (usable - 4));
            run = await get((next - 1) * pageSize, count * pageSize);
            runStart = next;
            if (run.byteLength < pageSize) throw new Error('sqlite-ranges: overflow page ' + next + ' cut short');
          }
          const off = (next - runStart) * pageSize;
          const take = Math.min(usable - 4, size - filled);
          out.set(run.subarray(off + 4, off + 4 + take), filled);
          filled += take;
          next = u32(run, off);
        }
        return out;
      }
      /** The rows of a table b-tree, in rowid order: [{rowid, values}]. For small tables only. @param {number} root */
      async function scanTree(root) {
        const rows = [];
        const walk = async (n) => {
          const b = await page(n); const s = shape(b, n);
          if (s.type === LEAF_TABLE) {
            for (let i = 0; i < s.cells; i++) {
              let at = s.cell(i);
              const [size, k1] = varint(b, at); at += k1;
              const [rowid, k2] = varint(b, at); at += k2;
              rows.push({ rowid, values: record(await payload(b, at, size, true)) });
            }
          } else if (s.type === INNER_TABLE) {
            for (let i = 0; i < s.cells; i++) await walk(u32(b, s.cell(i)));
            await walk(s.right);
          } else throw new Error('sqlite-ranges: page ' + n + ' is no table page');
        };
        await walk(root);
        return rows;
      }
      /** The row with a rowid in a table b-tree, or null. @param {number} root @param {number} rowid */
      async function rowIn(root, rowid) {
        for (let n = root; ;) {
          const b = await page(n); const s = shape(b, n);
          if (s.type === LEAF_TABLE) {
            let lo = 0; let hi = s.cells - 1;
            while (lo <= hi) {
              const mid = (lo + hi) >> 1;
              let at = s.cell(mid);
              const [size, k1] = varint(b, at); at += k1;
              const [id, k2] = varint(b, at); at += k2;
              if (id === rowid) return record(await payload(b, at, size, true));
              if (id < rowid) lo = mid + 1; else hi = mid - 1;
            }
            return null;
          }
          if (s.type !== INNER_TABLE) throw new Error('sqlite-ranges: page ' + n + ' is no table page');
          // The first cell whose key is at least the rowid has it on its left; past them all, the right-most child.
          let lo = 0; let hi = s.cells;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (varint(b, s.cell(mid) + 4)[0] < rowid) lo = mid + 1; else hi = mid; }
          n = lo < s.cells ? u32(b, s.cell(lo)) : s.right;
        }
      }
      /** The first entry of an index b-tree whose leading values equal `key`, or null. @param {number} root @param {any[]} key */
      async function findIn(root, key) {
        for (let n = root; ;) {
          const b = await page(n); const s = shape(b, n);
          if (s.type !== LEAF_INDEX && s.type !== INNER_INDEX) throw new Error('sqlite-ranges: page ' + n + ' is no index page');
          const entry = async (i) => {
            let at = s.cell(i) + (s.inner ? 4 : 0);
            const [size, k] = varint(b, at); at += k;
            return record(await payload(b, at, size, false));
          };
          // The first entry at least the key: equal, it is the one (an inner page's entries are entries too); else go down left of it.
          let lo = 0; let hi = s.cells;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (compare(await entry(mid), key) < 0) lo = mid + 1; else hi = mid; }
          if (lo < s.cells) { const e = await entry(lo); if (compare(e, key) === 0) return e; }
          if (!s.inner) return null;
          n = lo < s.cells ? u32(b, s.cell(lo)) : s.right;
        }
      }

      /** @type {Promise<any[]>|null} */ let schemaRead = null;
      /** The schema: [{type, name, table, root, sql}]. */
      function schema() {
        if (!schemaRead) schemaRead = scanTree(1).then((rows) => rows.map((r) => ({ type: r.values[0], name: r.values[1], table: r.values[2], root: r.values[3], sql: r.values[4] || '' })));
        return schemaRead;
      }
      /** A table of the schema with its shape, or an error. @param {string} name */
      async function tableOf(name) {
        const t = (await schema()).find((x) => x.type === 'table' && String(x.name).toLowerCase() === String(name).toLowerCase());
        if (!t) throw new Error('sqlite-ranges: no table ' + name);
        return Object.assign({}, t, tableShape(t.sql));
      }
      /** Rows as objects by column name, the rowid's alias filled in. */
      const named = (t, values, rowid) => { const o = {}; t.columns.forEach((c, i) => { o[c] = i === t.rowid ? rowid : values[i] === undefined ? null : values[i]; }); return o; };
      /** A whole (small) table as objects. @param {string} name */
      async function scan(name) {
        const t = await tableOf(name);
        return (await scanTree(t.root)).map((r) => named(t, r.values, r.rowid));
      }
      /** One row of a table by rowid, as an object, or null. @param {string} name @param {number} rowid */
      async function row(name, rowid) {
        const t = await tableOf(name);
        const values = await rowIn(t.root, rowid);
        return values ? named(t, values, rowid) : null;
      }
      /**
       * The index of a table whose leading columns are `columns`: an index made with CREATE INDEX, or the automatic one of a
       * UNIQUE or PRIMARY KEY constraint. @param {string} name @param {string[]} columns
       */
      async function indexOn(name, columns) {
        const t = await tableOf(name);
        const all = (await schema()).filter((x) => x.type === 'index' && String(x.table).toLowerCase() === String(t.name).toLowerCase());
        const lower = columns.map((c) => c.toLowerCase());
        const leads = (list) => lower.every((c, i) => String(list[i] || '').toLowerCase() === c);
        for (const ix of all) {
          let list;
          if (ix.sql) list = tableShape('(' + (/\(([^)]*)\)\s*(where\b.*)?$/is.exec(ix.sql) || ['', ''])[1] + ')').columns;
          else { const m = /_(\d+)$/.exec(String(ix.name)); list = m ? t.keys[Number(m[1]) - 1] || [] : []; }
          if (leads(list)) return { name: ix.name, root: ix.root, columns: list };
        }
        return null;
      }
      /** The row of a table whose indexed columns hold `key`, through the index, or null. */
      async function find(name, ix, key) {
        const e = await findIn(ix.root, key);
        if (!e) return null;
        return row(name, e[e.length - 1]);
      }

      /**
       * A GeoPackage's tiles: the table (the first of gpkg_contents with data_type tiles, or the one named), its tile matrix set
       * and matrices, and `tile(zoom, column, row)`, the tile's bytes or null.
       * @param {string} [table]
       */
      async function tiles(table) {
        const contents = (await scan('gpkg_contents')).filter((c) => c.data_type === 'tiles');
        const chosen = table ? contents.find((c) => c.table_name === table) : contents[0];
        if (!chosen) throw new Error('sqlite-ranges: no tiles' + (table ? ' in ' + table : ''));
        const name = chosen.table_name;
        const set = (await scan('gpkg_tile_matrix_set')).find((x) => x.table_name === name);
        if (!set) throw new Error('sqlite-ranges: no tile matrix set for ' + name);
        const matrices = (await scan('gpkg_tile_matrix')).filter((m) => m.table_name === name)
          .map((m) => ({ zoom: m.zoom_level, width: m.matrix_width, height: m.matrix_height, tileWidth: m.tile_width, tileHeight: m.tile_height, px: m.pixel_x_size, py: m.pixel_y_size }))
          .sort((a, b) => a.zoom - b.zoom);
        const ix = await indexOn(name, ['zoom_level', 'tile_column', 'tile_row']);
        if (!ix) throw new Error('sqlite-ranges: no index on the tiles of ' + name);
        return {
          table: name, srsId: set.srs_id, box: [set.min_x, set.min_y, set.max_x, set.max_y], matrices,
          /** @param {number} zoom @param {number} column @param {number} row @returns {Promise<Uint8Array|null>} */
          async tile(zoom, column, row) {
            const r = await find(name, ix, [zoom, column, row]);
            return r && r.tile_data instanceof Uint8Array ? r.tile_data : null;
          },
        };
      }

      return { pageSize, pages, stats, schema, scan, row, indexOn, find, tiles };
    }

    return { MAX_PAGES, FIRST, varint, record, compare, tableShape, open };
  });
})();
