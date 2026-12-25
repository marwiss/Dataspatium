# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
"""The folder it is started in over http on 127.0.0.1 and the port given (8137), as `python -m http.server`, with the header that lets a
page profile itself (Document-Policy: js-profiling; Edge and Chrome). tests/perf-large.js then names the functions that held the page.
  python -I tools/profiled_server.py [port]
"""
import http.server
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Document-Policy", "js-profiling")
        super().end_headers()


if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8137), Handler).serve_forever()
