"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type Address, type Hex, encodeFunctionData, getAddress, isAddress, pad, size, toHex } from "viem";
import { AppShell, ScreenHeader } from "@/components/AppShell";
import type { Account } from "@/lib/account";
import { Icon } from "@/components/Icon";
import { Mochi } from "@/components/Mochi";
import { walletAbi } from "@/lib/abi";
import { api, useAccount, type PageInfo } from "@/lib/account";
import { CopyButton } from "@/components/CopyButton";
import { publicClient } from "@/lib/chain";
import { shortAddress } from "@/lib/format";
import { createPasskey, renamePasskey } from "@/lib/passkey";
import { sendCalls } from "@/lib/send";
import { ownerBytes } from "@/lib/userop";

type Known = { credentialId: string; label: string; createdAt: number; owner: Hex };
type Owner = { index: bigint; bytes: Hex; kind: "passkey" | "address"; title: string; detail: string; current: boolean; credentialId?: string };

function Keys({ account }: { account: Account }) {
  const who = account.page?.handle ?? "your account";
  const { signOut } = useAccount();
  const [owners, setOwners] = useState<Owner[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // The result of an action is shown next to the actions and scrolled into view, never left below the tab bar.
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error || done) notice.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [error, done]);
  const [backup, setBackup] = useState("");
  const [askBackup, setAskBackup] = useState(false);

  const load = useCallback(async () => {
    const { credentials, current } = await api<{ credentials: Known[]; current: string }>("/api/account/credentials");
    const byOwner = new Map(credentials.map((c) => [c.owner.toLowerCase(), c]));
    const code = await publicClient.getCode({ address: account.wallet });
    const list: Owner[] = [];
    if (!code || code === "0x") {
      // The account is created on the chain by its first action. Until then its only key is this passkey.
      const mine = ownerBytes(account.publicKey);
      const c = byOwner.get(mine.toLowerCase());
      list.push({ index: 0n, bytes: mine, kind: "passkey", title: c?.label ? `Passkey: ${c.label}` : "Passkey on this device", detail: "In use", current: true, credentialId: account.credentialId });
    } else {
      const next = await publicClient.readContract({ address: account.wallet, abi: walletAbi, functionName: "nextOwnerIndex" });
      for (let i = 0n; i < next; i++) {
        const bytes = await publicClient.readContract({ address: account.wallet, abi: walletAbi, functionName: "ownerAtIndex", args: [i] });
        if (size(bytes) === 0) continue; // a removed key
        if (size(bytes) === 64) {
          const c = byOwner.get(bytes.toLowerCase());
          list.push({ index: i, bytes, kind: "passkey", title: c?.label ? `Passkey: ${c.label}` : "Passkey", detail: c ? `Added ${new Date(c.createdAt * 1000).toLocaleDateString()}` : "Made on another device", current: c?.credentialId === current, credentialId: c?.credentialId });
        } else {
          const a = getAddress(`0x${bytes.slice(-40)}`);
          list.push({ index: i, bytes, kind: "address", title: "Backup wallet", detail: shortAddress(a), current: false });
        }
      }
    }
    setOwners(list);
  }, [account]);

  useEffect(() => {
    load().catch((e: Error) => setError(e.message));
  }, [load]);

  async function run(name: string, fn: () => Promise<string>) {
    setBusy(name);
    setError(null);
    setDone(null);
    try {
      const message = await fn();
      // show the list as the chain has it now, then say what changed, so the two never disagree
      await load();
      setDone(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const addPasskey = () =>
    run("passkey", async () => {
      const { credentials } = await api<{ credentials: Known[] }>("/api/account/credentials");
      const pk = await createPasskey(`${account.page?.handle ?? "Tapname"} spare`, credentials.map((c) => c.credentialId));
      const x = pad(toHex(pk.publicKey.x), { size: 32 });
      const y = pad(toHex(pk.publicKey.y), { size: 32 });
      await sendCalls(account, [{ target: account.wallet, value: 0n, data: encodeFunctionData({ abi: walletAbi, functionName: "addOwnerPublicKey", args: [x, y] }) }]);
      await api("/api/account/credentials", { method: "POST", body: JSON.stringify({ credentialId: pk.credentialId, x: toHex(pk.publicKey.x), y: toHex(pk.publicKey.y), label: "spare" }) });
      return "Spare passkey added. Either one can open your account now.";
    });

  const addBackup = () =>
    run("backup", async () => {
      if (!isAddress(backup.trim())) throw new Error("That does not look like a wallet address. It starts with 0x and has 42 characters.");
      const addr = getAddress(backup.trim()) as Address;
      await sendCalls(account, [{ target: account.wallet, value: 0n, data: encodeFunctionData({ abi: walletAbi, functionName: "addOwnerAddress", args: [addr] }) }]);
      setBackup("");
      setAskBackup(false);
      return "Backup wallet added. It can open your account if every passkey is lost.";
    });

  const remove = (o: Owner) =>
    run(`remove-${o.index}`, async () => {
      await sendCalls(account, [{ target: account.wallet, value: 0n, data: encodeFunctionData({ abi: walletAbi, functionName: "removeOwnerAtIndex", args: [o.index, o.bytes] }) }]);
      if (o.credentialId) await api(`/api/account/credentials?id=${encodeURIComponent(o.credentialId)}`, { method: "DELETE" });
      return "Key removed. It can no longer open your account.";
    });

  const only = owners !== null && owners.length === 1;
  return (
    <>
      <ScreenHeader jp="かぎと バックアップ" title="Your keys" />
      {only && (
        <div className="card bg-butter row" style={{ borderRadius: 24, alignItems: "flex-start" }} role="status">
          <Mochi mood="worried" size={56} />
          <div className="stack" style={{ gap: 3 }}>
            <span className="display" style={{ fontSize: 15.5 }}>You have only one key</span>
            <span className="small" style={{ fontSize: 13 }}>If this device is lost and nothing else is added, nobody can open your account. Not even us. Add a spare now.</span>
          </div>
        </div>
      )}
      {owners !== null && owners.length > 1 && (
        <p className="notice good" role="status">You have {owners.length} keys. Losing one device will not lock you out.</p>
      )}

      <h2 className="strong" style={{ fontSize: 14 }}>Keys that open {who}</h2>
      <div className="stack" aria-busy={owners === null}>
        {owners?.map((o) => (
          <div key={o.index.toString()} className="card row" style={{ borderRadius: 22, boxShadow: "0 4px 0 var(--ink)", minHeight: 70 }} data-testid="key">
            <span className={`icon-tile ${o.kind === "passkey" ? "bg-mint" : "bg-lavender"}`} style={{ width: 42, height: 42, borderRadius: 14 }}><Icon name={o.kind === "passkey" ? "phone" : "lock"} /></span>
            <div className="stack grow" style={{ gap: 0, minWidth: 0 }}>
              <span className="strong" style={{ fontSize: 14.5 }}>{o.title}</span>
              <span className="small muted" style={{ fontSize: 12 }}>{o.detail}</span>
            </div>
            {o.current ? (
              <span className="pill bg-mint">in use</span>
            ) : (
              <button type="button" className="btn small" disabled={busy !== null || only} onClick={() => remove(o)} aria-label={`Remove ${o.title}`}>
                {busy === `remove-${o.index}` ? "Removing…" : "Remove"}
              </button>
            )}
          </div>
        ))}
      </div>

      <div ref={notice} style={{ scrollMarginTop: 16, scrollMarginBottom: 110 }}>
        {error && <p role="alert" className="notice bad">{error}</p>}
        {done && <p role="status" className="notice good">{done}</p>}
      </div>

      <button type="button" className="btn mint dashed block" style={{ minHeight: 60 }} onClick={addPasskey} disabled={busy !== null}>
        {busy === "passkey" ? <span className="spinner" /> : <Icon name="plus" stroke={3.400} />} {busy === "passkey" ? "Adding…" : "Add a spare passkey"}
      </button>
      <p className="small muted">Your device will ask where to keep it: this device, your phone, or a security key.</p>

      {askBackup ? (
        <form className="card stack" style={{ borderRadius: 22, gap: 8 }} onSubmit={(e) => { e.preventDefault(); void addBackup(); }}>
          <label className="label" htmlFor="backup">Backup wallet address</label>
          <input id="backup" className="input mono" value={backup} onChange={(e) => setBackup(e.target.value)} placeholder="0x…" autoComplete="off" spellCheck={false} />
          <p className="small muted">Only add a wallet you control. It gets full power over this account.</p>
          <div className="row">
            <button type="submit" className="btn small primary" disabled={busy !== null}>{busy === "backup" ? "Adding…" : "Add backup"}</button>
            <button type="button" className="btn small" onClick={() => setAskBackup(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" className="btn block" onClick={() => setAskBackup(true)} disabled={busy !== null}>Add a backup wallet address</button>
      )}

      {account.page && <RenameForm account={account} />}
      {account.page && <QieNameForm account={account} disabled={busy !== null} />}

      <div className="stack push" style={{ gap: 6 }}>
        <p className="small muted center">Your money lives in your own account. We cannot move it, hold it or freeze it.</p>
        <button type="button" className="btn ghost" onClick={() => signOut()}>Sign out</button>
        <LeavePage account={account} />
      </div>
    </>
  );
}

/**
 * Leaving: deletes the page and the personal data around it, after the page's name is typed. Refused while money is
 * still waiting on the page. The account, its money and its keys stay, so the person can still send everything out.
 */
function LeavePage({ account }: { account: Account }) {
  const { refresh } = useAccount();
  const handle = account.page?.handle ?? "";
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState<string[] | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    api<{ open: string[] }>("/api/account/leave").then((r) => setWaiting(r.open)).catch(() => setWaiting([]));
  }, [open]);

  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ handle: string }>("/api/account/leave", { method: "POST", body: JSON.stringify({ confirm: typed }) });
      setGone(r.handle);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (gone) {
    return (
      <p role="status" className="notice good" data-testid="page-deleted">
        Your page {gone} and its data are deleted. Your account and its money are still yours: you can send everything out from Send.
      </p>
    );
  }
  if (!handle) return null;
  if (!open) {
    return (
      <button type="button" className="btn ghost small" onClick={() => setOpen(true)} data-testid="leave-open">
        Delete my page
      </button>
    );
  }
  return (
    <section className="card stack" style={{ borderRadius: 22, gap: 8 }} aria-label="Delete my page" data-testid="leave">
      <h2 className="display" style={{ fontSize: 16 }}>Delete my page</h2>
      <p className="small" style={{ fontSize: 13 }}>
        This deletes {handle}, its blocks, your files and lessons, your codes, the orders you received, your notes,
        reviews and follows. People who bought something from you can no longer open it. The name becomes free for
        someone else.
      </p>
      <p className="small" style={{ fontSize: 13 }}>
        Your account on the QIE chain and every coin in it stay yours, and so do your keys: you can still sign in and
        send everything out. Receipts stay, because they are public records on the chain.
      </p>
      {waiting === null ? (
        <p className="small muted">Checking whether any money is still waiting on your page…</p>
      ) : waiting.length > 0 ? (
        <p className="notice warn" data-testid="leave-waiting">
          Not yet: {waiting.join(", and ")}. They settle on their own. You can delete the page once they have.
        </p>
      ) : (
        <>
          <label className="field" style={{ minHeight: 48, boxShadow: "none" }}>
            <span className="sr-only">Type {handle} to confirm</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={`Type ${handle} to confirm`} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </label>
          <button type="button" className="btn block bg-pink-soft" disabled={busy || typed.trim().toLowerCase() !== handle} onClick={() => void leave()}>
            {busy ? "Deleting…" : `Delete ${handle} for good`}
          </button>
        </>
      )}
      {error && <p role="alert" className="notice bad">{error}</p>}
      <button type="button" className="btn small" onClick={() => { setOpen(false); setTyped(""); setError(null); }} disabled={busy}>Keep my page</button>
    </section>
  );
}

/** Moves the page to another free name. Links and codes with the old name stop working, and the old name is freed. */
function RenameForm({ account }: { account: Account }) {
  const { setPage } = useAccount();
  const current = account.page?.handle ?? "";
  const [name, setName] = useState("");
  const [status, setStatus] = useState<{ ok: boolean; reason?: string; ownsName?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    setStatus(null);
    if (name.length < 3 || name === current) return;
    const t = setTimeout(() => {
      api<{ ok: boolean; reason?: string; ownsName?: boolean }>(`/api/pages?handle=${encodeURIComponent(name)}`).then(setStatus).catch(() => setStatus(null));
    }, 350);
    return () => clearTimeout(t);
  }, [name, current]);

  const rename = async () => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const { page } = await api<{ page: PageInfo }>("/api/pages/handle", { method: "PUT", body: JSON.stringify({ handle: name }) });
      setPage(page);
      // the device's passkey list names this key after the page; keep it in step where the browser allows
      if (account.kind !== "wallet") void renamePasskey(account.credentialId, page.handle);
      setName("");
      setDone(`Your page is now ${page.handle}. Share the new link: the old one no longer works.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!current) return null;
  return (
    <form className="card stack" style={{ borderRadius: 22, gap: 8 }} onSubmit={(e) => { e.preventDefault(); void rename(); }} aria-label="Change your page name">
      <h2 className="display" style={{ fontSize: 16 }}>Change your page name</h2>
      <p className="small muted">Now {current}. Your page, money and history stay with you. Links and QR codes with the old name stop working, and the old name becomes free for someone else.</p>
      <div className="row">
        <label className="field grow" style={{ minHeight: 48, boxShadow: "none" }}>
          <span className="sr-only">New page name</span>
          <input value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24))} placeholder="newname" autoComplete="off" autoCapitalize="none" spellCheck={false} data-testid="rename-input" />
        </label>
        <button type="submit" className="btn small primary" disabled={busy || !status?.ok}>{busy ? "Changing…" : "Change"}</button>
      </div>
      {name !== "" && name === current && <p className="small" role="status" data-testid="rename-status">That is already your page&apos;s name.</p>}
      {status && !status.ok && <p className="small" role="status" data-testid="rename-status">{status.reason}</p>}
      {status?.ok && (
        <p className="small" role="status" data-testid="rename-status">
          {status.ownsName ? `${name}.qie is your real name on the chain: your page will carry the real-name mark.` : `${name} is free.`}
        </p>
      )}
      {error && <p role="alert" className="notice bad">{error}</p>}
      {done && <p role="status" className="notice good">{done}</p>}
    </form>
  );
}

/** Puts the page at a real `.qie` name the account owns. The chain decides whether it does. */
function QieNameForm({ account, disabled }: { account: Account; disabled?: boolean }) {
  const { setPage } = useAccount();
  const [qieName, setQieName] = useState("");
  const [owned, setOwned] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const isWallet = account.kind === "wallet";
  const handle = account.page?.handle;

  useEffect(() => {
    let alive = true;
    api<{ names: string[] }>("/api/account/names")
      .then((r) => alive && setOwned(r.names.filter((n) => n !== handle)))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [account.wallet, handle]);

  const adopt = async (name: string) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const { page } = await api<{ page: PageInfo }>("/api/pages/handle", { method: "POST", body: JSON.stringify({ name }) });
      setPage(page);
      setQieName("");
      setDone(`Your page is now ${page.handle}.qie and carries the real-name mark.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack" style={{ borderRadius: 22, gap: 8 }} onSubmit={(e) => { e.preventDefault(); void adopt(qieName); }}>
      <h2 className="display" style={{ fontSize: 16 }}>Use your .qie name</h2>
      <p className="small muted">
        {isWallet
          ? "Own a .qie name in this wallet? Type it here. Your page takes that name and shows the real-name mark."
          : "Own a .qie name in another wallet? Move it to your account address below, then type it here. Your page takes that name and shows the real-name mark."}
      </p>
      {!isWallet && (
        <div className="row">
          <span className="mono grow" style={{ overflowWrap: "anywhere" }}>{account.wallet}</span>
          <CopyButton text={account.wallet} />
        </div>
      )}
      {owned.length > 0 && (
        <div className="row wrap" style={{ gap: 6 }} data-testid="owned-names">
          <span className="small strong">You own:</span>
          {owned.map((n) => (
            <button key={n} type="button" className="pill bg-mint" disabled={busy || disabled} onClick={() => void adopt(n)}>{n}.qie</button>
          ))}
        </div>
      )}
      <div className="row">
        <label className="field grow" style={{ minHeight: 48, boxShadow: "none" }}>
          <span className="sr-only">Your .qie name</span>
          <input value={qieName} onChange={(e) => setQieName(e.target.value.toLowerCase().replace(/[^a-z0-9.-]/g, ""))} placeholder="yourname" autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <span className="strong muted">.qie</span>
        </label>
        <button type="submit" className="btn small primary" disabled={busy || disabled || qieName.length < 3}>{busy ? "Checking…" : "Use it"}</button>
      </div>
      {error && <p role="alert" className="notice bad">{error}</p>}
      {done && <p role="status" className="notice good">{done}</p>}
    </form>
  );
}

/** The "Me" screen for someone signed in with a browser wallet: the key lives in the wallet, not with us. */
function WalletMe({ account }: { account: Account }) {
  const { signOut } = useAccount();
  return (
    <>
      <ScreenHeader jp="あなたの おさいふ" title="Your wallet" />
      <div className="card bg-mint row" style={{ borderRadius: 24, alignItems: "flex-start" }}>
        <span style={{ flexShrink: 0 }}><Mochi mood="happy" size={56} /></span>
        <div className="stack" style={{ gap: 3, minWidth: 0 }}>
          <span className="display" style={{ fontSize: 15.5 }}>Signed in with your wallet</span>
          <span className="small" style={{ fontSize: 13 }}>Your key and your money stay in your wallet. Every payment is confirmed there, and its backup is the one you made there.</span>
        </div>
      </div>
      <div className="card row" style={{ borderRadius: 22 }} data-testid="wallet-address">
        <span className="mono grow" style={{ overflowWrap: "anywhere" }}>{account.wallet}</span>
        <CopyButton text={account.wallet} />
      </div>
      {account.page && <RenameForm account={account} />}
      {account.page && <QieNameForm account={account} />}
      <div className="stack push" style={{ gap: 6 }}>
        <p className="small muted center">Your money lives in your own wallet. We cannot move it, hold it or freeze it.</p>
        <button type="button" className="btn ghost" onClick={() => signOut()}>Sign out</button>
        <LeavePage account={account} />
      </div>
    </>
  );
}

export default function KeysPage() {
  return <AppShell>{(a) => (a.kind === "wallet" ? <WalletMe account={a} /> : <Keys account={a} />)}</AppShell>;
}
