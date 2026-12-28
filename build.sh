#!/bin/sh
set -eu
cd "$(dirname "$0")"
export GOWORK=off CGO_ENABLED=1
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum -c upstream.sha256 >/dev/null
else
  shasum -a 256 -c upstream.sha256 >/dev/null
fi
case $(uname -s) in
 Darwin) ext=dylib ;;
 Linux) ext=so ;;
 *) exit 1 ;;
esac
mkdir -p build
node -e 'console.log(JSON.stringify({Replace:{"upstream/pkg/plugin/implementation/registry/poc_auth.go":"adapter/auth.go.in"}}))' > build/overlay.json
go build -trimpath -buildvcs=false -overlay=build/overlay.json -mod=readonly -buildmode=c-shared -o "build/libonix.$ext" .

# Use the Node installation's official C headers. No addon framework required.
headers=${NODE_INCLUDE_DIR:-$(node -p "require('node:path').resolve(process.execPath,'../../include/node')")}
[ -f "$headers/node_api.h" ] || { echo "Set NODE_INCLUDE_DIR to the directory containing node_api.h" >&2; exit 1; }
tmp=$(mktemp -d build/.addon.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
set -- -std=c11 -Wall -Wextra -Werror -fPIC -I"$headers" -Ibuild addon/onix.c -Lbuild -lonix -o "$tmp/onix.node"
case "$ext" in
  dylib)
    "${CC:-cc}" -bundle -undefined dynamic_lookup "$@" -Wl,-headerpad_max_install_names
    install_name_tool -change libonix.dylib @loader_path/libonix.dylib "$tmp/onix.node"
    codesign -f -s - "$tmp/onix.node"
    ;;
  so)
    "${CC:-cc}" -shared "$@" '-Wl,-rpath,$ORIGIN'
    ;;
esac
mv "$tmp/onix.node" build/onix.node
