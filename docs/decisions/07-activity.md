# Activity: every coin in and out, in the app

Plan written before the code, as `BUILD_GUIDE.md` asks. Found missing during the human QA run: money sent to an
account by address moved its balance and appeared nowhere else, so the receiver could not see who had sent it.

## Product judgement

1. **What a user expects.** Open Money and see a list, newest first, of everything that came in or went out: who it
   was from or to, how much, when, what it was for, and a way to check it. Money that is held and money that came back
   are shown as such, not as two unexplained payments.
2. **Strongest existing versions.** Venmo and Cash App: one feed of in and out, the other person's name first, the
   amount signed and coloured, a note, the time. MetaMask and Rainbow: every transfer, including internal ones, each
   linking to the explorer. Revolut: held amounts marked as pending until they settle.
3. **Chosen approach.**
   - The chain is the record. Every transaction that touches the product (relayed by us, sent by our keeper, our trial
     fund's grants, and every transaction that emits an event from our contracts) is traced with the node's
     `debug_traceTransaction` call tracer, which QIE's nodes and the local chain copy both answer. Each value transfer
     and each QUSDC `transfer` or `transferFrom` in a call that did not revert becomes a stored move. Money arriving
     from outside the product (an exchange, a wallet) is found through the QIE explorer's address API and traced the
     same way.
   - One row per transaction per account: the net amount for that account, the other side named (page name, `.qie`
     name or short address; "Tapname trial fund" for the trial), and what it was: a payment with its receipt and note,
     money put in a locked box, money that came back from one, a pledge and its return, paying over time, a plain
     transfer. Each row links to its receipt, its deal, or the explorer.
   - The Money tab shows the newest rows; "See everything" opens the full list, read in pages.
   - The explorer is optional: if it cannot be reached, everything the product itself did still shows, and the screen
     says that money from outside may be missing for a moment.
4. **Quality criteria.** A plain send by address appears for both people within seconds, named, with the right amount;
   a cancelled booking shows the money held and the same amount back; nothing is shown that the chain does not hold;
   the list matches the account's balance changes exactly for every transaction it shows; no raw contract addresses
   are shown as people.

## What it does not cover

- Gas paid by people who use their own QIE Wallet is not shown as a row; the explorer shows it.
- Rows come from transactions the product saw or the explorer lists. A transfer that neither recorded would be missing
  until the explorer lists it.
