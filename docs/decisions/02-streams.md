# Pay over time

Written before the code. Feature ids M3 (money that flows and can be stopped) and K10 (pay a collaborator on a schedule, with clawback).

## Product judgement

1. **The complete experience a user expects.** "Pay Mochi $300 over 30 days." The sender approves once. The receiver watches the amount grow and takes what has been earned whenever they like. The sender can stop it: the receiver keeps what was earned up to that second and the rest comes straight back.
2. **The strongest existing versions.** Sablier and Superfluid (streams by the second), payroll tools with clawback, QIE's own vesting module.
3. **The chosen approach.** One small contract of our own. QIE's vesting module was not used: it is a chain module, so it does not exist on a fork and nothing about it could be tested. The whole amount is paid in when the stream is opened, so the receiver never depends on the sender topping up.
4. **Quality criteria.** The receiver can always take what has been earned; the sender can never take back what has been earned; neither can block the other; nothing can be stuck; one approval to start.

## Design

| Question | Decision | Why |
| --- | --- | --- |
| Where the money sits | All of it in the contract from the start. | A stream that can run dry is a promise, not a payment. |
| How it is earned | Evenly, second by second, between a start and an end time. | The simplest rule anyone can check. |
| Who can take earned money | Anyone may call `claim`; it only ever pays the receiver. | The receiver must not need the sender, and our server can do it for them. |
| Stopping | The sender only. Earned money goes to the receiver, the rest to the sender, in the same call. | Clawback covers only what has not been earned. |
| Receipts | Each claim writes a receipt from the sender to the receiver. | It is a payment like any other: it counts for the wall, levels and the ledger. |
| Refusing addresses | Money that an address refuses waits for it in `owed`. | Neither side can block the other. |
| Length | At most 366 days. | Money should not be locked longer than a year. |
| Our cut | The same fixed share, on claimed amounts only. Money returned to the sender is whole. | One rule everywhere. |
| Owner, pause, upgrade | None. | The guarantee. |

## Known limits

- The receiver cannot be changed after opening.
- A stream cannot be topped up or lengthened; open another.
- The amount is fixed in QIE when opened, so its dollar value moves with the price.

## Tests required before it passes

Every row above, hostile cases (a stranger stopping, the sender taking earned money, claiming twice in one second, claiming after a stop, re-entry from both sides, refusing addresses on both sides), a random-pressure test that every wei goes to exactly one of the two people, and a mutation check.
