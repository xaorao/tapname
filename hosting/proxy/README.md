# Public address

A small Vercel project that holds the product's fixed public address and forwards every request to the app, which
runs elsewhere. `middleware.js` forwards each request and vouches for the visitor's address with a secret the app
checks, so limits such as one trial grant per connection cannot be dodged by writing a header. `app/script/public.sh`
writes `origin.js` (the tunnel address and the secret) and `vercel.json`, then redeploys this folder each time the
tunnel address changes. Neither generated file is committed.
