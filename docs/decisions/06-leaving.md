# Leaving: deleting a page and its data

Plan written before the code, as `BUILD_GUIDE.md` asks. Found missing during the human QA run: there was no way to
leave.

## Product judgement

1. **What a user expects.** One clear button, a plain warning of what goes and what stays, one confirmation, and then
   the page and the personal data are really gone. Money is never lost by leaving, and nobody else is left holding a
   broken promise.
2. **Strongest existing versions.** Gumroad and Ko-fi delete the account after a typed confirmation and warn that
   buyers lose access to purchases. Linktree frees the username. Cash App will not close an account while money or a
   dispute is pending.
3. **Chosen approach.**
   - "Delete my page" on the Keys screen, confirmed by typing the page's name.
   - Refused, with the reason and where to finish, while money is still waiting on the page: an open booking, question
     or commission held in escrow, or a campaign that has not ended. Those settle on the chain on their own; the page
     must outlive them so nothing is stranded.
   - Removed: the page and its blocks; uploaded files (rows and bytes); what buyers were sent (texts, links, keys);
     lessons; discount codes and their uses; parcel orders received, with buyers' addresses; webhooks; follows both
     ways; notes and reviews the person wrote and notes left on their page; board posts on their boards and by them;
     their requests; RSVPs and check-ins for their events; the remembered name. The handle becomes free, unless it is a `.qie` name, which stays the owner's on the chain.
   - Kept: shared groups, because other members' balances are worked out from them; the account on the chain and every coin in it; the passkey, so the person can still sign in and send their
     money out; receipts, which are public chain records; orders the person placed as a buyer, which a seller may still
     owe them.
4. **Quality criteria.** After deletion no screen, public API or file address returns the person's page, name, bio,
   files or notes; a stranger gets the same "Nothing lives here" as for a name that never existed; the person can sign
   in and send everything out; deleting is refused while escrow or a campaign is open, and says which.

## Tests required

- Delete with open escrow: refused, names what is open.
- Delete with nothing open: page, files, notes, codes, orders and follows gone from the database and from every
  public door; the file address answers 404; the handle can be claimed by someone else; the person signs in and sends
  everything out.
- Wrong confirmation text: nothing deleted.
- Another person cannot delete it.
