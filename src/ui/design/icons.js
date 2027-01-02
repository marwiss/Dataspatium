// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * <dm-icon name="search" size="16"> renders a Lucide icon (ISC licence, vendor/lucide), or one of the app's own glyphs, as inline SVG.
 * Icons are embedded as text assets and parsed once per name. Icons are decorative by default
 * (aria-hidden); pass `label` to make one meaningful to screen readers.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/icons', [], () => {
    /** @type {Map<string, Promise<SVGElement|null>>} */
    const cache = new Map();
    const parser = new DOMParser();
    /**
     * The app's own glyphs, drawn in the Lucide style (24 px grid, 2 px stroke). `dataspatium` is the mark:
     * Lucide's stacked sheets ("layers") with the left corner of each sheet cut off, so that together they form
     * a D; centred, with the original space between the sheets. `brick-in` a hole in a wall bricked up, `draw-status` a part half standing and half drawn; `guide-line` is a dash-dotted line, as one is drawn; `flat-repeat` a flat's plan with a copy behind it; `flat-in` a flat's plan with an arrow into it; `road-marking` a road with its dashes, `track-sleepers` a track from above, `track-turnout` a track that another leaves, `road-cut` a road cut across, `road-redraw` a road whose edge moves out, `road-sign` a board on its post beside a road, `road-junction` a road that comes into another with rounded corners, `space-line` a line in space over the ground, `survey-point` a point measured under a prism on its pole, with two more on the ground, `swept-path` the two edges a vehicle takes in a bend, `house-size` a house over its dimension, `wall-size` a wall under two, `wall-outlet` an outlet's symbol on a wall, `pipe-sleeve` a pipe in its insulation, `free-around` an object with the space kept free around it (Lucide's `scan` with a box in it).
     */
    const OWN = {
      'type-place': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3h7v7H3z" /><path d="M14 14h7v7h-7z" /><path d="M14 6.5h3.5V10" /><path d="m15 8.5 2.5 2.5L20 8.5" /></svg>',
      'brick-in': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h18v16H3z" /><path d="M8 8h8v8H8z" /><path d="M8 12h8" /><path d="M12 8v4" /></svg>',
      'stud-wall': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4h18" /><path d="M3 20h18" /><path d="M5 4v16" /><path d="M12 4v16" /><path d="M19 4v16" /></svg>',
      'draw-status': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4H4v16h8z" /><path d="M16 4h4v3" /><path d="M20 11v2" /><path d="M20 17v3h-4" /></svg>',
      'text-size': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2 19 3.5-8L9 19" /><path d="M3.3 16h4.4" /><path d="m11 19 5.5-14L22 19" /><path d="M13 14h7" /></svg>',
      'swept-path': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21C4 10 10 4 21 4" /><path d="M12 21c0-5 4-9 9-9" /><path d="M8 21h.01" /><path d="M10 13h.01" /><path d="M15 9h.01" /><path d="M20 8h.01" /></svg>',
      'track-turnout': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v18" /><path d="M8 21c0-7 3-10 10-16" /><path d="M4 18h8" /><path d="M4 13h10" /></svg>',
      'track-sleepers': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v18" /><path d="M16 3v18" /><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /></svg>',
      'road-marking': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 21" /><path d="m16 3 4 18" /><path d="M12 4v3" /><path d="M12 11v3" /><path d="M12 18v3" /></svg>',
      'road-cut': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 3 6.6 8" /><path d="M5.4 15 4 21" /><path d="m16.5 3 .9 5" /><path d="m18.6 15 1.4 6" /><path d="M2 11.5h20" /></svg>',
      'road-redraw': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3v18" /><path d="M10 21v-5c0-5 8-5 8-13" /><path d="M13 18h8" /><path d="m18 15 3 3-3 3" /></svg>',
      'road-sign': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="7" r="4.5" /><path d="M9 11.5V21" /><path d="M6 21h6" /><path d="M20 3l1 18" /></svg>',
      'road-junction': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18" /><path d="M3 13c4 0 5 3 5 8" /><path d="M21 13c-4 0-5 3-5 8" /></svg>',
      'space-line': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4 8 8 5 8-9" /><path d="M4 12v8" /><path d="M12 17v3" /><path d="M20 8v12" /></svg>',
      'survey-point': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 3.5 3.5L12 9 8.5 5.5z" /><path d="M12 9v11" /><path d="M9 20h6" /><path d="M4 20h.01" /><path d="M20 20h.01" /></svg>',
      'pipe-sleeve': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="16" rx="2" /><path d="M2 9h4" /><path d="M2 15h4" /><path d="M18 9h4" /><path d="M18 15h4" /><path d="m10 14 4-4" /></svg>',
      'free-around': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2" /><path d="M17 3h2a2 2 0 0 1 2 2v2" /><path d="M21 17v2a2 2 0 0 1-2 2h-2" /><path d="M7 21H5a2 2 0 0 1-2-2v-2" /><rect x="8" y="8" width="8" height="8" rx="1" /></svg>',
      'house-size': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 15V9l7-6 7 6v6z" /><path d="M3 20h18" /><path d="m5 18-2 2 2 2" /><path d="m19 18 2 2-2 2" /></svg>',
      'flat-repeat': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3h11v11H3z" /><path d="M3 9h4" /><path d="M10 14V9" /><path d="M18 10h3v11H10v-3" /></svg>',
      'flat-in': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 7V3h11v18H10v-4" /><path d="M16 3v6h5" /><path d="M3 12h11" /><path d="m11 9 3 3-3 3" /></svg>',
      'wall-outlet': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18" /><path d="M12 21v-6" /><path d="M4 7a8 8 0 0 0 16 0" /></svg>',
      'wall-size': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16h18v5H3z" /><path d="M3 4h18" /><path d="M3 2v4" /><path d="M21 2v4" /><path d="M3 11h18" /><path d="M3 9v4" /><path d="M9 9v4" /><path d="M15 9v4" /><path d="M21 9v4" /></svg>',
      'guide-line': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 21 3-3" /><path d="M9 15h.01" /><path d="m11.5 12.5 1-1" /><path d="M15 9h.01" /><path d="m18 6 3-3" /></svg>',
      dataspatium: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.33 2.18a2 2 0 0 0-1.66 0L5.23 3.75 Q4.5 4.08 4.5 4.88 L4.5 9.12 Q4.5 9.92 5.23 10.25 L8.68 11.82a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="M4.5 13.12 L4.5 14.12 Q4.5 14.92 5.23 15.25 L8.68 16.82 a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 19.5 12"/><path d="M4.5 18.12 L4.5 19.12 Q4.5 19.92 5.23 20.25 L8.68 21.82 a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 19.5 17"/></svg>',
    };

    /** @param {string} name @returns {Promise<SVGElement|null>} */
    function loadIcon(name) {
      let p = cache.get(name);
      if (!p) {
        p = (OWN[name] ? Promise.resolve(OWN[name]) : D.assets.loadText(`lucide/icons/${name}.svg`)).then((text) => {
          const doc = parser.parseFromString(text, 'image/svg+xml');
          const svg = doc.documentElement;
          if (!(svg instanceof SVGElement) || svg.nodeName !== 'svg') return null;
          svg.removeAttribute('width');
          svg.removeAttribute('height');
          svg.removeAttribute('class');
          return svg;
        }).catch((err) => { D.log('icons', 'missing icon', name, err); return null; });
        cache.set(name, p);
      }
      return p;
    }

    class DmIcon extends HTMLElement {
      static get observedAttributes() { return ['name', 'size', 'label']; }
      connectedCallback() { this.render(); }
      attributeChangedCallback() { if (this.isConnected) this.render(); }
      async render() {
        const name = this.getAttribute('name') || '';
        const size = this.getAttribute('size') || '16';
        const label = this.getAttribute('label');
        this.style.setProperty('--dm-icon-size', size + 'px');
        if (label) { this.setAttribute('role', 'img'); this.setAttribute('aria-label', label); this.removeAttribute('aria-hidden'); }
        else { this.setAttribute('aria-hidden', 'true'); this.removeAttribute('role'); }
        const svg = await loadIcon(name);
        if (this.getAttribute('name') !== name) return; // changed while loading
        this.replaceChildren();
        if (svg) this.appendChild(/** @type {SVGElement} */ (svg.cloneNode(true)));
      }
    }
    if (!customElements.get('dm-icon')) customElements.define('dm-icon', DmIcon);

    /** Programmatic helper: `icon('search', 16)` returns a <dm-icon>. */
    function icon(name, size, label) {
      const el = document.createElement('dm-icon');
      el.setAttribute('name', name);
      if (size) el.setAttribute('size', String(size));
      if (label) el.setAttribute('label', label);
      return el;
    }
    return { icon, loadIcon, own: Object.keys(OWN) };
  });
})();
