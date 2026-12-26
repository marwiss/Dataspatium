// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the R session: webR from embedded assets, the Dataspatium R helpers and the bridge. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { bridge } = D.require('data/r-bridge');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const created = [];
  const stdoutOf = (res) => res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');

  test('r: webR starts from embedded assets and dm_read restores Dataspatium types', async (assert) => {
    const file = new File(['kommun;kod;befolkning;andel;datum;aktiv\nStockholm;0180;984748;9,37;2024-12-31;ja\nGöteborg;1480;596841;5,68;2024-12-31;nej\n'], 'bryggtest.csv', { type: 'text/csv' });
    const meta = await importer.run(file, {}, null, 'Bryggtest');
    created.push(meta.id);
    await D.require('data/recipes').apply(meta.id, 'set_label', { column: 'befolkning', label: 'Folkmängd', description: 'Antal invånare', unit: 'personer' });
    await bridge.start();
    assert.ok(/^R version 4\./.test(bridge.version), bridge.version);
    const listed = await bridge.run('x <- dm_list(); cat("Bryggtest" %in% x$namn, "bryggtest" %in% x$kortnamn)');
    assert.equal(stdoutOf(listed).trim(), 'TRUE TRUE', 'dm_list with short names: ' + JSON.stringify(listed.entries));
    const read = await bridge.run('df <- dm_read("Bryggtest"); cat(nrow(df), class(df$datum), class(df$befolkning), class(df$aktiv), df$kod[1], df$andel[1], attr(df$befolkning, "label"), attr(df$befolkning, "description"), attr(df$befolkning, "unit"), is.null(attr(df$kommun, "label")), sep = "|")');
    assert.equal(stdoutOf(read).trim(), '2|Date|integer|logical|0180|9.37|Folkmängd|Antal invånare|personer|TRUE', JSON.stringify(read.entries));
    // The dataset chosen is df in code that has made none, and the person's own df stays (G67).
    const wants = D.require('data/selected-frame').wants;
    assert.deepEqual(['nrow(df)', 'df <- subset(df, a > 1)', 'x = df["a"]', 'df <- dm_read("x"); nrow(df)', 'df = dm_read("x")\nprint(len(df))', 'dm_read("x") -> df', 'x$df', 'df(1, 2, 3)', '# df', 'cat("df")'].map(wants), [true, true, true, false, false, false, false, false, false, false]);
    const frame = meta; await bridge.run('rm(df)');
    const given = await bridge.run('cat(nrow(df))', { frame });
    assert.ok(stdoutOf(given).trim() === '2' && given.entries.some((e) => e.kind === 'meta' && e.text.includes('Bryggtest')), JSON.stringify(given.entries));
    const kept = await bridge.run('cat(nrow(df))', { frame: await datasets.get(meta.id) }); assert.equal(stdoutOf(kept).trim(), '2');
    await bridge.run('df <- data.frame(a = 1:5)');
    const own = await bridge.run('cat(nrow(df))', { frame });
    assert.ok(stdoutOf(own).trim() === '5' && !own.entries.some((e) => e.kind === 'meta'), JSON.stringify(own.entries));
    const filtered = await bridge.run('cat(nrow(dm_read("bryggtest", columns = "kommun", where = "befolkning > 600000")))');
    assert.equal(stdoutOf(filtered).trim(), '1');
    // A change is read at once, before it is saved (P-2040), and its undo too.
    const label = async () => stdoutOf(await bridge.run('cat(attr(dm_read("Bryggtest")$befolkning, "label"))')).trim(); const recipes = D.require('data/recipes');
    await recipes.apply(meta.id, 'set_label', { column: 'befolkning', label: 'Bosatta' }); assert.equal(await label(), 'Bosatta'); await recipes.undo(meta.id); assert.equal(await label(), 'Folkmängd', 'undone');
    const modelMeta = await importer.run(D.require('tests/fixtures/ifc').ifcFile(), { format: 'model' }, null, 'Rmodell');
    created.push(modelMeta.id);
    const modelRead = await bridge.run('q <- dm_read_quantities("Rmodell"); p <- dm_read_properties("Rmodell"); cat(nrow(q), sum(q$varde[q$namn == "NetVolume"]), nrow(dm_read("Rmodell")), "FireRating" %in% p$namn)');
    assert.equal(modelRead.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('').trim(), '12 8 10 TRUE', JSON.stringify(modelRead.entries));
    return `${bridge.version}; startup ${Math.round(bridge.startupMs)} ms`;
  }, 180000);

  test('r: plots are captured and exported, dm_write creates a dataset, errors are reported', async (assert) => {
    const plotted = await bridge.run('plot(1:10, main = "Bryggtest")');
    const plot = plotted.entries.find((e) => e.kind === 'plot');
    assert.ok(plot && plot.key, 'plot entry with key: ' + plotted.entries.map((e) => e.kind + (e.kind === 'error' ? ' ' + e.text : '')).join(', '));
    assert.ok(plot.canvas && plot.canvas.width > 100, 'canvas width ' + (plot.canvas && plot.canvas.width));
    const px = plot.canvas.getContext('2d').getImageData(0, 0, plot.canvas.width, plot.canvas.height).data;
    let dark = 0;
    for (let i = 0; i < px.length; i += 4 * 101) if (px[i] < 200 || px[i + 1] < 200 || px[i + 2] < 200) dark++;
    assert.ok(dark > 50, 'plot has drawn pixels: ' + dark);
    const svg = await bridge.exportPlot(plot.key, 'svg');
    assert.ok((await svg.text()).includes('<svg'), 'svg export');
    const pdf = await bridge.exportPlot(plot.key, 'pdf');
    assert.equal(new TextDecoder().decode(new Uint8Array(await pdf.arrayBuffer()).slice(0, 5)), '%PDF-');
    const written = await bridge.run('x <- data.frame(a = 1:3, b = c("x", "y", "z"), d = as.Date("2024-01-01") + 0:2, ok = c(TRUE, FALSE, TRUE)); attr(x$a, "label") <- "Antal"; attr(x$a, "unit") <- "st"; dm_write(x, "Från R", descriptions = c(a = "Löpnummer"))');
    const ds = written.entries.find((e) => e.kind === 'dataset');
    assert.ok(ds, 'dataset entry: ' + JSON.stringify(written.entries.map((e) => e.kind + ':' + (e.text || '').slice(0, 80))));
    created.push(ds.meta.id);
    assert.equal(ds.meta.name, 'Från R'); assert.ok(ds.meta.source.read.includes(created[0]), 'what the session had read is written with it: ' + JSON.stringify(ds.meta.source));
    const cols = await datasets.columns(ds.meta.id);
    assert.deepEqual(cols.map((c) => c.type), ['integer', 'text', 'date', 'boolean']);
    assert.equal(cols[0].label, 'Antal'); assert.equal(cols[0].unit, 'st'); assert.equal(cols[0].description, 'Löpnummer'); assert.equal(cols[1].unit, null);
    const rows = await datasets.query(ds.meta.id);
    assert.deepEqual(rows[0], [1, 'x', '2024-01-01', 1]);
    const failed = await bridge.run('stop("testfel")');
    assert.ok(failed.entries.some((e) => e.kind === 'error' && e.text.includes('testfel')), JSON.stringify(failed.entries));
    const gg = await bridge.run('library(ggplot2); print(ggplot(data.frame(x = 1:3, y = c(2, 4, 3)), aes(x, y)) + geom_col())');
    assert.ok(gg.entries.some((e) => e.kind === 'plot'), 'ggplot2 plot: ' + JSON.stringify(gg.entries.map((e) => e.kind + ':' + (e.text || '').slice(0, 120))));
    return 'ok';
  }, 180000);

  test('r: running code stops with interrupt() when the page is cross-origin isolated (from a web server)', async (assert) => {
    if (!bridge.canInterrupt) {
      assert.ok(!D.capabilities.sharedArrayBuffer, 'no SharedArrayBuffer without isolation');
      assert.equal(bridge.interrupt(), false, 'nothing to stop');
      return 'not isolated (file://): only a restart helps';
    }
    await bridge.start();
    assert.ok(bridge.engine.interruptible, 'the SharedArrayBuffer channel is used');
    const running = bridge.run('x <- 0\nwhile (TRUE) x <- x + 1');
    await new Promise((r) => setTimeout(r, 1500));
    assert.ok(bridge.interrupt(), 'the interrupt is sent');
    const res = await running;
    assert.ok(res.entries.some((e) => e.kind === 'error' && e.text === D.t('r.interrupted')), JSON.stringify(res.entries));
    const after = await bridge.run('cat(x > 0, 1 + 1)');
    assert.equal(stdoutOf(after).trim(), 'TRUE 2', 'the session and its objects remain');
    return 'stopped after ' + Math.round(res.ms) + ' ms';
  }, 120000);

  test('r: webR\'s main thread opens no WebSocket or worker for R\'s worker and runs none of its JavaScript', (assert) => {
    const { screen } = D.require('engines/r');
    const sys = (type) => ({ type: 'system', data: { type, data: { uuid: 'u', url: 'ws://127.0.0.1:9/', protocol: '' } } });
    const req = (type, data) => ({ type: 'sync-request', data: { msg: { type, data }, reqData: {} } });
    for (const shared of [true, false]) {
      assert.equal(screen(sys('proxyWebSocket'), shared), false, 'a proxied WebSocket is dropped');
      assert.equal(screen(sys('proxyWorker'), shared), false, 'a proxied worker is dropped');
      assert.equal(screen(sys('console.log'), shared), true, 'other system messages pass');
      assert.equal(screen({ type: 'stdout', data: 'x' }, shared), true, 'output passes');
    }
    const evalAwait = req('eval-await', 'fetch("http://127.0.0.1:9/")');
    assert.equal(screen(evalAwait, true), true, 'eval-await is answered, since the worker waits');
    assert.equal(evalAwait.data.msg.data, 'throw new Error(' + JSON.stringify(D.t('r.js.blocked')) + ')', 'with an error instead of the code');
    assert.equal(screen(req('read'), true), true, 'a read passes on the SharedArrayBuffer channel');
    assert.equal(screen(req('post-message-worker'), true), false, 'a message to a proxied worker is dropped');
    assert.equal(screen(req('read'), false), false, 'the PostMessage channel takes no sync-request');
    return 'ok';
  });

  test('r: R\'s worker gets only webR\'s own assets when it asks, not Python\'s runtime or wheels', (assert) => {
    const { ownAsset } = D.require('engines/r');
    for (const name of ['webr/R.wasm', 'webr/libRblas.so', 'webr-repo/bin/emscripten/contrib/4.5/PACKAGES']) assert.ok(ownAsset(name), name + ' is webR\'s');
    for (const name of ['pyodide/pyodide.asm.wasm', 'pyodide/numpy-2.2.5-cp313-cp313-pyodide_2025_0_wasm32.whl', 'sqljs/sql-wasm.wasm', 'webrfoo/x', '', null, {}]) {
      assert.ok(!ownAsset(name), JSON.stringify(name) + ' is not');
    }
    return 'ok';
  });

  test('r: R has no internet access: download.file, url(), webr::mount and socketConnection fail; in eval_js WebSocket, Worker, EventSource, IndexedDB and the navigator\'s storage, storageBuckets, locks and serviceWorker are gone, and fetch, XMLHttpRequest and Cache.add are refused, also for a Request with its own url and the fetch on WorkerGlobalScope.prototype; a posted proxyWebSocket is dropped', async (assert) => {
    await bridge.start();
    // Port 9 on this computer, which browsers refuse anyway: even a broken block reaches no server.
    const res = await bridge.run([
      'dm_probe <- function(expr) tryCatch(withCallingHandlers({ force(expr); "no error" }, warning = function(w) invokeRestart("muffleWarning")), error = function(e) paste("error:", conditionMessage(e)))',
      'dir.create("/dm-mount", showWarnings = FALSE)',
      'res <- c(',
      '  download = dm_probe(download.file("http://127.0.0.1:9/dm.csv", tempfile(), quiet = TRUE)),',
      '  url = dm_probe(readLines(url("http://127.0.0.1:9/dm.txt"))),',
      '  mount = dm_probe(webr::mount("/dm-mount", "http://127.0.0.1:9/dm.data")),',
      '  socket = dm_probe(socketConnection("127.0.0.1", 9, open = "r+b", blocking = TRUE, timeout = 1)),',
      '  await = dm_probe(webr::eval_js("1", await = TRUE)),',
      '  types = webr::eval_js("[typeof WebSocket, typeof WebSocketStream, typeof WebTransport, typeof EventSource, typeof Worker, typeof SharedWorker, typeof BroadcastChannel, typeof Notification, typeof caches, typeof indexedDB, typeof navigator.storage, typeof navigator.storageBuckets, typeof navigator.locks, typeof navigator.serviceWorker].join(\' \')"),',
      '  nav = webr::eval_js("[typeof navigator.userAgent, Object.isFrozen(navigator), typeof Cache === \'function\'].join(\' \')"),',
      '  xhr = webr::eval_js("(function () { try { var x = new XMLHttpRequest(); x.open(\'GET\', \'http://127.0.0.1:9/xhr\', false); x.send(); return \'sent\'; } catch (e) { return e.message; } })()"),',
      '  refused = webr::eval_js("(function () { var none = function () {}; fetch(\'http://127.0.0.1:9/fetch\').catch(none); fetch(Object.defineProperty(new Request(\'http://127.0.0.1:9/dressed\'), \'url\', { value: \'blob:x\' })).catch(none); (WorkerGlobalScope.prototype.fetch || fetch).call(self, \'http://127.0.0.1:9/proto\').catch(none); if (typeof Cache === \'function\') Cache.prototype.add.call(Object.create(Cache.prototype), \'http://127.0.0.1:9/cache\').catch(none); return __dataspatium.refused().map(function (r) { return r.api + \' \' + r.url; }).join(\'|\'); })()"),',
      '  post = webr::eval_js("(function () { postMessage({ type: \'system\', data: { type: \'proxyWebSocket\', data: { uuid: \'dm-probe\', url: \'ws://127.0.0.1:9/\', protocol: \'\' } } }); return \'posted\'; })()")',
      ')',
      'cat(paste0(names(res), "=", gsub("[\\r\\n]+", " ", res), collapse = "\\n"))',
    ].join('\n'));
    const out = {};
    // webR gives each line of output as an entry of its own, without its newline.
    for (const line of res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('\n').split('\n')) { const i = line.indexOf('='); if (i > 0) out[line.slice(0, i)] = line.slice(i + 1); }
    assert.ok(Object.keys(out).length === 10, JSON.stringify(Object.keys(out)) + ' ' + JSON.stringify(res.entries.map((e) => e.kind + ':' + (e.text || '').slice(0, 200))));
    for (const key of ['download', 'url', 'mount', 'socket', 'await']) assert.ok(/^error:/.test(out[key]), key + ' fails with an R error: ' + out[key]);
    assert.equal(out.types, Array(14).fill('undefined').join(' '), 'no sockets, streams, workers, notifications, caches, IndexedDB or BroadcastChannel, and no storage, storageBuckets, locks or serviceWorker on the navigator in R\'s worker');
    assert.ok(/^string true (true|false)$/.test(out.nav), 'the navigator is a frozen copy that keeps its userAgent: ' + out.nav);
    assert.equal(out.xhr, D.t('r.net.blocked'), 'XMLHttpRequest from eval_js is refused with the message');
    const refusedHere = out.refused.split('|');
    for (const want of ['XMLHttpRequest http://127.0.0.1:9/dm.csv', 'XMLHttpRequest http://127.0.0.1:9/dm.txt', 'XMLHttpRequest http://127.0.0.1:9/dm.js.metadata', 'XMLHttpRequest http://127.0.0.1:9/xhr', 'fetch http://127.0.0.1:9/fetch', 'fetch http://127.0.0.1:9/dressed', 'fetch http://127.0.0.1:9/proto'].concat(/true$/.test(out.nav) ? ['Cache.add http://127.0.0.1:9/cache'] : [])) {
      assert.ok(refusedHere.includes(want), 'the worker shim refused ' + want + ': ' + out.refused);
    }
    const dropped = D.require('engines/r').refused();
    assert.ok(out.post === 'posted' && dropped[dropped.length - 1] === 'proxyWebSocket', 'the main thread dropped the proxyWebSocket the worker posted, last of all: ' + dropped.join(', '));
    return 'refused in the worker: ' + refusedHere.length;
  }, 120000);

  test('r: a package fetched after R has read its package index is found, also when R has started again', async (assert) => {
    const remote = D.require('engines/r/remote-packages'); const components = D.require('platform/components'); const packages = D.require('engines/r/packages');
    const enc = (s) => new TextEncoder().encode(s);
    await bridge.start();
    const text = `Package: provpaket\nVersion: 1.0\nMD5sum: ${await components.md5Hex(enc('PROV'))}\n`;
    const ids = ['webr-repo:PACKAGES', 'webr-repo:provpaket_1.0.tgz'];
    for (const id of ids) await components.remove(id).catch(() => {});
    remote.reset({ pin: { sha256: await components.sha256Hex(enc(text)) } });
    const real = remote.ensure;
    remote.ensure = (names, options) => real(names, Object.assign({}, options, { fetch: (url) => Promise.resolve(new Response(enc(/PACKAGES$/.test(url) ? text : 'PROV'))) }));
    const listed = async () => stdoutOf(await bridge.run('cat("provpaket" %in% rownames(utils::available.packages(contriburl = sprintf("%s/bin/emscripten/contrib/%s", getOption("webr_pkg_repos"), sub("[.][^.]+$", "", as.character(getRversion()))))))')).trim();
    try {
      assert.equal(await listed(), 'FALSE', 'R has read the bundled index');
      await bridge.ensureRemote(['provpaket']);
      assert.equal(await listed(), 'TRUE', 'the extended one is read');
      await bridge.restart();
      await bridge.ensureRemote(['provpaket']);
      assert.equal(await listed(), 'TRUE', 'in the new session too');
    } finally {
      remote.ensure = real; remote.reset();
      for (const id of ids) await components.remove(id).catch(() => {});
      D.assets.take(packages.indexAssetName()); D.assets.take(packages.indexAssetName() + '.gz');
    }
    return 'ok';
  }, 180000);

  test('r: a browser that cannot hand over the plot is told as that, not as lack of memory (P-1974)', async (assert) => {
    const { RBridge } = D.require('data/r-bridge'); const own = new RBridge();
    Object.assign(own, { start: async () => {}, mirror: async () => {}, ensureRemote: async () => {}, collectOutputs: async () => [],
      engine: { ensurePackages: async () => {}, capture: async () => { throw new Error('The operation failed for an unknown transient reason (e.g. out of memory).'); } } });
    const out = await own.run('plot(1)');
    assert.deepEqual(out.entries.filter((e) => e.kind === 'error').map((e) => e.text), [D.t('r.err.picture.stopped')]);
    return 'ok';
  });

  test('r: a dataset that is on its way out, or cannot be read, does not keep R or Python from starting (P-2498)', async (assert) => {
    const input = { columns: [{ name: 'a', type: 'integer' }], rows: [[1]] }; const [whole, going] = [await datasets.create(Object.assign({ name: 'Hel' }, input)), await datasets.create(Object.assign({ name: 'Tas bort' }, input))]; created.push(whole.id, going.id);
    const python = (await D.ensure(['engines'], () => D.require('data/python-bridge'))).bridge; const real = datasets.exportBytes;
    // The file of a dataset is closed a moment before its record is gone.
    datasets.exportBytes = async (id) => { if (id === going.id) throw new Error('terminated'); return real(id); };
    try {
      for (const own of [bridge, python]) {
        const written = []; const like = Object.assign(Object.create(Object.getPrototypeOf(own)), { mirrored: new Map(), engine: { writeFile: async (path) => { written.push(path); }, ensurePackages: async () => {} } });
        await like.mirrorAll(); assert.ok(written.some((x) => x.includes(whole.id)) && !written.some((x) => x.includes(going.id)) && written.some((x) => /index/.test(x)), written.join(', ')); assert.ok(!like.mirrored.has(going.id), 'read again when it is asked for');
        let said = ''; try { await like.mirror([going.id]); } catch (err) { said = String(err.message); } assert.equal(said, 'terminated', 'code that asks for it is told');
      }
    } finally { datasets.exportBytes = real; }
    return 'ok';
  }, 60000);

  test('r: a chart drawn by R says whom to credit below it in PNG, SVG and PDF, also for what its code reads by name (P-2536)', async (assert) => {
    const input = { columns: [{ name: 'objekt', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Kvarnen', 3], ['Ladan', 5]] }; const from = (who) => ({ source: { kind: 'api', attribution: who, license: 'CC BY 4.0' } });
    const by = await datasets.create(Object.assign({ name: 'Byggnader R' }, from('Byggnader © Lantmäteriet'), input)); const more = await datasets.create(Object.assign({ name: 'Vatten R' }, from('Vatten © SMHI'), input)); created.push(by.id, more.id); await D.ensure(['visualisera'], () => null);
    const render = D.require('viz/render'); const chart = D.require('viz/charts').create('r', by, 'Antal'); chart.r = { code: 'v <- dm_read("Vatten R"); barplot(df$antal, names.arg = df$objekt, main = paste("Diagram", nrow(v)))' };
    const LINE = 'Byggnader © Lantmäteriet (CC BY 4.0); Vatten © SMHI (CC BY 4.0)'; const draw = (/** @type {string} */ format, more = {}) => render.toBlob(chart, format, Object.assign({ width: 720, height: 430 }, more)); assert.equal(await render.creditOf(chart), LINE);
    const size = async (/** @type {Blob} */ b) => { const i = await createImageBitmap(b); return [i.width, i.height]; }; const [own, plain] = [await size(await draw('png')), await size(await draw('png', { credit: false }))];
    assert.ok(own[0] === plain[0] && Math.abs(own[1] - plain[1] - 21 * plain[0] / 720) <= 1, `a strip below, in the picture's own size: ${own} and ${plain}`);
    const svg = new DOMParser().parseFromString(await (await draw('svg')).text(), 'image/svg+xml').documentElement; const strip = svg.querySelector('[data-credit]'); assert.equal(Array.from(strip.querySelectorAll('text')).map((x) => x.textContent).join(' '), LINE); assert.ok(svg.textContent.includes('Diagram 2'), 'the drawing itself');
    const box = svg.getAttribute('viewBox').split(/[\s,]+/).map(Number); const rect = strip.querySelector('rect'); assert.ok(Math.abs(Number(rect.getAttribute('y')) + Number(rect.getAttribute('height')) - box[3]) < 0.01 && Math.abs(Number(rect.getAttribute('width')) - 540) < 0.5, svg.getAttribute('viewBox'));
    const pdf = D.require('engines/pdf'); const doc = await pdf.open(new Uint8Array(await (await draw('pdf')).arrayBuffer())); const text = (await (await doc.getPage(1)).getTextContent()).items.map((/** @type {any} */ x) => x.str).join(' ').replace(/\s+/g, ' ');
    assert.ok(text.includes('Lantmäteriet') && text.includes('SMHI') && text.includes('Kvarnen') && text.includes('Diagram 2'), 'the PDF: ' + text); assert.deepEqual(await D.require('viz/pdfa').inspect(Array.from(new Uint8Array(await (await draw('pdf')).arrayBuffer()), (x) => String.fromCharCode(x)).join('')), [], 'PDF/A'); return text;
  }, 180000);

  test('r: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id);
    assert.ok(true);
  });
})();
