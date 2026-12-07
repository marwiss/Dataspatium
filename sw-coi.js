// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Service worker for running Dataspatium from a web server (localhost, or https on an intranet or GitHub Pages).
 *
 * 1. It adds Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: credentialless to the app's
 *    own responses, which makes the page cross-origin isolated: SharedArrayBuffer becomes available, and with it
 *    webR's SharedArrayBuffer channel, so running R code can be interrupted. Calls to other sites (the open APIs)
 *    pass through untouched.
 * 2. It keeps the app's own files in a cache, so that an installed app (Add to Home Screen) works without a network
 *    after the first use: vendor/, presets/, src/, r/ and python/ are served from the cache once fetched, and every push
 *    that changes them brings a new cache name (tools/bump_cache.py), so that old and new files never mix; the page itself
 *    is fetched first and taken from the cache offline.
 *
 * src/boot.js registers it only when the app is served over http(s); a page opened from a folder (file://) never
 * uses it. A server that sends the two headers itself still benefits from the cache.
 */
'use strict';

/** Changes with every push that changes the cached files (tools/bump_cache.py), so old caches are dropped on activation. */
<<<<<<< HEAD
const CACHE = 'dataspatium-0.6.0-20261206-2146';
=======
const CACHE = 'dataspatium-0.6.0-20261207-0612';
>>>>>>> be2363dd (Make the rule library an IDS file with each rule's section, from the rules card)
const CACHE_FIRST = /\/(vendor|presets|src|r|python)\//;
/** Files shared into the mobile page (manifest share_target) wait here until m/index.html reads them. */
const INBOX = 'dataspatium-inbox';

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE && name.startsWith('dataspatium-')) await caches.delete(name);
    await self.clients.claim();
  })());
});

function isolated(response) {
  if (!response || response.status === 0 || response.type === 'opaque') return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** A GET from the network, tried once more after a short pause when the connection fails or the server answers 5xx. */
async function network(request) {
  try {
    const first = await fetch(request);
    if (first.status < 500) return first;
  } catch (_err) { /* tried again below */ }
  await new Promise((resolve) => setTimeout(resolve, 300));
  return fetch(request);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
  // Web Share Target: the system share sheet posts files to m/share; keep them and send the page to m/ to pick them up.
  if (request.method === 'POST' && /\/m\/share\/?$/.test(url.pathname)) {
    event.respondWith((async () => {
      try {
        const form = await request.formData();
        const cache = await caches.open(INBOX);
        const files = form.getAll('files').filter((f) => f && typeof f === 'object' && 'size' in f);
        let i = 0;
        for (const file of files) {
          const key = new URL('inbox/' + Date.now() + '-' + (i++) + '-' + encodeURIComponent(file.name || 'fil'), url.origin + url.pathname.replace(/share\/?$/, '')).href;
          await cache.put(new Request(key), new Response(file, { headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Name': encodeURIComponent(file.name || 'fil') } }));
        }
      } catch (err) { /* nothing to keep; the page shows an empty inbox */ }
      return Response.redirect(url.pathname.replace(/share\/?$/, '') + '?inbox=1', 303);
    })());
    return;
  }
  if (request.method !== 'GET') { event.respondWith(fetch(request).then(isolated)); return; }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (CACHE_FIRST.test(url.pathname)) {
      const hit = await cache.match(request);
      if (hit) return isolated(hit);
      const fresh = await network(request);
      if (fresh.ok) cache.put(request, fresh.clone()).catch(() => {});
      return isolated(fresh);
    }
    try {
      const fresh = await network(request);
      if (fresh.ok) cache.put(request, fresh.clone()).catch(() => {});
      return isolated(fresh);
    } catch (err) {
      const hit = await cache.match(request);
      if (hit) return isolated(hit);
      throw err;
    }
  })());
});
