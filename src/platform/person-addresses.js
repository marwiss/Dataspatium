// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A server's addresses that only a person uses, on the server's own page: to make a version openly available to everyone, or to stop
 * that (Dataregium's …/documents/{id}/versions/{n}/open, the same for a type library, and the forms on its pages), and to give a file or a type library an
 * address that stays (…/open-address). A token for documents is enough for them, so no request of the app is sent there, whoever asked
 * for it: api/http (the commands, a source's fetches, saved ones and flows), io/url-import and Python's code (engines/python) ask here
 * before consent is asked and before anything leaves. What everyone may read, /open/{id}/… and /open/latest/{id}, is not among them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/person-addresses', [], () => {
    /** The whole shape, a document or a library by its id and what is done with it: another service's address that only ends the same is not one. */
    const CLOSED = /\/(?:(?:documents|type-libraries)\/[^/]+\/(?:versions\/[^/]+\/(?:details\/)?open|open-address)|admin\/cde\/type-libraries\/[^/]+\/open)\/?$/i;
    /** The path as a server reads it: the codes of letters as letters, and one slash where there are several. @param {string} url */
    function pathOf(url) {
      let path; try { path = new URL(url).pathname; } catch (_e) { path = String(url).replace(/[?#][\s\S]*$/, ''); }
      return path.replace(/%([0-7][0-9a-f])/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\/{2,}/g, '/');
    }
    /** @param {any} url @returns {boolean} */
    const isPersons = (url) => CLOSED.test(pathOf(String(url)));
    /** Throws, in the user's words, for an address that only a person uses. @param {any} url */
    function guard(url) { if (isPersons(url)) throw Object.assign(new Error(D.t('api.err.person')), { name: 'PersonAddressError', kind: 'person' }); }
    return { isPersons, guard };
  });
})();
