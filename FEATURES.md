# Desired feature list

Every feature worth wanting, gathered from the 24 product studies in `research/products/` and from QIE's own docs in `qie/notes/`. Nothing is cut here. Choosing what to build comes after.

## How to read it

**What is actually built is tracked in `PRIORITIES.md`**, item by item, with the evidence in `BUILD_LOG.md`. The status column in this file is what was known before building: whether QIE makes the feature possible.

- **From**: the products where the feature was seen. Open that product's `STUDY.md` for the screens and rules.
- **QIE**: what QIE gives us for it.
- **Status**:
  - **READY**: a QIE piece exists and answered on mainnet. We wire it in.
  - **BUILD**: nothing blocks it, but we write the contract or the app ourselves.
  - **OUTSIDE**: needs a service QIE does not have (card payments, file storage, email, SMS).
  - **PARTNER**: needs QIE's partner access, which we do not have yet.
  - **NO**: cannot be done properly on QIE today.

Base idea: a page at `yourname.qie` that shows who you are and takes money, paid with a face or fingerprint and nothing installed. Native QIE is the default money; see `PRD.md` section 4.

---

## A. Name and identity

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| A1 | Claim a name as the very first step, with a live availability tick and suggestions when taken | Linktree, Buy Me a Coffee, PayPal.Me, Cash App, Fanvue | QIE ID lookup API | READY |
| A2 | The name is the page address and the pay address | Cash App, Venmo | Zone registry resolves a name inside a contract | READY, proven on a fork |
| A3 | Buy a `.qie` name inside our app, and we earn 30% of the sale | QIE docs | QIE ID partner widget; partners sign up themselves | PARTNER |
| A4 | Free name tier for people who will not pay yet | Linktree | Free `.qie` names exist | READY |
| A5 | Show the names an address owns (reverse lookup) | QIE docs | Reverse lookup API | READY |
| A6 | One name receives on several chains: QIE, Bitcoin, Solana, Tron, shown on the pay page so any crypto holder can pay | QIE docs | Paid names store those addresses | READY |
| A7 | Profile photo, display name, short bio, category chips | all | none | BUILD |
| A8 | Verified badge for paid names and long-held names | Linktree, Trustpilot, X | Paid or free flag from the API | READY |
| A9 | Trust score shown on the page | QIE docs | QIE ID trust score | PARTNER |
| A10 | Choose what a payer sees; no legal name anywhere | PayPal.Me, Cash App, Ko-fi complaints | The name is the identity | READY |
| A11 | Trust signals before paying: name age, payments received, first time paying this person | PayPal.Me, Cash App | Chain history | BUILD |
| A12 | Verified identity shown on the pay screen, and one human one account for rewards | Passport, World ID; three of the last five winners used QIE Pass | QIE Pass partner API, with a sandbox teams sign up for | PARTNER, required for the plan |

## B. Getting in

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| B1 | Sign in with Face ID or a passkey, no password and no seed phrase | Venmo, Linktree login complaints | P-256 check on-chain; a passkey-style account paid a name on a mainnet fork | BUILD, proven on a fork with a real Chromium passkey; real phones not tested |
| B2 | Sign in with QIE Wallet or any injected wallet | QIE docs | Wallet guide, EIP-6963 | READY |
| B3 | Sign in with Google or Apple | Patreon, Splitwise | none | OUTSIDE |
| B4 | Live page in under two minutes, six fields at most | Linktree, Buy Me a Coffee, Gumroad, Luma | none | BUILD |
| B5 | Nothing about banking, ID or tax asked before launch | GoFundMe | No processor needed | READY |
| B6 | Setup checklist that ticks itself | Gumroad, Skool, Discord, Substack | none | BUILD |
| B7 | Empty states that say the next action and offer templates | Linktree, Buy Me a Coffee, GoFundMe | none | BUILD |
| B8 | The payer or visitor never needs an account | Linktree, Buy Me a Coffee, Calendly, Luma | Wallet connect only | BUILD |
| B9 | Gasless actions so a new user needs no QIE for fees | all (implied) | We run a relayer; gas is about $0.00005 a payment | BUILD, proven on a fork |
| B10 | Buy crypto with a card inside the flow | Polymarket, Whop | No confirmed provider: Guardarian lists QIE but offers no way to pay for it | OUTSIDE; not found yet |
| B11 | Small gas grant for new wallets | QIE roadmap | Planned by QIE | BUILD |

## C. Page builder

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| C1 | Live phone preview that updates on every keystroke | Linktree, Gumroad, Luma | none | BUILD |
| C2 | Add a link with one paste; title and icon fetched | Linktree | none | BUILD |
| C3 | Drag to reorder, switch a block off without deleting, archive | Linktree | none | BUILD |
| C4 | Section headings, text blocks, FAQ blocks | Linktree | none | BUILD |
| C5 | Thumbnails, grid, carousel and featured layouts | Linktree | none | BUILD |
| C6 | Embedded video, music and posts that play in the page | Linktree | none | BUILD |
| C7 | Themes, colours, fonts, button shapes, backgrounds, video background | Linktree, Luma | none | BUILD |
| C8 | Hero image, header layouts, looping video avatar | Linktree | none | BUILD |
| C9 | Schedule a block to appear and disappear | Linktree | none | BUILD |
| C10 | Lock a block behind a code, an age gate, or a payment | Linktree | Payment by contract | BUILD |
| C11 | Show or hide blocks by visitor country or by where they came from | Linktree | none | BUILD |
| C12 | No platform logo forced on free pages | Linktree complaint | none | BUILD |
| C13 | Contact form and email or phone sign-up block | Linktree | none | OUTSIDE |
| C14 | Search inside a long list of blocks | Linktree complaint | none | BUILD |
| C15 | Preview as a visitor, as a supporter, as a member | Discord, Skool | none | BUILD |
| C16 | Works with a screen reader, has dark mode | Linktree, Venmo, Splitwise complaints | none | BUILD |

## D. Getting paid by anyone

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| D1 | Tip box on first view: unit choices (1, 3, 5, custom), message, one button showing the total | Buy Me a Coffee, Ko-fi | Transfer to the name | BUILD |
| D2 | Creator picks the unit word and icon (coffee, pizza, book) and its price | Buy Me a Coffee, Ko-fi | none | BUILD |
| D3 | Money goes straight to the creator, no balance held, no withdraw step, no minimum | Ko-fi; complaints on most others | Direct transfer | READY |
| D4 | Pay in QIE (the default) or QUSDC; pay a QUSDC price with QIE through a swap, up to about $20 | Buy Me a Coffee complaint | QIEDEX router, bounded by the price feed | READY, proven on a fork; swaps cost 2.5% at $100 and 11% at $500 |
| D5 | Amounts shown in dollars and in local currency | Gumroad, Cameo | Price feeds (USD only) | READY for USD |
| D6 | Exact fee and net amount shown before paying | Wise, Cash App, Venmo complaint | Gas estimate | BUILD |
| D7 | Public or private message; hide amount; hide name | Buy Me a Coffee, Venmo, GoFundMe | Amounts are public on-chain | BUILD, partly NO |
| D8 | Pay page that works in any phone browser from a link or QR | PayPal.Me, Venmo complaint | Wallet connect | BUILD |
| D9 | Pre-filled amount in the link; QR with fixed amount and tip presets | PayPal.Me | none | BUILD |
| D10 | Request money with a note; remind; cancel | Cash App, Venmo | none | BUILD |
| D11 | Pay someone who has not joined yet; they claim it by joining | Cash App, Wise | Claim contract | BUILD |
| D12 | Instant notification for every payment, with one-tap thank you | Buy Me a Coffee, GoFundMe, Gumroad | Chain events | BUILD |
| D13 | Reply to a supporter in public | Buy Me a Coffee, PayPal complaint | none | BUILD |
| D14 | Goal bar with amount raised, supporter count, live update | Ko-fi, GoFundMe, Kickstarter | Contract balance | BUILD |
| D15 | "Be the first supporter" prompt on an empty page | GoFundMe | none | BUILD |
| D16 | Recent-people list and one-tap repeat payment | Cash App, Wise | none | BUILD |
| D17 | A receipt page for every payment that anyone can check | Cash App, Venmo complaints | Explorer link | READY |
| D18 | Tip on any post, product or message | Patreon complaint, Fanvue | none | BUILD |
| D19 | Optional tip to the platform, plainly shown, fair default | GoFundMe (done badly) | none | DECIDED AGAINST: one fixed 1% fee is the whole price; a second ask would contradict it |
| D20 | Pay by card for people without crypto | all | No confirmed provider | OUTSIDE; not found yet |

## E. Selling

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| E1 | Digital product in three inputs: name, type, price | Gumroad | none | BUILD |
| E2 | Pay what you want with a minimum | Gumroad, Ko-fi, Buy Me a Coffee | none | BUILD |
| E3 | Versions, quantity limits, sale limits, start and end times | Gumroad, Kickstarter | Contract | BUILD |
| E4 | Discount codes with amount, scope, use limit and end date | Gumroad, Linktree, Luma | Contract | BUILD |
| E5 | Instant delivery after payment: download page plus a buyer library | Gumroad | Receipt token | BUILD, files OUTSIDE |
| E6 | Access tied to a receipt the buyer owns, so it survives any app | Gumroad complaint | Token on-chain | BUILD |
| E7 | Paid link and pay-to-unlock post with a preview | Linktree, Fanvue, Substack | Contract | BUILD |
| E8 | Paid message to a creator with a reply deadline and automatic refund | Topmate, Cameo | Escrow contract | BUILD |
| E9 | Personal video request: who it is for, occasion chips, instructions; deliver in 7 days or refund | Cameo | Escrow contract | BUILD, video OUTSIDE |
| E10 | Commissions with slots, add-ons, terms and a guided request | Ko-fi | Escrow contract | BUILD |
| E11 | Paid booking: pick day, pick time, pay, booked; deposit or full | Calendly, Topmate | Escrow contract | BUILD, calendar OUTSIDE |
| E12 | Session packages that count down | Topmate | Contract | BUILD |
| E13 | Bundles and order bumps at checkout | Linktree, Gumroad | none | BUILD |
| E14 | Split a sale between collaborators and affiliates in the same payment | Gumroad complaint | Contract | BUILD |
| E15 | Affiliate links with a per-product cut, paid at once | Gumroad, Skool, Fanvue | Contract | BUILD |
| E16 | Physical goods: variants, shipping by country, order numbers, bulk mark-shipped | Ko-fi, Kickstarter | none | BUILD |
| E17 | Wishlist that supporters can fund item by item | Buy Me a Coffee, Gumroad | Contract | BUILD |
| E18 | Reviews and ratings only from people who bought | Gumroad, Trustpilot, Cameo | Purchase record | BUILD |
| E19 | Invoice for each sale | Topmate | none | BUILD |
| E20 | License keys for software | Gumroad | none | BUILD |

## F. Memberships and paid access

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| F1 | Tiers with name, price, benefits, cover image, seat limit | Patreon, Buy Me a Coffee, Discord | Contract | BUILD |
| F2 | Monthly, yearly, multi-month bundle, founding tier, gift | Substack, Fanvue | Contract | BUILD |
| F3 | Free follow tier as a pool to upgrade later | Patreon, Substack | none | BUILD |
| F4 | Free trial with a length and a claim cap | Discord, Patreon, Fanvue | Contract | BUILD |
| F5 | Prepaid periods the fan can see and end; reminder before renewal | Patreon complaint | Wallets cannot be auto-charged | BUILD |
| F6 | Auto-renew by an allowance the fan grants | Patreon | Token approval | DECIDED AGAINST for now: QIE cannot be pulled from an account, and the token that can is barely held |
| F7 | Membership pass held by the fan; unlocks at once | Discord roles | Token on-chain | BUILD |
| F8 | Posts with per-post audience: public, supporters, members, tier | Buy Me a Coffee, Patreon, Substack | Pass check | BUILD |
| F9 | Paywall partway through a post | Substack | none | BUILD |
| F10 | Courses with modules, lessons, progress, drip by days since joining | Skool, Gumroad complaint | Pass check | BUILD |
| F11 | Unlock content by level, by purchase, by time or by tier | Skool | Contract | BUILD |
| F12 | Community feed with categories, pinned posts, polls | Skool, Patreon | none | BUILD |
| F13 | Member chat and direct messages, with a level gate against spam | Skool, Patreon | none | BUILD |
| F14 | Paid roles that unlock a Discord or Telegram group | Discord, Whop, Ko-fi | Pass check by bot | BUILD |
| F15 | Token-gated events and pages | Luma | Balance check | READY |
| F16 | Creator can pause or end all memberships in one action | Ko-fi complaint | Contract | BUILD |
| F17 | Record of who received and who bought each paid message | Fanvue complaint | Chain record | BUILD |
| F18 | Win-back message when someone cancels | Fanvue | none | BUILD |

## G. Events, funding and markets

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| G1 | Event page from a name and a time, with themes | Luma | none | BUILD |
| G2 | Free, paid, approval-required and capacity-limited tickets, with waitlist | Luma | Contract | BUILD |
| G3 | Ticket as a pass in the wallet; QR check-in | Luma | Token on-chain | BUILD |
| G4 | Guest list, reminders, post-event feedback | Luma | none | BUILD, messages OUTSIDE |
| G5 | Community calendar people follow; discover by city | Luma | none | BUILD |
| G6 | All-or-nothing funding: refund everyone if the goal is missed | Kickstarter | Contract | BUILD |
| G7 | Reward tiers with early-bird limits and add-ons | Kickstarter | Contract | BUILD |
| G8 | Milestone release: money unlocks as the creator delivers | Kickstarter complaint | Escrow contract | BUILD |
| G9 | Donation page with donor list, updates and team members | GoFundMe | Contract | BUILD |
| G10 | Public ledger of every donation and every withdrawal | GoFundMe fraud worries | Chain record | READY |
| G11 | Predictions on prices, settled automatically | Polymarket | 7 price feeds | READY for those 7 |
| G12 | Predictions on anything else | Polymarket | No general oracle | NO without our own resolver |
| G13 | Group pot that several people fund toward one goal | Cash App Pools, group gifting | Contract or Safe | BUILD |

## H. Money between people

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| H1 | Home screen is an amount keypad with Pay and Request | Cash App, Venmo | none | BUILD |
| H2 | Find a person by name, phone, email or QR in one field, with photo to confirm | Cash App, Venmo | Name lookup | BUILD |
| H3 | A note on every payment, with emoji | Cash App, Venmo | none | BUILD |
| H4 | Friends feed of notes without amounts; like and comment | Venmo | Amounts are public on-chain | BUILD, privacy NO |
| H5 | Split a bill equally, by amount, by percent or by shares | Splitwise, Venmo | none | BUILD |
| H6 | Group balances as plain sentences; simplify debts | Splitwise | none | BUILD |
| H7 | Settle up really moves the money, pre-filled with the exact balance | Splitwise complaint | Transfer | READY |
| H8 | Shared group wallet that needs several approvals | Splitwise complaint | Safe multisig | READY |
| H9 | Send abroad with fee, rate and arrival shown before sign-up | Wise | QUSDC transfer | READY |
| H10 | Tracking timeline with a share link for the receiver | Wise | Explorer and MCP status | BUILD |
| H11 | Protected payment: held until delivery or a short window passes | Cash App scam complaints | Escrow contract | BUILD |
| H12 | Warn, never block: clear notice for a new or unverified payee | Venmo, Cash App complaints | Chain history | BUILD |
| H13 | Nobody can freeze the balance | every payment app's top complaint | Self-custody | READY |
| H14 | Searchable history, export to CSV | Venmo, Splitwise | Chain record | BUILD |
| H15 | Recurring payments | Splitwise | Allowance or stream | BUILD |
| H16 | Family or teen accounts with limits | Cash App | Safe or contract limits | BUILD |

## I. Coming back

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| I1 | Streak for one small daily action, taught in one sentence | Duolingo | none | BUILD |
| I2 | Streak freezes and a repair path | Duolingo | none | BUILD |
| I3 | Celebration screen each day, bigger on milestone days | Duolingo | none | BUILD |
| I4 | Reminder before the streak is lost; reminders that stop when ignored | Duolingo | none | OUTSIDE (push) |
| I5 | Weekly leagues of about 30 with rank | Duolingo | none | BUILD |
| I6 | Friend streaks, celebrate a friend, send a gift | Duolingo | none | BUILD |
| I7 | Levels with points to the next level; levels unlock things | Skool | Contract or off-chain | BUILD |
| I8 | Leaderboards: 7 day, 30 day, all time | Skool, Ko-fi top supporters | Chain record | BUILD |
| I9 | Points per amount spent, with tiers that earn faster | Starbucks | Contract | BUILD |
| I10 | Rewards named by real items, with a visible tracker | Starbucks | Contract | BUILD |
| I11 | Double-points days, birthday treat, challenges with an end time | Starbucks | Contract | BUILD |
| I12 | Stamp card for small shops: scan a one-time code, no app install | Starbucks study (small shop) | Contract | BUILD |
| I13 | Supporter badges and a supporter record the fan can show | Ko-fi, Patreon complaints | Token on-chain | BUILD |
| I14 | Year recap and "Top 1%" badges that people share | Topmate | Chain record | BUILD |
| I15 | Updates feed from people you follow | Buy Me a Coffee, Patreon, Substack | none | BUILD |

## J. Spreading

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| J1 | Share panel opens the moment a page goes live, with ready-made text | GoFundMe | none | BUILD |
| J2 | QR code with the person's photo or logo in it; printable | Venmo, Cash App, Linktree | none | BUILD |
| J3 | Short link that looks trustworthy | Linktree complaint | The `.qie` name | READY |
| J4 | Public supporter wall and supporter count | Buy Me a Coffee, Ko-fi | Chain record | BUILD |
| J5 | Button and floating widget for the creator's own website | Buy Me a Coffee, Ko-fi, Gumroad | none | BUILD |
| J6 | Stream alerts that show each tip live, with text to speech | Ko-fi, Buy Me a Coffee | Chain events | BUILD |
| J7 | Every page invites the visitor to make their own | Topmate, Luma | none | BUILD |
| J8 | Referral rewards paid by contract with the terms shown | Cash App, Wise, Topmate | Contract | BUILD |
| J9 | Discover: by topic, trending, new, top | Patreon, Gumroad, Skool, Luma | none | BUILD |
| J10 | Recommendations shown when someone follows or pays | Substack | none | BUILD |
| J11 | Short public posts that reach non-followers | Substack Notes, Patreon Quips | none | BUILD |
| J12 | Share card for a streak, a milestone, an earnings total | Duolingo, Topmate | none | BUILD |
| J13 | Earnings shown in public if the creator wants | Linktree, Gumroad | Chain record | READY |
| J14 | Auto-reply on Instagram comments that sends the link | Linktree, Topmate | none | OUTSIDE |
| J15 | Bounties: pay people per view for posting clips about you | Whop | Contract | BUILD, view counts OUTSIDE |
| J16 | Paying a non-user is the invitation | Cash App | Claim contract | BUILD |

## K. Creator and owner tools

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| K1 | Views, clicks and click rate per block, with date range and chart | Linktree | none | BUILD |
| K2 | Earnings: all time, this month, by source, top supporters, best sellers | Fanvue, Gumroad | Chain record | BUILD |
| K3 | Live feed of sales and tips | Gumroad | Chain events | BUILD |
| K4 | Audience list with activity score, filters and export | Substack, Linktree | none | BUILD |
| K5 | Email or message a segment | Substack, Gumroad | none | OUTSIDE |
| K6 | Automations on events (joined, cancelled, bought) | Fanvue, Gumroad | none | BUILD |
| K7 | Team members and roles | GoFundMe, Luma | Safe multisig | READY |
| K8 | Idle balance earns interest until the creator needs it | QIE docs | QIELend SDK | READY |
| K9 | A wallet user stakes their own QIE from inside the app | QIE docs | Staking contract acts only on the signing wallet's funds | READY for wallet users; NO for passkey accounts and for our contracts acting alone |
| K10 | Pay collaborators on a schedule, with clawback | QIE docs | Vesting precompile | READY |
| K11 | Payout to a bank in standard bank-file format | QIE docs | ISO 20022 gateway | READY (not bank-certified) |
| K12 | An AI assistant that reads the creator's balances and payments | QIE docs | Wallet MCP | READY |
| K13 | Mobile app at the same level as the web | Linktree, Gumroad complaints | none | BUILD |
| K14 | Import a page from Linktree or a list from another tool | Substack | none | BUILD |

## L. How we earn

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| L1 | A small, visible cut of payments in place of a subscription | Ko-fi (0%), Luma (5%), complaints about 9 to 30% elsewhere | Contract | BUILD |
| L2 | 30% of every QIE ID sold through us | QIE docs | Partner widget | PARTNER |
| L3 | A paid plan that removes the cut for high earners | Luma, Skool, Ko-fi Gold | Contract | BUILD |
| L4 | A share of swap fees when a payer pays in another token | QIE docs | QIEDEX router | BUILD |
| L5 | Paid placement in Discover, clearly labelled | Gumroad (done badly) | none | BUILD |

## M. Things other builders can use, and what the last winner had

The last hackathon's winner was praised as "infrastructure capable of supporting an entire ecosystem". These make the product something other QIE apps build on. Source: `research/field/WINNING.md`.

| # | Feature | From | QIE | Status |
| --- | --- | --- | --- | --- |
| M1 | A "pay by name with a passkey" button and hosted checkout that any QIE app can drop in | Qantara (last winner), Gumroad overlay, Buy Me a Coffee button | Our checkout and accounts | BUILD |
| M2 | A developer kit and API: create a payment, check a receipt, look up a name, get an event when paid | Qantara, QPulse | Our contracts and indexer | BUILD |
| M3 | Payment streaming: money that flows by the second and can be stopped | Qantara, Fluenci | Contract | BUILD |
| M4 | Batch payouts: pay many names in one confirmation | Qantara | Contract | BUILD |
| M5 | Verified invoices: a request for payment that the payer can check came from the named owner | Qantara, Topmate | Name registry and receipts | BUILD |

---

## What we cannot offer on QIE

| Wanted | Why not |
| --- | --- |
| Private amounts and hidden payers | Every transfer is public. Venmo's "notes but no amounts" feed cannot be made truly private. |
| Chargebacks, fraud cover, sales tax handling | Patreon and Gumroad sell these. On-chain payments are final and we are not the seller of record. |
| Predictions on news, sport or elections that settle by themselves | QIE has seven price feeds and no general data oracle. |
| Proof of one real human without revealing who | QIE has no zero-knowledge tools. |
| Deep liquidity for swaps | The exchange holds about $26,000. Large swaps move the price. |

## What needs a service from outside QIE

- Card payments and buying crypto with a card.
- File, image and video storage and playback.
- Email, SMS, WhatsApp and push notifications.
- Calendar sync and video calls.
- Google and Apple sign-in.
- View counts from social networks.

## Where the facts come from

- Product features: sections 11 and 12 (growth mechanics and quality bar) and section 13 (how to beat it) of each `research/products/<name>/STUDY.md`. Those two sections were read for all 24 products while writing this list.
- QIE pieces and their status: `qie/notes/01-capabilities.md` and `qie/notes/05-limits-and-reality.md`. READY means a read call answered on mainnet on 2026-11-26. No state-changing transaction has been sent yet, so READY does not mean tested end to end.
- Settled by experiment (`experiments/README.md`): name resolution in a contract, checkout paying the owner at once, a passkey-style account with gas paid by a relayer, swap cost by size, the QUSDC vault, and that staking acts only on the signing wallet.
- Not verified here: a real browser passkey on-chain, whether a name can point at a contract account, the on-ramp end to end, and partner access.
