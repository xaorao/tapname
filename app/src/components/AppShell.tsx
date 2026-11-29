"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { type Account, type PageInfo, useAccount } from "@/lib/account";
import { Icon, type IconName } from "./Icon";
import { Mochi } from "./Mochi";
import { PaymentToast } from "./PaymentToast";
import { WalletButton } from "./WalletButton";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/app", label: "Page", icon: "page" },
  { href: "/app/money", label: "Money", icon: "coin" },
  { href: "/app/wall", label: "Wall", icon: "heart" },
  { href: "/app/keys", label: "Me", icon: "person" },
];

export type Ready = Account & { page: PageInfo };

/**
 * Frame for the signed-in screens: checks who is here, then shows the screen with the tab bar.
 * Someone signed out is asked to sign in; someone without a page is sent to make one.
 */
type ShellProps = { tabs?: boolean; bg?: string } & (
  | { needsPage: true; children: (a: Ready) => React.ReactNode }
  | { needsPage?: false; children: (a: Account) => React.ReactNode }
);

export function AppShell({ children, tabs = true, bg, needsPage }: ShellProps) {
  const { account, signIn } = useAccount();
  const router = useRouter();
  const path = usePathname();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (needsPage && account && !account.page) router.replace("/start");
  }, [account, router, needsPage]);

  const style = bg ? ({ ["--screen-bg" as string]: bg } as React.CSSProperties) : undefined;

  if (account === undefined || (needsPage && account && !account.page)) {
    return (
      <main className="shell">
        <div className="screen" style={{ ...style, alignItems: "center", justifyContent: "center" }} aria-busy="true">
          <span className="spinner" />
        </div>
      </main>
    );
  }

  if (account === null) {
    return (
      <main className="shell">
        <div className="screen" style={{ alignItems: "center", justifyContent: "center", textAlign: "center" }}>
          <Mochi mood="curious" size={120} />
          <h1 className="display" style={{ fontSize: 26 }}>Sign in</h1>
          <p className="strong" style={{ fontWeight: 700 }}>Been here before? Sign in the way you did then. New? Claim a name first.</p>
          {error && <p role="alert" className="notice bad">{error}</p>}
          <button
            type="button"
            className="btn primary big block"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError(null);
              signIn("passkey").catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
            }}
          >
            {busy ? <span className="spinner" /> : <Icon name="face" size={24} stroke={2.400} />} Sign in with your passkey
          </button>
          <WalletButton
            verb="Sign in"
            disabled={busy}
            onPress={() => {
              setBusy(true);
              setError(null);
              signIn("wallet").catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
            }}
          />
          <Link href="/start" className="btn ghost">I am new: claim a name</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="shell">
      <PaymentToast />
      <div className="screen" style={style}>
        {(children as (a: Account) => React.ReactNode)(account)}
        {tabs && (
          <nav className="tabbar" aria-label="Main">
            {TABS.map((t) => {
              // Someone who only pays has no page yet: the first tab offers to make one.
              const href = t.href === "/app" && !account.page ? "/start" : t.href;
              return (
                <Link key={t.href} href={href} aria-current={path === t.href ? "page" : undefined}>
                  <Icon name={t.icon} size={18} />
                  {t.href === "/app" && !account.page ? "Make page" : t.label}
                </Link>
              );
            })}
          </nav>
        )}
      </div>
    </main>
  );
}

export function ScreenHeader({ back, jp, title, right }: { back?: string; jp: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="row between">
      <div className="row" style={{ minWidth: 0 }}>
        {back && (
          <Link href={back} className="round-btn" aria-label="Back"><Icon name="back" stroke={3} /></Link>
        )}
        <div className="stack" style={{ gap: 0, minWidth: 0 }}>
          <span className="jp" lang="ja">{jp}</span>
          <h1 className="display" style={{ fontSize: 23, overflowWrap: "anywhere" }}>{title}</h1>
        </div>
      </div>
      {right}
    </div>
  );
}
