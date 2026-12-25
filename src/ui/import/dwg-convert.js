// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A DWG drawing chosen in Inhämta (P-493). The app reads DXF, not DWG: no library under a licence it may use reads DWG. The card says
 * so, and offers the user's own converter through the bridge (api/bridge convert, a bridge started with --dwg-converter): on the
 * press of its button each DWG is sent to the bridge on this computer and the DXF that comes back goes on as the file chosen. The
 * app never names the program. Without a bridge, or with one that has no converter, the card says how to get there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/import/dwg-convert', ['ui/base', 'ui/basic', 'api/bridge'], (base, basic, bridge) => {
    const { h, t } = base;
    /** What the bridge takes (tools/db_bridge.py Converter). */
    const MAX_BYTES = 256 * 1024 * 1024;
    /** @param {File} f */
    const isDwg = (f) => /\.dwg$/i.test(f.name);

    /**
     * The files with each DWG turned into DXF, one at a time.
     * @param {File[]} files @returns {Promise<{files: File[], notes: string[]}>} notes: a converter that ended with an error code of its own
     */
    async function convert(files) {
      const out = [];
      const notes = [];
      for (const f of files) {
        if (!isDwg(f)) { out.push(f); continue; }
        if (f.size > MAX_BYTES) throw new Error(t('import.dwg.large', { name: f.name, mb: MAX_BYTES / 1048576 }));
        const bytes = new Uint8Array(await f.arrayBuffer());
        if (!/^AC10\d\d$/.test(String.fromCharCode(...bytes.subarray(0, 6)))) throw new Error(t('import.dwg.not', { name: f.name }));
        const r = await bridge.convertDwg(bytes);
        if (r.code) notes.push(t('import.dwg.code', { name: f.name, code: r.code }));
        out.push(new File([r.bytes], f.name.replace(/\.dwg$/i, '.dxf'), { type: 'image/vnd.dxf' }));
      }
      return { files: out, notes };
    }

    /**
     * The card in place of the drop zone's error.
     * @param {{files: File[], onDone: (files: File[], notes: string[]) => void, onBack: () => void, onBridge: () => void}} o
     * @returns {{el: HTMLElement, refresh: () => void}} refresh: the bridge may have been connected meanwhile
     */
    function card(o) {
      const dwg = o.files.filter(isDwg);
      const el = h('div', { class: 'dm-card dm-stack-sm', 'data-dwg-card': '' });
      let busy = false;
      let error = '';
      function draw() {
        const can = bridge.canConvert();
        const step = !bridge.isConnected() ? 'connect' : can === false ? 'start' : 'ready';
        base.replace(el,
          h('strong', { text: t('import.dwg.title', { n: dwg.length, name: dwg[0].name }) }),
          h('p', { class: 'dm-help', text: t('import.dwg.why') }),
          h('p', { class: 'dm-help', 'data-dwg-step': step, text: t('import.dwg.' + step) }),
          step === 'ready' ? null : h('code', { class: 'dm-list-code', text: 'python tools/db_bridge.py --dwg-converter "dwg2dxf -y -o {out} {in}"' }),
          error ? h('p', { class: 'dm-error dm-small', role: 'alert', text: error }) : null,
          h('div', { class: 'dm-row-wrap' },
            basic.button({ title: t('tip.import.back.file'), label: t('common.back'), icon: 'chevron-left', disabled: busy, onClick: o.onBack }),
            step === 'ready'
              ? basic.button({ label: t('import.dwg.convert'), icon: 'refresh-cw', variant: 'primary', title: t('import.dwg.convert.tip'), loading: busy, disabled: busy, 'data-dwg-convert': '', onClick: run })
              : basic.button({ label: t('import.dwg.bridge'), icon: 'hard-drive', title: t('import.dwg.bridge.tip'), 'data-dwg-bridge': '', onClick: o.onBridge })));
      }
      async function run() {
        if (busy) return;
        busy = true; error = ''; draw();
        try {
          const r = await convert(o.files);
          busy = false;
          if (el.isConnected) o.onDone(r.files, r.notes);
        } catch (err) { busy = false; error = String((err && err.message) || err); draw(); }
      }
      draw();
      return { el, refresh: draw };
    }

    return { isDwg, convert, card, MAX_BYTES };
  });
})();
