# layer8-plugins

This repository is a layer8 plugin source. layer8 reads `layer8-plugins.json` at the root and installs each listed `file` as `~/.layer8/plugins/<name>.js`.

## Rules for a plugin

- One file, `plugins/<name>.js`. It is an ES module with `export default function setup(sdk)`. It has no imports and no build step: everything comes from `sdk`. Read the SDK with `layer8 get ui:plugins` or the MCP resource `layer8://ui/plugins`.
- List it in `layer8-plugins.json` as `{name, description, version, file}`. Bump `version` (semver) on every change.
- The first line is a `/** Name: what it does */` doc comment. Add no other comments unless an algorithm is genuinely complex.
- Use `const h = React.createElement` and small function components. Use only `sdk.ui` components and the theme tokens (`bg-card`, `text-muted-foreground`, `text-ok`, `text-wait`, `text-bad`), never hard-coded colours. Fill the panel with `h-full`.
- Ids: the panel id is the plugin name, and the ⌘K command is `<name>.show`.
- Credentials: the user pastes a personal token on a connect screen. Store it in `localStorage` under `layer8.<name>.token` and offer a "Forget" button. Never ship a token.
- Show API errors in `text-bad` with the API's own message.
- "Start a task from X" follows this sequence: `create-task` on the chosen project → `set-link` → write `artifact:<task>/01-ticket.md` → `sdk.focus` → `sdk.notify`. `examples/plugins/linear.js` in the layer8 repo is the reference.
- Aim for about 150 lines.

## Checking a plugin

1. `node -e "JSON.parse(require('fs').readFileSync('layer8-plugins.json'))"` checks that the index parses.
2. `node --check plugins/<name>.js` checks that the module parses.
3. Copy the file to `~/.layer8/plugins/`. Then read `layer8://ui/plugins`: the plugin's `status` must be `loaded`, with its panel and command registered.
