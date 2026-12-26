#!/bin/sh
# SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
# The same as start-bridge.sh, under the name that Finder on a Mac opens in a Terminal window.
exec sh "$(dirname "$0")/start-bridge.sh" "$@"
