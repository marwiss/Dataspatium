// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The layers of an IFC5 model in the inspector of the graph view and its 3D part (P-802): each layer on or off and in its place, what the
 * layers disagree on, and, for the node chosen, which layer says what. Layers that say different things is how the form is meant to be
 * used, and the order decides; two persons who change the same thing in one layer is another matter, told when a change is taken
 * in (data/ifcx-store addChange), and is never shown here as a disagreement.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ifcx-panel', ['ui/base', 'ui/basic', 'ui/bearbeta/ifcx-words'], (base, basic, words) => {
    const { h, t, i18n } = base;
    /** The most disagreements that are listed; the rest are counted. */
    const MOST = 50;
    const short = (text) => (text.length > 80 ? text.slice(0, 80) + '…' : text);
    /** What a layer says, in words. @param {{kind: string, value?: any, size?: number, called?: string}} o */
    const inWords = (o) => (o.kind === 'delete' ? t('ifcxgraph.word.delete') : o.kind === 'none' ? t('ifcxgraph.word.none') : o.size ? t('ifcxgraph.large', { size: i18n.formatBytes(o.size) }) : short(o.called || words.valueOf(o.value)));

    /**
     * The section with the layers, weakest first as they were laid.
     * @param {{layers: any[], disagreements: any[], busy: boolean, me: string, onArrange: (next: Array<{nr: number, off: boolean}>, key: string) => void}} o
     */
    function layersSection(o) {
      const { layers } = o; const now = () => layers.map((x) => ({ nr: x.nr, off: x.off }));
      const lit = layers.filter((x) => !x.off).length;
      const called = base.apart(layers.map((x) => x.name));
      const row = (x, i) => {
        // A file says when it was written; of a change that was sent, only when it was received counts.
        const name = x.name; const c = x.change; const when = c.base ? c.received : c.time; const against = o.disagreements.filter((d) => d.layer === x.nr).length;
        const press = (key, label, icon, more, change) => basic.button(Object.assign({ label, icon, 'icon-only': true, size: 'sm', variant: 'ghost', title: label, 'data-ifcx-key': `${key}-${x.nr}`, onClick: () => { if (!o.busy) { const next = now(); change(next); o.onArrange(next, `${key}-${x.nr}`); } } }, more));
        const only = !x.off && lit === 1;
        return h('li', { class: 'dm-list-item dm-list-item-static', 'data-ifcx-layer': String(x.nr), 'data-off': x.off ? '' : null },
          press('eye', t(only ? 'ifcxgraph.layer.only' : x.off ? 'ifcxgraph.layer.on' : 'ifcxgraph.layer.off', { name }), x.off ? 'eye-off' : 'eye', { pressed: String(!x.off), disabled: only ? '' : null }, (next) => { next[i].off = !next[i].off; }),
          h('span', { class: 'dm-list-main' }, h('span', { title: c.file && c.file !== name ? `${name} (${c.file})` : name }, called[i]),
            h('span', { class: 'dm-list-sub', text: [x.off ? t('ifcxgraph.layer.isoff') : '', when && !Number.isNaN(Date.parse(when)) ? i18n.formatDate(when) : '', c.author && c.author === o.me ? t('ifcxgraph.you') : c.author, t('ifcxgraph.entries.n', { n: i18n.formatNumber(x.entries) }), against ? t('ifcxgraph.layer.against', { n: i18n.formatNumber(against) }) : ''].filter(Boolean).join(' · ') })),
          layers.length > 1 ? press('up', t('ifcx.layers.up', { name }), 'arrow-up', { disabled: i ? null : '' }, (next) => { next.splice(i - 1, 0, ...next.splice(i, 1)); }) : null,
          layers.length > 1 ? press('down', t('ifcx.layers.down', { name }), 'arrow-down', { disabled: i < layers.length - 1 ? null : '' }, (next) => { next.splice(i + 1, 0, ...next.splice(i, 1)); }) : null);
      };
      return { id: 'layers', title: t('ifcxgraph.field.layers'), tip: t('ifcxgraph.layers.tip'), content: h('ul', { class: 'dm-list', 'data-ifcx-graph-layers': String(layers.length) }, layers.map(row)) };
    }

    /**
     * What the layers that are on disagree on, each with what holds and what it goes before; a press chooses the node. Null when they agree.
     * @param {{layers: any[], disagreements: any[], onNode: (path: string) => void}} o
     */
    function againstSection(o) {
      const list = o.disagreements;
      if (!list.length) return null;
      const idOf = (nr) => (o.layers.find((x) => x.nr === nr) || { name: String(nr) }).name;
      return { id: 'against', title: t('ifcxgraph.against', { n: i18n.formatNumber(list.length) }), tip: t('ifcxgraph.against.tip'), content: [
        h('div', { class: 'dm-list', 'data-ifcx-against': String(list.length) }, list.slice(0, MOST).map((d) => h('button', { type: 'button', class: 'dm-list-item', 'data-ifcx-against-path': d.path, onclick: () => o.onNode(d.path) },
          h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', title: d.name, text: `${d.node || d.path}: ${words.nameOf(d.name)}` }),
            h('span', { class: 'dm-list-sub', text: t('ifcxgraph.against.row', { over: idOf(d.layer), says: inWords(d.says), under: idOf(d.below), said: inWords(d.said) }) }))))),
        list.length > MOST ? h('p', { class: 'dm-help dm-small', text: t('ifcxgraph.against.more', { n: i18n.formatNumber(list.length - MOST) }) }) : null] };
    }

    /**
     * Which layer says what of a node: a name that several layers speak of with each one's word, the one that holds first, and of the rest
     * how many each layer says alone. Null in a model with one layer.
     * @param {{layers: any[], opinions: any[]}} o what the store says of the node, weakest first
     */
    function wordsSection(o) {
      if (o.layers.length < 2 || !o.opinions.length) return null;
      const byName = new Map();
      for (const x of o.opinions) {
        const key = JSON.stringify([x.part, x.name]);
        if (!byName.has(key)) byName.set(key, { part: x.part, name: x.name, words: new Map() });
        // A layer's last word is what it says.
        const spoken = byName.get(key).words; spoken.delete(x.layer); spoken.set(x.layer, x);
      }
      const idOf = (nr) => (o.layers.find((x) => x.nr === nr) || { name: String(nr) }).name;
      const alone = new Map(); const items = []; const names = o.opinions.filter((x) => x.part === 'attributes').map((x) => x.name);
      for (const { part, name, words: spoken } of byName.values()) {
        const said = Array.from(spoken.values()).reverse();
        if (said.length < 2 && !said[0].off) { alone.set(said[0].layer, (alone.get(said[0].layer) || 0) + 1); continue; }
        const holds = said.find((x) => !x.off && x.kind !== 'none');
        items.push({ tip: part === 'attributes' ? name : undefined, label: part === 'attributes' ? words.nameOf(name, names) : t('ifcxgraph.part', { name }), value: said.map((x) => t(x === holds ? 'ifcxgraph.word.holds' : x.off ? 'ifcxgraph.word.off' : 'ifcxgraph.word.under', { layer: idOf(x.layer), value: inWords(x) })).join('\n') });
      }
      for (const x of o.layers) if (alone.has(x.nr)) items.push({ label: t('ifcxgraph.words.alone', { layer: x.name }), value: t('ifcxgraph.words.n', { n: alone.get(x.nr) }) });
      const kv = /** @type {any} */ (h('dm-kv', { class: 'dm-kv-lines', 'data-ifcx-words': '' }));
      kv.items = items;
      return { id: 'words', title: t('ifcxgraph.words'), tip: t('ifcxgraph.words.tip'), content: kv };
    }
    return { layersSection, againstSection, wordsSection };
  });
})();
