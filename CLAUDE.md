# layer8-plugins

This repository is a layer8 plugin source. layer8 reads `layer8-plugins.json` at the root and installs each listed `file` (`plugins/<name>/index.js`) as `~/.layer8/plugins/<name>.js`.

The rules for a plugin, and the workflow, are in CONTRIBUTING.md:

@CONTRIBUTING.md

## Checking a plugin

1. `node scripts/validate.mjs origin/main` runs the CI check: the index, each listing, that each module parses, and the version bump. Plain `node --check` is not enough: it accepts a truncated ES module.
2. Copy `plugins/<name>/index.js` to `~/.layer8/plugins/<name>.js`. Then read `layer8://ui/plugins`: the plugin's `status` must be `loaded`, with its panel and command registered.
