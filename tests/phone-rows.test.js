// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Rows that German words made too long for a phone (found on the pictures of the app in German at 390 px): the buttons of the beginner's
 * course, a page's title with a tag beside it, the plan map's head, the line under a tool and the names of the costs. Each is laid out by
 * the app's own styles in a window of 390 px, and nothing may stand outside it, be pushed out of sight or have a word broken in two.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  /** The markup in a window of 390 px with the app's styles. @param {string} html @param {(doc: Document, q: (sel: string) => any) => void} fn */
  async function phone(html, fn) {
    const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute; left:-20000px; width:390px; height:700px; border:0'; document.body.appendChild(frame);
    try {
      const doc = /** @type {Document} */ (frame.contentDocument);
      await Promise.all(Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((x) => { const l = doc.createElement('link'); l.rel = 'stylesheet'; const there = new Promise((r) => { l.onload = l.onerror = () => r(null); }); l.href = /** @type {HTMLLinkElement} */ (x).href; doc.head.appendChild(l); return there; }));
      doc.body.innerHTML = html; fn(doc, (sel) => doc.querySelector(sel));
    } finally { frame.remove(); }
  }
  /** The lines a text takes. @param {Document} doc @param {Node} node */
  const lines = (doc, node) => { const r = doc.createRange(); r.selectNodeContents(node); return new Set(Array.from(r.getClientRects()).map((x) => Math.round(x.top))).size; };
  const button = (/** @type {string} */ text) => `<dm-button><button type="button"><span class="dm-btn-label">${text}</span></button></dm-button>`;

  test('phone rows: the course\'s last button stands within its card', async (assert) => {
    await phone(`<section class="dm-floating"><div class="dm-floating-body">Text</div><div class="dm-floating-actions">${button('Zurück')}${button('Vom Kurs erledigen lassen')}${button('Weiter zum nächsten')}</div></section>`, (doc, q) => {
      const card = q('.dm-floating').getBoundingClientRect(); assert.ok(card.width > 200 && card.right <= 390, 'the styles are there');
      for (const b of Array.from(doc.querySelectorAll('button'))) { const r = b.getBoundingClientRect(); assert.ok(r.left >= card.left && r.right <= card.right, `${b.textContent}: ${r.left} to ${r.right}, the card ${card.left} to ${card.right}`); }
    });
    return 'ok';
  });

  test('phone rows: a hit in the search box is read whole, with its dataset under it (P-3219)', async (assert) => {
    const row = (/** @type {string} */ label, /** @type {string} */ sub, /** @type {string} */ group) => `<li class="dm-palette-item" role="option"><svg width="16" height="16"></svg><span class="dm-list-main"><span class="dm-truncate">${label}</span><span class="dm-list-sub dm-truncate">${sub}</span></span><span class="dm-palette-group">${group}</span></li>`;
    await phone(`<div style="width:358px"><ul class="dm-palette-list">${row('Kirunavaara gruvområde', 'kommun: Kiruna · anteckning: provet togs vid den norra infarten · nummer: 1 234', 'Provpunkter i Norrbottens län 2024')}${row('Visa alla 1 204 träffar', '', 'Provpunkter i Norrbottens län 2024')}</ul></div>`, (doc, q) => {
      assert.equal(doc.defaultView && doc.defaultView.getComputedStyle(q('.dm-palette-item')).display, 'flex', 'the styles are there');
      for (const el of Array.from(doc.querySelectorAll('.dm-truncate'))) assert.ok(el.scrollWidth <= el.clientWidth && doc.defaultView && doc.defaultView.getComputedStyle(el).whiteSpace === 'normal', `cut off: ${el.textContent}`);
      for (const li of Array.from(doc.querySelectorAll('.dm-palette-item'))) {
        const [icon, main, group] = Array.from(li.children).map((x) => x.getBoundingClientRect());
        assert.ok(group.top >= main.bottom - 1 && main.top < icon.bottom && main.width > 250, `the dataset under the hit: ${main.width} wide, ${main.bottom} and ${group.top}`); assert.ok(group.right <= 390);
      }
    });
    return 'ok';
  });

  test('phone rows: a long tag goes under the title, whose words stay whole', async (assert) => {
    await phone('<div class="dm-page-head"><h1><svg width="20" height="20"></svg>Daten exportieren <dm-badge kind="accent">Bevölkerung je Gemeinde 2024 (Schweden)</dm-badge></h1></div>', (doc, q) => {
      const h1 = q('h1'); assert.equal(doc.defaultView && doc.defaultView.getComputedStyle(h1).display, 'flex', 'the styles are there');
      assert.equal(lines(doc, h1.childNodes[1]), 1, 'the title is on one line'); assert.ok(q('dm-badge').getBoundingClientRect().right <= 390, 'the tag is in sight');
    });
    return 'ok';
  });

  test('phone rows: the plan map\'s head keeps the plan\'s name', async (assert) => {
    const head = (/** @type {string} */ name, /** @type {string} */ more) => `<div class="dm-view-head dm-plan-head"><h2 class="dm-view-title dm-plan-title">${name}</h2><div class="dm-view-tabs-wrap" style="width:170px; height:40px"></div>${more}</div>`;
    await phone(head('Übersichtsplan der Gemeinde', '<div class="dm-view-actions" style="width:110px; height:40px"></div>') + head('Plan', ''), (doc, q) => {
      const [long, short] = Array.from(doc.querySelectorAll('.dm-view-title')); assert.equal(doc.defaultView && doc.defaultView.getComputedStyle(q('.dm-plan-head')).display, 'flex', 'the styles are there');
      const r = long.getBoundingClientRect(); assert.ok(r.width > 150 && r.right <= 390 && long.scrollWidth <= long.clientWidth, `the name is ${r.width} wide`);
      const tabs = /** @type {Element} */ (short.nextElementSibling).getBoundingClientRect(); assert.ok(tabs.top < short.getBoundingClientRect().bottom, 'a short name shares the line with the views');
    });
    return 'ok';
  });

  test('phone rows: what the pointer catches is read in full under a tool', async (assert) => {
    const text = 'Länge oder Winkel ist gesperrt: Der Mauszeiger gibt nur die Richtung vor';
    await phone(`<div style="position:relative; margin-top:200px"><div class="dm-model-hint-line"><div class="dm-model-hint"><span class="dm-model-hint-tool">Wand</span><span class="dm-model-hint-step">Die gegenüberliegende Ecke anklicken</span><span class="dm-model-hint-snap">${text}</span></div></div></div>`, (doc, q) => {
      const el = q('.dm-model-hint-snap'); const r = el.getBoundingClientRect(); assert.ok(r.left >= 0 && r.right <= 390 && el.scrollWidth <= el.clientWidth, `${r.left} to ${r.right}`); assert.equal(lines(doc, el), 2);
    });
    return 'ok';
  });

  test('phone rows: the name of a cost has room for its words', async (assert) => {
    const num = '<td class="dm-num">85.000</td>';
    await phone(`<div class="dm-model-strip-body" style="width:320px"><table class="dm-columns-table dm-costs"><thead><tr><th>Bezeichnung</th><th>Name</th><th>Menge</th><th>Einheit</th><th>Einheitspreis</th><th>Summe</th></tr></thead><tbody><tr><td><span class="dm-costs-name"><span>1 Etablering av arbetsplatsen</span></span></td><td></td>${num}<td>m²</td>${num}${num}</tr></tbody></table></div>`, (doc, q) => {
      assert.ok(q('.dm-costs-name').getBoundingClientRect().width >= 100, 'wide enough'); assert.ok(lines(doc, q('.dm-costs-name span')) <= 2, 'and no word is broken'); assert.ok(q('.dm-model-strip-body').scrollWidth > 320, 'the rest is reached by scrolling');
    });
    return 'ok';
  });

  // On a computer the line kept to one row, and a long step squeezed the error to a word a row (mattvy-fonster in the pictures).
  test('phone rows: an error beside a long step has a row of its own on a wide window too', async (assert) => {
    const line = document.createElement('div'); line.style.cssText = 'position:fixed; left:0; top:0; width:500px'; const hint = line.appendChild(document.createElement('div')); hint.className = 'dm-model-hint'; document.body.appendChild(line);
    const say = (/** @type {string} */ cls, /** @type {string} */ text) => { const el = hint.appendChild(document.createElement('span')); el.className = cls; el.textContent = text; return el; };
    try {
      const step = say('dm-model-hint-step', 'Ein Werkzeug in der Werkzeugleiste wählen. Ein Klick fängt, was höchstens zehn Pixel vom Mauszeiger entfernt ist, sonst das Fangraster.'); const wrong = say('dm-error', 'Die Form wird in Zeichnen geändert');
      assert.equal(lines(document, wrong), 1, 'the error is on one line'); assert.ok(wrong.getBoundingClientRect().top >= step.getBoundingClientRect().bottom, 'under the step'); assert.ok(step.getBoundingClientRect().right <= 501, 'which stays within the line');
    } finally { line.remove(); }
    return 'ok';
  });

  // Chromium drew the plain colour of a scrolling box a second time, over the top of the 3D view, and hid the model there. Only the picture shows it
  // (tools/take_pictures.py measures it there); here the style that keeps it away is held.
  test('phone rows: a tool\'s fields over the 3D view have the clear picture over their colour, and lie at its foot (P-3080)', async (assert) => {
    const pane = (/** @type {string} */ more) => `<div class="dm-model-pane" style="position:relative; height:500px"><div class="dm-model-host" style="height:500px"></div><div class="dm-model-tool-dock" ${more}><div class="dm-model-tool-fields"><label>Höhe <input value="2,7"></label></div></div></div>`;
    await phone(pane(''), (doc, q) => {
      const dock = q('.dm-model-tool-dock'); const s = /** @type {Window} */ (doc.defaultView).getComputedStyle(dock); assert.equal(s.position, 'absolute', 'over the view');
      assert.ok(/gradient/.test(s.backgroundImage), 'the colour alone is drawn twice: ' + s.backgroundImage); assert.ok(!/^(?:transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor), 'the fields have a ground: ' + s.backgroundColor);
      const host = q('.dm-model-host').getBoundingClientRect(); const r = dock.getBoundingClientRect(); assert.ok(r.height > 0 && r.height < host.height / 2 && Math.abs(r.bottom - q('.dm-model-pane').getBoundingClientRect().bottom) < 2, `the fields take ${r.height} of ${host.height}`);
    });
    return 'ok';
  });
})();
