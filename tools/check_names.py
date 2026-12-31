#!/usr/bin/env python3
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""Check that every name a script uses is defined where it is used, and that a module takes what it asks for.

A name lost when code moves is no fault of syntax: the file loads, and the line that uses the name throws the first time someone
comes to it (P-1254: `unsaved`, `costCurve` and `opencde`). Read are src/, tests/, m/ and the root's scripts, with the tokens of
check_twins.py; nothing is installed and nothing is run. Five things are told:
  names      a name that no scope around it declares and that neither the language nor the browser has. The scopes are those of
             JavaScript: functions, arrow functions, methods, blocks, for and catch, with parameters, let, const, var, function and
             class, and patterns. A declaration counts in the whole of its scope, also above it
  modules    Dataspatium.define('...', [the modules asked for], (parameters) => ...) where the numbers differ: a module asked for
             and not taken leaves its name undefined, and a parameter too many is undefined. A module asked for only so that it is
             loaded stands last in the list, and its file says so with a comment: /* loaded only: data/x, data/y */

  calls      a name called whose nearest declaration is a number, a text, a list or an object: a counter with the name of a function
             further out (P-1374: the buttons of the findings' severities called a number)
  parts      a part of a module that the module does not give: `check.placeOf(...)` where data/plan-check returns no `placeOf`, by the
             parameter it is taken as, by Dataspatium.require, and by a pattern (P-1365: a function moved into a module and never
             returned). Only a module that ends with one `return { ... }` written out is held against it; a part that some script
             sets (a test's stand-in) must be one the module gives too
  early      a name used before its own const, let or class in the same function, or in what that is given: it throws there, also when
             a name further out has the same name (P-1517: `const turn` at the end of sheetsOf hid the helper turn() called above it).
             What a function inside does is left alone, as it may run later

A name that comes from outside the file (a worker's other parts) is said in a comment, as other tools read it: /* global warp */.
A name asked about with typeof somewhere in the file is taken to be allowed to be missing. BROWSER lists what the browser and its
workers have, by hand and only what is used, so that a lost `name`, `status` or `parent` is told too: write such a one as
window.name when it is meant, and add a new part of the browser to the list.

What it cannot see: a name used before the line that declares it in the same scope, a property of anything but a module, a parameter in
the wrong order, and code in strings.

Usage: python -I tools/check_names.py [repository root]
Exit code: 0 nothing found, 1 findings (each as file:line).
"""
import bisect
import importlib.util
import re
import sys
from pathlib import Path

SPEC = importlib.util.spec_from_file_location("check_twins", Path(__file__).resolve().parent / "check_twins.py")
TWINS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TWINS)
PUSH = TWINS.PUSH

KEYWORDS = set("""await break case catch class const continue debugger default delete do else export extends false finally for function if
import in instanceof let new null of return static super switch this throw true try typeof var void while with yield""".split())
LANGUAGE = set("""AggregateError Array ArrayBuffer Atomics BigInt BigInt64Array BigUint64Array Boolean DataView Date Error EvalError
FinalizationRegistry Float32Array Float64Array Function Infinity Int16Array Int32Array Int8Array Intl JSON Map Math NaN Number Object
Promise Proxy RangeError ReferenceError Reflect RegExp Set SharedArrayBuffer String Symbol SyntaxError TypeError URIError Uint16Array
Uint32Array Uint8Array Uint8ClampedArray WeakMap WeakRef WeakSet arguments decodeURI decodeURIComponent encodeURI encodeURIComponent
globalThis isFinite isNaN parseFloat parseInt undefined""".split())
BROWSER = set("""AbortController AbortSignal dispatchEvent addEventListener atob Blob BroadcastChannel btoa caches cancelAnimationFrame CanvasPattern
CanvasRenderingContext2D clearInterval clearTimeout CompressionStream console createImageBitmap crypto CSS customElements
CustomEvent Dataspatium DataTransfer DecompressionStream document DOMException DOMParser DOMPoint DragEvent Element eval Event
EventTarget fetch File FileReader FileReaderSync FocusEvent getComputedStyle Headers history HTMLCanvasElement HTMLElement
HTMLInputElement HTMLMediaElement Image ImageData importScripts indexedDB innerHeight innerWidth KeyboardEvent localStorage
location matchMedia MediaRecorder MessageChannel MessageEvent MouseEvent MutationObserver navigator Node NodeFilter
OffscreenCanvas performance PerformanceObserver PointerEvent queueMicrotask ReadableStream removeEventListener Request
requestAnimationFrame ResizeObserver Response RTCPeerConnection screen self sessionStorage setInterval setTimeout SharedWorker
StorageEvent structuredClone SVGElement TextDecoder TextEncoder TransformStream URL URLSearchParams WebAssembly WebGL2RenderingContext WheelEvent
window Worker WorkerGlobalScope XMLHttpRequest XMLSerializer""".split())
# The parts of the workers, one function each, put before the code that uses them (Dataspatium.workers.functionSource).
PART = re.compile(r"\bfunction\s+(dataspatium[A-Z]\w*)")
# A copy of another project's library, for node as well.
COPIED = re.compile(r"^tests/fixtures/ifc-db/")
SAID = re.compile(r"/\*\s*global\s+([^*]*)\*/")
LOADED = re.compile(r"/\*\s*loaded only:\s*([^*]*)\*/")
# Before a ( whose ) meets a {, these begin a statement; any other word there names a method.
HEADS = {"if", "for", "while", "switch", "with", "catch"}


class Scope:
    __slots__ = ("names", "over", "function", "plain", "holds", "begins", "looped")

    def __init__(self, over=None, function=False):
        self.names, self.over, self.function = set(), over, function or over is None
        self.plain = set()
        # The names that hold a module, with its name.
        self.holds = {}
        # Where each const, let and class is declared, as (the name, the first and the last of what it is given), and the names of a for
        # without braces, which count here though they are the loop's own.
        self.begins, self.looped = {}, set()

    def var(self):
        scope = self
        while not scope.function:
            scope = scope.over
        return scope


class Reader:
    """One script: its tokens, the scopes with what they declare, and every use of a name with the scope it stands in."""

    def __init__(self, text):
        self.text = text
        self.kinds, self.words, self.places = [], [], []
        for kind, word, place in TWINS.tokens(text):
            self.kinds.append(kind)
            self.words.append(word if kind in ("word", "punct", "step") else {"string": "'", "number": "0"}.get(kind, word))
            self.places.append(place)
        # Beyond the end, so that a look ahead never falls outside.
        for _ in range(4):
            self.kinds.append("end")
            self.words.append("")
            self.places.append(len(text))
        self.close = {}
        stack = []
        for i, word in enumerate(self.words):
            if self.kinds[i] == "punct" and word in ("(", "[", "{", "${"):
                stack.append(i)
            elif self.kinds[i] == "punct" and word in (")", "]", "}") and stack:
                self.close[stack.pop()] = i
        self.uses, self.asked, self.modules = [], set(), []
        # The scope whose const, let or class is being declared, the names it has got, and whether a for's head without braces is read.
        self.late, self.fresh, self.head = None, [], False
        # A function's scope by where its parameters begin, and the parts asked of a module by a pattern, as (place, module).
        self.inner, self.picked = {}, []
        self.top = Scope()
        self.walk(0, len(self.words) - 4, self.top)
        self.lines = [m.start() for m in re.finditer("\n", text)]

    def line(self, i):
        return bisect.bisect_left(self.lines, self.places[i]) + 1

    def is_word(self, i):
        return self.kinds[i] == "word"

    def spread(self, i):
        """Whether three dots stand before i."""
        return i >= 3 and self.words[i - 3:i] == [".", ".", "."] and self.kinds[i - 1] == "punct"

    def end_of(self, i, stop):
        """Where an expression that begins at i ends: at a comma, a semicolon or a : of a question around it."""
        asks = 0
        while i < stop:
            word = self.words[i]
            if i in self.close and self.kinds[i] == "punct":
                i = self.close[i] + 1
                continue
            if self.kinds[i] == "punct":
                if word in (",", ";"):
                    return i
                if word == "?":
                    if self.words[i + 1] == "?" and self.places[i + 1] == self.places[i] + 1:
                        i += 1
                    else:
                        asks += 1
                elif word == ":":
                    if not asks:
                        return i
                    asks -= 1
            i += 1
        return stop

    # ---- Declarations

    def bind(self, i, scope, home):
        """Declares the names of the pattern at i in `home`; its defaults are read in `scope`. Returns the place after it."""
        if self.words[i] == "." and self.words[i + 1] == ".":
            i += 3
        self.hold(i, home)
        if self.kinds[i] == "punct" and self.words[i] in ("[", "{") and i in self.close:
            self.elements(i + 1, self.close[i], scope, home, self.words[i] == "{")
            return self.close[i] + 1
        if self.is_word(i):
            home.names.add(self.words[i])
            if home is self.late:
                self.fresh.append(i)
            if self.words[i + 1] == "=" and self.plain_value(i + 2):
                home.plain.add(self.words[i])
            return i + 1
        return i

    def declare(self, i, scope, home, late, stop):
        """A const, let (late) or var whose pattern begins at i; returns the place after the pattern."""
        kept, self.late, self.fresh = (self.late, self.fresh), home if late else None, []
        at = self.bind(i, scope, home)
        until = self.end_of(at + 1, stop) if self.words[at] == "=" else at
        for k in self.fresh:
            if self.head:
                home.looped.add(self.words[k])
            else:
                home.begins.setdefault(self.words[k], (k, at, until))
        self.late, self.fresh = kept
        return at

    def required(self, i):
        """The module's name where Dataspatium.require('...') stands alone at i, else None."""
        if self.words[i] in ("D", "Dataspatium") and self.words[i + 1:i + 4] == [".", "require", "("] and self.kinds[i + 4] == "string" and self.words[i + 5] == ")" and self.words[i + 6] in (",", ";", ")", "]"):
            return self.string(i + 4)
        return None

    def items(self, i):
        """Where each element of the list or pattern that opens at i begins."""
        out, at, stop = [], i + 1, self.close[i]
        while at < stop:
            out.append(at)
            at = self.end_of(at, stop) + 1
            while at < stop and self.words[at - 1] == ":":
                at = self.end_of(at, stop) + 1
        return out

    def hold(self, i, home):
        """Notes the modules that the name or pattern at i is given: by require, or by ensure with a function that requires them."""
        opened = self.kinds[i] == "punct" and self.words[i] in ("[", "{") and i in self.close
        at = (self.close[i] if opened else i) + 1
        if not (opened or self.is_word(i)) or self.words[at] != "=":
            return
        at += 1
        if self.words[at] == "await":
            at += 1
        if self.words[at] in ("D", "Dataspatium") and self.words[at + 1:at + 4] == [".", "ensure", "("] and at + 3 in self.close:
            parts = self.items(at + 3)
            if len(parts) != 2 or self.words[parts[1]:parts[1] + 3] != ["(", ")", "=>"] or self.words[self.close[at + 3] + 1] not in (",", ";"):
                return
            at = parts[1] + 3
        if self.words[i] == "[" and opened:
            if self.words[at] == "[" and at in self.close:
                for a, b in zip(self.items(i), self.items(at)):
                    if self.is_word(a) and self.words[a + 1] in (",", "]") and self.required(b):
                        home.holds[self.words[a]] = self.required(b)
            return
        module = self.required(at)
        if module and opened:
            self.picked += [(k, module) for k in self.items(i) if self.is_word(k)]
        elif module:
            home.holds[self.words[i]] = module

    def plain_value(self, i):
        """Whether what stands at i is a number, a string, true, false, a list or an object, and nothing more."""
        if self.kinds[i] in ("number", "string") or self.words[i] in ("true", "false"):
            end = i + 1
        elif self.kinds[i] == "punct" and self.words[i] in ("[", "{") and i in self.close:
            end = self.close[i] + 1
        else:
            return False
        return self.words[end] in (",", ";", ")")

    def elements(self, i, stop, scope, home, keyed=False):
        """The elements of a pattern or a list of parameters from i to `stop`; with `keyed` those of an object."""
        while i < stop:
            if self.words[i] == "," and self.kinds[i] == "punct":
                i += 1
                continue
            if keyed and self.words[i] != ".":
                if self.words[i] == "[" and i in self.close:
                    self.walk(i + 1, self.close[i], scope)
                    after = self.close[i] + 1
                else:
                    after = i + 1
                if self.words[after] == ":":
                    i = after + 1
            at = self.bind(i, scope, home)
            end = self.end_of(at, stop)
            if at < stop and self.words[at] == "=":
                self.walk(at + 1, end, scope)
            i = max(end, i + 1)

    def body(self, i, scope):
        """The body in braces at i, in its function's scope; returns the place after it."""
        end = self.close.get(i, len(self.words) - 4)
        self.walk(i + 1, end, scope)
        return end + 1

    def function(self, opened, scope, own=None):
        """A function whose parameters stand in the ( at `opened` and whose body follows; returns the place after it."""
        inner = Scope(scope, True)
        if own:
            inner.names.add(own)
        self.inner[opened] = inner
        end = self.close.get(opened, opened)
        self.elements(opened + 1, end, inner, inner)
        return self.body(end + 1, inner) if self.words[end + 1] == "{" else end + 1

    def arrow(self, i, scope, stop):
        """The arrow function whose parameters begin at i; returns the place after it."""
        inner = self.inner[i] = Scope(scope, True)
        if self.words[i] == "(" and self.kinds[i] == "punct":
            self.elements(i + 1, self.close[i], inner, inner)
            at = self.close[i] + 2
        else:
            inner.names.add(self.words[i])
            at = i + 2
        if self.words[at] == "{" and self.kinds[at] == "punct":
            return self.body(at, inner)
        end = self.end_of(at, stop)
        self.walk(at, end, inner)
        return end

    # ---- Statements and expressions

    def walk(self, i, stop, scope, members=False):
        """Reads the tokens from i to `stop` in the scope; `members`: they are a class's."""
        words, kinds, close = self.words, self.kinds, self.close
        asks, case, declares, late = 0, False, None, False
        first = i
        while i < stop:
            kind, word = kinds[i], words[i]
            if kind == "punct":
                if word == "(" and i in close:
                    end = close[i]
                    before = words[i - 1] if i else ""
                    if words[end + 1] == "=>":
                        i = self.arrow(i, scope, stop)
                    elif words[end + 1] == "{" and before == "catch":
                        inner = Scope(scope)
                        self.elements(i + 1, end, inner, inner)
                        i = self.body(end + 1, inner)
                    elif words[end + 1] == "{" and (before == "for" or before == "await" and words[i - 2] == "for"):
                        inner = Scope(scope)
                        self.walk(i + 1, end, inner)
                        i = self.body(end + 1, inner)
                    elif words[end + 1] == "{" and before not in HEADS and before != "=>":
                        i = self.function(i, scope)
                    else:
                        kept, self.head = self.head, before == "for" or before == "await" and words[i - 2] == "for"
                        self.walk(i + 1, end, scope)
                        self.head = kept
                        i = end + 1
                    continue
                if word in ("[", "{", "${") and i in close:
                    self.walk(i + 1, close[i], Scope(scope) if word == "{" else scope)
                    i = close[i] + 1
                    continue
                if word == "?":
                    if words[i + 1] == "?" and self.places[i + 1] == self.places[i] + 1:
                        i += 1
                    else:
                        asks += 1
                elif word == ":":
                    if asks:
                        asks -= 1
                    else:
                        case = False
                elif word == ";":
                    asks, declares = 0, None
                elif word == "," and declares and not asks:
                    i = self.declare(i + 1, scope, declares, late, stop)
                    continue
                i += 1
                continue
            if kind != "word":
                i += 1
                continue
            before = words[i - 1] if i else ""
            after = words[i + 1]
            if before == "?." or before == "." and kinds[i - 1] == "punct" and not self.spread(i):
                if word == "define" and after == "(":
                    self.modules.append(i)
                i += 1
                continue
            # The name of a property, a method, a label or a class's field.
            if after == ":" and kinds[i + 1] == "punct" and not asks and not case:
                i += 1
                continue
            if after == "(" and word not in HEADS and word not in ("function", "await") and before != "function" and before != "*" or before == "*" and after == "(" and words[i - 2] != "function":
                end = close.get(i + 1, i + 1)
                if words[end + 1] == "{" and kinds[end + 1] == "punct" and before != "new":
                    i = self.function(i + 1, scope)
                    continue
            if members and after in ("=", ";", "}") and (i == first or before in (";", "}", "static", ")") or "\n" in self.text[self.places[i - 1]:self.places[i]]):
                i += 1
                continue
            if after == "=>" and word != "async":
                i = self.arrow(i, scope, stop)
                continue
            if word in ("let", "const", "var") and (kinds[i + 1] == "word" or after in ("[", "{")):
                declares, late = scope.var() if word == "var" else scope, word != "var"
                # A for without braces around what it does: its names count in the scope around it.
                i = self.declare(i + 1, scope, declares, late, stop)
                continue
            if word == "function":
                at = i + 1
                if words[at] == "*":
                    at += 1
                name = words[at] if self.is_word(at) else None
                if name:
                    # A statement's name counts around it; an expression's only inside.
                    if before in ("", ";", "{", "}", ")", "else", "async", "export", "default") or "\n" in self.text[self.places[i - 1]:self.places[i]]:
                        scope.names.add(name)
                    at += 1
                i = self.function(at, scope, name)
                continue
            if word == "class":
                at = i + 1
                inner = Scope(scope)
                if self.is_word(at) and words[at] != "extends":
                    inner.names.add(words[at])
                    if before in ("", ";", "{", "}", ")", "export", "default") or "\n" in self.text[self.places[i - 1]:self.places[i]]:
                        scope.names.add(words[at])
                        scope.begins.setdefault(words[at], (at, at, at))
                    at += 1
                opened = at
                while opened < stop and words[opened] != "{":
                    opened = close[opened] + 1 if opened in close else opened + 1
                self.walk(at, opened, scope)
                self.walk(opened + 1, close.get(opened, stop), inner, True)
                i = close.get(opened, stop) + 1
                continue
            if word in ("get", "set", "async", "static") and (kinds[i + 1] in ("word", "string", "number") and after not in ("in", "of", "instanceof") or after in ("[", "*", "=>", "{") and word != "get" and word != "set" or word == "async" and after == "("):
                i += 1
                continue
            if word in ("break", "continue") and kinds[i + 1] == "word" and "\n" not in self.text[self.places[i]:self.places[i + 1]]:
                i += 2
                continue
            if word == "case":
                case = True
            elif word == "typeof" and kinds[i + 1] == "word" and words[i + 2] not in (".", "(", "[", "?."):
                self.asked.add(after)
                i += 2
                continue
            elif word not in KEYWORDS and word[0] != "#" and not word.startswith("\\"):
                self.uses.append((i, word, scope))
            i += 1

    # ---- What is told

    def undefined(self):
        """The names used and declared nowhere around, as (line, name), each once per line."""
        given = set(LANGUAGE | BROWSER | self.asked)
        for m in SAID.finditer(self.text):
            given.update(re.findall(r"[\w$]+", m.group(1)))
        out = []
        for i, word, scope in self.uses:
            if word in given:
                continue
            while scope and word not in scope.names:
                scope = scope.over
            if not scope and not (word.startswith("dataspatium") and word in parts()) and (self.line(i), word) not in out:
                out.append((self.line(i), word))
        return out

    def early(self):
        """The names used in a function before their own const, let or class there, or in what that is given, as (line, name)."""
        out = []
        for i, word, scope in self.uses:
            inside = False
            while scope and word not in scope.names:
                inside = inside or scope.function
                scope = scope.over
            if not scope or inside or word in scope.looped or word not in scope.begins:
                continue
            begins, given, until = scope.begins[word]
            if (i < begins or given < i < until) and (self.line(i), word) not in out:
                out.append((self.line(i), word))
        return out

    def called(self):
        """The calls of a name whose nearest declaration is no function, as (line, name): a counter that hides a function further out."""
        out = []
        for i, word, scope in self.uses:
            if self.words[i + 1] != "(" or self.places[i + 1] != self.places[i] + len(word):
                continue
            while scope and word not in scope.names:
                scope = scope.over
            # A name given a function later is one.
            if scope and word in scope.plain and not re.search(rf"(?<![\w$.]){re.escape(word)} = (?:async |function|\(|[\w$.]+(?: =>|\())", self.text) and (self.line(i), word) not in out:
                out.append((self.line(i), word))
        return out

    def factories(self):
        """The modules defined here, as (name, the modules asked for, where the function begins)."""
        for i in self.modules:
            if self.kinds[i + 2] != "string" or self.words[i + 3] != "," or self.words[i + 4] != "[" or i + 4 not in self.close:
                continue
            end = self.close[i + 4]
            at = end + 2
            if self.words[at] == "async":
                at += 1
            if self.words[at] == "function":
                at += 2 if self.is_word(at + 1) else 1
            yield self.string(i + 2), [self.string(k) for k in range(i + 5, end) if self.kinds[k] == "string"], at

    def returned(self, at):
        """The parts of the object that the module's function, whose parameters begin at `at`, returns; None when it cannot be told."""
        body = (self.close.get(at, at) if self.words[at] == "(" else at) + 1
        if self.words[body] == "=>":
            body += 1
        if self.words[body] == "(" and self.words[body + 1] == "{":
            found = [body + 1]
        elif self.words[body] == "{" and body in self.close:
            found, i = [], body + 1
            while i < self.close[body]:
                if self.words[i] == "return" and self.is_word(i):
                    found.append(i + 1)
                i = self.close[i] + 1 if i in self.close and self.kinds[i] == "punct" else i + 1
        else:
            return None
        if len(found) != 1 or self.words[found[0]] != "{" or found[0] not in self.close or self.words[self.close[found[0]] + 1] not in (";", ")", "}"):
            return None
        out = set()
        for k in self.items(found[0]):
            while self.words[k] in ("async", "get", "set", "*") and self.words[k + 1] not in (",", "}", ":", "("):
                k += 1
            if self.kinds[k] == "string":
                out.add(self.string(k))
            elif self.kinds[k] in ("word", "number"):
                out.add(self.text[self.places[k]:self.places[k] + len(self.words[k])] if self.is_word(k) else "")
            else:
                return None
        return out

    def lacking(self):
        """The parts asked of a module that the module does not give, as (line, module, part)."""
        for _name, asked, at in self.factories():
            inner = self.inner.get(at)
            if inner and self.words[at] == "(" and at in self.close:
                for k, module in zip(self.items(at), asked):
                    if self.is_word(k) and self.words[k + 1] in (",", ")"):
                        inner.holds.setdefault(self.words[k], module)
            elif inner and asked and self.is_word(at):
                inner.holds.setdefault(self.words[at], asked[0])
        wanted = list(self.picked)
        for i, word, scope in self.uses:
            if self.words[i + 1] != "." or not self.is_word(i + 2):
                continue
            if word in ("D", "Dataspatium") and self.words[i + 2:i + 4] == ["require", "("] and self.kinds[i + 4] == "string" and self.words[i + 5:i + 7] == [")", "."] and self.is_word(i + 7):
                wanted.append((i + 7, self.string(i + 4)))
                continue
            while scope and word not in scope.names:
                scope = scope.over
            if scope and word in scope.holds:
                wanted.append((i + 2, scope.holds[word]))
        out = []
        for k, module in wanted:
            gives = gives_of(module)
            if gives is not None and self.words[k] not in gives and (self.line(k), module, self.words[k]) not in out:
                out.append((self.line(k), module, self.words[k]))
        return out

    def differing(self):
        """The modules whose list and parameters differ in number, as (line, what)."""
        out = []
        loaded = {name for m in LOADED.finditer(self.text) for name in re.findall(r"[\w./-]+", m.group(1))}
        for i in self.modules:
            opened = i + 1
            if self.kinds[i + 2] != "string" or self.words[i + 3] != "," or self.words[i + 4] != "[" or i + 4 not in self.close:
                continue
            end = self.close[i + 4]
            asked = [self.string(k) for k in range(i + 5, end) if self.kinds[k] == "string"]
            at = end + 2
            if self.words[at] == "async":
                at += 1
            if self.words[at] == "function":
                at += 1
                if self.is_word(at):
                    at += 1
            if self.words[at] == "(" and at in self.close:
                taken, k, words = [], at + 1, []
                while k < self.close[at]:
                    if self.words[k] == ".":
                        taken = None
                        break
                    stop = self.end_of(k, self.close[at])
                    if stop > k:
                        taken.append(self.words[k])
                    k = stop + 1
                if taken is None:
                    continue
            elif self.is_word(at) and self.words[at + 1] == "=>":
                taken = [self.words[at]]
            else:
                continue
            name = self.string(i + 2)
            left = [x for x in asked[len(taken):] if x not in loaded]
            if left:
                out.append((self.line(opened), f"the module {name} asks for {len(asked)} modules and takes {len(taken)}: {', '.join(left[:3])} has no parameter"))
            elif len(taken) > len(asked):
                out.append((self.line(opened), f"the module {name} takes {len(taken)} modules and asks for {len(asked)}: {', '.join(taken[len(asked):][:3])} is undefined"))
        return out

    def string(self, i):
        m = PUSH.TOKEN.match(self.text, self.places[i])
        return m.group()[1:-1]


_PARTS = None


def parts():
    """The workers' parts that some script of the app declares."""
    global _PARTS
    if _PARTS is None:
        src = Path(__file__).resolve().parents[1] / "src"
        _PARTS = {name for path in src.rglob("*.js") if not PUSH.WRAPPER.search(path.as_posix()) for name in PART.findall(path.read_text(encoding="utf-8"))}
    return _PARTS


ROOT = Path(__file__).resolve().parents[1]
_FILES = {}
_GIVES = {}


def gives_of(module):
    """The parts a module gives, None when that cannot be told: it is not in src/, is defined twice, or ends with something else."""
    if not _FILES:
        for path in sorted((ROOT / "src").rglob("*.js")):
            if not PUSH.WRAPPER.search(path.as_posix()) and read(path.relative_to(ROOT).as_posix()):
                for name in re.findall(r"\.define\(\s*'([^']+)'", path.read_text(encoding="utf-8")):
                    _FILES.setdefault(name, []).append(path)
    if module not in _GIVES:
        _GIVES[module] = None
        files = _FILES.get(module, [])
        if len(files) == 1:
            reader = Reader(files[0].read_text(encoding="utf-8"))
            for name, _asked, at in reader.factories():
                _GIVES[name] = reader.returned(at)
    return _GIVES[module]


def faults(text):
    """What is wrong with the names of a script, as (line, what)."""
    reader = Reader(text)
    return sorted([(line, f"{name} is used and defined nowhere around it") for line, name in reader.undefined()]
                  + [(line, f"{name} is called, but the nearest {name} is no function: it hides one further out") for line, name in reader.called()]
                  + [(line, f"{name} is used before its own const, let or class in the same function, where it throws") for line, name in reader.early()] + reader.differing()
                  + [(line, f"{module} gives no {part}: it is not in what the module returns") for line, module, part in reader.lacking()])


def read(path):
    """Whether the script at `path` is one that this check reads: not the dictionaries, which have no names, nor what is wrapped or copied."""
    return bool(PUSH.SCRIPT.search(path)) and not any(x.search(path) for x in (PUSH.WRAPPER, PUSH.DICTIONARY, COPIED))


def main() -> int:
    global ROOT
    sys.stdout.reconfigure(encoding="utf-8")
    sys.setrecursionlimit(20000)
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
    ROOT = root
    count = found = 0
    for path in sorted([*root.glob("*.js"), *(p for d in ("src", "tests", "m") for p in (root / d).rglob("*.js"))]):
        name = path.relative_to(root).as_posix()
        if not read(name):
            continue
        count += 1
        for line, what in faults(path.read_text(encoding="utf-8")):
            found += 1
            print(f"{name}:{line}: {what}")
    print(f"{count} scripts read, {found} findings" + (" (a part of the browser not used before goes into BROWSER in tools/check_names.py)" if found else ""))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
