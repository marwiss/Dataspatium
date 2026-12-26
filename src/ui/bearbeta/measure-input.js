// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The field of a measure (P-539), one behaviour in every tool: a text field that takes a decimal comma or point, a sum and, for a
 * length, its unit (data/measure-text), shows the number in metres when it is left, steps with the arrow keys and says so when it
 * cannot be read.
 * - `field` hands a number on (`onSet`), and keeps the last good one when what is typed is refused.
 * - `wire` gives the same to a field whose form keeps the text as typed and reads it with measure-text's `valueOf`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/measure-input', ['ui/base', 'ui/overlays', 'data/measure-text', 'ui/typing'], (base, overlays, measureText, typing) => {
    const { h, t, i18n } = base;
    /** A number as the field shows it, with the language's decimal sign. @param {any} v */
    const written = (v) => String(v === null || v === undefined ? '' : v).replace('.', i18n.formatNumber(0.5).charAt(1));

    /** The arrow keys step the value, as in a field of numbers. @param {any} input @param {(v: any) => number} read @param {{step?: any, min?: any, max?: any}} limits */
    function arrows(input, read, limits) {
      const edge = (x, none) => (x === undefined || x === null || x === '' ? none : Number(x));
      input.addEventListener('keydown', (ev) => {
        const way = ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowDown' ? -1 : 0; const v = way ? read(input.value) : NaN;
        if (!Number.isFinite(v)) return;
        ev.preventDefault();
        input.value = written(Math.min(edge(limits.max, Infinity), Math.max(edge(limits.min, -Infinity), Math.round((v + way * Number(limits.step || 0.05)) * 1e6) / 1e6)));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    /**
     * A field that gives its number to `onSet`, which may answer false to refuse it.
     * @param {string} label one with "(m)" is a length and takes units; else an angle or a share, which takes a sum alone
     * @param {any} value @param {Record<string, any>} attr the field's attributes, with step, min and max for the arrows
     * @param {(v: any) => any} onSet
     * @param {{zero?: boolean|string, length?: boolean, empty?: boolean}} [o] zero: above zero (false), from zero (true, and empty is 0) or of either
     *   sign ('signed'); length: when the label does not say; empty: an empty field stays so and gives null
     */
    function field(label, value, attr, onSet, o = {}) {
      const zero = o.zero || false; const length = o.length === undefined ? /\(m\)/.test(label) : o.length;
      const limits = Object.assign({ step: '0.05' }, zero === 'signed' ? {} : { min: zero ? '0' : '0.01' }, attr); const own = Object.assign({}, attr);
      for (const k of ['step', 'min', 'max']) delete own[k];
      const read = (v) => (String(v).trim() === '' && zero ? 0 : measureText.valueOf(v, length));
      const input = /** @type {any} */ (h('dm-input', Object.assign({ label, inputmode: 'decimal', value: written(value), inline: '' }, own)));
      let kept = value;
      input.addEventListener('change', () => {
        if (o.empty && !String(input.value).trim()) { onSet(null); input.error = ''; kept = null; return; }
        const v = read(input.value);
        // A number that will not do is told apart from what is none.
        const wrong = !Number.isFinite(v) ? 'number' : !(zero === 'signed' || v > 0 || (zero && v === 0)) ? (zero ? 'negative' : 'positive') : onSet(v) === false ? 'range' : '';
        if (wrong) { refuse(input, label, t('model.edit.exact.err.' + wrong), kept); return; }
        input.error = ''; kept = v; input.value = written(v);
      });
      arrows(input, read, limits);
      return input;
    }

    /**
     * Says on the field why what was typed is not used. When the form is drawn anew, as by the click that draws with the value before,
     * the text stands there still with the reason and the value that applies (ui/typing); when the field is gone it is said beside the
     * view instead, so that nobody believes the number was taken.
     * @param {any} input @param {string} label @param {string} why @param {any} kept the value that still holds, empty for none
     */
    function refuse(input, label, why, kept) {
      const text = String(input.value).trim(); const value = written(kept); let left = 50; input.error = why;
      const now = typing.refuse(input, value, value === '' ? why : t('model.edit.exact.err.applies', { why, value }));
      const look = () => {
        if (now.dropped) return;
        if (!now.el.isConnected) { overlays.toast.show(t(value === '' ? 'model.edit.exact.err.unused.none' : 'model.edit.exact.err.unused', { field: label, text: text || '–', why, value }), { kind: 'warn' }); return; }
        if (left-- > 0 && String(now.el.value).trim() === text && now.el.error) setTimeout(look, 400);
      };
      setTimeout(look, 400);
    }

    /**
     * A field for how many: a whole number within its bounds, told when it is none.
     * @param {string} label @param {number} value @param {Record<string, any>} attr with min and max @param {(v: number) => any} onSet
     */
    function counted(label, value, attr, onSet) {
      const [least, most] = [Number(attr.min), Number(attr.max)]; let kept = value;
      const input = /** @type {any} */ (h('dm-input', Object.assign({ label, type: 'number', step: '1', value: String(value), inline: '' }, attr)));
      input.addEventListener('change', () => {
        const v = String(input.value).trim() === '' ? NaN : Number(input.value);
        if (!Number.isInteger(v) || v < least || v > most) { refuse(input, label, t('model.edit.exact.err.whole', { least: i18n.formatNumber(least), most: i18n.formatNumber(most) }), kept); return; }
        input.error = ''; kept = v; onSet(v);
      });
      return input;
    }

    /**
     * A form's own field made one of a measure; to be called before the form listens to it. Empty stays empty.
     * @param {any} input @param {{length?: boolean, step?: any, min?: any, max?: any}} [o]
     */
    function wire(input, o = {}) {
      const length = o.length !== false; const read = (v) => measureText.valueOf(v, length);
      input.value = written(input.value);
      input.addEventListener('change', () => {
        const text = String(input.value === null || input.value === undefined ? '' : input.value).trim(); const v = read(text);
        input.error = text && !Number.isFinite(v) ? t('model.edit.exact.err.number') : '';
        if (Number.isFinite(v)) input.value = written(v); else if (text) typing.refuse(input, text);
      });
      arrows(input, (v) => (String(v || '').trim() ? read(v) : 0), o);
      return input;
    }
    return { field, counted, refuse, wire, arrows, written };
  });
})();
