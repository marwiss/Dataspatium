// © Dataspatium. PolyForm Strict License 1.0.0, with the terms in full: https://github.com/marwiss/Dataspatium/blob/main/LICENSE
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
// The version of the app's files: the service worker's cache name (sw-coi.js CACHE) and src/boot.js BUILD, which
// tools/bump_cache.py writes with it. src/boot.js reads this file again before it loads a group of scripts on a page that no
// service worker controls: another name means that the files were replaced since the page started (a folder updated or
// unpacked over the old one), and the page asks for a reload instead of mixing the versions.
'use strict';
globalThis.Dataspatium.build = 'dataspatium-0.9.5-20270102-1748';
