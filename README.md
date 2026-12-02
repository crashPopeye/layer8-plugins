# layer8-plugins

The default plugin source for [layer8](https://github.com/crashPopeye/layer8): panels for the tools most teams already use.

| Plugin | What it does |
|---|---|
| _coming_ | Linear, GitHub and Slack panels |

## Install

In layer8, open **Settings › Plugins**, add the source `crashPopeye/layer8-plugins`, then click **Install** next to a plugin. From the CLI:

```sh
layer8 do ui:marketplace add-source source=crashPopeye/layer8-plugins
layer8 do ui:marketplace install source=crashPopeye/layer8-plugins name=linear
```

The plugin is copied to `~/.layer8/plugins/<name>.js`. When its version changes here, Settings offers an **Update**.

## Layout

```
layer8-plugins.json   the index layer8 reads
plugins/<name>.js     one ES module per plugin
```

Each entry in `layer8-plugins.json`:

```json
{ "name": "linear", "description": "Your open Linear issues; start a task from one", "version": "1.0.0", "file": "plugins/linear.js" }
```

- `name` is lowercase letters, digits and `-`. It becomes the installed file name.
- `file` is relative to the index and at most 1 MB.
- Bump `version` with every change you want users to receive.

## Writing a plugin

See [CLAUDE.md](CLAUDE.md) for the rules every plugin here follows. The plugin SDK is documented in layer8 itself: `layer8 get ui:plugins`.

To try a plugin before publishing it, copy it into your plugins folder. layer8 hot-reloads it:

```sh
cp plugins/linear.js ~/.layer8/plugins/linear.js
```
