# layer8-plugins

[![validate](https://github.com/crashPopeye/layer8-plugins/actions/workflows/validate.yml/badge.svg)](https://github.com/crashPopeye/layer8-plugins/actions/workflows/validate.yml)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE)

The default plugin source for [layer8](https://github.com/crashPopeye/layer8): panels for the tools most teams already use. Each plugin lives in its own folder. It installs in one click and updates from Settings.

## Plugins

| Plugin | What it does | Needs |
|---|---|---|
| [`linear`](plugins/linear/) | Your open Linear issues and search. Start a layer8 task from an issue, linked, with the issue as `01-ticket.md` | A Linear personal API key |
| [`task-board`](plugins/task-board/) | A kanban of every task and sub-task across your projects, in columns by workflow step or status, with PR checks | Nothing |

Want another one? [Request a plugin](../../issues/new?template=plugin-request.yml) or [build it](CONTRIBUTING.md).

## Install

In layer8, open **Settings › Plugins**, add the source `crashPopeye/layer8-plugins`, then click **Install** next to a plugin. From the CLI:

```sh
layer8 do ui:marketplace add-source source=crashPopeye/layer8-plugins
layer8 do ui:marketplace install source=crashPopeye/layer8-plugins name=linear
```

The plugin is copied to `~/.layer8/plugins/<name>.js`. When its version changes here, Settings offers an **Update**. Open a plugin's panel from ⌘K, for example "Show Linear issues".

## How it works

```mermaid
sequenceDiagram
  participant S as Settings › Plugins
  participant GH as this repo (main)
  participant W as layer8 window
  S->>GH: GET layer8-plugins.json
  GH-->>S: [{name:"linear", version:"1.0.0", file:"plugins/linear/index.js"}]
  S->>GH: GET plugins/linear/index.js
  S->>S: write ~/.layer8/plugins/linear.js
  W->>W: import → setup(sdk) → panel "linear", command "linear.show"
```

```
layer8-plugins.json   the index layer8 reads
plugins/<name>/       one folder per plugin; index.js is the ES module layer8 installs
scripts/validate.mjs  the check CI runs on every PR
```

Each entry in `layer8-plugins.json`:

```json
{ "name": "linear", "description": "Your open Linear issues; start a task from one", "version": "1.0.0", "file": "plugins/linear/index.js" }
```

## Privacy

Plugins run in your layer8 window. A token you paste stays in that window's `localStorage` and is sent only to the service it belongs to. Nothing goes through this repo or through any server of ours. Each plugin's connect screen has a **Forget** button that removes the token.

## Contributing

Plugins are short and self-contained, so they make a good first contribution. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the rules and the workflow, and the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately, as [SECURITY.md](SECURITY.md) describes.

## License

[Apache 2.0](LICENSE)
