# Threat model

How a user could lose money, or be misled, in the product described in `PRD.md` and `ARCHITECTURE.md`, and what stops it. Written before the build so each defence becomes a test.

Every row ends in a state:

- **TESTED**: a test tries the attack and it fails. Only experiments so far.
- **DESIGNED**: the defence is decided, not built.
- **OPEN**: no defence decided yet.
- **ACCEPTED**: a known limit that is told to the user.

## 1. What we protect

1. A payer's money on its way to an owner.
2. An owner's money once received.
3. Money waiting in escrow.
4. A passkey user's account.
5. The truth of what the product shows: who is being paid, what it costs, what a receipt or badge means.
6. Paid content.
7. Our relayer's float.

## 2. Who might attack

- A fake page owner pretending to be someone else.
- A payer or buyer trying to get something without paying, or to get money back unfairly.
- An owner trying to take escrow money without delivering.
- Anyone trying to drain the relayer.
- Someone who has a user's unlocked phone.
- A token or pool that misbehaves.
- Us: our own keys, servers and mistakes.
- QIE's own pieces failing or changing.

## 3. Checkout and receipts

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| C1 | A name is transferred between the moment the page is shown and the payment, so money goes to a new owner. | The app sends the owner it displayed; the contract resolves the name again and reverts if they differ. | TESTED |
| C2 | Paying an unknown or mistyped name. | The contract reverts for a name that does not exist. Upper-case labels are not found. | TESTED |
| C3 | A zero payment creates a free receipt. | Zero amounts revert. | TESTED |
| C4 | The swap takes far more QIE than fair because the pool is thin or was pushed. | The quote is compared with the price feed and refused beyond a margin. A cap on swap size. | TESTED |
| C5 | The price feed is stale, so the bound is meaningless. | Refused when the feed is older than a limit. The limit is set from the feed's real history. | TESTED |
| C6 | The price feed is wrong or manipulated by its operator. | The feed only bounds the swap; it never sets the price paid. Direct QIE and QUSDC payments do not use it. | TESTED |
| C7 | Re-entry: the owner's address is a contract that calls back in during payment. | Re-entry guard; state written before money is sent. | TESTED |
| C8 | The owner's address rejects QIE, so the payment fails. | The payment reverts and the payer keeps their money. | TESTED |
| C9 | Money left behind in the checkout. | The contract ends every payment with a zero balance; a test asserts it. No function can withdraw. | TESTED |
| C10 | We raise our cut, or point it somewhere else. | The cut and its receiver are fixed in the checkout at deployment and cannot be changed by anyone. | TESTED |
| C11 | A fake receipt: someone claims to have paid. | Receipts are written only by the checkout, in the paying transaction. Every unlock reads the contract, never the app. | TESTED |
| C12 | A receipt is reused to unlock something else. | A receipt names the block it paid for. | TESTED |
| C13 | A token that takes a fee on transfer, or returns false without reverting. | Only QUSDC is listed. After a swap the contract checks it received exactly the amount bought and ends holding what it held before. | TESTED for QUSDC, the only listed token |
| C14 | The QUSDC issuer's admin grants the vault role elsewhere and burns balances. | The checkout holds nothing, so nothing of ours can be burned. Escrow in QUSDC carries this risk and says so. | ACCEPTED, stated to users for escrow |

## 4. Passkey account

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| P1 | A signed request is replayed. | A counter in the signed message. | TESTED |
| P2 | A signature from another key. | The P-256 check against the stored key. | TESTED |
| P3 | A signed request is used on another chain or another account. | Chain id and the account's address are inside the signed message. | TESTED |
| P4 | The second valid form of the same signature is used to replay. | Only the low form is accepted. | DESIGNED (the wallet library rejects the high form; not attacked by us) |
| P5 | A fake website asks the passkey to sign. | A passkey is bound to our web address by the device and will not sign for another site. The contract does not repeat that check, because it would tie every wallet to one web address forever. The server checks the site at sign-in. | ACCEPTED for the contract, TESTED at sign-in |
| P6 | The user approves something other than what the screen shows. | The request shown, the request signed and the request executed are the same bytes; the screen states name, amount, fee and what is public. | DESIGNED |
| P7 | A lost or broken phone. | Passkey sync by the phone maker. The standard wallet supports several owners, so a second passkey or a backup address is added while the first still works; the app prompts for it early. | TESTED (add a second passkey, add a backup wallet, remove a key). If the only passkey is lost and nothing was added, the account is lost; the app says so. |
| P8 | Someone with the unlocked phone pays themselves. | Each payment needs the face or fingerprint again: the wallet refuses a signature made with presence only. | TESTED for the fresh face or fingerprint; the daily limit is not built |
| P9 | A recovery path that an attacker can use to take the account. | Recovery is only by a second passkey or a backup wallet the owner added while the first key worked. There is no reset by us, by contacts or by time, so there is nothing for an attacker to trigger. | ACCEPTED: there is no recovery path other than a key the owner added |
| P10 | An old request is held back and sent later. | A short deadline in the signed message. | TESTED |
| P11 | The chain's P-256 contract is removed or changed. | The wallet checks signatures with the chain's P-256 contract and falls back to a Solidity verifier if that contract is absent. | TESTED (the contract tests run on an engine without the chain check and pass through the fallback) |

## 4a. Wallet sign-in and trust marks

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| W1 | A signed sign-in is captured and used again. | A one-time code inside the message, spent before the signature is checked. | TESTED |
| W2 | A signature made for another site, or another chain, is used here. | The message names our site, address and chain id; each is checked against what we would have written. | TESTED |
| W3 | A signature by a different wallet, or a message whose address was swapped. | The signer is recovered and must be the address in the message. | TESTED |
| W4 | An old sign-in, or one that claims a long life. | End time checked; a life over two minutes is refused. | TESTED |
| W5 | The person switches account in the wallet while signed in as another. | The session ends when the wallet's account changes or disconnects; a payment is refused if the wallet's account is not the signed-in one. | BUILT; the refusal is not driven in a browser test |
| W6 | A wallet purchase of several parts stops part-way and looks unpaid. | Each part's receipt is kept and shown; batch payouts mark each line as it lands. | BUILT; single payments tested, the part-way stop is not driven in a browser test |
| W7 | A page fakes the "Verified person" or "real name" mark with its name. | Marks come only from the chain and from QIE, keyed by the payee address. Names and handles that imitate a mark are refused. | TESTED |
| W8 | QIE Pass is down or answers oddly and someone is shown as verified, or as failed. | Only a literal "true" shows the mark; every failure shows nothing. | TESTED against a stand-in, not QIE's service |

## 5. Relayer

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| R1 | Someone uses it to pay gas for their own unrelated calls. | Allow-list of our contracts and named functions. | TESTED |
| R2 | Someone floods it to burn the float. | Limits per account and per device; a gas ceiling per call; the float is small. | TESTED |
| R3 | The relayer's key is stolen. | The key can only pay gas. It cannot sign for any user. Loss is the float. | DESIGNED |
| R4 | The relayer is down. | A user can send the same signed call themselves or through another relayer. | TESTED (an account paying its own gas is delivered without sponsorship) |
| R5 | The relayer refuses or delays one person's payments. | Same as R4. The relayer is a convenience, never a gate. | DESIGNED |
| R6 | The relayer changes a request before sending it. | Any change breaks the signature. | TESTED |

## 6. Escrow

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| E1 | The owner takes the money without delivering. | The seller can collect only from the release time fixed when the buyer paid, or when the buyer releases. A deal with no release time pays only on the buyer's release. | TESTED |
| E2 | The buyer never confirms after receiving. | For bookings, the seller can collect from the release time the buyer accepted, without the buyer's confirmation. | TESTED |
| E3 | Money stuck forever. | Every escrow has a deadline after which it can only go to one of the two parties, and anyone may trigger it. | TESTED |
| E4 | The two sides disagree. | The first version has no dispute step: the rule and the deadline decide. Users are told this before paying. | ACCEPTED: no dispute step. The pay screen says there is no referee and lists the terms. |
| E5 | We, or anyone, move escrow money. | No owner, no pause, no upgrade, no sweep. | TESTED |
| E6 | A refund to a contract that rejects it blocks the others. | Each refund is independent; a failed one stays claimable. | TESTED |

## 6a. Campaigns (all-or-nothing funding)

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| G1 | The creator takes pledges without reaching the goal, or before the end. | A pledge can be sent to the creator only after the end time and only if the total reached the goal. | TESTED |
| G2 | A backer's money is stuck. | After a missed goal or a cancel, anyone can send a pledge back to its backer; nobody's permission is needed. Our server does it automatically and only pays the gas. | TESTED |
| G3 | A pledge is paid out twice, or one campaign's pledges are taken through another. | A pledge is zeroed before money moves, and is kept per campaign and per backer. | TESTED |
| G4 | A large pledge makes a campaign look funded, then leaves. | A pledge cannot be withdrawn before the end. | TESTED |
| G5 | An address that refuses money blocks everyone else. | Money leaves one pledge at a time; a refused payment waits to be collected by its owner. | TESTED |
| G6 | A long list of backers makes the payout run out of gas. | No call loops over a list someone else can lengthen. | TESTED (by design: per-backer calls) |
| G7 | The creator undoes a funded campaign, or cancels after the end. | Cancelling is refused from the end time on. | TESTED |
| G8 | The creator pledges to their own campaign from another account to reach the goal. | Not prevented; no platform can. They pay our cut on their own money, every pledge is public, and the limit is written on the campaign page. | ACCEPTED, shown |
| G9 | The creator is funded and does not deliver. | Not prevented. Written on the campaign page. Milestone release is not built. | ACCEPTED, shown |
| G10 | Our server, which sends pledges on after the end, misuses that role. | It has no role in the contract: the same calls are open to anyone and can only pay the creator of a funded campaign or the backer of a failed one. | TESTED |

## 6b. Streams (pay over time)

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| S1 | The sender takes back money the receiver has earned. | A stop returns only what has not been earned at that second; a finished stream cannot be stopped. | TESTED |
| S2 | The receiver is paid more than was earned, or twice. | Each payout is the earned amount less what was already paid; the paid figure rises before money moves. | TESTED |
| S3 | Someone other than the sender stops a stream. | Only the sender may stop. | TESTED |
| S4 | One side blocks the other by refusing money. | Money an address refuses waits for it to collect; the other side is still paid. | TESTED |
| S5 | The stream runs dry. | The whole amount is paid in when it is opened. | TESTED |
| S6 | One stream is drained through another. | Each stream keeps its own total and paid figures. | TESTED |
| S7 | Our server, which pays out finished streams, misuses that role. | It has none in the contract: the call is open to anyone and only pays the receiver. | TESTED |

## 6c. Held money and hostile receivers (found in the review before mainnet)

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| H1 | A receiver blocks the other side's money by returning a huge answer when paid (a stream's receiver could stop the sender ever stopping it). | `Send.tryNative`: the receiver's answer is never copied. | TESTED; the old code fails the same test |
| H2 | A receiver burns all the gas it is given, so a sponsored call runs out. | A receiver is given at most 100,000 gas; what it will not take waits for it in `owed`. | TESTED |
| H3 | Whoever sends the transaction gives too little gas on purpose, so a delivery turns into a debt. | The call is refused unless the receiver can be given its full allowance. | TESTED across gas amounts |
| H4 | After an escrow deal expires, the seller's claim and the refund race. | The seller may claim from the release time until the expiry; after it only the buyer decides. | TESTED |
| H5 | An escrow deal is opened with a release time already passed, so the seller takes it at once. | Refused. | TESTED |
| H4a | A buyer leaves the seller a window too short to be paid in (one second between release time and expiry). | At least three days must lie between the two. | TESTED |
| H4b | A seller who does not press anything loses a payment that was theirs. | From the release time anyone may trigger the payout, which can only pay the seller; our server does it automatically. | TESTED (contract and server) |
| H4c | Money owed to an address that cannot receive it is stuck forever. | Its owner can collect it at another address (`withdrawTo`); nobody else can. | TESTED |
| H6 | The fee wallet cannot receive money, so every checkout payment fails forever. | The deploy script refuses a fee wallet that is a contract, a zero address, or a chain other than 1990. | BUILT; exercised by the dry run |
| H7 | The price feed goes quiet and swap payments stop. | The feed's whole history was read (20,380 rounds): over 12 hours without an update 141 times, over 7 days once. The limit is 7 days; a swap is also bounded by the pool's quote, the 8% bound and the payer's own maximum. | MEASURED |
| H8 | The feed is QIE/USDT and the swap treats QUSDC as exactly one dollar. | Not defended. A swap is capped at 20 QUSDC and bounded as above. The app does not offer swap payments. | ACCEPTED |

## 7. What the product shows

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| S1 | A page impersonates a known person. | The name, whether it is a real `.qie` name, and its received payments are shown at the top of the pay screen. A page nobody has paid gets a notice. A handle that is also a real `.qie` name can only be taken by that name's owner. | TESTED for the name, the real-name mark and payments received; name age is not shown |
| S2 | A look-alike name (letters that look the same). | Names are limited to lower-case letters, digits and hyphens by the registry. Show the exact name in a plain font before paying. | DESIGNED |
| S3 | A "verified" mark that means nothing. | No verified mark until it comes from QIE's identity API. The paid-name mark is labelled as exactly that. | TESTED |
| S4 | The dollar figure shown differs from what is charged. | The amount charged is fixed in the signed request; the dollar figure is labelled as an estimate with the feed's age. | TESTED |
| S5 | Our server shows a false receipt or balance. | Receipt pages read the chain directly and link to the explorer. | TESTED |
| S6 | Fake reviews. | A review needs a receipt from the checkout for that product, at its price. One review per buyer. The seller cannot write or remove one. | TESTED |
| S7 | Fake supporters to look popular. | The wall shows real receipts; self-payments are possible and cheap, so totals are shown with the number of distinct payers. | ACCEPTED, shown honestly: totals appear with the number of distinct people, and the public ledger lists every payment |
| S8 | A page links to a scam. | Report button; our own content rules; a warning on blocks that take payment for delivery later without escrow. | OPEN |

## 8. Paid content and privacy

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| D1 | Downloading a paid file without paying. | The server sends a paid file, link, text or key only to the owner or to an account whose receipt on the chain shows it paid this owner for this product at the price. | TESTED (underpaying, paying oneself, paying for another product, a foreign file and direct file addresses all refused) |
| D2 | A buyer shares the file. | Cannot be prevented. Optional per-buyer watermark. | ACCEPTED |
| D3 | Payments reveal who supports whom. | Stated on the pay screen. A passkey account is not tied to a real name unless the user says so. | ACCEPTED |
| D4 | Private messages on a public chain. | Messages are kept off-chain; only the payment is public. | DESIGNED |
| D5 | Our database leaks. | It holds no keys and no money. Emails and messages are the exposure. | OPEN. It holds no keys and no money. It does hold notes, delivery addresses for posted goods, and what sellers hand to buyers, all in plain text. |

## 8a. Limits per connection (found in the QA run on the live site)

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| L1 | A visitor writes their own X-Forwarded-For and is counted as a new connection, so the one-trial-grant-a-day limit and the relayer's per-connection limits can be dodged. Seen working on the live site. | The front door (Vercel middleware) sends Vercel's own reading of the visitor's address with a secret only the app knows; the app believes nothing else. | TESTED on the live site with faked headers: refused |
| L2 | A visitor goes round the front door straight to the tunnel. | The tunnel address is no longer in the repository; a request without the secret is one shared visitor and gets no trial money. | TESTED on the live site |
| L3 | One person with many real connections (phones, a VPN) takes several grants. | The fund is small and capped at 25 grants in all; each grant is $1.10. | ACCEPTED |

## 9. Us

| # | Threat | Defence | State |
| --- | --- | --- | --- |
| U1 | A bug in a contract that cannot be upgraded. | Small contracts, fork tests on real state, hostile cases, a mutation check, an outside review before real money. New versions are new deployments that users move to by choice. | DESIGNED |
| U2 | Our deploy key is stolen. | Contracts have no owner, so the deploy key controls nothing after deployment. | DESIGNED |
| U3 | Our web app is replaced with a malicious one. | The passkey still shows nothing we can fake about the chain, but a malicious app could ask the user to sign a bad request. Reduce by a strict content policy, pinned builds, and showing the signed details in the passkey prompt where the platform allows. | OPEN |
| U4 | We shut down. | Money and receipts are on-chain and reachable without us. Pages are not. An export of every page is a feature. | DESIGNED |
| U5 | A secret is committed to the repository. | `.secrets/` ignored, a scan before every commit. | DESIGNED |

## 10. Not analysed yet

- **Law.** Looked at through secondary sources only (one web search; no primary text read, and this is not legal advice). They agree that software a user runs to move their own funds is generally outside United States federal money-transmission rules, and that the label "non-custodial" does not settle it: what matters is whether the user keeps independent control. A relayer that submits transactions and a platform fee are the parts that raise questions, and state rules are separate. Design consequence, already in the architecture: a user must always be able to send their own transaction without our relayer, and we must never be able to move, hold or block funds. A lawyer's reading is needed before real money and real users.
- **Abuse and illegal content.** No policy written.
- **The on-ramp.** Its checks, its refunds and its failures are unknown.
- **The WebAuthn verifier**, which is where passkey accounts are most often broken. The experiment uses the Solady library unchanged; its audit status and its exact checks have not been reviewed by us.
- **Recovery**, which is where accounts are most often stolen.
- **An outside audit.** None. No real money should rest on these contracts before one.
