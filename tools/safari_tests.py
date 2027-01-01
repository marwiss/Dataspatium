#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Runs the test page in Safari on a Mac, and writes the lines tools/run-tests.ps1 writes for Edge and Firefox.

Safari has no headless mode and gives nobody its console, so the page is driven through safaridriver (W3C WebDriver over HTTP, a part of
macOS; "Allow remote automation" is turned on once with `sudo safaridriver --enable`). The repository is served from localhost, the page is
opened with ?lines=1 (tests/setup.js then keeps its lines in DATASPATIUM_LINES), and the lines are read as they come. Safari
starts a page that crashed anew: the file that was running then counts as one failure, and the files after it run in a page of their own.
Before the suite a page without the app is asked for a canvas (P-1673): where this machine's Safari gives none even there, the suite gets
?canvas=software (every canvas of the tests in memory) or ?canvas=none; a test that is refused one is told as not run, which is not a pass.
Safari shows no focus (:focus, :focus-visible, :focus-within) while a question of its own, such as the one for the position, lies over the page, and
nobody answers it here; so the lines tell when the page loses the keyboard and has it again, and tests/setup.js answers for the person (P-2968).
Safari lets every timer of a page wait for the next whole second when it takes the page for one that nobody looks at, and a walk of sixty tools then
takes a quarter of an hour instead of four minutes (P-3318): the display is kept awake, and the lines tell when the timers are held back.
Only the standard library is used, and nothing outside this computer is called.

    python3 -I tools/safari_tests.py "tests/index.html?shard=1/4" [--width 1400] [--height 1000] [--timeout 3600] [--file]

A test not run is told in its line, in the sum and as a warning on GitHub, with how it ended: it is no pass, and no failure of the app's either.
Exit code: 0 no failures, 1 failures, no test passed, or tests not run although the machine gave a canvas, 2 timeout or no Safari.
"""
from __future__ import annotations

import argparse
import errno
import functools
import http.server
import json
import os
import pathlib
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
# A test that stands still this long has hung the page: its own limits never came.
STALL = 1500
# What the page has written since line `from`, which page it is, and where the suite is. The page keeps a mark of its own, which goes with it:
# performance.timeOrigin is no such mark, for Safari works it out from the clock at every reading, and it moves while the clock is set (P-1797).
READ = """
const lines = globalThis.DATASPATIUM_LINES || [];
const D = globalThis.Dataspatium;
let at = null;
try { at = D.require('tests/harness').progress(); } catch (e) { at = null; }
// The median of the last waits of 100 ms: one alone is long when a test works.
if (!globalThis.DATASPATIUM_WAITS) {
  const waits = globalThis.DATASPATIUM_WAITS = []; let t0 = performance.now();
  const next = () => setTimeout(() => { const t = performance.now(); waits.push(t - t0); if (waits.length > 9) waits.shift(); t0 = t; next(); }, 100); next();
}
const wait = globalThis.DATASPATIUM_WAITS.slice().sort((a, b) => a - b)[4] || 0;
globalThis.DATASPATIUM_PAGE = globalThis.DATASPATIUM_PAGE || String(Math.random());
return {opened: globalThis.DATASPATIUM_PAGE, lines: lines.slice(arguments[0]), at: at, active: document.hasFocus(), wait: Math.round(wait), visible: document.visibilityState};
"""
ABOUT = """
const gl = document.createElement('canvas').getContext('webgl2');
const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
return {agent: navigator.userAgent, window: innerWidth + 'x' + innerHeight, secure: isSecureContext, isolated: globalThis.crossOriginIsolated === true,
  webgl2: gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'none', visible: document.visibilityState};
"""


# What a canvas can do on a page, by the ways the app uses one; the last argument is WebDriver's own answer function.
CANVAS = """
const done = arguments[arguments.length - 1]; const often = arguments[0] === true; const out = {};
const paint = (c, options) => { const g = c.getContext('2d', options || (often ? {willReadFrequently: true} : undefined)); if (!g) throw new Error('no context'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); return g; };
const plain = (size) => { const c = document.createElement('canvas'); c.width = size; c.height = size; return c; };
const white = (g) => (g.getImageData(1, 1, 1, 1).data[0] === 255 ? 'ok' : 'blank');
const light = () => { const c = plain(10); const g = c.getContext('webgl2', {preserveDrawingBuffer: true}); if (!g) throw new Error('no webgl2'); g.clearColor(1, 1, 1, 1); g.clear(g.COLOR_BUFFER_BIT); return [c, g]; };
const blob = (c) => new Promise((r) => c.toBlob((b) => r(b ? 'ok' : 'null')));
const inWorker = () => new Promise((r, bad) => {
  const code = 'onmessage = async (e) => { try { const c = new OffscreenCanvas(10, 10); const g = c.getContext("2d", {willReadFrequently: e.data}); g.fillStyle = "#ffffff"; g.fillRect(0, 0, 10, 10); const read = g.getImageData(1, 1, 1, 1).data[0] === 255 ? "ok" : "blank"; let b = "ok"; try { await c.convertToBlob(); } catch (x) { b = x.name; } postMessage("read " + read + ", blob " + b); } catch (x) { postMessage(String(x.name)); } };';
  const w = new Worker(URL.createObjectURL(new Blob([code], {type: 'text/javascript'}))); w.onmessage = (e) => { r(e.data); w.terminate(); }; w.onerror = () => bad(new Error('the worker failed')); setTimeout(() => bad(new Error('no answer')), 5000); w.postMessage(often);
});
const tries = {
  'read 10': () => white(paint(plain(10))), 'read 600': () => white(paint(plain(600))), 'read often': () => white(paint(plain(10), {willReadFrequently: true})),
  'pattern': () => { const c = plain(10); return paint(c).createPattern(c, 'repeat') ? 'ok' : 'null'; },
  'address': () => { const c = plain(10); paint(c); const s = c.toDataURL(); return s.length > 30 ? 'ok' : s; },
  'blob': () => { const c = plain(10); paint(c); return blob(c); },
  'copy': () => { const a = plain(10); paint(a); const b = plain(10); const g = b.getContext('2d', often ? {willReadFrequently: true} : undefined); g.drawImage(a, 0, 0); return white(g); },
  'bitmap': async () => { const c = plain(10); paint(c); const m = await createImageBitmap(c); const g = plain(10).getContext('2d', often ? {willReadFrequently: true} : undefined); g.drawImage(m, 0, 0); return white(g); },
  'bitmap large': async () => { const c = plain(900); paint(c); const m = await createImageBitmap(c); const g = plain(900).getContext('2d', often ? {willReadFrequently: true} : undefined); g.drawImage(m, 0, 0); return white(g); },
  'bitmap pixels': async () => { const m = await createImageBitmap(new ImageData(new Uint8ClampedArray(900 * 700 * 4).fill(255), 900, 700)); const g = plain(900).getContext('2d', often ? {willReadFrequently: true} : undefined); g.drawImage(m, 0, 0); return white(g); },
  'bitmap offscreen': async () => { const c = new OffscreenCanvas(30, 30); paint(c); const m = await createImageBitmap(c); const g = plain(30).getContext('2d', often ? {willReadFrequently: true} : undefined); g.drawImage(m, 0, 0); return white(g); },
  'offscreen': () => white(paint(new OffscreenCanvas(10, 10))), 'offscreen blob': async () => { const c = new OffscreenCanvas(10, 10); paint(c); return (await c.convertToBlob()) ? 'ok' : 'null'; },
  'transfer': () => { const c = new OffscreenCanvas(10, 10); paint(c); const m = c.transferToImageBitmap(); const g = plain(10).getContext('2d', often ? {willReadFrequently: true} : undefined); g.drawImage(m, 0, 0); return white(g); },
  'worker': inWorker,
  'webgl2': () => { const g = light()[1]; const p = new Uint8Array(4); g.readPixels(1, 1, 1, 1, g.RGBA, g.UNSIGNED_BYTE, p); return p[0] === 255 ? 'ok' : 'blank'; },
  'webgl2 blob': () => blob(light()[0]), 'webgl2 copy': () => { const g = plain(10).getContext('2d', often ? {willReadFrequently: true} : undefined); g.drawImage(light()[0], 0, 0); return white(g); },
};
(async () => { for (const name in tries) { try { out[name] = await tries[name](); } catch (e) { out[name] = String((e && e.name !== 'Error' && e.name) || (e && e.message) || e); } } done(out); })();
"""
# The smallest page: it holds nothing of the app.
BARE = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>canvas</title></head><body><p>canvas</p></body></html>'


class Quiet(http.server.SimpleHTTPRequestHandler):
    """The repository's files, without a line per request, and one page that holds nothing of the app."""

    def do_GET(self):
        if self.path != '/_bare':
            return super().do_GET()
        body = BARE.encode()
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def copyfile(self, source, outputfile):
        """macOS refuses to take more at times (ENOBUFS): the rest is sent a little later. Given up there, the page had half a file, and R never
        answered in the tests after it (P-3291)."""
        while piece := source.read(65536):
            left = memoryview(piece)
            tries = 0
            while left:
                try:
                    left = left[self.connection.send(left):]
                    tries = 0
                except OSError as err:
                    tries += 1
                    if err.errno != errno.ENOBUFS or tries > 200:
                        raise
                    time.sleep(0.05)

    def log_message(self, *_args):
        pass


class DriverError(Exception):
    """safaridriver answered with an error, or not at all."""


class Safari:
    def __init__(self, port: int):
        self.base = f'http://127.0.0.1:{port}'
        self.process = subprocess.Popen(['safaridriver', '-p', str(port)])
        self.session = ''

    def call(self, method: str, path: str, body=None, timeout: float = 180):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method, headers={'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as answer:
                return json.load(answer)['value']
        except urllib.error.HTTPError as err:
            raise DriverError(err.read().decode('utf-8', 'replace')[:400]) from err
        except (OSError, ValueError, KeyError) as err:
            raise DriverError(repr(err)) from err

    def open(self, width: int, height: int):
        self.close()
        last = None
        for _ in range(20):
            try:
                wish = {'browserName': 'safari', 'unhandledPromptBehavior': 'dismiss'}
                self.session = self.call('POST', '/session', {'capabilities': {'alwaysMatch': wish}})['sessionId']
                break
            except DriverError as err:
                last = err
                time.sleep(2)
        else:
            raise DriverError(f'no session: {last}')
        self.do('POST', 'timeouts', {'script': 120000, 'pageLoad': 180000})
        self.do('POST', 'window/rect', {'x': 0, 'y': 0, 'width': width, 'height': height})

    def do(self, method: str, path: str, body=None):
        return self.call(method, f'/session/{self.session}/{path}', body)

    def run(self, script: str, *args):
        return self.do('POST', 'execute/sync', {'script': script, 'args': list(args)})

    def close(self):
        if self.session:
            try:
                self.call('DELETE', f'/session/{self.session}', timeout=30)
            except DriverError:
                pass
            self.session = ''

    def stop(self):
        self.close()
        self.process.terminate()


def say(text: str):
    print(text, flush=True)


def with_query(url: str, **params: str) -> str:
    """The address with these parameters put in; an empty value takes one away."""
    parts = urllib.parse.urlsplit(url)
    query = {k: v[-1] for k, v in urllib.parse.parse_qs(parts.query).items()}
    query.update(params)
    kept = {k: v for k, v in query.items() if v}
    return urllib.parse.urlunsplit(parts._replace(query=urllib.parse.urlencode(kept, safe=',/')))


def machine():
    """The versions of the Mac, of Safari and of the runner's image."""
    import os
    import platform
    import plistlib
    info = pathlib.Path('/Applications/Safari.app/Contents/Info.plist')
    try:
        about = plistlib.loads(info.read_bytes())
        safari = f"{about.get('CFBundleShortVersionString')} ({about.get('CFBundleVersion')})"
    except (OSError, ValueError):
        safari = 'not known'
    say(f"  machine: macOS {platform.mac_ver()[0]} {platform.machine()}, Safari {safari}, image {os.environ.get('ImageOS')} {os.environ.get('ImageVersion')}")


def canvas_kind(safari: Safari, base: str) -> str:
    """Asks the pages without the app and the app itself for a canvas: '' when the bare page gets one, 'software' when it gets one only in memory, else 'none'."""
    answers = []
    for name, path, often in (('a bare page', '/_bare', False), ('a bare page, in memory', '/_bare', True), ('the app', '/index.html', False)):
        try:
            safari.do('POST', 'url', {'url': base + path})
            time.sleep(0 if path == '/_bare' else 10)
            got = safari.do('POST', 'execute/async', {'script': CANVAS, 'args': [often]})
        except DriverError as err:
            got = {'error': str(err)}
        say(f'  canvas on {name}: {json.dumps(got)}')
        answers.append(got)
    # Only the bare page decides: a canvas that fails in the app alone is the app's fault, and its tests fail.
    if answers[0].get('read 10') == 'ok' and answers[0].get('blob') == 'ok':
        return ''
    return 'software' if answers[1].get('read 10') == 'ok' else 'none'


def crashes(since: float):
    """The crash reports the run has left: a graphics process of Safari's that fell takes the canvases with it."""
    for folder in (pathlib.Path.home() / 'Library/Logs/DiagnosticReports', pathlib.Path('/Library/Logs/DiagnosticReports')):
        try:
            found = [f for f in sorted(folder.iterdir()) if f.stat().st_mtime >= since and ('WebKit' in f.name or 'Safari' in f.name)]
        except OSError:
            continue
        for f in found[:10]:
            try:
                text = f.read_text(encoding='utf-8', errors='replace')
                body = json.loads(text[text.index('\n') + 1:])
                why = json.dumps({k: body.get(k) for k in ('termination', 'exception')})[:400]
                thread = next((x for x in body.get('threads', []) if x.get('triggered')), {})
                frames = [str(x.get('symbol') or body['usedImages'][x['imageIndex']].get('name'))[:90] for x in thread.get('frames', [])[:25]]
                why = f"{body.get('captureTime')} {body.get('procName')} {why} {' < '.join(frames)}"
            except (OSError, ValueError, LookupError, TypeError, AttributeError):
                why = 'not read'
            say(f'  crash report: {f.name} {why[:3000]}')


def run_page(safari: Safari, url: str, until: float) -> dict:
    """Opens the page and writes its lines until the summary, a crash or the time limit."""
    seen, opened, at, errors, told = 0, None, None, 0, False
    passed = failed = not_run = 0
    moved = time.monotonic()
    held = False
    safari.do('POST', 'url', {'url': url})
    active = safari.run('return document.hasFocus();')
    say(f"  keyboard: {'the page has it' if active else 'the page is without it'} at the start")
    while time.monotonic() < until:
        try:
            state = safari.run(READ, seen)
            errors = 0
        except DriverError as err:
            errors += 1
            if errors >= 3:
                return dict(end='crash', why=str(err), at=at, passed=passed, failed=failed, notrun=not_run)
            time.sleep(5)
            continue
        # The boot loader may load the page once more before the suite begins; after that a new page means that the old one crashed.
        if opened is not None and state['opened'] != opened:
            if at:
                # What the new page knows of the old one (tests/setup.js): left like any page, or gone without a word.
                for line in safari.run(READ, 0)['lines']:
                    if line.startswith('DATASPATIUM-LOG: load |'):
                        say('  ' + line.removeprefix('DATASPATIUM-LOG: '))
                return dict(end='crash', why='Safari loaded the page anew', at=at, passed=passed, failed=failed, notrun=not_run)
            seen = 0
            opened = state['opened']
            continue
        opened = state['opened']
        at = state['at'] or at
        if at and not told:
            told = True
            say('  about: ' + json.dumps(safari.run(ABOUT)))
        if state['active'] != active:
            active = state['active']
            say(f"  keyboard: {'the page has it again' if active else 'the page has lost it'} at {json.dumps((at or {}).get('test'))}")
        if (state['wait'] > 700) != held:
            held = not held
            say(f"  timers: {'held back' if held else 'as they should again'}, a wait of 100 ms takes {state['wait']} ms, the page is {state['visible']}, at {json.dumps((at or {}).get('test'))}")
        for line in state['lines']:
            seen += 1
            moved = time.monotonic()
            if line.startswith('DATASPATIUM-TESTS: '):
                numbers = dict(word.split('=') for word in line.split()[1:])
                # The summary's failures include those of the selection, which have no test of their own.
                return dict(end='summary', at=at, passed=int(numbers['pass']), failed=int(numbers['fail']), notrun=int(numbers.get('notrun', 0)))
            text = line.removeprefix('DATASPATIUM-LOG: ')
            say('  ' + text)
            passed += text.startswith('OK |')
            failed += text.startswith('FAIL |')
            if text.startswith('NOT RUN |'):
                not_run += 1
                if os.environ.get('GITHUB_ACTIONS') == 'true':
                    print('::warning title=Not run in Safari::' + text[len('NOT RUN | '):].replace('%', '%25'), flush=True)
        if time.monotonic() - moved > STALL:
            return dict(end='crash', why=f'nothing for {STALL} s', at=at, passed=passed, failed=failed, notrun=not_run)
        time.sleep(1 if state['lines'] else 2)
    return dict(end='timeout', at=at, passed=passed, failed=failed, notrun=not_run)


def exit_code(passed: int, failed: int, not_run: int, lacks_canvas: bool) -> int:
    """Tests not run stop nothing where a page without the app was refused a canvas as well (P-2790); else, or with no test passed, the run has shown nothing."""
    return 1 if failed or not passed or (not_run and not lacks_canvas) else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('page')
    parser.add_argument('--width', type=int, default=1400)
    parser.add_argument('--height', type=int, default=1000)
    parser.add_argument('--timeout', type=int, default=3600)
    parser.add_argument('--file', action='store_true', help='open the page from the disk (file://) instead of localhost')
    options = parser.parse_args()
    started = time.monotonic()
    until = started + options.timeout
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = ROOT.as_uri() if options.file else f'http://localhost:{server.server_address[1]}'
    url = with_query(f'{base}/{options.page}', lines='1')
    try:
        safari = Safari(8138)
    except OSError as err:
        say(f'===== safari: not found ({err})')
        return 2
    # The display stays on, and the Mac takes it that somebody is there (see the top).
    try:
        awake = subprocess.Popen(['caffeinate', '-dimsu', '-t', str(options.timeout + 600), '-w', str(os.getpid())])
    except OSError:
        awake = None
    passed = failed = not_run = 0
    timed_out = False
    began = time.time()
    try:
        say(f'===== safari ({options.page})')
        machine()
        if not options.file:
            safari.open(options.width, options.height)
            kind = canvas_kind(safari, base)
            if kind:
                say('  canvas is unavailable on this machine: ' + ('THIS RUN USES THE SOFTWARE CANVAS' if kind == 'software' else 'the tests that need one are not run'))
                url = with_query(url, canvas=kind)
        while True:
            safari.open(options.width, options.height)
            result = run_page(safari, url, until)
            passed += result['passed']
            failed += result['failed']
            not_run += result.get('notrun', 0)
            at = result['at'] or {}
            if result['end'] == 'summary':
                break
            if result['end'] == 'timeout':
                timed_out = True
                say(f'  TIMEOUT: no DATASPATIUM-TESTS summary within {options.timeout} s, at {json.dumps(at.get("test"))}')
                break
            failed += 1
            say(f'  FAIL | {at.get("test") or "the start of the page"} :: the page ended ({at.get("file")}): {result["why"]}')
            if not at.get('left'):
                break
            url = with_query(url, shard='', files=','.join(at['left']))
    except DriverError as err:
        timed_out = True
        say(f'  ERROR: {err}')
    finally:
        safari.stop()
        server.shutdown()
        if awake:
            awake.terminate()
    crashes(began)
    say(f'  DATASPATIUM-TESTS: pass={passed} fail={failed} notrun={not_run}{' (software canvas)' if 'canvas=software' in url else ''}')
    say(f'===== wall {int(time.monotonic() - started)} s')
    return 2 if timed_out else exit_code(passed, failed, not_run, 'canvas=' in url)


if __name__ == '__main__':
    sys.exit(main())
