// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The person's choice to search places and addresses with Photon too (B-375, P-2627), off from the start. By itself, so that
 * Internetåtkomst in Hantera shows it without loading the maps; api/place-search asks it, and platform/consent asks the person.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/place-choice', [], () => {
    const KEY = 'dataspatium.place.photon';
    /** Whether the person has turned Photon on. */
    function photonOn() { try { return localStorage.getItem(KEY) === '1'; } catch (_e) { return false; } }
    /** @param {boolean} on */
    function setPhoton(on) { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (_e) { /* storage blocked: it stays off */ } }
    return { photonOn, setPhoton };
  });
})();
