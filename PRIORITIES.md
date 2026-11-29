# Priorities

The one ordered list the build works from. Top first; an item starts only when the one above it has passed its gate (`CLAUDE.md`, "Gates"). Order is dependency order from `ARCHITECTURE.md` section 9 and `PRD.md` section 6. Nothing here removes a feature; it only puts work in sequence.

States: TODO, DOING, PASS, CONDITIONAL PASS, FAIL, BLOCKED. Evidence for every state other than TODO is in `BUILD_LOG.md` and `TESTING.md`.

## Kernel

| # | Part | Done means | State |
| --- | --- | --- | --- |
| 1 | Repository and local chain | One repository, contracts and app build from a clean checkout, a script starts a fork of QIE mainnet with the product deployed on it. | PASS |
| 2 | Account stack on the fork, deployed from source | EntryPoint 0.6, wallet, factory and paymaster are deployed by transactions (not placed), compiled for Shanghai. A passkey-owned wallet is created and acts through them. Hostile cases and a mutation check pass. | PASS |
| 3 | Checkout and receipts, hardened | Pays a `.qie` name or an address in QIE, QUSDC, or QIE swapped to QUSDC; owner paid in the same transaction; numbered receipt; nothing left behind. Every row C1 to C13 of the threat model has a test. Mutation check passes. | PASS |
| 4 | Relayer and gas sponsor | A signed operation from the browser is checked against an allow-list and limits, sponsored and submitted. Rows R1 to R6 each have a test. | PASS |
| 5 | Passkey account in the browser | Create an account with a passkey, sign in again, sign an operation; real Chromium with a virtual authenticator, requiring user verification. | CONDITIONAL PASS. Three methods tried: Chromium with a virtual passkey device (every journey passes); Safari's engine at iPhone and desktop sizes and Firefox (every public screen passes and the passkey API is present, but the test tools give these engines no passkey device, so approving a payment cannot be driven there); a physical iPhone and Android phone (none available); the real Safari 26.6 on this Mac through its own driver, which has a passkey test device (refused: "You must enable 'Allow remote automation' in the Developer section of Safari Settings", a system setting only Prateek may change). BLOCKED on two things only Prateek can give: that Safari setting, and one payment made by hand on a phone. |
| 6 | Hero journey end to end | Open a name's pay page, pick an amount, approve with the passkey, owner is paid, receipt page reads the chain. Driven in a real browser on the fork; every screen looked at, phone and desktop. | PASS |
| 7 | Name step | Resolve, show paid or free, age and payments received; handle page without a name; link a name to an account. | PASS |
| 8 | Page model, builder and public page | Blocks, live preview, looks, reorder, hide; the public page renders them; share and QR. | PASS |
| 9 | Indexer and API | Events of our contracts indexed with RPC failover; wall, totals and dashboard read from it; rebuilt from the chain on demand. | PASS |
| 10 | Funding | Transfer to the account with live arrival, claim link ("pay someone who has not joined"), honest card state. | PASS |
| 11 | Keys and recovery | Add a second passkey, add a backup address, remove a key; warnings until a spare exists. | PASS |
| 12 | Landing page and first-run flow | Landing, claim, onboarding to a live page, matching the kawaii design. | PASS |

## After the kernel

| # | Part | Feature ids | State |
| --- | --- | --- | --- |
| 13 | Getting paid: tips with notes and replies, wall, pay or request by name, goals, share cards | Tier 2 | PASS (D19, an optional extra tip to the platform, was decided against; D18 waits for posts in item 15) |
| 14 | Selling: products with gated files, paid links, invoices | Tier 3 (E) | PASS for E1, E2, E4, E5, E6, E7, E16 (one price, no variants or per-country rates), E17 (as goal blocks), E19, E20. Moved: E3 quantity and time limits to item 17 (needs a contract); E13 bundles and order bumps to item 17 (uses the same batch payment as splits); E18 reviews is item 18. |
| 15 | Memberships and members-only posts | Tier 3 (F) | PASS for F1 (name, price, perks, seat limit; no cover image), F2 (monthly and several months at once), F4 free trial, F5 prepaid periods the member can see, F7 access the moment the payment lands, F8 per-post audience, F9 preview then paywall, F16 (hiding a club stops new joins and keeps members), F17. Decided against for now: F6 auto-renew by allowance. Moved: F3 free follow to item 20; F18 win-back message to item 21 (needs a messaging provider); gifts and founding seats (F2) to item 21. |
| 16 | Escrow: bookings, paid messages, requests | Tier 3 (E8 to E12), Tier 4 | PASS for the escrow contract, E8 paid question with a deadline and automatic refund, E11 paid booking (full payment, no calendar or video link), H11 protected payment. Moved to item 17: E9 and E10 (delivering a file or video through escrow, slots and add-ons), E12 session packages, G8 milestone release. |
| 17 | Splits, affiliates, events and tickets; plus what was moved here: quantity and time limits (E3), bundles and order bumps (E13), file delivery through escrow (E9, E10), session packages (E12), milestone release (G8) | Tier 3 (E14, E15, G) | PASS for E14 splits, E15 affiliate links, G1 event page, G2 free, paid and limited tickets, G3 ticket code and check-in, the guest list of G4, E3 buyer limit and sale end, E13 order bump in one approval, and file delivery through escrow (the core of E9 and E10). Not built, moved to item 24: E12 session packages, G8 milestone release, commission slots and add-ons. Needs a messaging provider: reminders and feedback (G4). Moved to item 20: G5. |
| 18 | Trust: buyer-only reviews, warnings, public ledger | Tier 4 | PASS for E18 reviews only from buyers, A11 and H12 trust signals and a first-time notice (name age is not shown: no source for it was found), G10 public ledger, H11 (done in item 16). Not built: G9 donation page with updates and team members, G6 all-or-nothing funding (needs a contract); both moved to item 24. |
| 19 | Coming back: levels, leaderboards, badges, streaks, points | Tier 5 | PASS for I7 levels that open posts, I8 leaderboards over 7 days, 30 days and all time, I1 and I2 a monthly support streak with one forgiven month, I12 stamp card with a one-time reward code, I13 supporter badges with a public page. Not built: I3 celebration screens, I5 weekly leagues, I6 friend streaks, I9 to I11 points with tiers and double days (the stamp card and levels cover the same need more simply), I14 year recap; moved to item 24. Needs a messaging provider: I4 reminders. Moved to item 20: I15 updates feed. |
| 20 | Spreading: widgets, alerts, referrals, discover | Tier 5 | PASS for F3 free follow with a follower count, I15 feed of new things from followed pages, J9 Discover (trending, new, top, search, opt out; no topics), J5 button and floating button for the creator's website, J6 live stream alerts with optional read-aloud. Already passed earlier: J1, J2, J3, J4, J7, J13, J16, and J8 as affiliate links (item 17). Not built: G5 calendar by city, J10 recommendations, J11 short public posts, J12 share cards for streaks and milestones, J15 bounties; moved to item 24. Outside: J14. |
| 21 | Tools: analytics, audience, teams, scheduled pay | Tier 6 | PASS for K1 views, clicks and click rate per block over 7, 30 or 90 days with a chart, K2 earnings by source, K3 live feed (item 13), K4 audience list with filters and a file to save. Not built, moved to item 24: K6 automations, K7 teams, K10 pay on a schedule (the vesting precompile cannot run on the fork, so it needs our own contract), K14 import, gifts and founding seats. Not planned here: K8, K9, K11, K12 (QIE tools outside the product's one job), K13 (the web app is the phone app). Needs a messaging provider: K5, F18. |
| 22 | Money between people: split bills, groups, pots | Tier 6 | PASS for H5 split equally or by exact amounts, H6 balances in plain sentences with debts simplified, H7 settle up moves real money for the exact balance, and the group history saved as a file (part of H14). Already passed earlier: H1 to H3, H11 to H13. Not built, moved to item 24: H5 by percent or shares, H8 shared wallet with several approvals, H10 tracking link, H14 personal history export, H15 recurring payments, H16 family accounts, leaving a group. Decided against: H4 friends feed of payments. |
| 23 | Pay button and developer kit | M1 to M5 | PASS for M1 hosted checkout any app can link to (and the website button from item 20), M2 public API (name, receipt, payments for an order), signed webhooks and a developer kit with a guide, M4 batch payouts (four payments per approval, twelve per list), M5 (a money request can only be made by the signed-in owner and names them; no separate badge). Not built, moved to item 24: M3 payment streaming (needs a contract). |
| 24 | Communities, courses, campaigns, and everything moved here from items 17 to 23. Worked in the order of the list below. | Tier 6 | PASS |

### Item 24, in order

| # | Part | Feature ids | State |
| --- | --- | --- | --- |
| 24a | Campaigns: all-or-nothing funding with automatic payout and refund | G6, G9 (updates are posts; no team members) | PASS |
| 24b | Courses: lessons in order, a free preview, progress, lessons that open some days after buying | F10, F11 | PASS (no modules inside a course) |
| 24c | Community: a board for everyone, supporters or members, with replies and pinned messages | F12 | PASS (no categories, no polls) |
| 24d | Small moved items: personal history as a file, leaving a group, split by shares | H14, H5 | PASS (gifting is in 24f) |
| 24e | Pay over time: a stream the receiver can draw from and the sender can stop | M3, K10 | PASS |
| 24f | Everything else moved here | see the table below | PASS: every line is built, covered, or decided against with its reason; four need an outside messaging provider |

### 24f: every leftover, one line each

| Feature | State | What was done, or why not |
| --- | --- | --- |
| I3 celebration when it matters | BUILT | The receipt says so when a payment takes the payer up a level. |
| J10 recommendations | BUILT | After paying, the receipt shows people the payee publicly supports. |
| G7 reward tiers on a campaign | BUILT | Up to four rewards with an amount and an optional limit; the backer sees their reward, the creator sees what to send to whom. |
| E12 session packages | BUILT | A booking block can sell N sessions for one price; sessions count down as times are booked, and a time given back returns the session. |
| G8 milestone release, E10 commissions | BUILT | A commission block with two to four steps. Every step is paid up front into its own held deal and released by the buyer when that step is delivered. |
| G5 events by city | BUILT | Events carry a city; `/discover/events` lists upcoming events and filters by city. |
| K6 automations | BUILT, one rule | An automatic thank-you on every new payment. Anything more is done by the owner's own code through webhooks. |
| K14 import | BUILT, by pasting | Paste a list of links and each becomes a link block. Reading another service's pages for the user is not done. |
| F14 paid roles in Discord or Telegram | BUILT, our side | A public membership check for bots (`/api/v1/members`). The bot itself lives in those services and is not ours to run. |
| Gifts | BUILT | A bought product or course can be given to someone once; it then opens for them and not for the giver. |
| I14 year recap, J12 share card | BUILT | A public page of a person's year, with a share picture. Share pictures exist for pages and recaps, not for streaks. |
| G13 group pot toward one goal | COVERED | A goal block (kept either way) or a campaign (all or nothing). |
| H10 tracking link | COVERED | Every receipt is a public page with its transaction on the explorer. |
| J11 short public posts | COVERED | A post open to everyone is public and reaches followers' feeds. |
| Founding seats | COVERED | A club seat with a limit. |
| K7 teams, as shared income | COVERED | Splits pay several people from each sale in the same transaction. |
| H15 recurring payments, F6 auto-renew | DECIDED AGAINST | It needs an account that lets someone else pull money, which breaks "only your face moves your money". Prepaid months and streams cover the need. |
| H4 friends feed of payments | DECIDED AGAINST | It publishes who pays whom by default. |
| I9 to I11 points with tiers and double days | DECIDED AGAINST | Levels and the stamp card meet the same need and can be explained in one sentence. |
| I5 weekly leagues, I6 friend streaks | DECIDED AGAINST | They make a contest of who spends more money, week after week. The 7-day board of top supporters gives recognition without ranking people against strangers. |
| J15 bounties per view | DECIDED AGAINST | View counts come from other platforms and cannot be checked, so the payout could be faked. |
| K7 teams, as shared editing; H16 family accounts | DECIDED AGAINST | Both give one person power over another person's account or page that takes money. That needs roles inside the account contract, which is deliberately left as the unmodified, widely reviewed design. |
| H8 shared wallet with several approvals | DECIDED AGAINST here | QIE has Safe for this; its contract addresses on QIE are NOT VERIFIED, so we link nothing to it. A page can already be paid at a Safe's address. |
| F13 chat and direct messages | DECIDED AGAINST | Private messages between strangers need reporting and moderation staff. The board covers group talk in the open. |
| G4 reminders, I4, K5, F18 | OUTSIDE | Need an email or push provider. The code that would send them has nowhere to send to. |

### QIE testnet run

| Part | State |
| --- | --- |
| Throwaway testnet keys in `.secrets/testnet.env`, funded once from the faucet (2 test QIE, no captcha) | DONE |
| Product contracts deployed to QIE testnet (chain 1983) on stand-ins for the name registry, QUSDC, exchange and price feed (`contracts/deployments/testnet.json`) | DONE |
| App built against testnet (`app/script/testnet-prod.sh`), with a "test money only" bar | DONE |
| Every browser journey run against testnet | DONE: 33 at phone size and 33 at desktop size pass, plus the timed campaign and stream journeys at phone size. Item 5 is unchanged: these use Chromium's test passkey, not a phone. |

### To win: added after the second look at the field

| # | Part | State |
| --- | --- | --- |
| 25 | Continue with QIE Wallet (plan: `docs/decisions/03-qie-wallet-and-qie-pass.md`) | DONE on the local copy and on testnet with a stand-in wallet; the real QIE Wallet extension has not been driven |
| 26 | QIE Pass verified-person mark, built behind keys | BUILT and tested against a stand-in; OFF until Prateek supplies partner keys, then one real call on QIE's test service |
| 27 | `JUDGE.md` and a judge path that needs no wallet | WRITTEN with commands run on testnet; mainnet addresses, the live link and the funded money link go in at deploy |

### To reach first place: what the three reviews say is still missing

| # | What | Who |
| --- | --- | --- |
| 28 | Real people using it: named creators with pages, and payers. Half of any prize and the traction award depend on it | Prateek brings people; the product is ready |
| 29 | Hosting that stays up when this Mac sleeps | Prateek signs in to a host once (`fly auth login`); then built by us |
| 30 | A funded money link in `JUDGE.md` so a judge pays without funding anything | Needs Prateek's yes: spends real QIE |
| 31 | One real payment in QUSDC and one through a QIEDEX swap on mainnet, and the option shown in the app | Needs Prateek's yes: spends real QIE |
| 32 | A real phone's Face ID payment; the real QIE Wallet app; QIE Pass partner keys | Prateek |
| 33 | Public repository, demo video, presentation, the entry form (track: Consumer Apps & Social) | Each needs Prateek's yes |

## Held for Prateek (built up to the step, never taken without his yes)

- Safari Settings, Developer, "Allow remote automation": with it on, the passkey journeys can be run in real Safari on this Mac.
- One payment by hand with Face ID or a fingerprint, on an iPhone and on an Android phone. This is the only thing that turns item 5 into a full pass.
- DONE: the mainnet deploy (see `BUILD_LOG.md`). Still held for Prateek: hosting the app at a public address, making the repository public, the demo video and the entry.

- Any mainnet transaction or deployment, and the funded key for it.
- Pushing or publishing the repository; posting; submitting the entry.
- Signing up for QIE's partner sandbox (verified identity), talking to QIE staff and to creators.
- The final product name.

## Needs something outside our control

| Item | What is missing | What is built meanwhile |
| --- | --- | --- |
| Passkeys on real phones | A physical iPhone and Android phone | Chromium virtual authenticator tests; WebKit and Firefox runs where the engine supports them |
| Card top-up | No provider sells QIE (six checked) | The pay screen says so; transfer and claim link work |
| Verified identity | QIE Pass partner keys | The whole call path behind a key read from the environment |
