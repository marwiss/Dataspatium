#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Tries Anslut against the server that Dataregium's own start file sets up, as a person has it on a computer of their own (P-2303).

Only on GitHub's machines, which are thrown away: it installs a server. The start file is fetched from Dataregium's release and held to
the SHA-256 below, which is that of the file that was read before it was let run; a new release is read and then named here. It is run as
it is, its lines are timed, and the password it says once is typed into the server's own page and cut out of all that is written.

Then the app of this commit is driven through its interface with WebDriver, in each browser with an empty profile: Anslut, every
question that comes, the sign-in, a model saved on the own server and fetched from it again. It is opened from a file, from http on this
computer and from https under the app's own address, which is led to this computer (the hosts file) and which the browser is told to take
for a page on the net, so that it asks what it asks of the real one. Every question and press is written down with its second.

  python -I tools/check_startfile.py --out <folder>             the server and the browsers of this system
  python -I tools/check_startfile.py --out <folder> --only edge-file,firefox-https

Exit code: 0 all passed, 1 something failed.
"""
from __future__ import annotations

import argparse
import base64
import functools
import hashlib
import hmac
import http.server
import json
import os
import pathlib
import re
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
WINDOWS = os.name == "nt"
#: The start files that have been read, by their SHA-256.
FILES = {
    "dataregium.cmd": "db253f8206784df3b99ab9d6a7521505181c8929566c1cd84209103f21ee66f0",
    "dataregium.sh": "4b97986833d6cc1a675806b95604d3de7c6c4eeb202506a38553ac15dc74364d",
}
VERSION = "0.3.0"
AT = f"https://github.com/marwiss/Dataregium/releases/download/v{VERSION}/"
ENGINE = "http://127.0.0.1:8000"
# What the start file opens once the server is up (P-2814).
LINK = "#/inhamta/opencde?server=" + urllib.parse.quote(ENGINE, safe="")
HOST = "client.opencdeserver.org"
MODEL = "presets/exempeldata/ac20-fzk-haus.ifc"
PEOPLE = {"IFCPERSON", "IFCORGANIZATION", "IFCPERSONANDORGANIZATION", "IFCOWNERHISTORY", "IFCAPPLICATION", "IFCPOSTALADDRESS", "IFCTELECOMADDRESS"}
# The review's parts all kept; and each file the app gives the server, held as it went. (On the app itself: Firefox gives each script a global of its own.)
KEEP = """const d = [...document.querySelectorAll('dialog[open]')].pop(); const all = d ? [...d.querySelectorAll('dm-select')].filter((x) => (x.options || []).some((o) => o.value === 'keep')) : [];
const own = d && d.querySelector('[data-review-server-choice]');  // one answer for all of it
for (const x of own ? [own] : all) { x.value = 'keep'; x.dispatchEvent(new Event('change', { bubbles: true })); } return all.length > 0 && all.every((x) => x.value === 'keep');"""
ANSWER = """const s = document.querySelector('dialog[open] [data-review-server-choice]'); if (!s || s.value) return false;
s.value = 'replace'; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value === 'replace';"""
FORGET = "const p = await Dataspatium.ensure(['server-answer'], () => Dataspatium.require('data/server-privacy')); await p.forget('http://127.0.0.1:8000'); return true;"
SPY = """await Dataspatium.ensure(['cde', 'dela']).catch(() => null); const o = Dataspatium.require('api/families/opencde'); if (Dataspatium.startfileSent) return;
Dataspatium.startfileSent = []; const was = o.createContainer; o.createContainer = (...x) => { Dataspatium.startfileSent.push(x[3]); return was(...x); };"""
BASE64 = "const pack = (y) => { let t = ''; for (let i = 0; i < y.length; i += 32768) t += String.fromCharCode(...y.subarray(i, i + 32768)); return btoa(t); }; "
KEY = "element-6066-11e4-a52e-4f735466cecf"
secret = {"password": ""}
T0 = time.monotonic()


def say(text):
    text = str(text)
    if secret["password"]:
        text = text.replace(secret["password"], "<the password>")
    text = re.sub(r"((?:code|state|code_challenge)(?:=|%3D))[^&%\s\"']+", r"\1…", text)
    print(f"{time.monotonic() - T0:7.1f} s  {text}", flush=True)


def fetch(url, to):
    with urllib.request.urlopen(url, timeout=120) as answer, open(to, "wb") as out:
        shutil.copyfileobj(answer, out)


# ---------------------------------------------------------------------------------------------------------------- the server
class Engine:
    """The start file, run as a double-click runs it but for the closing `pause`, its lines read as they come."""

    def __init__(self, path, home):
        env = {**os.environ, "DATAREGIUM_NO_PAUSE": "1", "DATAREGIUM_HOME": str(home), "PYTHONUTF8": "1"}
        command = ["cmd", "/d", "/c", str(path)] if WINDOWS else ["sh", str(path)]
        more = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if WINDOWS else {"start_new_session": True}
        self.began = time.monotonic()
        self.process = subprocess.Popen(command, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **more)
        self.lines = []
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for raw in self.process.stdout:
            line = re.sub(r"\x1b\[[0-9;]*m", "", raw.decode("utf-8", "replace")).rstrip()
            found = re.search(r"^\s+password:?\s+(\S+)(?:\s+\(shown once\))?$", line, re.I)
            if found:
                secret["password"] = found[1]
            self.lines.append(line)
            if line and not re.search(r'"(GET|POST|OPTIONS|PUT) |:ERROR:', line) and time.monotonic() - self.began < 900:
                say(f"start file | {line[:300]}")

    def wait(self, seconds):
        """Until it says that it runs; the seconds it took."""
        while time.monotonic() - self.began < seconds:
            if any(f"Dataregium runs on {ENGINE}" in x for x in self.lines):
                return time.monotonic() - self.began
            if self.process.poll() is not None:
                raise RuntimeError("the start file ended: " + " / ".join(self.lines[-15:]))
            time.sleep(0.2)
        raise RuntimeError("the server did not start in time: " + " / ".join(self.lines[-15:]))

    def stop(self):
        """As Ctrl+C or a closed window; the seconds until nothing answers."""
        began = time.monotonic()
        if WINDOWS:
            self.process.send_signal(signal.CTRL_BREAK_EVENT)
        else:
            os.killpg(self.process.pid, signal.SIGINT)
        try:
            self.process.wait(90)
        except subprocess.TimeoutExpired:
            self.process.kill()
            say("the start file did not end by itself in 90 s")
        return time.monotonic() - began


# ------------------------------------------------------------------------------------------------------------------- the app
class Quiet(http.server.SimpleHTTPRequestHandler):
    seen = set()

    def log_message(self, *_args):
        pass

    def end_headers(self):
        self.seen.add(self.server.server_address[1])
        super().end_headers()


def serve(port, folder=None):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Quiet, directory=str(ROOT)))
    if folder:
        cert, key = pathlib.Path(folder) / "cert.pem", pathlib.Path(folder) / "key.pem"
        openssl = shutil.which("openssl") or r"C:\Program Files\Git\usr\bin\openssl.exe"
        subprocess.run([openssl, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=" + HOST, "-addext", "subjectAltName=DNS:" + HOST, "-keyout", str(key), "-out", str(cert)],
                       check=True, capture_output=True, env={**os.environ, "MSYS_NO_PATHCONV": "1", "MSYS2_ARG_CONV_EXCL": "*"})
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(cert, key)
        server.socket = context.wrap_socket(server.socket, server_side=True, do_handshake_on_connect=False)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


# ----------------------------------------------------------------------------------------------------------------- the browser
class Refused(Exception):
    pass


class Browser:
    """One browser with an empty profile, through its own driver (the W3C's WebDriver, spoken with the standard library)."""

    def __init__(self, name, out, public=False):
        self.name, self.out, self.shots = name, out, 0
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        self.base = f"http://127.0.0.1:{port}"
        self.downloads = tempfile.mkdtemp(prefix="hamtat-")
        if name == "firefox":
            folder = os.environ.get("GECKOWEBDRIVER")
            driver = [os.path.join(folder, "geckodriver") if folder else "geckodriver", "--port", str(port), "--websocket-port", "0", "--allow-system-access"]
            prefs = {"browser.download.folderList": 2, "browser.download.dir": self.downloads, "intl.accept_languages": "sv-SE,sv,en"}
            if public:
                prefs["network.lna.address_space.public.override"] = "127.0.0.1:443"
            options = {"moz:firefoxOptions": {"prefs": prefs, "args": ["-width", "1400", "-height", "1000"]}}
        else:
            chrome = name == "chrome"
            folder = os.environ.get("CHROMEWEBDRIVER" if chrome else "EDGEWEBDRIVER")
            exe = "chromedriver" if chrome else "msedgedriver"
            driver = [os.path.join(folder, exe) if folder else exe, f"--port={port}"]
            args = ["--window-size=1400,1000", "--no-first-run", "--lang=sv"] + ([] if WINDOWS else ["--no-sandbox"])
            if public:
                args.append("--ip-address-space-overrides=127.0.0.1:443=public")
            options = {"goog:chromeOptions" if chrome else "ms:edgeOptions": {"args": args, "prefs": {"download.default_directory": self.downloads}}}
        self.driver = subprocess.Popen(driver, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                self.http("GET", "/status")
                break
            except OSError:
                time.sleep(0.2)
        made = self.http("POST", "/session", {"capabilities": {"alwaysMatch": {"acceptInsecureCerts": True, "unhandledPromptBehavior": "ignore", **options}}})
        self.path = "/session/" + made["sessionId"]
        self.version = made["capabilities"].get("browserVersion", "")

    def http(self, method, path, body=None):
        data = None if method == "GET" or method == "DELETE" else json.dumps(body or {}).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=330) as answer:
                return json.loads(answer.read())["value"]
        except urllib.error.HTTPError as err:
            value = json.loads(err.read()).get("value", {})
            raise Refused(f"{value.get('error')}: {str(value.get('message'))[:400]}") from None

    def call(self, method, path, body=None):
        return self.http(method, self.path + path, body)

    def go(self, url):
        self.call("POST", "/url", {"url": url})

    def js(self, script, *args):
        return self.call("POST", "/execute/sync", {"script": script, "args": list(args)})

    def later(self, script, *args):
        """An async function's answer."""
        out = self.call("POST", "/execute/async", {"script": f"const done = arguments[arguments.length - 1]; (async (...a) => {{ {script} }})(...Array.from(arguments).slice(0, -1)).then((v) => done({{v}}), (e) => done({{e: String(e && e.message || e)}}));", "args": list(args)})
        if "e" in out:
            raise Refused(out["e"])
        return out.get("v")

    def until(self, script, seconds, what, *args):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            try:
                value = self.js(script, *args)
            except Refused:
                value = None
            if value:
                return value
            time.sleep(0.2)
        raise Refused(f"waited {seconds} s for {what}")

    def press(self, find, what, seconds=30):
        """A real press on what the script finds, which the browser counts as the person's."""
        element = self.until(find, seconds, what)
        for _ in range(10):
            try:
                self.call("POST", f"/element/{element[KEY]}/click", {})
                say(f"  {self.name} press: {what}")
                return
            except Refused as err:
                if "Reached error page" in str(err):  # pressed, and it led to the address that never answers
                    say(f"  {self.name} press: {what}")
                    return
                if "intercept" not in str(err) and "stale" not in str(err) and "interactable" not in str(err):
                    raise
                time.sleep(0.5)
                element = self.until(find, seconds, what)
        raise Refused("could not press " + what)

    def write(self, selector, text):
        element = self.until("return document.querySelector(arguments[0])", 10, selector, selector)
        self.call("POST", f"/element/{element[KEY]}/value", {"text": text})

    def windows(self):
        return self.call("GET", "/window/handles")

    def to(self, handle):
        self.call("POST", "/window", {"handle": handle})

    def shot(self, label):
        self.shots += 1
        try:
            (self.out / f"{self.case}-{self.shots:02d}-{label}.png").write_bytes(base64.b64decode(self.call("GET", "/screenshot")))
        except (Refused, OSError):
            pass

    def close(self):
        try:
            self.http("DELETE", self.path)
        except (Refused, OSError):
            pass
        self.driver.terminate()


def powershell(script, seconds=60):
    done = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], capture_output=True, timeout=seconds, check=False)
    return (done.stdout + done.stderr).decode("utf-8", "replace").strip()


def desktop(out, name):
    """The whole screen, with what a browser or Windows draws outside the page."""
    if not WINDOWS:
        return
    path = str(out / f"{name}.png").replace("'", "''")
    said = powershell("Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.SystemInformation]::VirtualScreen; $m=New-Object System.Drawing.Bitmap $b.Width,$b.Height; "
                      f"$g=[System.Drawing.Graphics]::FromImage($m); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $m.Save('{path}')")
    if said:
        say("  no picture of the screen: " + said[:200])


#: The named controls of the windows whose title matches: what a person reads outside the page.
CONTROLS = """[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$root=[System.Windows.Automation.AutomationElement]::RootElement; $all=[System.Windows.Automation.Condition]::TrueCondition
foreach($w in $root.FindAll('Children',$all)){ if($w.Current.Name -notmatch '%s'){continue}
 foreach($e in $w.FindAll('Descendants',$all)){ $n=$e.Current.Name; if($n -match '%s'){ "$($e.Current.ControlType.ProgrammaticName) | $n"
  if('%s' -and $n -match '%s'){ try{ $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); 'pressed | '+$n; exit }catch{ 'not pressed | '+$_ } } } } }"""


def controls(window, read, press=""):
    if not WINDOWS:
        return []
    try:
        return [x.strip() for x in powershell(CONTROLS % (window, read, press, press), 90).splitlines() if x.strip()]
    except subprocess.TimeoutExpired:
        return ["(the screen could not be read in 90 s)"]


# ------------------------------------------------------------------------------------------------------------------- the errand
SEEN = "const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; "
#: The open dialog, as its title, its text and its buttons.
DIALOG = SEEN + "const d = [...document.querySelectorAll('dialog[open]')].pop(); if (!d) return null; return {title: (d.querySelector('.dm-dialog-head') || d).textContent.trim().slice(0, 200), text: (d.querySelector('.dm-dialog-body') || d).textContent.trim().slice(0, 700), buttons: [...d.querySelectorAll('.dm-dialog-actions dm-button, .dm-dialog-actions button')].map((b) => b.getAttribute('label') || b.textContent.trim()).filter((x, i, a) => x && a.indexOf(x) === i)};"
MAIN = "const d = [...document.querySelectorAll('dialog[open]')].pop(); if (!d) return null; const all = [...d.querySelectorAll('.dm-dialog-actions button')]; return all[all.length - 1] || null;"
LABELLED = SEEN + "const at = %s; return [...document.querySelectorAll(at)].find((b) => vis(b) && (b.getAttribute('label') || b.textContent).trim() === %s) || null;"


def labelled(key, at="dm-button button, button, a"):
    """The visible button with a text of the app, by its key."""
    return SEEN + f"const want = Dataspatium.require('ui/i18n').t({json.dumps(key)}); return [...document.querySelectorAll({json.dumps(at)})].find((b) => vis(b) && (b.textContent.trim() === want || (b.closest('dm-button') && b.closest('dm-button').getAttribute('label') === want))) || null;"


def opened(b, link=False):
    """The card with Anslut, by the source's own row in Inhämta; its group is unfolded first when it is folded. By the link the start file
    opens (P-2814) the card is there by itself, with the server's port filled in."""
    # The first visit asks for the language, and then offers the course.
    b.press(MAIN, "keep the language of the first visit", 30)
    b.until("return !document.querySelector('dialog[open]')", 20, "the language chosen")
    try:
        b.press(labelled("course.later"), "the course later", 8)
    except Refused:
        say(f"  {b.name}: no course was offered")
    if link:
        try:
            port = b.until("const p = document.querySelector('[data-local-connect]') && document.querySelector('[data-local-port] input'); return p ? p.value : null", 60, "the card with Anslut from the link")
            if port != ENGINE.rsplit(":", 1)[1]:
                raise Refused(f"the card says port {port!r}")
        except Refused:
            b.shot("no-card")
            raise
        return
    b.js("location.hash = '#/inhamta'")
    row = SEEN + "return [...document.querySelectorAll('.dm-left [data-source=\"opencde\"]')].find(vis) || null"
    try:
        b.press(row, "the row for an OpenCDE server", 20)
        b.until("return !!document.querySelector('[data-local-connect]')", 60, "the card with Anslut")
    except Refused:
        b.shot("no-card")
        say("  the page: " + str(b.js("return location.hash + ' | ' + document.body.innerText.slice(0, 1500)")).replace("\n", " / "))
        raise


class Errand:
    """What a person meets from Anslut to the model fetched again."""

    def __init__(self, browser, kind, out):
        self.b, self.kind, self.out = browser, kind, out
        self.questions, self.presses, self.began = [], 0, 0.0
        self.keep = self.kept = False

    def asked(self, who, text):
        self.questions.append((round(time.monotonic() - self.began, 1), who, " ".join(str(text).split())[:700]))
        say(f"  {self.b.name} question from {who}: {' '.join(str(text).split())[:700]}")

    def press(self, find, what, seconds=30):
        self.b.press(find, what, seconds)
        self.presses += 1

    def permission(self):
        return self.b.later("try { return (await navigator.permissions.query({name: 'loopback-network'})).state; } catch (e) { return 'not known: ' + e.message; }")

    def through(self, done, seconds, what):
        """Answers every question as a person who says yes, until `done` holds."""
        b, end, main, asked = self.b, time.monotonic() + seconds, self.b.call("GET", "/window"), False
        while time.monotonic() < end:
            for handle in b.windows():
                if handle != main:
                    self.sign_in(handle, main)
            dialog = b.js(DIALOG)
            if dialog:
                self.asked("the app", f"{dialog['title']} | {dialog['text']} | {dialog['buttons']}")
                if self.keep and b.js(KEEP):
                    self.kept = True
                    say("  every part of the review set to Behåll")
                elif b.js(ANSWER):
                    say("  the question for the server answered with codes")
                b.shot("question")
                self.press(MAIN, "the main button of " + dialog["title"])
                b.until("return ![...document.querySelectorAll('dialog[open]')].some((d) => (d.querySelector('.dm-dialog-head') || d).textContent.trim().startsWith(arguments[0]))", 120, "the dialog closed", dialog["title"][:60])
                continue
            value = b.js(done)
            if value:
                return value
            if self.kind == "https" and not asked and self.permission() == "prompt":
                asked = self.browser_asks()
            time.sleep(0.3)
        b.shot("stuck")
        desktop(self.out, b.case + "-stuck")
        raise Refused(f"waited {seconds} s for {what}; the page says: " + str(b.js("return [...document.querySelectorAll('.dm-error, .dm-toast')].map((x) => x.textContent.trim()).join(' | ').slice(0, 900)")))

    def browser_asks(self):
        """The browser's own question about this computer: read on the screen and answered there."""
        time.sleep(2)
        desktop(self.out, self.b.case + "-browser-asks")
        if self.b.name == "firefox":
            self.b.call("POST", "/moz/context", {"context": "chrome"})
            try:
                said = self.b.js("const p = document.getElementById('notification-popup'); const n = p && p.state === 'open' && p.firstElementChild; if (!n) return null; return [p.textContent.trim(), n.getAttribute('label'), n.getAttribute('name'), n.getAttribute('endlabel'), n.id, n.button && n.button.label, n.secondaryButton && n.secondaryButton.label, n.checkbox && n.checkbox.label].filter(Boolean).join(' | ');")
                if not said:
                    return False
                self.asked("Firefox", said)
                self.b.js("document.getElementById('notification-popup').firstElementChild.button.click();")
            finally:
                self.b.call("POST", "/moz/context", {"context": "content"})
        else:
            said = controls("Edge|Dataspatium", "opencdeserver|nätverk|network|enhet|device|Allow|Block|Tillåt|Blockera")
            if not said:
                return False
            self.asked("Edge", " / ".join(said)[:700])
            done = controls("Edge|Dataspatium", "^(Allow|Tillåt)", "^(Allow|Tillåt)")
            say("  answered on the screen: " + " / ".join(done))
            time.sleep(1)
            if self.permission() == "prompt":
                self.b.call("POST", "/permissions", {"descriptor": {"name": "loopback-network"}, "state": "granted"})
                say("  answered through the driver")
        self.presses += 1
        return True

    def sign_in(self, handle, main):
        """The server's own page: the name and the password typed and Allow pressed."""
        b = self.b
        try:
            b.to(handle)
            address = b.call("GET", "/url")
            if "/foundation/oauth2/auth" in address and b.js("return !!document.querySelector('button[name=\"decision\"][value=\"allow\"]')"):
                self.asked("Dataregium", b.js("return document.querySelector('main, body').innerText"))
                b.shot("sign-in")
                # Signed in at the server already, the person only allows the app.
                if b.js("return !!document.querySelector('input[name=\"password\"]')"):
                    b.write('input[name="username"]', "admin")
                    b.write('input[name="password"]', secret["password"])
                self.press("return document.querySelector('button[name=\"decision\"][value=\"allow\"]')", "allow on Dataregium's page")
                time.sleep(1.5)
                if self.kind == "file" and handle in b.windows():
                    # The page that never answers: its address is what the person copies back by hand.
                    address = b.call("GET", "/url")
                    b.shot("after-sign-in")
                    desktop(self.out, b.case + "-after-sign-in")
                    say(f"  the sign-in ended at {address[:120]}")
                    if "code=" in address:
                        b.call("DELETE", "/window")
                        b.to(main)
                        self.asked("the app", "copy the address of the page that did not open and paste it")
                        field = b.until("return document.querySelector('[data-manual-callback] input, dm-input[placeholder*=\"dataspatium-callback\"] input')", 20, "the field for the address")
                        b.call("POST", f"/element/{field[KEY]}/value", {"text": address})
                        self.press(labelled("opencde.manual.finish"), "the button that ends the sign-in")
        except Refused as err:
            if "no such window" not in str(err):
                raise
        finally:
            b.to(main)

    def run(self, address, link=False):
        b = self.b
        b.call("POST", "/timeouts", {"script": 240000, "pageLoad": 120000})
        b.go(address + "index.html" + (LINK if link else ""))
        ready = "return !!document.querySelector('.dm-shell') && !!globalThis.Dataspatium && Dataspatium.has('ui/i18n')"
        b.until(ready, 90, "the app")
        time.sleep(3)  # over http(s) the page loads itself once more for its service worker
        b.until(ready, 90, "the app")
        opened(b, link)
        say(f"  {b.name} {b.version}, {self.kind}: isSecureContext {b.js('return isSecureContext')}, loopback-network {self.permission()}")
        b.shot("card")
        self.began = time.monotonic()
        self.press("return document.querySelector('[data-local-connect] button, [data-local-connect]')", "Anslut")
        signed = "const c = document.querySelector('[data-opencde-local]'); return !!c && !document.querySelector('[data-opencde-signin]') && !!document.querySelector('[data-opencde-files], [data-opencde-documents-card], [data-opencde-documents]');"
        self.through(signed, 120, "signed in")
        self.connected = round(time.monotonic() - self.began, 1)
        b.shot("signed-in")
        say(f"  {b.name}, {self.kind}: signed in {self.connected} s after Anslut, {self.presses} presses, {len(self.questions)} questions")
        self.model(f"Hus {b.case}", False)
        self.model(f"Oförändrat {b.case}", True)

    def model(self, name, keep):
        """A model saved on the own server from its view, and fetched from the source's list again. The review offers to hide the people a
        model names, in the copy that goes: once its own choices are taken, once everything is kept and the file goes as it is."""
        b = self.b
        self.keep, self.kept = keep, False
        if keep:
            b.later(FORGET)  # as Fråga nästa gång in the server's setting: the review is shown again
        text = (ROOT / MODEL).read_bytes()
        if self.kind == "file":
            packed = base64.b64encode(text).decode()
            made = b.later("const bytes = Uint8Array.from(atob(a[0]), (c) => c.charCodeAt(0)); await Dataspatium.ensure(['import']).catch(() => null); const m = await Dataspatium.require('io/import').run(new File([bytes], a[1] + '.ifc'), { format: 'model' }, null, a[1]); return m.id;", packed, name)
        else:
            made = b.later("const bytes = await (await fetch(a[0])).arrayBuffer(); await Dataspatium.ensure(['import']).catch(() => null); const m = await Dataspatium.require('io/import').run(new File([bytes], a[1] + '.ifc'), { format: 'model' }, null, a[1]); return m.id;", MODEL, name)
        say(f"  a model of {len(text) // 1024} KiB is in the app: {made}")
        b.later(SPY)
        for attempt in (1, 2):
            b.js("location.hash = '#/bearbeta/' + arguments[0]", made)
            b.js("document.querySelectorAll('.dm-toast').forEach((x) => x.remove())")  # what was said before the project was made
            began = time.monotonic()
            self.press(SEEN + "return [...document.querySelectorAll('dm-menu-button[data-model-group=\"data\"] button')].find(vis) || null", "the menu Data", 60)
            self.press("return document.querySelector('[data-menu-item=\"own-save\"]')", "Spara på den egna servern")
            done = "const t = Dataspatium.require('ui/i18n').t; const said = [...document.querySelectorAll('.dm-toast')].map((x) => x.textContent).join(' | '); return said.includes(t('ownsave.noproject', {server: ''}).trim().slice(0, 25)) ? 'noproject' : said.includes(arguments[0]) ? said : null;"
            said = self.through(done.replace("arguments[0]", json.dumps(name)), 180, "the model saved")
            b.shot("saved")
            if said != "noproject":
                say(f"  saved in {time.monotonic() - began:.1f} s: {" ".join(said.split())[:200]}")
                break
            self.asked("the app", "the server has no project: make one in Hantera and save again")
            if attempt == 2:
                raise Refused("no project")
            self.project()
        b.js("location.hash = '#/inhamta/' + encodeURIComponent('opencde?server=http://127.0.0.1:8000')")
        if keep and not self.kept:
            raise Refused("the review never offered to keep what the model names")
        self.fetch_again(name, text, keep)

    def code(self):
        """The six digits an authenticator app shows (RFC 6238); one already used is waited out, as a person must."""
        while int(time.time() // 30) <= secret.get("step", 0):
            time.sleep(1)
        secret["step"] = step = int(time.time() // 30)
        mac = hmac.new(base64.b32decode(secret["key"] + "=" * (-len(secret["key"]) % 8)), step.to_bytes(8, "big"), hashlib.sha1).digest()
        at = mac[-1] & 15
        return str((int.from_bytes(mac[at:at + 4], "big") & 0x7FFFFFFF) % 1000000).zfill(6)

    def second_step(self):
        b = self.b
        self.press("return document.querySelector('input[value=\"two_step_begin\"]').form.querySelector('button')", "turn on two-step sign-in")
        time.sleep(1.5)
        found = re.search(r"secret=([A-Z2-7]+)", b.js("return document.body.innerText"))
        if not found:
            b.shot("no-key")
            raise Refused("the page shows no key for the authenticator app")
        secret["key"] = found.group(1)
        b.write('input[name="setup_code"]', self.code())
        self.press("return document.querySelector('input[name=\"setup_code\"]').form.querySelector('button')", "confirm the six digits")
        time.sleep(1.5)

    def project(self):
        """A project made at the server's own administration, the one way there is from every place the app is opened."""
        b, main = self.b, self.b.call("GET", "/window")
        began = time.monotonic()
        tab = b.call("POST", "/window/new", {"type": "tab"})["handle"]
        b.to(tab)
        try:
            b.go(ENGINE + "/admin/projects/new")
            if b.js("return !!document.querySelector('input[name=\"password\"]')"):
                self.asked("Dataregium", b.js("return document.querySelector('main, body').innerText"))
                b.write('input[name="username"]', "admin")
                b.write('input[name="password"]', secret["password"])
                self.press("return document.querySelector('form button[value=\"allow\"], form button[type=\"submit\"], form button')", "sign in at the administration")
                time.sleep(1.5)
            if not b.js("return !!document.querySelector('form[action=\"/admin/projects\"] input[name=\"name\"]')"):
                b.go(ENGINE + "/admin/projects/new")
            b.shot("new-project")
            stepped = b.js("return !!document.querySelector('input[value=\"two_step_begin\"]')")
            if stepped:
                # the administration asks for the second step first, also on a server of one's own
                self.asked("Dataregium", "the administration wants two-step sign-in turned on, with an authenticator app, before a project can be made")
                self.second_step()
                b.go(ENGINE + "/admin/projects/new")
            b.write('form[action="/admin/projects"] input[name="name"]', "Mitt projekt")
            self.press("return document.querySelector('form[action=\"/admin/projects\"] button')", "make the project")
            time.sleep(1.5)
            say(f"  the project was made in {time.monotonic() - began:.1f} s: {b.call('GET', '/url')}")
            # who made the project is no member of it, and the role offered first (viewer) may not send anything
            self.asked("Dataregium", "a new project has no members, not even its maker: add yourself with a role that may send")
            b.js("const f = document.querySelector('select[name=\"user_id\"]').form; const u = f.querySelector('[name=\"user_id\"]');"
                 "u.value = [...u.options].find((o) => o.textContent.trim() === 'admin').value; f.querySelector('[name=\"role\"]').value = 'manager';")
            self.press("return document.querySelector('select[name=\"user_id\"]').form.querySelector('button')", "add yourself as manager of the project")
            time.sleep(1.5)
            b.shot("member")
            say(f"  a project one may send to in {time.monotonic() - began:.1f} s")
            if stepped:  # off again, so that the other cases are asked what a first visit asks
                b.go(ENGINE + "/account")
                b.write('input[name="off_password"]', secret["password"])
                b.write('input[name="off_code"]', self.code())
                self.press("return document.querySelector('input[value=\"two_step_disable\"]').form.querySelector('button')", "turn the second step off again")
                time.sleep(1.5)
        finally:
            b.call("DELETE", "/window")
            b.to(main)

    def fetch_again(self, name, text, keep):
        b = self.b
        self.press(SEEN + "const c = [...document.querySelectorAll('[data-opencde-files]')].find(vis); return c ? c.querySelector('dm-button button') : null", "the project's files", 60)
        row = SEEN + f"const r = [...document.querySelectorAll('[data-opencde-file]')].find((x) => vis(x) && x.getAttribute('data-opencde-file').includes({json.dumps(name)})); return r ? [...r.querySelectorAll('dm-button button')].pop() : null"
        began = time.monotonic()
        before = b.later("return (await Dataspatium.require('data/datasets').list()).map((d) => d.id)")
        self.press(row, "Hämta", 60)
        end = time.monotonic() + 120
        while not (new := b.later("return (await Dataspatium.require('data/datasets').list()).map((d) => d.id).filter((x) => !a[0].includes(x))", before)):
            if time.monotonic() > end:
                b.shot("not-fetched")
                raise Refused("the model was not fetched")
            time.sleep(0.5)
        b.shot("fetched")
        fetched = base64.b64decode(b.later(BASE64 + "await Dataspatium.ensure(['model']).catch(() => null); return pack((await Dataspatium.require('data/model').original(a[0])).bytes);", new[0]))
        sent = base64.b64decode(b.later(BASE64 + "return pack(new Uint8Array(await Dataspatium.startfileSent.pop().arrayBuffer()));"))
        say(f"  fetched again in {time.monotonic() - began:.1f} s: {len(fetched)} bytes, {len(sent)} sent, {len(text)} in the file read in")
        if fetched != sent:
            raise Refused(f"the server gave another file than the one sent: {different(sent, fetched)}")
        found = different(text, sent)
        say(f"  the same bytes as were sent; against the file read in: {found}")
        # Kept, the file goes as it was read in; else only what names people may be another, and nothing may be gone or new.
        if (text != sent) if keep else (found["gone"] or found["new"] or set(found["other values"]) - PEOPLE):
            raise Refused(f"the app sent another model than the one read in: {found}")



def different(one, two):
    """What two IFC files say differently, by STEP id: the rows gone and new, those of other values by class with an example, and those
    whose numbers are only written another way (1. and 1.0)."""
    number = re.compile(r"(?<![#\w'.])-?\d+\.\d*(?:E[+-]?\d+)?", re.I)

    def rows(data):
        body = data.decode("latin-1").partition("DATA;")[2]
        return {k: v for k, v in re.findall(r"#(\d+)\s*=\s*((?:[^';]|'[^']*')*);", body)}

    def plain(row):
        parts = re.split(r"('[^']*')", row)
        return "".join(x if i % 2 else number.sub(lambda m: repr(float(m.group())), "".join(x.split())) for i, x in enumerate(parts))
    a, b = rows(one), rows(two)
    out = {"rows": len(a), "gone": len(a.keys() - b.keys()), "new": len(b.keys() - a.keys()), "written another way": 0, "other values": {}, "head the same": one.partition(b"DATA;")[0] == two.partition(b"DATA;")[0]}
    for key in a.keys() & b.keys():
        if a[key] == b[key]:
            continue
        if plain(a[key]) == plain(b[key]):
            out["written another way"] += 1
        else:
            kind = a[key].partition("(")[0].strip()
            known = out["other values"].setdefault(kind, [0, a[key][:160], b[key][:160]])
            known[0] += 1
    return out


def downloaded(out, name):
    """The start file through the browser, as the card's link gives it: what the browser says about it, and what came."""
    b = Browser(name, out)
    b.case = name + "-download"
    try:
        b.go((ROOT / "index.html").as_uri())
        b.until("return !!document.querySelector('.dm-shell')", 90, "the app")
        opened(b)
        b.press("return document.querySelector('[data-local-install] summary')", "Är Dataregium inte installerat?", 60)
        b.press("return document.querySelector('[data-local-file=\"plain\"]')", "the start file's link")
        time.sleep(12)
        b.shot("page")
        desktop(out, b.case + "-screen")
        got = sorted(p.name for p in pathlib.Path(b.downloads).iterdir())
        zone = powershell(f"Get-ChildItem '{b.downloads}' | ForEach-Object {{ $_.Name; Get-Content $_.FullName -Stream Zone.Identifier -ErrorAction SilentlyContinue }}")
        say(f"  {name} download: {got}; {' '.join(zone.split())[:300]}")
        for line in controls("Edge|Firefox|Dataspatium", "dataregium|Keep|Delete|download|Behåll|Ta bort|laddas"):
            say(f"  {name} download, on the screen: {line[:200]}")
    finally:
        b.close()


def marked(out):
    """What Windows says of an unsigned .cmd from the net when it is double-clicked: a file of two lines with the same mark."""
    folder = pathlib.Path(tempfile.mkdtemp(prefix="marke-"))
    path = folder / "prov.cmd"
    path.write_text("@echo off\r\ntitle Provfil\r\necho ran> \"%~dp0ran.txt\"\r\n", encoding="ascii")
    with open(str(path) + ":Zone.Identifier", "w", encoding="ascii") as zone:
        zone.write("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://github.com/\r\n")
    subprocess.Popen(["explorer.exe", str(path)])
    time.sleep(8)
    desktop(out, "windows-marked-file")
    ran = (folder / "ran.txt").exists()
    say(f"  a marked .cmd opened as by a double-click: ran at once: {ran}")
    if not ran:
        for line in controls("Security|Säkerhet|Windows|Open File", "."):
            say(f"  Windows, on the screen: {line[:200]}")
        say("  " + powershell("(Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer').SmartScreenEnabled")[:100])


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True)
    parser.add_argument("--only", default="")
    options = parser.parse_args()
    if os.environ.get("GITHUB_ACTIONS") != "true":
        print("only on GitHub's machines: it installs a server")
        return 1
    out = pathlib.Path(options.out)
    out.mkdir(parents=True, exist_ok=True)
    work = pathlib.Path(tempfile.mkdtemp(prefix="startfil-"))
    name = "dataregium.cmd" if WINDOWS else "dataregium.sh"
    fetch(AT + name, work / name)
    if hashlib.sha256((work / name).read_bytes()).hexdigest() != FILES[name]:
        print(f"{name} is not the file that was read; read it, then name its SHA-256 here")
        return 1
    results = []

    def part(label, work_):
        say(f"== {label}")
        try:
            said = work_()
            results.append((label, True, said or ""))
        except Exception as err:  # noqa: BLE001  # each part is told, and the next is tried
            say(f"  FAIL {type(err).__name__}: {err}")
            results.append((label, False, f"{type(err).__name__}: {err}"))

    if WINDOWS:
        part("Windows and a marked file", lambda: marked(out))
        for browser in ("edge", "firefox"):
            part(f"{browser}: the start file downloaded", lambda browser=browser: downloaded(out, browser))
    say("== the start file, the first time")
    home = work / "Dataregium"
    engine = Engine(work / name, home)
    try:
        first = engine.wait(900)
        size = sum(p.stat().st_size for p in home.rglob("*") if p.is_file())
        results.append(("the start file, the first time", True, f"{first:.0f} s until the server answers; {size // 2**20} MiB in its folder"))
        desktop(out, "after-the-first-start")
        if not secret["password"]:
            raise RuntimeError("no password was said")
        kinds = ["file", "http"] + (["https"] if WINDOWS else [])
        serve(8080)
        if WINDOWS:
            serve(443, work)
        cases = [(x, k) for x in (("edge", "firefox") if WINDOWS else ("chrome", "firefox")) for k in kinds + ["link"]]
        only = [x for x in options.only.split(",") if x]
        for browser, kind in cases:
            case = f"{browser}-{kind}"
            if only and case not in only:
                continue

            def go(browser=browser, kind=kind, case=case):
                b = Browser(browser, out, public=kind == "https")
                b.case = case
                errand = Errand(b, kind, out)
                try:
                    errand.run({"file": ROOT.as_uri() + "/", "http": "http://127.0.0.1:8080/", "link": "http://127.0.0.1:8080/", "https": f"https://{HOST}/"}[kind], kind == "link")
                    if kind == "https" and 443 not in Quiet.seen:
                        raise Refused("the page did not come from this computer")
                    return f"signed in {errand.connected} s after Anslut; {errand.presses} presses in all"
                except Refused:
                    b.shot("failed")
                    raise
                finally:
                    for at, who, text in errand.questions:
                        say(f"  asked | {case} | {at} s | {who} | {text}")
                    b.close()

            part(case, go)
        say("== stopped and started again")
        ended = engine.stop()
        engine = Engine(work / name, home)
        again = engine.wait(300)
        results.append(("stopped and started again", True, f"stopped in {ended:.0f} s, answers again after {again:.0f} s"))
    except Exception as err:  # noqa: BLE001
        results.append(("the server", False, f"{type(err).__name__}: {err}"))
    finally:
        engine.stop()
    print()
    for label, ok, text in results:
        say(f"RESULT {'ok  ' if ok else 'FAIL'} {label}: {text}")
    return 0 if all(ok for _, ok, _ in results) else 1


if __name__ == "__main__":
    sys.exit(main())
