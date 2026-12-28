# beckn-onix-nodejs-go-shared-library

Node.js bindings for six Beckn ONIX plugins. The Node-API addon loads one Go shared library in the application process. Each operation returns a Promise.

## Quick start

Install Node.js 22+, npm, Go 1.25.5+ and a C toolchain. On macOS use Xcode Command Line Tools. On Linux install a C compiler, libc development headers and Node headers. Go must be on PATH. The first build may download the modules pinned in go.mod and go.sum.

From the repository root run:

~~~sh
npm run build
npm test
npm run examples
~~~

The source repository excludes compiled binaries. The test suite and registry example use a loopback listener. No live registry account or private keys are required.

## Run one plugin at a time

Each command creates its own in-memory test keys. The [example source](examples/run.js) contains one function per plugin. Input is [select.json](examples/select.json).

| Plugin | Command from repository root | Expected result |
|---|---|---|
| Signer | `node examples/run.js sign` | Signed Authorization value |
| SignValidator | `node examples/run.js verify` | Original accepted and altered bytes rejected |
| SchemaValidator | `node examples/run.js validate` | RET10 1.2.5 select passed |
| Registry | `node examples/run.js lookup` | One buyer.test record from a signed loopback lookup |
| Encrypter | `node examples/run.js encrypt` | Base64 ciphertext using Alice’s private and Bob’s public X25519 key |
| Decrypter | `node examples/run.js decrypt` | Exact plaintext round-trip using the peer keys |

The lookup example starts a temporary mock registry on 127.0.0.1, verifies the lookup signature and six filters, then closes the listener. It never contacts ONDC. No demo private keys are saved. The verify and decrypt examples generate their own input in the same process.

## Build, test and package

The build checks the pinned Go source snapshot against upstream.sha256. To generate a platform-specific npm archive after testing, run:

~~~sh
npm run bundle
~~~

Set NODE_INCLUDE_DIR to the directory containing node_api.h if headers are installed separately. Build the addon and Go library together for each OS, CPU and ABI. Only macOS arm64 was tested. The dist archive contains the paired binaries, JS bindings, license, README and examples. It needs no Go installation at runtime.

## Install in another connector

For a connector in a sibling directory on macOS arm64, run these commands from the connector. Adjust the path and platform suffix for your build.

~~~sh
npm install ../beckn-onix-nodejs-go-shared-library/dist/beckn-onix-nodejs-go-shared-library-0.1.0-darwin-arm64.tgz
node node_modules/beckn-onix-nodejs-go-shared-library/examples/run.js all
~~~

Initialize once per configured schema root. This CommonJS example uses the consuming application's own schemas.

~~~js
const { createOnix } = require('beckn-onix-nodejs-go-shared-library');
const path = require('node:path');

async function initialize() {
  const api = await createOnix({ schemaDir: path.join(__dirname, 'schemas') });
  return async function checkSelect(rawBuffer, header, publicKey) {
    await api.verify(rawBuffer, { header, publicKey });
    await api.validateSchema('select', rawBuffer);
  };
}
~~~

Use the original HTTP body as a Buffer. Select a trusted registry key for the expected subscriber. Set the action from the trusted route. Handle rejected promises before acknowledging requests. For outbound messages, validate and sign the same serialized Buffer.

## External schema directory

~~~sh
SCHEMA_DIR=./examples/schemas node examples/run.js validate
~~~

Replace ./examples/schemas with your schema directory. Without SCHEMA_DIR the examples use their own bundled tree. The API expects an absolute root, for example one containing `ondc_ret10/v1.2.5/select.json`. The Go validator derives the domain and version from context and the filename from the supplied action. Schemas are compiled at startup and cached by root until process exit. Restart after schema changes. Use a trusted, bounded set of directories.

## Promise API

| Method | Return |
|---|---|
| sign(buffer, {privateKey, created, expires}) | Base64 signature. Timestamps are Unix seconds. Build the Authorization value as in the sign example. |
| verify(buffer, {header, publicKey}) | null on success |
| validateSchema(action, buffer) | null on success |
| lookup({subscriberId, keyId, country, city, domain, type}) | Normalized registry records |
| encrypt(text, {privateKey, publicKey}) | Base64 ciphertext |
| decrypt(ciphertext, {privateKey, publicKey}) | Plaintext string |

Use base64-encoded raw 32-byte keys. Signing uses an Ed25519 seed. Encryption and decryption use a local X25519 private key and peer public key. Failures reject the Promise. Do not log private keys or use a client-selected registry endpoint.

For a real lookup pass `registry` alongside `schemaDir` to createOnix. Configure `url` with a trusted HTTPS base or full /lookup endpoint, `callerId` with the registered subscriber ID, `callerKey` with its signing key ID, `seed` from a secret store and `timeoutMs` from 1 to 30000 (default 3000). Verify subscriber identity, status, key ID and validity before using any record. The connector owns registry-result caching.

## Source layout

| Path | Role |
|---|---|
| index.js and native.js | Public Promise API and native request/error conversion |
| addon/onix.c | Node-API async dispatch and native memory release |
| main.go and validators.go | C exports, timeout handling, recovery and schema cache |
| adapter/auth.go.in | Registry build overlay for signed, filtered requests |
| upstream/ and upstream.sha256 | Required source subset from [ONIX ef390eda](https://github.com/ONDC-Official/automation-beckn-onix/tree/ef390eda2ff7371aa4a4eac05c8241d47d25ece9) and checksums |
| build/ | libonix.dylib on macOS or libonix.so on Linux, generated libonix.h, onix.node and overlay.json |
| dist/ | Installable platform-specific npm archive |

## Attribution

This independent integration includes the upstream Beckn Protocol MIT license in [LICENSE.upstream](LICENSE.upstream). The pinned source snapshot is under upstream/. The registry adapter is applied as a Go build overlay. The upstream license notice applies to upstream code.
