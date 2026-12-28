#!/bin/sh
set -eu
cd "$(dirname "$0")"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/build" dist
cp index.js native.js README.md LICENSE.upstream "$stage/"
cp -R examples "$stage/"
node -e '
const {scripts,...pkg}=require("./package.json")
require("fs").writeFileSync(process.argv[1],JSON.stringify({...pkg,os:[process.platform],cpu:[process.arch],version:pkg.version+"-"+process.platform+"-"+process.arch},null,2))
' "$stage/package.json"
ext=so
if [ "$(uname)" = Darwin ]; then ext=dylib; fi
cp build/onix.node "build/libonix.$ext" "$stage/build/"
npm pack "$stage" --pack-destination dist --ignore-scripts
