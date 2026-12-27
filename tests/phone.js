// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Opens the test page in a phone's width (tests/phone.html), with the address's own choices. */
/** @type {HTMLIFrameElement} */ (document.getElementById('phone')).src = 'index.html' + location.search;
