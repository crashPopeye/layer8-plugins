# Security policy

Plugins run inside the layer8 window and act on services like Linear through layer8's connections. A bug can act on a user's account or expose their data, so please report security issues privately.

## Reporting

Use **[Report a vulnerability](https://github.com/crashPopeye/layer8-plugins/security/advisories/new)** in this repo's Security tab. Don't open a public issue or PR.

Please include the plugin and its version, what an attacker could do, and steps to reproduce. You should get a first answer within 7 days. We'll agree on a disclosure date with you once a fix ships.

## In scope

- A plugin that asks for, stores or sends a token instead of using `sdk.connection`. `curl8` may ask for a token and send it in the user's requests, but storing it is in scope
- A plugin that loads or runs remote code
- Injection from API data into the panel, for example an issue title rendered as HTML
- A change to `layer8-plugins.json` that points a listing at a file outside this repo

Bugs in the layer8 app, its plugin SDK or the marketplace belong to [crashPopeye/layer8](https://github.com/crashPopeye/layer8/security/advisories/new).

## Supported versions

Only the latest version of each plugin listed in `layer8-plugins.json` on `main` gets fixes. Settings › Plugins offers the update to users.
