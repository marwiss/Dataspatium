// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Räta upp* on a photo under a storey (P-2999): the four corners of something that is a rectangle, pointed at in the plan, make the
 * picture straight (data/picture-straight). The underlay stays where it was, with its middle and its scale; the picture in the dataset
 * is not changed, and *Som fotot* takes the straightening away again. ui/bearbeta/plan-underlays has the pointing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/underlay-straight', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base; const say = (key, params) => t('model.plan.underlays.straight.' + key, params);
    /** Only a photo is seen askew: a page and a drawing are straight as they are. @param {any} item */
    const can = (item) => item.kind === 'image';
    /** The panel while the corners are pointed at. @param {any} c {item, own} @param {{apply: () => void, back: () => void, cancel: () => void}} o */
    const panel = (c, o) => h('div', { class: 'dm-stack-sm', 'data-plan-underlay-straight-panel': '' },
      h('p', { class: 'dm-help dm-xs', text: say('hint') }), h('p', { class: 'dm-small', role: 'status', 'data-plan-underlay-straight-n': String(c.own.length), text: say('n', { n: i18n.formatNumber(c.own.length) }) }),
      h('div', { class: 'dm-row-wrap' },
        basic.button({ label: say('apply'), icon: 'check', size: 'sm', disabled: c.own.length === 4 ? null : '', title: say('apply.tip'), 'data-plan-underlay-straight-apply': '', onClick: o.apply }),
        c.item.corners ? basic.button({ label: say('back'), icon: 'undo-2', size: 'sm', variant: 'ghost', title: say('back.tip'), 'data-plan-underlay-straight-back': '', onClick: o.back }) : null,
        basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: say('cancel.tip'), onClick: o.cancel })));
    return { can, panel };
  });
})();
