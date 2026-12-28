"use strict";
const path = require("node:path");
const native = require("./native");

function body(raw) {
  if (!Buffer.isBuffer(raw))
    throw new TypeError("Pass the original body as a Buffer");
  return raw.toString("base64");
}

exports.createOnix = async function createOnix({ schemaDir, registry } = {}) {
  if (typeof schemaDir !== "string" || !path.isAbsolute(schemaDir))
    throw new TypeError("An absolute schemaDir is required");
  const Dir = path.normalize(schemaDir);
  const config = registry && { ...registry };
  if (config?.url) {
    const url = new URL(config.url);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" &&
        !(
          url.protocol === "http:" &&
          ["127.0.0.1", "[::1]"].includes(url.hostname)
        ))
    )
      throw new Error("Expected HTTPS registry URL or HTTP loopback");
    config.url = url.href.replace(/\/+$/, "").replace(/\/lookup$/, "");
  }
  await native.WarmSchemas({ Dir });
  return Object.freeze({
    async validateSchema(action, raw) {
      return native.SchemaValidator({ Dir, Action: action, Body: body(raw) });
    },
    async sign(raw, { privateKey, created, expires }) {
      return native.Sign({
        Body: body(raw),
        Private: privateKey,
        Created: created,
        Expires: expires,
      });
    },
    async verify(raw, { header, publicKey }) {
      return native.SignValidator({
        Body: body(raw),
        Header: header,
        Public: publicKey,
      });
    },
    async lookup({ subscriberId, keyId, country, city, domain, type }) {
      if (!config?.url || !config.callerId || !config.callerKey || !config.seed)
        throw new Error("Signed registry configuration required");
      const timeout = config.timeoutMs ?? 3000;
      if (!Number.isInteger(timeout) || timeout < 1 || timeout > 30000)
        throw new RangeError("Invalid registry timeout");
      return native.Registry({
        URL: config.url,
        CallerID: config.callerId,
        CallerKey: config.callerKey,
        Seed: config.seed,
        Timeout: timeout,
        Deadline: Date.now() + timeout,
        ID: subscriberId,
        Key: keyId,
        Country: country,
        City: city,
        Domain: domain,
        Type: type,
      });
    },
    async encrypt(data, { privateKey, publicKey }) {
      return native.Encrypt({
        Data: data,
        Private: privateKey,
        Public: publicKey,
      });
    },
    async decrypt(data, { privateKey, publicKey }) {
      return native.Decrypt({
        Data: data,
        Private: privateKey,
        Public: publicKey,
      });
    },
  });
};
