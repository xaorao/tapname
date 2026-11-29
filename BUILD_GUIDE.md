# Build guide

What to check, analyse and record when building any part of the product. Follow it for every part, every time. The aim is that each part is the best version of itself and that nothing is claimed without evidence.

Use it in this order: before, during, after. The record template is at the end.

---

## 1. Before writing any code

Answer every line. Write the answers in `docs/decisions/<part>.md` before the first line of code.

### 1.1 What the user expects

- [ ] Write the complete experience a user expects from this part, in their words.
- [ ] Name the journey in `PRD.md` section 7 that this part serves.
- [ ] List the feature ids from `FEATURES.md` that this part delivers.
- [ ] Say what the user sees first, what they do, and what they see after.
- [ ] Say what happens when it is empty, when it fails, and when the user changes their mind.

### 1.2 The strongest existing versions

- [ ] Pick the best product for this exact part. Different products win different parts.
- [ ] Open its `research/products/<name>/STUDY.md`. Read sections 5 (screens), 6 (flows), 7 (rules), 12 (quality bar) and 13 (how to beat it).
- [ ] Open the screenshots named in its section 15. Look at them; do not rely on the text alone.
- [ ] Check the study's section 16 for what was not covered. If this part depends on something not covered, collect it now: use the live product as a normal user and capture every screen and state.
- [ ] Note the date of the source. A screen from an old video may have changed; check the live product.
- [ ] Look wider: what else does that product do well around this part that we should have? Add it to `FEATURES.md` with its source.
- [ ] List what its users love about this part and what they hate, with sources.

### 1.3 The facts underneath

- [ ] List every QIE piece this part touches. For each, find its entry in `qie/notes/03-building-blocks.md`.
- [ ] Re-check each fact that the design depends on against the live docs (`qie-docs` MCP) and the live chain. Addresses, function names, decimals, limits, fees.
- [ ] Re-test anything marked "tested" that is older than this work: liquidity, feed freshness, RPC health.
- [ ] Mark each fact VERIFIED, OBSERVED, INFERRED, ASSUMED or UNKNOWN. No ASSUMED fact may carry a design decision.
- [ ] For every outside service the part needs, read its docs and record what it costs, where it works and how it fails.
- [ ] Look for an official or standard library before writing a protocol by hand. A hand-written version needs a recorded reason.

### 1.4 The design

- [ ] Say how the part plugs into the kernel: name, page, block, checkout, receipt. If it needs its own checkout, balance or login, the design is wrong.
- [ ] Decide per capability: reuse, adapt, build, improve or leave out, each with a reason.
- [ ] Write the quality bar for this part as a checklist, starting from the reference product's section 12.
- [ ] Write how ours beats the reference, point by point, from its section 13.
- [ ] Apply both lenses: what does a QIE judge score here, and what makes it better for the user regardless?
- [ ] Write the acceptance test: the real task, on a real phone, on the real chain, that proves the part works.
- [ ] List every unknown. Turn each into an experiment or a question for Prateek.

### 1.5 Risk

- [ ] Does the part hold or move money, decide who is paid, release an escrow, check a signature, handle a key, calculate a fee, or gate paid content? If yes it is high-risk; apply section 2.3.
- [ ] Write what the worst case is if this part is wrong, and who loses.
- [ ] Write what the part promises to the user and how each promise could be made falsely true.

---

## 2. While building

### 2.1 Always

- [ ] Re-open the reference screens and the relevant QIE source immediately before implementing.
- [ ] Build the whole path: data, contract, server, client, screen, and the link between them. No stubs, no placeholders, no "wire it later".
- [ ] Build the empty, loading, error and success states together with the main state.
- [ ] Use design tokens. No hard-coded colours or sizes.
- [ ] Finish and verify this part before starting the next.
- [ ] When something new is found, apply the discovery rule in `CLAUDE.md` in the same step.
- [ ] Never show a made-up number. Every figure on screen traces to a real call.

### 2.2 Screens

- [ ] One job per screen. The primary action is obvious without reading.
- [ ] Every amount shows its currency, and every fee shows before the commit button.
- [ ] Every action that costs money says who is paid, how much, and what becomes public.
- [ ] Wait for the element, never for the clock.
- [ ] Works at phone width with no sideways scroll, with a keyboard, with a screen reader, in light and dark.
- [ ] Words are plain and short. No jargon the user did not bring.

### 2.3 High-risk parts

- [ ] Write the hostile cases first: wrong payer, wrong amount, replayed signature, reused receipt, re-entry, zero and maximum values, a token that takes a fee on transfer, a token that fails silently, a swap that returns less than quoted, a stale price, the owner changing settings mid-payment.
- [ ] Validate before any money moves. Never take payment for something that cannot be delivered.
- [ ] Check freshness and bounds on every price read. The QIE feed has been seen almost three hours old.
- [ ] Refunds and releases work without anyone's permission once their condition is met.
- [ ] No function lets us, or anyone, take a user's funds.
- [ ] Mutation check: break the safeguard on purpose and confirm a test fails.
- [ ] Run the deep tests and hostile cases at once, not at the next checkpoint.
- [ ] Review every contract against a fixed list: access control, arithmetic, external calls, callbacks and re-entry, approvals, upgrade paths, who can pause or withdraw.

### 2.4 QIE specifics

- [ ] Chain ids compared as numbers. QIE Wallet returns `0x7c6` in lower case.
- [ ] Wallet found by `rdns: me.qiewallet` or `window.qie`, never by `isMetaMask`.
- [ ] A disconnect arrives as `accountsChanged` with an empty list.
- [ ] Every address paired with its chain id. The same address is a different token on another chain.
- [ ] Name lookups handle the paid contract's revert as "not found".
- [ ] Names are lower case and match `^[a-z0-9-]+\.qie$`.
- [ ] No reliance on Multicall3, Permit2, the CREATE2 deployer or an ERC-4337 EntryPoint at their usual addresses. They are not deployed.
- [ ] RPC failover across the listed endpoints. Several testnet endpoints have been down.
- [ ] Public API limits respected: 30 a minute for names, 60 a minute for quotes.

---

## 3. After building

### 3.1 Prove it works

- [ ] Run it. A page that renders or a call that returns 200 is not proof.
- [ ] Use every feature of the part as a real user would, on a real phone size, through the real interface.
- [ ] Test every state: paid, unpaid, wrong payment, repeated payment, empty input, junk input, unknown name, cancelled, timed out.
- [ ] Check the truth behind the screen in this order: chain, then database, then server, then API, then the screen last.
- [ ] Zero console errors, zero failed requests.
- [ ] Take a screenshot of every state, light and dark, desktop and phone. Look at each one critically: spacing, alignment, wrapping, overflow, contrast.
- [ ] Follow our own published instructions literally, as a stranger.
- [ ] Run anything that depends on quality three times and report the worst.

### 3.2 Compare

- [ ] Do the same real task on the reference product and on ours. Record steps, time and where each is clearer.
- [ ] Go through the quality bar line by line. Each line is PASS or FAIL with evidence.
- [ ] Record where we win, tie or lose. If the reference is better anywhere, find why and improve before calling the part done.
- [ ] Attack every claim the part makes with a case that tries to make it falsely true. Write the limits next to the claim.

### 3.3 Record

- [ ] Fill in the result section of the decision record.
- [ ] Add the commands and outputs to `TESTING.md`.
- [ ] Update `BUILD_LOG.md`: what was built, the evidence, what is open, what Prateek must do.
- [ ] Update `FEATURES.md` if a feature's status changed.
- [ ] Sweep: if a fact or a rule changed, find and fix every place that states the old one.
- [ ] State the gate result: PASS, CONDITIONAL PASS, FAIL or BLOCKED, with the reason.

### 3.4 The four honest states

- **PASS**: evidence exists and the truth behind the screen was read.
- **FAIL**: with the output that shows it.
- **PENDING**: not yet tested. Say so.
- **BLOCKED**: three serious methods tried and written down, and the obstacle is outside our control.

No "probably", no "should be fine", no "works with caveats".

---

## 4. Questions to ask at every step

- What is the user actually trying to do here?
- What is the best version of this that exists, and have I looked at it today?
- Would someone used to that product accept ours?
- What did I assume that I could have checked?
- What other door leads to this code, and have I opened it?
- If this is wrong, who loses money?
- Does this serve the judge, the user, or both?
- If QIE were removed from this part, what would disappear?
- What have I not covered, and have I said so?

---

## 5. Decision record template

Copy into `docs/decisions/<part>.md`.

```markdown
# <Part name>

## The experience
1. What the user expects:
2. Strongest existing versions:
3. Chosen approach:
4. Quality criteria:

Journey served (PRD section 7):
Feature ids (FEATURES.md):

## References studied
| Product | Study sections read | Screens opened | Used hands-on | Source date | Not covered |
| --- | --- | --- | --- | --- | --- |

What its users love:
What its users hate:
What else it does well that we should have:

## Facts relied on
| Fact | Source (URL, file or call) | Label | Checked on |
| --- | --- | --- | --- |

## Design
How it plugs into the kernel:
| Capability | Decision (reuse, adapt, build, improve, leave out) | Reason |
| --- | --- | --- |

How ours beats the reference:
Lens A (judges):
Lens B (users):

## Risk
High-risk: yes or no, and why.
Worst case:
Promises made to the user, and how each could be falsely true:
Hostile cases:

## Acceptance
The real task that proves it:
Quality bar:
- [ ]

## Unknowns
| Unknown | Experiment or question | Result |
| --- | --- | --- |

## Result
Gate: PASS / CONDITIONAL PASS / FAIL / BLOCKED
Evidence:
Comparison with the reference (steps, time, wins, ties, losses):
Limits of each claim:
Still owed:
```

---

## 6. Build log entry template

Add to the top of `BUILD_LOG.md`.

```markdown
## <What was done>

- Part:
- Built or decided:
- Evidence: (command, output, transaction, screenshot path)
- Check run, and why it was enough:
- Gate:
- Discoveries and what they changed:
- Open:
- Prateek must:
```
