# Judgement calls

Decisions Prateek left to judgement on 2026-11-26. Each can be overruled by him at any time; overruling one means updating every document that states it.

| Decision | Choice | Reason |
| --- | --- | --- |
| The hook | "Pay anyone by name, with your face: no wallet app, no seed phrase, no gas." | It answers what killed earlier crypto tip pages, no other entry pays a name this way (one newer entry, BotFolio, has passkey sign-in through an outside service for play money; see `research/field/README.md`), and its hardest step already runs on a mainnet fork. |
| Ready to build? | Yes, for the kernel. | The two risks that could have killed the idea (gas, wallets) are proven. The unknowns left (a name pointing at a contract account, real phones, recovery) are settled faster by building than by more reading. |
| What is built first | `ARCHITECTURE.md` section 9, in order: passkey account, factory, relayer, checkout, receipts, name step, pay screen. | Dependency order; the hero journey runs end to end before any other feature. |
| Where it is tested | A fork of QIE mainnet. | Testnet lacks the name registry, QUSDC and the exchange. |
| Working name | **Tapname**, a placeholder. | A name is needed in code and screens. Kept in one config value so it can be replaced without a rewrite. |
| Default money | Native QIE, prices shown in dollars. | People can get QIE; about 300 QUSDC is in people's hands. |
| Swap cap | About $20 per payment. | Under 1% cost at that size; 2.5% at $100. |
| Our cut | 1% while building, set in one place. | Below every reference product; the real figure is a business decision for later. |
| Contracts | No owner, no pause, no upgrade. | It is the guarantee, and the strongest rival entries make the same promise. |
| Passkey verification | The Solady library, unchanged. | Standard code is used before anything is hand-written. |
| Visual design | Three directions built as real screens of the pay page, compared side by side, then one chosen. | A design is judged by looking at it, not by describing it. |
| Breadth | Keep all 181 features as one system behind one hook. | Last round's winner took first with a broad payments platform praised as "technically complete". |
| QIE Pass | Required. Verified identity goes on the pay screen. | Three of the last five winners used it, and it is what QIE most wants used. |
| Other builders | Ship a pay button and developer kit. | The last winner was praised as infrastructure others can build on. |
| Real users | A launch with real creators comes before judging, not after. | No rival has users, and QIE says this round rewards adoption. |
| A page without a `.qie` name | Allowed, at our own address under a handle, until a name is linked. | A passkey user may not be able to own a name yet. |

## Not judgement calls

These stay with Prateek because they spend money, act in public, or need his identity:

- Any transaction on mainnet, and the funded key it needs.
- Signing up for QIE's partner sandbox. This is now needed for the plan, not optional.
- Talking to QIE's staff and to real creators. Several rival teams already talk to QIE's staff.
- Making a repository public, posting anywhere, submitting the entry.
- The final product name.
