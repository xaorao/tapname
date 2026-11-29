# Campaigns: all-or-nothing funding

Written before the code, as `BUILD_GUIDE.md` asks for a significant part. Feature ids G6, G7 (simple form), G9.

## Product judgement

1. **The complete experience a user expects.** A creator names a goal, an amount and an end date. Backers pledge with one approval. Everyone can see the total, the number of backers and the time left. If the goal is reached by the end date the creator gets the money; if not, every backer gets all of theirs back without asking anyone. The creator can post updates.
2. **The strongest existing versions.** Kickstarter (all-or-nothing, reward tiers), GoFundMe (updates, donor list, trust complaints about where money goes).
3. **The chosen approach.** One new contract that holds pledges until the end date and can send each pledge to exactly one of two people: the creator, if the goal was reached, or the backer who made it. A campaign is a block on the page like everything else. Updates reuse posts. A settled pledge writes an ordinary receipt, so it counts for levels, the wall and the ledger.
4. **Quality criteria.** A backer's money can never be stuck and can never reach anyone but the creator or themselves. The outcome is decided by the chain's clock and the total, never by us or by the creator after the fact. Pledging is as short as paying: one screen, one approval.

## Design

| Question | Decision | Why |
| --- | --- | --- |
| Who decides the outcome | Nobody. Reached the goal by the end date: success. Otherwise: failure. | A person deciding is the thing backers cannot trust. |
| How money leaves on success | Per backer: anyone may call `settle(id, backer)`, which sends that pledge to the creator and writes that backer's receipt. Several at once with `settleMany`. | Paying everyone in one call would loop over an unbounded list and could be made to run out of gas, locking the money. |
| How money leaves on failure | Per backer: anyone may call `refund(id, backer)`. | Same reason; and a backer never needs the creator's or our help to get money back. |
| Can a backer withdraw before the end | No. | If pledges could leave, a large pledge could make a campaign look funded and vanish in the last second. |
| Can the creator end it early | Yes, `cancel`, which makes every pledge refundable. Never to take the money early. | A creator who cannot deliver should be able to give everything back at once. |
| Pledging after the goal is reached | Allowed until the end date. | Overfunding is normal and wanted. |
| An address that refuses money | The amount waits for it in `owed`, for the creator and for backers. | One awkward address must never block anyone else's money. |
| Our cut | The same fixed share as the checkout, taken only from pledges that reach a creator. Refunds are whole. | One rule everywhere. |
| Length | At most 90 days. | Money should not sit locked for long. |
| Owner, pause, upgrade | None. | The guarantee. |

## Known limits, to be written next to the claim

- A creator can pledge to their own campaign from another address to push it over the goal. They then pay our cut on their own money and receive the real pledges. This is true of every all-or-nothing platform; the public ledger shows every pledge.
- Reaching the goal says nothing about whether the creator delivers. Milestone release (G8) is not built.
- A pledge is locked until the end date.

## Tests required before it passes

Every row of the design table as a test, the hostile cases (stranger settling early, settling a failed campaign, refunding a funded one, double settle, double refund, re-entry while being paid, a creator and a backer that refuse money, pledging after the end, overflow), a balance invariant under random actions, and a mutation check that breaks each safeguard.
