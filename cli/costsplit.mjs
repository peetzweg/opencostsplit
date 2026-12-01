#!/usr/bin/env node
// `costsplit` on your PATH, from this checkout: runs cli/index.ts through tsx, the way `pnpm cli` does.
// Link it with: ln -s "$PWD/cli/costsplit.mjs" ~/.local/bin/costsplit   (from apps/costsplit)
// A release build doesn't use this: it bundles cli/index.ts into one executable (docs/cli.md).
import { register } from "tsx/esm/api";

register();
await import("./index.ts");
