#!/usr/bin/env python3
"""Make a real WebAuthn passkey in Chromium (virtual authenticator) and sign one challenge with it.

Usage: passkey.py <challenge hex, 32 bytes> <out.json>
Writes the public key (x, y), the site hash, and the assertion fields a contract needs.
"""
import hashlib, http.server, json, socketserver, sys, threading
from playwright.sync_api import sync_playwright

N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
PAGE = b"<!doctype html><title>passkey</title><body>passkey test page</body>"

class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200); self.send_header("Content-Type", "text/html"); self.end_headers(); self.wfile.write(PAGE)
    def log_message(self, *a):
        pass

JS = """
async (challengeHex) => {
  const hex = (b) => [...new Uint8Array(b)].map(v => v.toString(16).padStart(2, '0')).join('');
  const bytes = (h) => new Uint8Array(h.match(/../g).map(v => parseInt(v, 16)));
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    rp: { name: 'passkey test', id: 'localhost' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'tester', displayName: 'tester' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  }});
  const spki = cred.response.getPublicKey();
  const key = await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
  const jwk = await crypto.subtle.exportKey('jwk', key);
  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const got = await navigator.credentials.get({ publicKey: {
    challenge: bytes(challengeHex), rpId: 'localhost', userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: cred.rawId }],
  }});
  return { x: hex(b64(jwk.x)), y: hex(b64(jwk.y)),
           authenticatorData: hex(got.response.authenticatorData),
           clientDataJSON: new TextDecoder().decode(got.response.clientDataJSON),
           signature: hex(got.response.signature) };
}
"""

def der_to_rs(sig: bytes):
    assert sig[0] == 0x30
    i = 2 if sig[1] < 0x80 else 2 + (sig[1] & 0x7F)
    assert sig[i] == 0x02; rl = sig[i + 1]; r = int.from_bytes(sig[i + 2:i + 2 + rl], "big"); i += 2 + rl
    assert sig[i] == 0x02; sl = sig[i + 1]; s = int.from_bytes(sig[i + 2:i + 2 + sl], "big")
    return r, s

def main():
    challenge, out = sys.argv[1].removeprefix("0x"), sys.argv[2]
    srv = socketserver.TCPServer(("127.0.0.1", 0), H); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True); ctx = b.new_context(); page = ctx.new_page()
        cdp = ctx.new_cdp_session(page)
        cdp.send("WebAuthn.enable")
        cdp.send("WebAuthn.addVirtualAuthenticator", {"options": {
            "protocol": "ctap2", "transport": "internal", "hasResidentKey": True,
            "hasUserVerification": True, "isUserVerified": True, "automaticPresenceSimulation": True}})
        page.goto(f"http://localhost:{port}/")
        res = page.evaluate(JS, challenge)
        b.close()
    srv.shutdown()
    r, s = der_to_rs(bytes.fromhex(res["signature"]))
    if s > N // 2:
        s = N - s  # the contract accepts only the low form
    cdj = res["clientDataJSON"]
    fixture = {
        "x": "0x" + res["x"].rjust(64, "0"), "y": "0x" + res["y"].rjust(64, "0"),
        "rpIdHash": "0x" + hashlib.sha256(b"localhost").hexdigest(),
        "authenticatorData": "0x" + res["authenticatorData"],
        "clientDataJSON": cdj,
        "challengeIndex": cdj.index('"challenge":"'), "typeIndex": cdj.index('"type":"'),
        "r": "0x" + format(r, "064x"), "s": "0x" + format(s, "064x"),
    }
    json.dump(fixture, open(out, "w"), indent=1)
    print("0x01")

if __name__ == "__main__":
    main()
