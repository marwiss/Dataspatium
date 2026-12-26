#!/bin/sh
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
# Lets an AI chat on this computer reach Dataspatium: starts db_bridge.py beside this file. Nothing is installed; Ctrl+C stops it.
here=$(cd "$(dirname "$0")" && pwd)
if [ ! -f "$here/db_bridge.py" ]; then
  echo "db_bridge.py must lie in the same folder as this file."
  exit 1
fi
# On a Mac without Python, /usr/bin/python3 is a stand-in that offers to install Apple's tools: xcode-select tells them apart.
python=$(command -v python3)
if [ "$python" = /usr/bin/python3 ] && [ "$(uname)" = Darwin ] && ! xcode-select -p >/dev/null 2>&1; then python=; fi
if [ -z "$python" ]; then
  echo "Python 3 is needed: https://www.python.org/downloads/"
  exit 1
fi
exec "$python" -I "$here/db_bridge.py" --port 8765 --chat "$@"
