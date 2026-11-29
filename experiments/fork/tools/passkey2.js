#!/usr/bin/env node
// A passkey that persists between calls, for tests that must know the public key before signing.
//
//   passkey2.js create <out.json>            make a key pair, save it, write x and y
//   passkey2.js <challenge hex> <out.json>   sign a WebAuthn assertion with the saved key
//
// The first passkey experiment (passkey.py) proves that real Chromium output is accepted on-chain.
// Chromium's virtual authenticator cannot be reloaded between runs, so this script builds the same
// WebAuthn structures itself: authenticator data with the site hash and the user-verified flag, the
// client data JSON carrying the challenge, and a P-256 signature over both.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551n;
const KEY = path.join(__dirname, "..", "fixtures", ".passkey2.pem");
const [arg, out] = process.argv.slice(2);
const hex = (b) => "0x" + Buffer.from(b).toString("hex");

if (arg === "create") {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  fs.writeFileSync(KEY, privateKey.export({ type: "pkcs8", format: "pem" }));
  const jwk = publicKey.export({ format: "jwk" });
  fs.writeFileSync(out, JSON.stringify({ x: hex(Buffer.from(jwk.x, "base64url")), y: hex(Buffer.from(jwk.y, "base64url")) }, null, 1));
} else {
  const key = crypto.createPrivateKey(fs.readFileSync(KEY));
  const challenge = Buffer.from(arg.replace(/^0x/, ""), "hex");
  const auth = Buffer.concat([crypto.createHash("sha256").update("localhost").digest(), Buffer.from([0x05]), Buffer.from([0, 0, 0, 1])]);
  const cdj = `{"type":"webauthn.get","challenge":"${challenge.toString("base64url")}","origin":"http://localhost:3000","crossOrigin":false}`;
  const msg = Buffer.concat([auth, crypto.createHash("sha256").update(cdj).digest()]);
  const sig = crypto.sign("sha256", msg, { key, dsaEncoding: "ieee-p1363" });
  const r = BigInt(hex(sig.subarray(0, 32)));
  let s = BigInt(hex(sig.subarray(32)));
  if (s > N / 2n) s = N - s; // contracts accept only the low form
  const h64 = (v) => "0x" + v.toString(16).padStart(64, "0");
  fs.writeFileSync(out, JSON.stringify({ authenticatorData: hex(auth), clientDataJSON: cdj, challengeIndex: cdj.indexOf('"challenge":"'),
    typeIndex: cdj.indexOf('"type":"'), r: h64(r), s: h64(s) }, null, 1));
}
process.stdout.write("0x01");
