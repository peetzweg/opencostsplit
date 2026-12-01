# Vendored packages

Open Cost Split is built on two packages from [spaces-kit](https://github.com/peetzweg/spaces-kit) that aren't on npm yet. Until they are, this folder holds them exactly as `pnpm pack` makes them for npm (built `dist/` with types, `src/`, `LICENSE`), and `package.json` installs them from here:

| File | Package | Packed from |
| --- | --- | --- |
| `peetzweg-spaces-kit-1.0.0-27ee4f2.tgz` | `@peetzweg/spaces-kit`: the sync server (a Durable Object per group), the client, the React hooks, the testing harness | spaces-kit `27ee4f2`, `packages/spaces`. Says 1.0.0 but has what its changelog lists under "Unreleased" (the handoff, CORS, the unused-group rule, 3 new groups an hour) |
| `peetzweg-install-guide-0.1.0-27ee4f2.tgz` | `@peetzweg/install-guide`: the drawn "Add to Home Screen" guide | spaces-kit `27ee4f2`, `packages/install-guide` |

Why a tarball and not a git dependency: spaces-kit is still private, so a git dependency would need a token in CI and on every machine that installs, and would build the package on install. A tarball needs nothing and is byte for byte what npm will serve.

To update one: in a spaces-kit checkout, `cd packages/spaces && pnpm pack --pack-destination <this folder>`, rename it with the commit (`-<short sha>`), point `package.json` at it, `pnpm install`, delete the old file.

## When the packages are on npm

Replace the two `file:vendor/…` versions in `package.json` with the published ones (`"@peetzweg/spaces-kit": "^1.1.0"`, `"@peetzweg/install-guide": "^0.1.0"`), run `pnpm install`, delete this folder, and drop `vendor/**` from `.github/workflows/pages.yml`. No import changes: the import paths are the same.
