# QIE Wallet sign-in and QIE Pass

Plan written before the code, as `BUILD_GUIDE.md` asks. Labels: VERIFIED (read in code or docs, or run by us), OBSERVED (seen in a rival's code), UNKNOWN.

## Why

The hackathon gives extra consideration for using several QIE pieces together. Today we use QIE ID names, QUSDC, QIEDEX and the price feed. We do not use QIE Wallet or QIE Pass. Three of the last five winners used QIE Pass.

## Part 1: Continue with QIE Wallet

### Product judgement

1. **What a user expects.** Someone who already has QIE Wallet presses one button, approves once in the wallet, and is in. Their money stays in their own wallet. If they own a `.qie` name, their page is at that name at once.
2. **Strongest existing versions.** "Sign in with Ethereum" on OpenSea and Farcaster; wagmi's injected connector.
3. **Chosen approach.** A second way in, beside the passkey. The wallet's own address is the account. Payments are ordinary transactions the user confirms in QIE Wallet, sent straight to the same checkout, escrow, campaign and stream contracts. Everything else (pages, receipts, access, levels) already works by address, so nothing forks.
4. **Quality criteria.** One tap and one approval to sign in. No blind signing: the wallet shows a readable message. A payment shows the real contract call in the wallet. A wallet user and a passkey user can pay each other and see the same receipts.

### Facts

| Fact | Label | Source |
| --- | --- | --- |
| Detect with EIP-6963, `rdns` `me.qiewallet`; `window.qie` is always QIE Wallet | VERIFIED in docs | `docs.qie.digital/qie-wallet-integration-guide-for-websites` |
| It reports `isMetaMask = true`; chain id comes back as lowercase `0x7c6`; no `disconnect` event; testnet hidden behind a toggle | VERIFIED in docs | same page |
| `personal_sign` and `eth_signTypedData_v4` are supported | VERIFIED in docs | same page |
| No API key or registration is needed | VERIFIED in docs | same page |
| How the real extension behaves on our pages | UNKNOWN until run | to test with the extension in a real browser |

### Design

| Question | Decision | Why |
| --- | --- | --- |
| What is the account | The wallet's own address | It is what a wallet user expects: their funds, their confirmations. No contract change. |
| How sign-in is proven | A readable "Sign in to Tapname" message with our site address, chain id, a one-time code from the server and an expiry, signed with `personal_sign` and checked on the server | Stops a signature made for another site, an old one, or one for another chain from working. |
| Who pays gas | The wallet user, about $0.00005 a payment | They hold QIE already. The relayer stays for passkey users only, so its limits are unchanged. |
| Several calls in one approval (order extra, commission steps, batch payouts) | One confirmation per call for wallet users | A plain wallet cannot batch. Said plainly on those screens. |
| `.qie` names | On sign-in we look up the names the wallet owns and offer to put the page there | The strongest moment for a QIE Wallet user, and it uses QIE ID with it. |
| Other wallets (MetaMask and so on) | Work through the same code, shown as "Another wallet" | The standard is the same; QIE Wallet is named first. |

**Considered and not chosen:** making the wallet an owner of a passkey-style smart account (gas-free and batched). It needs the wallet to sign a bare hash, which wallets refuse or show as unreadable hex, or a change to the account contract. Not worth weakening the account for.

### Tests required

Sign-in refused for: a replayed code, an expired code, a message for another site, a signature by another address. A wallet user pays a name, buys a product, joins a club and opens what they bought. A wallet user and a passkey user pay each other. Run with a test wallet injected into the page on the mainnet copy and on testnet, then by hand with the real QIE Wallet extension.

## Part 2: QIE Pass (verified person)

### Product judgement

1. **What a user expects.** Before paying a stranger, see whether a real, checked person is behind the name.
2. **Strongest existing versions.** The verified marks on Cash App and Wise; Alibi and Veriga among the rivals.
3. **Chosen approach.** One silent call, "is the holder of this wallet or name verified?", shown as a mark on the page and the pay screen. No personal data is asked for or stored.
4. **Quality criteria.** The mark is true or absent, never guessed. If QIE's service cannot be reached, we say "could not check", not "unverified".

### Facts

| Fact | Label | Source |
| --- | --- | --- |
| Partners sign up themselves; the docs sit behind that sign-up at `getpass.qie.digital/dashboard/docs` | VERIFIED earlier | `qie/notes/03-building-blocks.md` |
| Staging `https://did-stapi.qie.digital/api/v1`, production `https://pass-api.qie.digital` | OBSERVED | Alibi and Veriga repositories |
| `GET /api/v1/partners/verification-requests/is-verified?identifier=<0x wallet or name.qie>` returns `{ data: { isVerified } }`, with no notice to the user | OBSERVED | Alibi `backend/src/qie/client.ts` |
| Headers `X-Public-Key`, `X-Timestamp` (milliseconds), `X-Signature` = HMAC-SHA256 of key plus timestamp | OBSERVED | Alibi `backend/src/qie/hmac.ts` |
| Whether a passkey account's address can ever be verified, or only a wallet or a name | UNKNOWN | to ask QIE or test with keys |

Nothing here is VERIFIED by us until we hold keys and call staging.

### Design

- Server only. Keys come from the environment; the browser never sees them.
- Only the silent `is-verified` call. The consent and data-sharing flows are not used: we need a yes or no, not anyone's documents.
- Checked for the name first, then the wallet. Cached for an hour.
- The mark reads "Verified person (QIE Pass)". Next to it, its limit: QIE checked the holder; we did not, and we do not know who they are.
- Without keys the mark is simply absent. No placeholder, no fake state.

### Tests required

Against a local stand-in built from the observed shape: verified, not verified, wrong signature, service down, slow answer. A hostile case: a page cannot make the mark appear by anything it controls. Then one real call on staging once keys exist, and the label on every fact above is updated.

### Needs Prateek

Sign up at the QIE Pass partner dashboard (it asks for a verified identity) and put the test public key and secret in `.secrets/`.

## Order

1. QIE Wallet sign-in: buildable now, no outside dependency.
2. QIE Pass: build the whole path and its tests now; switch on when keys arrive.
3. `JUDGE.md` with a path a judge can follow in two minutes, because a rival now has one.
