# Contributing

Thanks for helping. This repo holds the plugins layer8 offers in **Settings › Plugins**. A plugin is one folder with a single JavaScript entry file. It has no dependencies and no build step, so you can write one in an afternoon.

By contributing, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md) and to license your work under [Apache 2.0](LICENSE).

## Where things go

| You want to… | Do this |
|---|---|
| Report a broken plugin | Open a [Plugin bug](../../issues/new?template=bug.yml) |
| Propose a plugin or a feature | Open a [Plugin request](../../issues/new?template=plugin-request.yml) before writing a lot of code |
| Report a bug in the app, the SDK or Settings › Plugins | Open an issue in [crashPopeye/layer8](https://github.com/crashPopeye/layer8/issues) |
| Report a security issue | Follow [SECURITY.md](SECURITY.md), never a public issue |

## Workflow

```mermaid
flowchart LR
  A[Fork and branch] --> B[Write plugins/name/index.js]
  B --> C[Try it in layer8]
  C --> D[node scripts/validate.mjs]
  D --> E[Open a PR]
  E --> F[CI validate ✓ and maintainer review]
  F --> G[Squash merge to main]
  G --> H[Users see Update in Settings]
```

1. Fork the repo and create a branch, for example `add-sentry` or `linear-fix-search`.
2. Write or change `plugins/<name>/index.js`, and add or bump its entry in `layer8-plugins.json`.
3. Try it in the real app. layer8 hot-reloads anything in its plugins folder:
   ```sh
   cp plugins/<name>/index.js ~/.layer8/plugins/<name>.js
   layer8 get ui:plugins      # your plugin: status "loaded", panel <name>, command <name>.show
   ```
   A file you copy there yourself has its file name as its id, and no listing, so it has no connection. Delete it when you are done. In these cases, do this instead:

   | Your plugin | Try it with |
   |---|---|
   | Is already installed from a source | Copy over the installed file, `~/.layer8/plugins/<id>.js`. It keeps its connection, and a `<name>.js` next to it would load the plugin twice. Install it again to get the released version back |
   | Has a `connection` and isn't installed | Push your branch, then `layer8 do ui:marketplace install source=<you>/layer8-plugins@<branch> id=<id>` |

   Don't uninstall a plugin just to test it: that signs you out of its service and deletes the credential.
4. Run the same check as CI, against `main` so it can catch a missing version bump:
   ```sh
   node scripts/validate.mjs origin/main
   ```
5. Open a pull request and fill in the template. CI runs `validate`, and a maintainer reviews it. PRs are squash-merged.

`main` is protected. Every change goes through a pull request with a green `validate` check and an approval from a code owner.

## Rules for a plugin

The validator checks the items marked ✓. Reviewers check the rest.

- ✓ **One folder**, `plugins/<name>/`, where `name` is lowercase letters, digits and `-`. Nothing else goes in `plugins/`, and a plugin never touches another plugin's folder. Its entry is `plugins/<name>/index.js`: the only file layer8 installs. It is an ES module with `export default function setup(sdk)`. It has no `import` and no build step: everything comes from `sdk`. Read the SDK with `layer8 get ui:plugins`.
- ✓ **Listed** in `layer8-plugins.json` as `{id, name, description, version, file}`, with `file` set to `plugins/<name>/index.js` and a size of at most 1 MB.
- ✓ **A stable `id`**: a lowercase UUID (`uuidgen | tr A-Z a-z`), unique in the index, chosen once and never changed. layer8 keys the installed file (`~/.layer8/plugins/<id>.js`), the plugin's settings and its connection by it.
- ✓ **Bump `version`** (semver) on every change in the folder. Settings offers users an Update only when the version changes. Use a patch bump for fixes, a minor bump for features, and a major bump when you break saved settings.
- ✓ **The first line is a doc comment**: `/** Name: what it does */`. Add no other comments unless an algorithm is genuinely complex.
- **UI**: use `const h = React.createElement` and small function components. Use only `sdk.ui` components and the theme tokens (`bg-card`, `text-muted-foreground`, `text-ok`, `text-wait`, `text-bad`), never hard-coded colours. Fill the panel with `h-full`.
- **Ids**: the panel id is the plugin name, and the ⌘K command is `<name>.show`.
- **Credentials**: never ask the user to paste a token or key, and never store one. Declare the service in the listing's `connection` (below), call `sdk.connection()` in `setup`, then `.fetch(path, init)` with a path relative to `connection.api`. Use `.use()` for the state, and when it is not `connected`, show a **Connect** button that calls `.connect()`. One exception: an HTTP client such as `curl8`, where the user chooses the URL, can't declare a connection. It may offer a token field, if the token stays in memory, is never saved, logged or written to a node, and goes only into the requests the user sends.
- ✓ **`connection`**, when the plugin calls an OAuth service: `title`, `api`, and `oauth` with `clientId`, `authorizeUrl`, `tokenUrl`, optional `revokeUrl` and `scopes`. Every URL is `https://`. To set it up:
  1. Create an OAuth app with the provider and make it **public** (PKCE, no client secret). The client id is public and belongs in the listing; never add a secret.
  2. Register the callback `http://127.0.0.1:7979/oauth/callback/<id>`, with your plugin's `id`.
  3. Put the app's client id, URLs and scopes in `connection`. [`linear`](layer8-plugins.json) is the reference.
- **Errors**: show API errors in `text-bad`, with the API's own message.
- **Starting a task from an item** follows this sequence: `create-task` on the chosen project → `set-link` → write `artifact:<task>/01-ticket.md` → `sdk.focus` → `sdk.notify`. [`plugins/linear/index.js`](plugins/linear/index.js) is the reference.
- **Size**: aim for about 150 lines. If a plugin needs much more, split the feature or discuss it in an issue first.

## A new plugin, step by step

Example: a `sentry` plugin.

```js
/** Sentry: your unresolved Sentry issues; start a layer8 task from one. */
export default function setup(sdk) {
  const { React, ui } = sdk;
  const h = React.createElement;

  function Sentry() {
    return h("div", { className: "h-full bg-card p-3" }, h(ui.Badge, null, "Hello Sentry"));
  }

  sdk.registerPanel({ id: "sentry", title: "Sentry", icon: "Bug", component: Sentry });
  sdk.registerCommand({ id: "sentry.show", title: "Show Sentry", run: () => sdk.openPanel("sentry") });
}
```

```json
{ "id": "<uuidgen | tr A-Z a-z>", "name": "sentry", "description": "Your unresolved Sentry issues; start a task from one", "version": "1.0.0", "file": "plugins/sentry/index.js" }
```

Then add a row to the plugin table in [README.md](README.md).

Calls through `sdk.connection()` go through layer8, so the API doesn't need to allow browser calls (CORS). If your plugin calls a public API with plain `fetch` instead, check that it answers from the layer8 window. If it doesn't, the plugin can't call it directly. Say so in the plugin request issue.

## Reviews

A reviewer looks for:

| Area | Question |
|---|---|
| Safety | Does it reach its service only through `sdk.connection`, with no token prompt or stored key (except an in-memory token in an HTTP client)? Does the plugin load any remote code? |
| Rules | Does it use theme tokens only, the right ids, a Connect button when the connection isn't connected, and errors in `text-bad`? |
| Scope | Does it do one thing well, in about 150 lines? |
| Works | Does it load, and does the main flow work against the real API? |
