# Public address

A one-file Vercel project. It holds the product's fixed public address and forwards every request to the app,
which runs elsewhere. `app/script/public.sh` writes `vercel.json` and redeploys this folder each time the app's
tunnel address changes.
