"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Address, Hex } from "viem";
import type { Block, Theme } from "./blocks";
import { connect, currentAddress, ensureChain, findWallets, signMessage, wallet as browserWallet } from "./injected";
import { createPasskey, signWithPasskey } from "./passkey";
import type { Signer } from "./send";

export type PageInfo = {
  handle: string;
  wallet: Address;
  displayName: string;
  bio: string;
  avatar: string;
  theme: Theme;
  blocks: Block[];
  showEarnings: boolean;
  receiveQusdc: boolean;
  listed: boolean;
  autoThanks: string;
  createdAt: number;
};

export type Account = Signer & { page: PageInfo | null };

type Wire = { wallet: Address; kind?: "passkey" | "wallet"; credentialId: string; x: Hex; y: Hex; page: PageInfo | null };

/** How this browser last signed in, so every "sign in" button on the site uses the same way without asking again. */
const METHOD = "tn_method";
const remembered = (): "passkey" | "wallet" => {
  try {
    return localStorage.getItem(METHOD) === "wallet" ? "wallet" : "passkey";
  } catch {
    return "passkey";
  }
};
const remember = (m: "passkey" | "wallet") => {
  try {
    localStorage.setItem(METHOD, m);
  } catch {
    /* private window: the choice simply is not kept */
  }
};
/** A passkey that was made here but whose registration did not reach the server. */
type Pending = { credentialId: string; x: Hex; y: Hex; label: string };
const PENDING = "tn_pending_passkey";
const pendingPasskey = (): Pending | null => {
  try {
    return JSON.parse(localStorage.getItem(PENDING) || "null") as Pending | null;
  } catch {
    return null;
  }
};
const savePending = (p: Pending | null) => {
  try {
    if (p) localStorage.setItem(PENDING, JSON.stringify(p));
    else localStorage.removeItem(PENDING);
  } catch {
    /* private window: nothing kept */
  }
};

/** True when the last sign-in here was a wallet and that wallet is still in this browser. */
/** True once this browser has signed in or made an account here: from then on, signed-out actions sign in. */
const hadAccount = () => {
  try {
    return localStorage.getItem(METHOD) !== null;
  } catch {
    return false;
  }
};
const prefersWallet = async () => remembered() === "wallet" && (await findWallets()).length > 0;

const fromWire = (w: Wire): Account => ({
  wallet: w.wallet,
  kind: w.kind ?? "passkey",
  credentialId: w.credentialId,
  publicKey: { x: BigInt(w.x), y: BigInt(w.y) },
  page: w.page,
});

type Ctx = {
  /** `undefined` while the session is being read. */
  account: Account | null | undefined;
  /**
   * For a signed-out action. A browser that has had an account here signs in with it; a new browser makes a
   * passkey account. `fresh` makes a new account even on a returning browser, when the person asks for one.
   */
  signUp: (label: string, opts?: { fresh?: boolean }) => Promise<Account>;
  /** Whether this browser has had an account here before. Null until read. */
  returning: boolean | null;
  /** Signs in the way this browser did last time, unless told which way. */
  signIn: (method?: "passkey" | "wallet") => Promise<Account>;
  /** Signs in (or starts) with QIE Wallet or another browser wallet: one readable approval, no gas. */
  signInWallet: () => Promise<Account>;
  signOut: () => Promise<void>;
  refresh: () => Promise<Account | null>;
  setPage: (p: PageInfo) => void;
};

const AccountContext = createContext<Ctx | null>(null);

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || "Something went wrong.");
  return json as T;
}

export function AccountProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const { account: a } = await api<{ account: Wire | null }>("/api/account/me");
      const next = a ? fromWire(a) : null;
      setAccount(next);
      return next;
    } catch {
      setAccount(null);
      return null;
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signInWallet = useCallback(async () => {
    const { address, found } = await connect();
    await ensureChain(found.provider);
    const { message } = await api<{ message: string }>(`/api/account/wallet/challenge?address=${address}`);
    const signature = await signMessage(found.provider, address, message);
    const w = await api<Wire>("/api/account/wallet/login", { method: "POST", body: JSON.stringify({ message, signature }) });
    const next = fromWire(w);
    remember("wallet");
    setAccount(next);
    return next;
  }, []);

  const offerFresh = useRef(false);
  const signUp = useCallback(async (label: string, opts?: { fresh?: boolean }) => {
    if (!opts?.fresh && (await prefersWallet())) return signInWallet();
    // A returning browser signs in instead of making a second account. If no passkey answers, the next press makes
    // a new account, and the message says so first.
    if (!opts?.fresh && hadAccount() && !offerFresh.current && !pendingPasskey()) {
      try {
        return await signInRef.current!("passkey");
      } catch (e) {
        offerFresh.current = true;
        throw new Error(`${(e as Error).message} This browser has signed in here before, so we tried your passkey first. To make a new account instead, press the same button again.`);
      }
    }
    offerFresh.current = false;
    // A passkey made on an earlier try whose registration never reached us is used first, so the device does not
    // keep a passkey that opens nothing.
    let body = pendingPasskey();
    if (!body) {
      const pk = await createPasskey(label);
      body = { credentialId: pk.credentialId, x: `0x${pk.publicKey.x.toString(16)}`, y: `0x${pk.publicKey.y.toString(16)}`, label };
      savePending(body);
    }
    const w = await api<{ wallet: Address; credentialId: string; page: PageInfo | null }>("/api/account/register", {
      method: "POST",
      body: JSON.stringify(body),
    }).catch((e: Error) => {
      // Already registered (an earlier try did arrive): the passkey is fine, so sign in with it instead.
      if (/already registered|already exists/i.test(e.message)) {
        savePending(null);
        throw new Error("Your passkey is already set up. Press Sign in and choose it.");
      }
      throw new Error(`${e.message} Your passkey is kept on this device; try again and it will be used.`);
    });
    savePending(null);
    const a: Account = { wallet: w.wallet, kind: "passkey", credentialId: w.credentialId, publicKey: { x: BigInt(body.x), y: BigInt(body.y) }, page: w.page };
    remember("passkey");
    setAccount(a);
    return a;
  }, [signInWallet]);

  const signInRef = useRef<((m?: "passkey" | "wallet") => Promise<Account>) | null>(null);
  const signIn = useCallback(async (method?: "passkey" | "wallet") => {
    if (method === "wallet" || (!method && (await prefersWallet()))) return signInWallet();
    const { challenge } = await api<{ challenge: Hex }>("/api/account/challenge");
    const a = await signWithPasskey(challenge);
    const w = await api<Wire>("/api/account/login", {
      method: "POST",
      body: JSON.stringify({
        challenge,
        credentialId: a.credentialId,
        authenticatorData: a.authenticatorData,
        clientDataJSON: a.clientDataJSON,
        signatureDer: a.signatureDer,
      }),
    });
    const next = fromWire(w);
    remember("passkey");
    setAccount(next);
    return next;
  }, [signInWallet]);

  const signOut = useCallback(async () => {
    await api("/api/account/me", { method: "DELETE" });
    setAccount(null);
  }, []);

  // A wallet account is only as signed in as the wallet is. If the person switches account or disconnects in the
  // wallet (which arrives as an empty list), end the session rather than show one account while another would pay.
  const walletAddress = account?.kind === "wallet" ? account.wallet : null;
  useEffect(() => {
    if (!walletAddress) return;
    let off = () => {};
    let gone = false;
    void browserWallet()
      .then(async ({ provider }) => {
        const check = (list: unknown) => {
          const now = (list as Address[] | undefined)?.[0];
          if (!now || now.toLowerCase() !== walletAddress.toLowerCase()) void signOut();
        };
        const open = await currentAddress(provider);
        if (gone) return;
        if (open && open.toLowerCase() !== walletAddress.toLowerCase()) return void signOut();
        provider.on?.("accountsChanged", check);
        off = () => provider.removeListener?.("accountsChanged", check);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      off();
    };
  }, [walletAddress, signOut]);

  useEffect(() => {
    signInRef.current = signIn;
  }, [signIn]);
  const [returning, setReturning] = useState<boolean | null>(null);
  useEffect(() => setReturning(hadAccount()), [account]);

  const setPage = useCallback((p: PageInfo) => setAccount((a) => (a ? { ...a, page: p } : a)), []);

  const value = useMemo(() => ({ account, signUp, signIn, signInWallet, signOut, refresh, setPage, returning }), [account, signUp, signIn, signInWallet, signOut, refresh, setPage, returning]);
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): Ctx {
  const c = useContext(AccountContext);
  if (!c) throw new Error("useAccount must be used inside AccountProvider");
  return c;
}

export { api };
