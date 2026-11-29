# One account per person

Plan written before the code, as `BUILD_GUIDE.md` asks.

## The problem

Several signed-out actions (pay, follow, join a club, take a seat, get a ticket, join a group, collect a money link, post on a board) make a new passkey account when the visitor is not signed in. Someone who already has an account but is signed out (a new tab after a restart, a cleared cookie, a second browser on the same phone) ends up with a second, empty account. Their device then lists several passkeys all called "Tapname". Found by the real-device review in `BUILD_LOG.md`.

## Product judgement

1. **What a user expects.** If I have been here before, pressing pay signs me in. I only make a new account when I mean to. My device's passkey list says which account each passkey opens.
2. **Strongest existing versions.** Google and Apple sign-in: the device offers the account it knows; "use another account" is a separate, explicit choice. Passkey-first sites (GitHub, Amazon) show the passkey's account name.
3. **Chosen approach.**
   - The device remembers that it has signed in before (a flag in local storage, no personal data). When it has, every signed-out action signs in with the device's passkey instead of making one.
   - If that sign-in finds no passkey, the message says so and offers "Start a new account" explicitly; nothing is made without that press.
   - The pay screen's two buttons follow the same rule: for a returning device the main button signs in, and "Make a new account" is the second choice.
   - Passkeys are named after the page when one exists, and renamed when a page is claimed, where the browser supports it (WebAuthn `signalCurrentUserDetails`).
4. **Quality criteria.** A returning visitor never makes a second account by accident; a new visitor still pays in one step; a returning visitor who really wants a new account can make one in one extra press.

## Limits

A person on a brand-new device whose passkey is synced from another device (iCloud Keychain, Google Password Manager) has no flag yet, so the first action there still offers to make an account. The pay screen keeps "I already have an account" for that case.

## Tests required

A returning device that is signed out pays by signing in with its existing passkey, and no new account is registered; it can still choose "Make a new account"; a new device makes an account in one step as before; a follow, a club seat and a group join from a signed-out returning device sign in instead of making accounts.
