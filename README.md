# layer8-plugins

[![validate](https://github.com/crashPopeye/layer8-plugins/actions/workflows/validate.yml/badge.svg)](https://github.com/crashPopeye/layer8-plugins/actions/workflows/validate.yml)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

The default plugin source for [layer8](https://github.com/crashPopeye/layer8): panels for the tools most teams already use. Each plugin lives in its own folder. It installs in one click and updates from Settings.

## Plugins

| Plugin | What it does | Needs |
|---|---|---|
| [`linear`](plugins/linear/) | Your open Linear issues and search. Start a layer8 task from an issue, linked, with the issue as `01-ticket.md`. A badge marks linked tasks, and the panel shows the focused task's issue, refreshing `01-ticket.md` with its state, labels and comments | Its own Linear connection: **Connect**, approve in Linear, done |
| [`task-board`](plugins/task-board/) | A kanban of every task and sub-task across your projects, in columns by workflow step or status, with PR checks | Nothing |
| [`curl8`](plugins/curl8/) | A small HTTP client: send a request with headers, a body and a bearer token, and see the status, time, size, headers and body. Paste a curl command in the URL field to fill in the form | An API that allows browser calls (CORS) |
| [`control-plane`](plugins/control-plane/) | Every open task and sub-task, live, grouped by what it needs from you. Message an idle task, start a paused workflow's next step, or read a pending approval or question and open its session to answer | Nothing |
| [`review-queue`](plugins/review-queue/) | Your open pull requests and those awaiting your review, with checks and open threads. Fix CI, fix comments or review one in a layer8 task | `gh` signed in. **Refresh** runs it in a small Haiku session, in a task called “Review queue sync” |

Want another one? [Request a plugin](../../issues/new?template=plugin-request.yml) or [build it](CONTRIBUTING.md).

## Install

In layer8, open **Settings › Plugins**, add the source `crashPopeye/layer8-plugins`, then click **Install** next to a plugin. From the CLI, read the plugin's `id` from the listing, then install it (here, `linear`):

```sh
layer8 do ui:marketplace add-source source=crashPopeye/layer8-plugins
layer8 get ui:marketplace
layer8 do ui:marketplace install source=crashPopeye/layer8-plugins id=6f1c2a9e-3b7d-4c55-9a40-2d8e7b1f0c11
```

The plugin is copied to `~/.layer8/plugins/<id>.js`, named after its `id` in [`layer8-plugins.json`](layer8-plugins.json). When its version changes here, Settings offers an **Update**. Open a plugin's panel from ⌘K, for example "Show Linear issues".

## How it works

```mermaid
sequenceDiagram
  participant S as Settings › Plugins
  participant GH as this repo (main)
  participant W as layer8 window
  S->>GH: GET layer8-plugins.json
  GH-->>S: [{id:"6f1c2a9e-…", name:"linear", version:"1.3.1", file:"plugins/linear/index.js", connection:{…}}]
  S->>GH: GET plugins/linear/index.js
  S->>S: write ~/.layer8/plugins/6f1c2a9e-….js
  W->>W: import → setup(sdk) → panel "linear", command "linear.show"
```

```
layer8-plugins.json   the index layer8 reads
plugins/<name>/       one folder per plugin; index.js is the ES module layer8 installs
scripts/validate.mjs  the check CI runs on every PR
```

Each entry in `layer8-plugins.json`:

```json
{
  "id": "6f1c2a9e-3b7d-4c55-9a40-2d8e7b1f0c11",
  "name": "linear",
  "description": "Your open Linear issues, search, the issue linked to the focused task, and start a layer8 task from an issue.",
  "version": "1.3.1",
  "file": "plugins/linear/index.js",
  "connection": {
    "title": "Linear",
    "api": "https://api.linear.app",
    "oauth": {
      "clientId": "e95dee155b156088fd77ec7340193b48",
      "authorizeUrl": "https://linear.app/oauth/authorize",
      "tokenUrl": "https://api.linear.app/oauth/token",
      "revokeUrl": "https://api.linear.app/oauth/revoke",
      "scopes": "read,write"
    }
  }
}
```

| Field | Required | Meaning |
|---|---|---|
| `id` | yes | A UUID chosen once and never changed. layer8 keys the installed file, the plugin's settings and its connection by it. |
| `name`, `description`, `version`, `file` | yes | Folder name, Settings text, semver, entry file. |
| `connection` | no | The OAuth service the plugin calls. layer8 runs the sign-in and keeps the token; the plugin only gets responses. |

## Privacy

Plugins never hold your tokens, with one exception: `curl8`. A plugin declares its service in its listing, and you sign in once with its **Connect** button. layer8 keeps the credential in the macOS Keychain. A plugin calls the service through layer8, which adds the credential, so the plugin only ever sees the response. Nothing goes through this repo or through any server of ours. **Settings › Connections** shows which plugins use each connection, and **Disconnect** deletes the credential, and revokes it when the listing has a `revokeUrl`. Removing a plugin does the same.

`curl8` sends requests to any URL you type, so it has no connection. A token you enter there stays in memory until layer8 or the plugin reloads, and is never saved. Other plugins run in the same window, so it isn't isolated from them.

## Contributing

Plugins are short and self-contained, so they make a good first contribution. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the rules and the workflow, and the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately, as [SECURITY.md](SECURITY.md) describes.

## License

[Apache 2.0](LICENSE)
