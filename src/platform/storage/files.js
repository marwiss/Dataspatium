// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Browser file helpers: trigger downloads and open the file picker. Both work under file://.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/files', [], () => {
    /** @param {Blob} blob @param {string} filename */
    function download(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    /**
     * @param {{accept?: string, multiple?: boolean}} [options]
     * @returns {Promise<File[]>} empty when cancelled
     */
    function pick(options = {}) {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        if (options.accept) input.accept = options.accept;
        input.multiple = !!options.multiple;
        if (options.directory) input.webkitdirectory = true;
        input.style.display = 'none';
        input.addEventListener('change', () => { resolve(Array.from(input.files || [])); input.remove(); });
        input.addEventListener('cancel', () => { resolve([]); input.remove(); });
        document.body.appendChild(input);
        input.click();
      });
    }
    /** Safe file name from a dataset name. */
    function safeName(name, ext) {
      const base = String(name || 'dataspatium').trim().replace(/:\s+/g, ' - ').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 80) || 'dataspatium';
      return ext ? `${base}.${ext}` : base;
    }
    /** A Blob as a data URL (FileReader). @param {Blob} blob @returns {Promise<string>} */
    function blobToDataUrl(blob) {
      return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
    }
    /**
     * Copy a text that may still be on its way. Safari lets a page write to the clipboard only in the click itself, so the promise goes
     * into the clipboard item at once (P-585); without clipboard items the text is waited for, as before. Rejects when neither works.
     * @param {string|Promise<string>} text @returns {Promise<void>}
     */
    async function copyText(text) {
      const coming = Promise.resolve(text);
      const board = navigator.clipboard;
      if (typeof ClipboardItem === 'function' && typeof board.write === 'function') {
        try {
          await board.write([new ClipboardItem({ 'text/plain': coming.then((s) => new Blob([s], { type: 'text/plain' })) })]);
          return;
        } catch (_err) { /* an older browser takes no promise; a text that failed is told below */ }
      }
      await board.writeText(await coming);
    }
    return { download, pick, safeName, blobToDataUrl, copyText };
  });
})();
