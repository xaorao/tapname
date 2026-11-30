// Runs on Vercel in front of every request. Forwards it to the app's current tunnel and vouches for the visitor's
// address: Vercel's own reading of it, sent with a secret only the app knows. A visitor cannot set these two headers
// themselves; any copy they send is replaced here.
import { ORIGIN, SECRET } from "./origin.js";

const IP = "x-tapname-client-ip";
const KEY = "x-tapname-front-door";

export default function middleware(request) {
  const url = new URL(request.url);
  const destination = ORIGIN + url.pathname + url.search;
  const headers = new Headers(request.headers);
  headers.delete(IP);
  headers.delete(KEY);
  headers.set(IP, request.headers.get("x-real-ip") || "unknown");
  headers.set(KEY, SECRET);
  const out = new Headers();
  out.set("x-middleware-rewrite", destination);
  const keys = [];
  for (const [k, v] of headers) {
    out.set("x-middleware-request-" + k, v);
    keys.push(k);
  }
  out.set("x-middleware-override-headers", keys.join(","));
  return new Response(null, { headers: out });
}
