'use strict';
const { createOnix } = require('beckn-onix-nodejs-go-shared-library');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const path = require('node:path');

const raw = readFileSync(path.join(__dirname, 'select.json'));
const schemaDir = path.resolve(process.env.SCHEMA_DIR || path.join(__dirname, 'schemas'));

function pair(type) {
  const {d, x} = generateKeyPairSync(type).privateKey.export({format: 'jwk'});
  const encode = s => Buffer.from(s, 'base64url').toString('base64');
  return {privateKey: encode(d), publicKey: encode(x)};
}
const seller = pair('ed25519');
const alice = pair('x25519');
const bob = pair('x25519');

async function sign(api) {
  const created = Math.floor(Date.now() / 1000);
  const expires = created + 300;
  const signature = await api.sign(raw, {privateKey: seller.privateKey, created, expires});
  return `Signature keyId="seller.test|demo|ed25519",algorithm="ed25519",created="${created}",expires="${expires}",headers="(created) (expires) digest",signature="${signature}"`;
}
async function verify(api) {
  const options = {header: await sign(api), publicKey: seller.publicKey};
  await api.verify(raw, options);
  await assert.rejects(api.verify(Buffer.concat([raw, Buffer.from(' ')]), options));
  return 'Signature accepted and modified body rejected';
}
async function validate(api) {
  await api.validateSchema('select', raw);
  return 'RET10 select passed';
}
async function encrypt(api) {
  return api.encrypt(raw.toString(), {privateKey: alice.privateKey, publicKey: bob.publicKey});
}
async function decrypt(api) {
  const plaintext = await api.decrypt(await encrypt(api), {
    privateKey: bob.privateKey, publicKey: alice.publicKey
  });
  assert.deepEqual(Buffer.from(plaintext), raw);
  return 'Decrypted bytes match select.json';
}
async function lookup(api) {
  const buyer = pair('ed25519');
  const server = createServer(async (req, res) => {
    try {
      assert.equal(req.method, 'POST');
      assert.equal(req.url, '/lookup');
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      await api.verify(body, {header: req.headers.authorization, publicKey: seller.publicKey});
      assert.deepEqual(JSON.parse(body), {subscriber_id: 'buyer.test', ukId: 'buyer-key',
        country: 'IND', city: 'std:080', domain: 'ONDC:RET10', type: 'BAP'});
      res.end(JSON.stringify([{subscriber_id:'buyer.test', ukId:'buyer-key',
        signing_public_key:buyer.publicKey, status:'SUBSCRIBED'}]));
    } catch {
      res.writeHead(401).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const client = await createOnix({schemaDir, registry: {
      url: 'http://127.0.0.1:' + server.address().port + '/lookup',
      callerId: 'seller.test', callerKey: 'demo', seed: seller.privateKey, timeoutMs: 3000
    }});
    const rows = await client.lookup({subscriberId:'buyer.test', keyId:'buyer-key',
      country:'IND', city:'std:080', domain:'ONDC:RET10', type:'BAP'});
    assert.equal(rows[0].signing_public_key, buyer.publicKey);
    return rows;
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

async function main() {
  const actions = {sign, verify, validate, lookup, encrypt, decrypt};
  const name = process.argv[2] ?? 'all';
  if (name !== 'all' && !Object.hasOwn(actions, name)) throw Error('Use all or ' + Object.keys(actions).join(', '));
  const api = await createOnix({schemaDir});
  for (const action of name === 'all' ? Object.keys(actions) : [name]) {
    const value = await actions[action](api);
    console.log(action, name === 'all' ? 'OK' : value);
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
