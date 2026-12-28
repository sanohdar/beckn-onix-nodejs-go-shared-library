const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createOnix } = require("beckn-onix-nodejs-go-shared-library");
function keys(type) {
  const { d, x } = require("node:crypto")
    .generateKeyPairSync(type)
    .privateKey.export({ format: "jwk" });
  return [d, x].map((s) => Buffer.from(s, "base64url").toString("base64"));
}
test("external schema directory and all six plugins", async (t) => {
  const schemaDir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "onix-"),
  );
  t.after(() => fs.rmSync(schemaDir, { recursive: true, force: true }));
  await assert.rejects(createOnix({ schemaDir }));
  await assert.rejects(createOnix({ schemaDir: "relative" }));
  const folder = path.join(schemaDir, "demo_shop", "v1.0");
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, "estimate.json");
  fs.writeFileSync(
    file,
    JSON.stringify({ type: "object", required: ["message"] }),
  );
  const [privateKey, publicKey] = keys("ed25519");
  let signed = false;
  const server = require("node:http").createServer(async (req, res) => {
    if (req.url !== "/lookup") return res.writeHead(404).end();
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    try {
      await api.verify(Buffer.concat(chunks), {
        header: req.headers.authorization,
        publicKey,
      });
      signed = true;
      res.end(
        JSON.stringify([
          {
            subscriber_id: "buyer.test",
            ukId: "k1",
            status: "SUBSCRIBED",
            signing_public_key: publicKey,
          },
        ]),
      );
    } catch {
      res.writeHead(401).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const registry = {
    url: "http://127.0.0.1:" + server.address().port + "/lookup",
    callerId: "seller.test",
    callerKey: "seller-key",
    seed: privateKey,
  };
  const api = await createOnix({ schemaDir, registry });
  const context = {
    domain: "DEMO:SHOP",
    core_version: "1.0",
    action: "estimate",
  };
  const raw = Buffer.from(
    JSON.stringify({ context, message: {} }, null, 2) + "\n",
  );
  fs.unlinkSync(file);
  await api.validateSchema("estimate", raw);
  await assert.rejects(
    api.validateSchema("estimate", Buffer.from(JSON.stringify({ context }))),
  );
  await assert.rejects(api.validateSchema("unknown", raw));
  await assert.rejects(api.validateSchema("../estimate", raw));
  const created = Math.floor(Date.now() / 1000),
    expires = created + 60;
  const sig = await api.sign(raw, { privateKey, created, expires });
  const header =
    'Signature created="' +
    created +
    '",expires="' +
    expires +
    '",signature="' +
    sig +
    '"';
  await api.verify(raw, { header, publicKey });
  await assert.rejects(api.verify(raw.subarray(0, -1), { header, publicKey }));
  const [a, A] = keys("x25519"),
    [b, B] = keys("x25519");
  const encrypted = await api.encrypt("hello", { privateKey: a, publicKey: B });
  assert.equal(
    await api.decrypt(encrypted, { privateKey: b, publicKey: A }),
    "hello",
  );
  const query = {
    subscriberId: "buyer.test",
    keyId: "k1",
    country: "IND",
    city: "std:011",
    domain: "ONDC:RET10",
    type: "BAP",
  };
  assert.equal((await api.lookup(query)).length, 1);
  assert.ok(signed);
  server.close();
  server.closeAllConnections();
  await assert.rejects(api.lookup(query));
});
