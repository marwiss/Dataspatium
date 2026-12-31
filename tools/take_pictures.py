#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Takes pictures of the app's views: the scenes of tests/scenes.js, each at 1400×1000 and 768×1024 in light and dark.

Edge runs headless and is driven over the DevTools protocol with a small WebSocket client of this file's own; only the standard library is
used. The page is tests/scenes.html from file://, every scene in a browser context of its own, so that no scene sees another's workspace.
The browser finds no host, so nothing reaches the net; what the page tried to reach is told. For every scene the folder gets
  <scene>/<nn>-<state>-<width>-<theme>.png   the pictures
  sheets/<scene>-<nn>-<state>.png            the four of a state on one sheet, to look through
and measures.txt holds the page's errors, what it tried to fetch and what was measured in each picture (tests/scenes.js audit).

    python -I tools/take_pictures.py --out pictures [--scenes p744,lagen-tomma] [--shard 1/3] [--jobs 2] [--lang de]
    python -I tools/take_pictures.py --check      # the scenes against the tests they are taken from (needs node, opens no browser)

A name in --scenes stands for every scene that begins with it. On GitHub the job is started by [bilder] or [bilder=name,name] in the
message of the head commit of a prov/ branch (.github/workflows/tests.yml), and by [bilder-de=name] with the app in German: a language's
pictures are taken at 1100×900 and 390×844 in light, where long words show. Exit code: 0 every scene reached its states, 1 one did not,
2 no browser or no such scene.
"""
from __future__ import annotations

import argparse
import base64
import collections
import json
import os
import pathlib
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGE = (ROOT / "tests" / "scenes.html").as_uri()
VIEWS = [(1400, 1000, "light"), (1400, 1000, "dark"), (768, 1024, "light"), (768, 1024, "dark")]
LANG_VIEWS = [(1100, 900, "light"), (1100, 900, "dark"), (390, 844, "light")]
# A scene with `finger` is seen on a phone, a tablet and a wide tablet, each with a touch screen.
FINGER_VIEWS = [(390, 844, "light"), (390, 844, "dark"), (768, 1024, "light"), (1200, 800, "light")]
BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
]
# A scene that has not come to its next state in this time is stopped, and the page pictured as it stands.
LIMIT = 240
CHECK = r"""
const fs = require('fs'); const root = process.argv[1] + '/'; let scenes = null;
globalThis.document = { querySelector() { return null; }, querySelectorAll() { return []; } };
globalThis.Dataspatium = { define: (_n, _d, make) => { scenes = make({ test() {} }); }, require: () => scenes };
(0, eval)(fs.readFileSync(root + 'tests/scenes.js', 'utf8'));
const seen = new Set(); let bad = 0;
for (const x of scenes.SCENES) {
  if (seen.has(x.name) || !/^[a-z0-9][a-z0-9-]*$/.test(x.name)) { bad++; console.log(x.name + ': a name twice, or not in a-z, 0-9 and -'); }
  seen.add(x.name);
  if (x.take) try { new Function(scenes.cut(fs.readFileSync(root + 'tests/' + x.take[0] + '.test.js', 'utf8'), x)); } catch (e) { bad++; console.log(x.name + ': ' + e.message); }
}
console.log('scenes: ' + seen.size + ', ' + bad + ' wrong'); process.exit(bad ? 1 : 0);
"""


class Socket:
    """A WebSocket client for one local server: text messages out, whole messages in."""

    def __init__(self, port: int, path: str):
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall(
            f"GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode()
        )
        self.data = bytearray()
        while b"\r\n\r\n" not in self.data:
            self._more()
        head, _, rest = bytes(self.data).partition(b"\r\n\r\n")
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise OSError("no WebSocket: " + head.split(b"\r\n")[0].decode("latin-1"))
        self.data = bytearray(rest)

    def _more(self):
        got = self.sock.recv(1 << 20)
        if not got:
            raise OSError("the browser closed the connection")
        self.data += got

    def _take(self, n: int) -> bytes:
        while len(self.data) < n:
            self._more()
        out = bytes(self.data[:n])
        del self.data[:n]
        return out

    def _frame(self, opcode: int, body: bytes):
        n = len(body)
        head = bytes([0x80 | opcode])
        head += bytes([0x80 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n) if n < 65536 else b"\xff" + struct.pack(">Q", n)
        mask = os.urandom(4)
        # Masked in one go as whole numbers: a test file of a megabyte is sent now and then.
        long = (mask * (n // 4 + 1))[:n]
        body = (int.from_bytes(body, "big") ^ int.from_bytes(long, "big")).to_bytes(n, "big") if n else b""
        self.sock.sendall(head + mask + body)

    def send(self, text: str):
        self._frame(1, text.encode("utf-8"))

    def receive(self, timeout: float) -> str | None:
        """The next message, or None when none has begun to come within the time."""
        if not self.data:
            self.sock.settimeout(max(timeout, 0.01))
            try:
                self._more()
            except (TimeoutError, socket.timeout):
                return None
            finally:
                self.sock.settimeout(30)
        parts = b""
        while True:
            first, second = self._take(2)
            n = second & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._take(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._take(8))[0]
            body = self._take(n)
            opcode = first & 0x0F
            if opcode == 8:
                raise OSError("the browser closed the connection")
            if opcode == 9:
                self._frame(10, body)
            elif opcode in (0, 1, 2):
                parts += body
                if first & 0x80:
                    return parts.decode("utf-8")
            if not self.data and not parts:
                return None


class Browser:
    """Edge or Chrome of this run's own, in a profile that is thrown away."""

    def __init__(self, exe: str):
        self.profile = tempfile.mkdtemp(prefix="dm-pictures-")
        self.socket = None
        self.process = subprocess.Popen(
            [exe, "--headless", "--disable-gpu", "--enable-unsafe-swiftshader", "--no-first-run", "--no-default-browser-check", "--disable-sync",
             "--disable-background-networking", "--disable-component-update", "--disable-features=msImplicitSignin", "--force-color-profile=srgb",
             "--lang=sv-SE", "--accept-lang=sv-SE",
             "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "--window-size=1400,1000", f"--user-data-dir={self.profile}",
             "--remote-debugging-port=0", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        told = pathlib.Path(self.profile, "DevToolsActivePort")
        end = time.time() + 60
        while True:
            try:  # the browser may hold the file locked while it writes it
                words = told.read_text().split()
            except OSError:
                words = []
            if len(words) > 1:
                break
            if time.time() > end:
                self.close()
                raise OSError("the browser did not start")
            time.sleep(0.2)
        port, path = words[:2]
        self.socket = Socket(int(port), path)
        self.sent = 0
        self.events: list[dict] = []

    def call(self, method: str, params: dict | None = None, session: str | None = None, timeout: float = 120) -> dict:
        self.sent += 1
        wanted = self.sent
        message = {"id": wanted, "method": method, "params": params or {}}
        if session:
            message["sessionId"] = session
        self.socket.send(json.dumps(message))
        end = time.time() + timeout
        while True:
            text = self.socket.receive(end - time.time())
            if text is not None:
                got = json.loads(text)
                if got.get("id") == wanted:
                    if "error" in got:
                        raise RuntimeError(f"{method}: {got['error'].get('message')}")
                    return got["result"]
                if "method" in got:
                    self.events.append(got)
            if time.time() > end:
                raise TimeoutError(f"{method}: no answer in {timeout:.0f} s")

    def close(self):
        """Never raises: every browser of the run is closed, also when an earlier one would not go."""
        try:
            if self.socket:  # its own processes with it, also when the first one has handed over to another
                self.call("Browser.close", timeout=10)
        except (OSError, RuntimeError, TimeoutError):
            pass
        self.socket = None
        try:
            self.process.wait(10)
        except subprocess.TimeoutExpired:  # it did not go by itself: the process and what it started, by its own id
            if os.name == "nt":
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(self.process.pid)], check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            else:
                self.process.kill()
            try:
                self.process.wait(30)
            except subprocess.TimeoutExpired:
                print(f"the browser {self.process.pid} did not stop", flush=True)
        for _ in range(20):
            shutil.rmtree(self.profile, ignore_errors=True)
            if not os.path.exists(self.profile):
                break
            time.sleep(0.3)


class Page:
    """A page in a browser context of its own."""

    def __init__(self, browser: Browser, url: str, width: int = 1400, height: int = 1000):
        self.browser = browser
        self.context = browser.call("Target.createBrowserContext")["browserContextId"]
        target = browser.call("Target.createTarget", {"url": "about:blank", "browserContextId": self.context, "width": width, "height": height})
        self.session = browser.call("Target.attachToTarget", {"targetId": target["targetId"], "flatten": True})["sessionId"]
        for domain in ("Page", "Runtime", "Log", "Network"):
            self.call(domain + ".enable")
        self.call("Emulation.setFocusEmulationEnabled", {"enabled": True})
        self.size(width, height)
        self.call("Page.navigate", {"url": url})

    def call(self, method: str, params: dict | None = None, timeout: float = 120) -> dict:
        return self.browser.call(method, params, self.session, timeout)

    def size(self, width: int, height: int, phone: bool = False, finger: bool = False):
        self.call("Emulation.setDeviceMetricsOverride", {"width": width, "height": height, "deviceScaleFactor": 1, "mobile": phone})
        self.call("Emulation.setTouchEmulationEnabled", {"enabled": phone or finger})

    def run(self, script: str, wait: bool = True, timeout: float = 120):
        got = self.call("Runtime.evaluate", {"expression": script, "awaitPromise": wait, "returnByValue": True}, timeout)
        if "exceptionDetails" in got:
            told = got["exceptionDetails"]
            raise RuntimeError((told.get("exception") or {}).get("description") or told.get("text"))
        return got["result"].get("value")

    def picture(self) -> bytes:
        return base64.b64decode(self.call("Page.captureScreenshot", {"format": "png"})["data"])

    def said(self) -> list[str]:
        """The page's errors since the last time, and the addresses outside this computer that it tried."""
        out = []
        for event in self.browser.events:
            if event.get("sessionId") != self.session:
                continue
            p = event["params"]
            if event["method"] == "Runtime.exceptionThrown":
                d = p["exceptionDetails"]
                out.append("ERROR " + ((d.get("exception") or {}).get("description") or d.get("text", "")))
            elif event["method"] == "Runtime.consoleAPICalled" and p["type"] in ("error", "assert"):
                out.append("CONSOLE " + " ".join(str(a.get("value", a.get("description", ""))) for a in p["args"]))
            elif event["method"] == "Log.entryAdded" and p["entry"]["level"] == "error":
                out.append("LOG " + p["entry"]["text"] + " " + p["entry"].get("url", ""))
            elif event["method"] == "Network.requestWillBeSent" and re.match(r"(https?|wss?):", p["request"]["url"]):
                out.append("NET tried " + p["request"]["url"][:160])
        self.browser.events.clear()
        return list(dict.fromkeys(re.sub(r"\s+", " ", x)[:400] for x in out))

    def close(self):
        self.browser.call("Target.disposeBrowserContext", {"browserContextId": self.context})


def until(page: Page, script: str, seconds: float):
    end = time.time() + seconds
    while True:
        try:
            got = page.run(script)
        except RuntimeError:
            got = None  # the page is being changed for the one asked for
        if got or time.time() > end:
            return got
        time.sleep(0.25)


def sheet(browser: Browser, out: pathlib.Path, files: list[pathlib.Path], title: str, to: pathlib.Path):
    """The pictures of one state beside each other, drawn by the browser itself."""
    page_file = out / f"sheet-{threading.get_ident()}.html"
    images = "".join(f'<img src="{f.relative_to(out).as_posix()}" style="width:{900 if "-1400-" in f.name else 494}px">' for f in files)
    page_file.write_text(f'<!doctype html><meta charset="utf-8"><body style="margin:0;background:#888;font:16px sans-serif"><div style="padding:4px 8px;background:#fff">{title}</div>'
                         f'<div style="display:flex;flex-wrap:wrap;gap:6px;width:1806px">{images}</div>', encoding="utf-8")
    page = Page(browser, page_file.as_uri(), 1806, 1340)
    try:
        until(page, "location.protocol === 'file:' && document.readyState === 'complete' && document.images.length > 0 && [...document.images].every((i) => i.complete)", 30)
        to.parent.mkdir(exist_ok=True)
        to.write_bytes(page.picture())
    finally:
        page.close()
        page_file.unlink(missing_ok=True)


def spoken(page: Page) -> tuple[list[str], list[str]]:
    """What a screen reader is given of a page: how many of each kind of place and control, and those that are controls without a name."""
    nodes = [n for n in page.call("Accessibility.getFullAXTree")["nodes"] if not n.get("ignored")]
    count, bare, levels = collections.Counter(), [], []
    for n in nodes:
        role, name = n.get("role", {}).get("value", ""), (n.get("name", {}).get("value") or "").strip()
        if role in ("button", "link", "checkbox", "combobox", "textbox", "searchbox", "slider", "radio", "spinbutton", "tab", "dialog", "image", "main", "navigation", "banner", "contentinfo", "heading", "status", "alert"):
            count[role] += 1
            if not name and role not in ("main", "banner", "contentinfo", "status", "alert"):
                bare.append(role)
        if role == "heading":
            levels += [int(p["value"]["value"]) for p in n.get("properties", []) if p["name"] == "level"]
    jumps = [f"{a} to {b}" for a, b in zip(levels, levels[1:]) if b > a + 1]
    # An open dialog is all there is to read.
    faults = ([f"without a name: {', '.join(sorted(set(bare)))} ({len(bare)})"] if bare else []) + ([f"heading levels jump: {', '.join(sorted(set(jumps)))}"] if jumps else []) + ([] if count["main"] == 1 or count["dialog"] else [f"{count['main']} main landmarks"])
    return ["SPOKEN " + ", ".join(f"{k} {v}" for k, v in sorted(count.items()))], faults


def made_page(browser: Browser, page: Page, folder: pathlib.Path, name: str) -> tuple[list[str], bool]:
    """A page the app has made, opened from file:// as the one who gets it does: its picture, what must hold there, and what it said."""
    made = page.run("DATASPATIUM_SCENES.page()")
    file = folder / f"{name}.html"
    if made.get("files"):  # a website of several files, as it is when it is unpacked
        for path, data in made["files"].items():
            part = folder / name / path
            part.parent.mkdir(parents=True, exist_ok=True)
            part.write_bytes(base64.b64decode(data))
        file = folder / name / "index.html"
    else:
        file.write_text(made["html"], encoding="utf-8", newline="")
    own = Page(browser, file.as_uri() + made.get("hash", ""))
    try:
        until(own, "location.protocol === 'file:' && document.readyState === 'complete'", 60)
        held = until(own, made["check"], 20)
        time.sleep(1)
        lines, faults = [], []
        for width, height in ((1400, 1000), (768, 1024)) + (((390, 844),) if made.get("files") else ()):
            own.size(width, height, width == 390)
            time.sleep(0.5)
            (folder / f"{name}-{width}.png").write_bytes(own.picture())
            wide = own.run("document.documentElement.scrollWidth - document.documentElement.clientWidth")
            if made.get("files") and wide > 0:
                faults.append(f"{wide} px too wide at {width}")
        if made.get("files"):  # a website is also read aloud and put on paper
            told, bad = spoken(own)
            lines, faults = lines + told, faults + bad
            own.size(1400, 1000)
            paper = base64.b64decode(own.call("Page.printToPDF", {"paperWidth": 8.27, "paperHeight": 11.69, "printBackground": False, "preferCSSPageSize": True})["data"])
            (folder / f"{name}-paper.pdf").write_bytes(paper)
            lines.append(f"PAPER {len(re.findall(rb'/Type\s*/Page[^s]', paper))} pages")
        said = own.said()
        return ([] if held else ["  FAILED: does not hold in the page: " + made["check"]]) + ["    FAULT " + x for x in faults] + ["    " + x for x in lines + said], bool(held) and not faults
    finally:
        own.close()


# The 3D view with a tool's fields over its foot (narrow windows): what the fields may not hide. Null when there is none in the picture.
DOCK = """(() => { const dock = [...document.querySelectorAll('.dm-model-pane > .dm-model-tool-dock')].find((x) => x.offsetHeight && getComputedStyle(x).position === 'absolute');
  const host = dock && [...dock.parentElement.querySelectorAll('.dm-model-host:not(.dm-model-plan)')].find((x) => x.offsetHeight && x.querySelector('canvas'));
  const box = (el) => { const r = el.getBoundingClientRect(); return [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)].map(Math.round); };
  return host ? { host: box(host), dock: box(dock) } : null; })()"""
DRAWN = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => r(1), 150))))"
APART = """(async (a, b, host, dock) => {
  const read = async (s) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: 'image/png' })); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); };
  const [one, two] = [await read(a), await read(b)]; let all = 0; let apart = 0;
  for (let y = host[1]; y < Math.min(host[3], one.height); y++) for (let x = host[0]; x < Math.min(host[2], one.width); x++) {
    if (x >= dock[0] - 12 && x <= dock[2] + 12 && y >= dock[1] - 12 && y <= dock[3] + 12) continue;
    const i = (y * one.width + x) * 4; all++; if (Math.abs(one.data[i] - two.data[i]) + Math.abs(one.data[i + 1] - two.data[i + 1]) + Math.abs(one.data[i + 2] - two.data[i + 2]) > 12) apart++;
  }
  return all ? apart / all : null; })"""
STYLES = "((css) => { const old = document.getElementById('dm-picture-check'); if (old) old.remove(); if (css) { const s = document.createElement('style'); s.id = 'dm-picture-check'; s.textContent = css; document.head.append(s); } return 1; })"


def hidden_part(page: Page, css: str = "") -> float | None:
    """How much of the 3D view beside a tool's fields looks another way when the fields are hidden: the browser drew something of them there, which
    no script in the page can see (P-3080). None when no fields lie over a 3D view. css: styles to try it with."""
    at = page.run(DOCK)
    if not at:
        return None
    try:
        if css:  # out of the layout and back, so that it is drawn anew
            page.run(f"{STYLES}({json.dumps(css + ' .dm-model-tool-dock { display: none !important; }')})")
            page.run(DRAWN)
            page.run(f"{STYLES}({json.dumps(css)})")
        page.run(DRAWN)
        shown = page.picture()
        page.run(f"{STYLES}({json.dumps(css + ' .dm-model-tool-dock { opacity: 0 !important; }')})")
        page.run(DRAWN)
        bare = page.picture()
        return page.run(f"{APART}({json.dumps(base64.b64encode(shown).decode())}, {json.dumps(base64.b64encode(bare).decode())}, {at['host']}, {at['dock']})")
    finally:
        page.run(f"{STYLES}('')")
        page.run(DRAWN)


COVER = 0.02
PLAIN = ".dm-model-pane > .dm-model-tool-dock { background: var(--dm-surface) !important; }"
PATCH = ".dm-model-pane > .dm-model-tool-dock::before { content: ''; position: fixed; inset: 0 0 60% 0; background: var(--dm-surface); }"


def covered(page: Page, where: str, control: bool) -> tuple[list[str], bool]:
    """The lines about what covers the 3D view, and whether it holds. control: the check is tried too, with an empty area over the view, which it
    must see, and with the plain colour that the browser once drew twice, of which it only says whether this browser does so."""
    part = hidden_part(page)
    if part is None:
        return ([f"  FAILED: no tool's fields over the 3D view to try ({where})"], False) if control else ([], True)
    lines = [f"  FAILED: {part:.0%} of the 3D view is hidden beside the tool's fields ({where})"] if part > COVER else []
    if control:
        patch, plain = hidden_part(page, PATCH) or 0, hidden_part(page, PLAIN) or 0
        lines.append(f"    CONTROL {where}: {part:.1%} hidden as it is, {patch:.1%} with an empty area over the view, {plain:.1%} with the dock's plain colour (red above {COVER:.0%})")
        if patch <= COVER:
            lines.append("  FAILED: the check does not see an empty area over the 3D view")
    return lines, not any("FAILED:" in x for x in lines)


def take(browser: Browser, scene: dict, out: pathlib.Path, lang: str = "") -> dict:
    """One scene. The answer: its lines for measures.txt, and whether it reached its end."""
    name, lines, states, started = scene["name"], [], 0, time.time()
    folder = out / name
    folder.mkdir(parents=True, exist_ok=True)
    page = Page(browser, PAGE)
    failed = False
    try:
        if not until(page, "!!globalThis.DATASPATIUM_SCENES", 120):
            raise TimeoutError("the page did not start")
        if lang:
            page.run("(async () => { const i = Dataspatium.require('ui/i18n'); await i.loadLanguage(%s); i.setLanguage(%s); return 1; })()" % ((json.dumps(lang),) * 2))
        source = (ROOT / "tests" / scene["file"]).read_text(encoding="utf-8") if scene["file"] else None
        page.run(f"void DATASPATIUM_SCENES.run({json.dumps(name)}, {json.dumps(source)})", wait=False)
        while True:
            state = until(page, "(() => { const s = DATASPATIUM_SCENES.state(); return s.picture || s.done ? s : null; })()", LIMIT)
            label = state["picture"] if state else "stod-still"
            if state and not label:
                break
            if not state:
                failed = True
                step = page.run("DATASPATIUM_SCENES.state().step")
                lines.append(f"  FAILED: nothing new in {LIMIT} s, waiting for {step}")
            elif label == "fel":
                failed = True
            states += 1
            if state and state.get("page"):
                told, held = made_page(browser, page, folder, f"{states:02d}-{label}")
                failed = failed or not held
                lines += [f"  {states:02d} {label}"] + told
                page.run("DATASPATIUM_SCENES.next()")
                continue
            files, measured = [], collections.OrderedDict()
            for width, height, theme in FINGER_VIEWS if scene.get("finger") else LANG_VIEWS if lang else VIEWS + [(w, 1000, theme) for w in scene["widths"] for theme in ("light", "dark")]:
                page.size(width, height, finger=bool(scene.get("finger")))
                page.run(f"DATASPATIUM_SCENES.ready({json.dumps(theme)})")
                to = folder / f"{states:02d}-{label}-{width}-{theme}.png"
                to.write_bytes(page.picture())
                files.append(to)
                if width < 1100:
                    told, held = covered(page, f"{states:02d}-{label}-{width}-{theme}", label == scene.get("covered") and width < 760)
                    lines += told
                    failed = failed or not held
                for line in page.run("DATASPATIUM_SCENES.audit()"):
                    measured.setdefault(line, []).append(f"{width} {theme}")
            page.size(*VIEWS[0][:2])
            page.run("DATASPATIUM_SCENES.ready('light')")
            lines.append(f"  {states:02d} {label}")
            lines += [f"    {line}  ({', '.join(where)})" for line, where in measured.items()]
            lines += ["    " + x for x in page.said()]
            sheet(browser, out, files, f"{name} {states:02d} {label}", out / "sheets" / f"{name}-{states:02d}-{label}.png")
            if not state:
                break
            page.run("DATASPATIUM_SCENES.next()")
        errors = page.run("DATASPATIUM_SCENES.state().errors")
        failed = failed or bool(errors) or not states
        lines += ["  FAILED: " + x for x in errors] + ["    " + x for x in page.said()]
    except (RuntimeError, TimeoutError, KeyError) as err:
        failed = True
        lines.append(f"  FAILED: {err}")
        lines += ["    " + x for x in page.said()]
    finally:
        try:
            page.close()
        except (RuntimeError, TimeoutError):
            pass
    head = f"== {name}: {states} states, {time.time() - started:.0f} s{', FAILED' if failed else ''}"
    return {"name": name, "failed": failed, "states": states, "lines": [head] + lines}


def scenes_of(browser: Browser) -> list[dict]:
    page = Page(browser, PAGE)
    try:
        if not until(page, "!!globalThis.DATASPATIUM_SCENES", 120):
            raise OSError("the page with the scenes did not start: " + "; ".join(page.said()))
        return page.run("DATASPATIUM_SCENES.list()")
    finally:
        page.close()


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default="pictures")
    parser.add_argument("--scenes", default="", help="names or their beginnings, with commas; empty for all")
    parser.add_argument("--shard", default="1/1")
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--lang", default="", help="the app's language in the pictures, such as de")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.check:
        return subprocess.run(["node", "-e", CHECK, ROOT.as_posix()], check=False).returncode
    exe = next((x for x in BROWSERS if os.path.exists(x)), None) or shutil.which("msedge") or shutil.which("google-chrome")
    if not exe:
        print("no Edge or Chrome")
        return 2
    out = pathlib.Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    first = Browser(exe)
    browsers = [first]
    try:
        every = scenes_of(first)
        wanted = [x for x in args.scenes.split(",") if x]
        unknown = [w for w in wanted if not any(s["name"].startswith(w) for s in every)]
        if unknown:
            print("no scene begins with " + ", ".join(unknown) + "; there are " + ", ".join(s["name"] for s in every))
            return 2
        chosen = [s for s in every if not wanted or any(s["name"].startswith(w) for w in wanted)]
        i, n = (int(x) for x in args.shard.split("/"))
        chosen = chosen[i - 1::n]
        queue = collections.deque(chosen)
        results: dict[str, dict] = {}

        def work(browser: Browser):
            while True:
                try:
                    scene = queue.popleft()
                except IndexError:
                    return
                try:
                    got = take(browser, scene, out, args.lang)
                except OSError as err:  # the browser is gone: the scene counts as failed, and the rest goes on in a new one
                    got = {"name": scene["name"], "failed": True, "states": 0, "lines": [f"== {scene['name']}: FAILED: {err}"]}
                    browser.close()
                    browser = Browser(exe)
                    browsers.append(browser)
                results[scene["name"]] = got
                print(got["lines"][0], flush=True)
                for line in got["lines"]:
                    if ("FAILED:" in line or "CONTROL " in line) and line != got["lines"][0]:
                        print(line, flush=True)

        for _ in range(max(1, args.jobs) - 1):
            browsers.append(Browser(exe))
        threads = [threading.Thread(target=work, args=(b,)) for b in list(browsers)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
    finally:
        for browser in browsers:
            browser.close()
    done = [results[s["name"]] for s in chosen if s["name"] in results]
    lines = [line for r in done for line in r["lines"]]
    # What comes back in scene after scene is first in the file, once.
    kinds = collections.Counter(re.sub(r"  \([^()]*\)$", "", x).strip() for x in lines if re.match(r"    [A-Z]+ ", x))
    often = [f"{n:4d} × {x}" for x, n in kinds.most_common(60) if n > 2]
    (out / "measures.txt").write_text("\n".join(["Seen in more than two states:"] + often + [""] + lines) + "\n", encoding="utf-8")
    bad = [r["name"] for r in done if r["failed"]]
    print(f"pictures: {len(done)} scenes, {sum(r['states'] for r in done)} states, {len(bad)} failed" + (": " + ", ".join(bad) if bad else ""))
    return 1 if bad or len(done) < len(chosen) else 0


if __name__ == "__main__":
    sys.exit(main())
