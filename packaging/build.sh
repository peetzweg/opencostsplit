#!/usr/bin/env bash
# Builds the CLI as a single executable for one platform and packs it for a release:
#   packaging/build.sh <platform> <bun target> [out dir]
#   packaging/build.sh darwin-arm64 bun-darwin-arm64
# Writes <out dir>/costsplit-<version>-<platform>.tar.gz (the binary as `costsplit`, and LICENSE). The
# version is package.json's, which is also what `costsplit --version` prints (cli/index.ts reads it at
# build time). On macOS the binary is signed ad hoc: Apple silicon runs nothing unsigned, and Bun's own
# signature doesn't survive its payload being appended.
set -euo pipefail
platform=$1
target=$2
out=${3:-release}
root=$(cd "$(dirname "$0")/.." && pwd)
version=$(node -p "require('$root/package.json').version")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

bun build "$root/cli/index.ts" --compile --minify --target="$target" --outfile "$work/costsplit"
if [[ $platform == darwin-* ]]; then
  codesign --force --sign - "$work/costsplit"
  codesign --verify --strict "$work/costsplit"
fi
cp "$root/LICENSE" "$work/LICENSE"
mkdir -p "$out"
tar -czf "$out/costsplit-$version-$platform.tar.gz" -C "$work" costsplit LICENSE
echo "$out/costsplit-$version-$platform.tar.gz"
