# Security policy

Security is the first requirement of this app: it holds the user's datasets, API keys and
tokens in the browser, and it talks to servers (open APIs, and OpenCDE servers such as
Dataregium) only when the user asks it to. The policy is the same as Dataregium's; the two
projects are developed as a pair. A client and a server of the same level work together; their
version numbers need not be the same.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through
GitHub's "Report a vulnerability" button on this repository (Security → Advisories). Include
the version (shown under the help button), the browser, what you observed and how to
reproduce it. You will get an acknowledgement within a few days and a fix or a mitigation
plan as soon as the problem is understood.

## What we do

- The threat model, the controls and the tests that prove them, personal data and retention
  are documented in `docs/<language>/sakerhet.md` (English in `docs/en/`, Swedish in `docs/sv/`,
  five more languages).
- Nothing leaves the computer without the user's action and consent per purpose; secrets are
  kept only for the session or encrypted with a passphrase; everything that is shared goes
  through a review of personal data first.
- Every release runs the whole browser test suite in Edge and Firefox, including the security
  tests (consent, secrets, review before sharing, OAuth2 with PKCE and state, log masking,
  component checksums), and the live suite against a Dataregium server.
- Third-party components are vendored at pinned versions with their licences; components and R
  packages fetched on demand are pinned and verified against SHA-256.
- The app's own code never runs data as JavaScript. The content security policy
  refuses `eval` too, in the page and in the workers that inherit it. The expressions of a chart
  definition, which can come from someone else, are interpreted and never compiled.
- No secrets, personal data or author identities in the repository or its history.

## Supported versions

There is one series of releases, made from the main branch and in beta since 0.1.0. Only the
latest release receives fixes.
