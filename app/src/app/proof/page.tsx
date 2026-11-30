import type { Metadata } from "next";
import { type Address, formatEther } from "viem";
import { DocCard, DocPage } from "@/components/DocPage";
import { checkoutAbi, entryPointAbi, receiptsAbi, zoneAbi } from "@/lib/abi";
import { publicClient } from "@/lib/chain";
import { ADDR, CHAIN, RPC_URLS, NETWORK } from "@/lib/config";

export const metadata: Metadata = { title: "Contracts and proof" };
export const dynamic = "force-dynamic";

const ROWS: [string, Address, string][] = [
  ["Checkout", ADDR.checkout, "Takes a payment and pays the owner in the same transaction. No owner, no pause, no upgrade."],
  ["Receipts", ADDR.receipts, "The numbered record of every payment."],
  ["Escrow", ADDR.escrow, "Holds a payment for something delivered later. It can only go to the buyer or the seller, by clocks fixed when the buyer pays. No owner, no arbiter."],
  ["Streams", ADDR.streams, "Pays someone over time. Earned money can only go to the receiver; unearned money only back to the sender. No owner."],
  ["Campaigns", ADDR.campaigns, "Holds pledges until a campaign ends. Each pledge can only go to the creator if the goal was reached, or back to its backer if not. No owner."],
  ["Account factory", ADDR.factory, "Creates each person's account at an address known in advance."],
  ["Account code", ADDR.walletImplementation, "The passkey account every user runs. Only its own owner can change it."],
  ["EntryPoint", ADDR.entryPoint, "The standard contract that checks an account's approval before acting."],
  ["Gas sponsor", ADDR.paymaster, "Holds our own deposit and pays gas for approved requests. It never holds user money. It is the one contract with an owner (us), who can take back that deposit and nothing else."],
];

type Attempt = { title: string; means: string; command: string; refused: boolean | null; why?: string };

const REASONS: Record<string, string> = { "0x2053f52c": "PayeeChanged", "0x9e41bdd7": "OnlyRouter" };
const rpcForCommand = RPC_URLS.find((u) => u.startsWith("https://")) ?? RPC_URLS[0];
const ZERO32 = `0x${"00".repeat(32)}` as const;
// The well-known "dead" address: it holds a little QIE on mainnet, nobody has its key, and a read moves nothing.
const STRANGER = "0x000000000000000000000000000000000000dEaD" as const;
const SMALL = 10n ** 16n; // 0.01 QIE

/** Runs one call that ought to fail and says whether it did. Null when the chain could not be asked at all. */
async function attempt(call: () => Promise<unknown>): Promise<{ refused: boolean | null; why?: string }> {
  try {
    await call();
    return { refused: false };
  } catch (e) {
    // The reason sits at a different depth of the error on different nodes, so gather the whole chain of causes.
    let text = "";
    for (let cur = e as { message?: string; details?: string; data?: unknown; cause?: unknown } | undefined, i = 0; cur && i < 8; cur = cur.cause as typeof cur, i++) {
      text += ` ${cur.message ?? ""} ${cur.details ?? ""} ${typeof cur.data === "string" ? cur.data : JSON.stringify(cur.data ?? "")}`;
    }
    if (!/revert/i.test(text)) return { refused: null };
    const data = Object.keys(REASONS).find((sel) => text.toLowerCase().includes(sel));
    return { refused: true, why: data ? REASONS[data] : undefined };
  }
}

/** Three attacks on the checkout, tried for real on every load of this page. None can move money: they are reads. */
async function breakAttempts(): Promise<Attempt[]> {
  const C = ADDR.checkout;
  const direct = await attempt(() => publicClient.call({ to: C, value: SMALL, account: STRANGER }));
  const owner = await attempt(() => publicClient.call({ to: C, data: "0x8da5cb5b" }));
  const out: Attempt[] = [
    {
      title: "Send money straight into the checkout, to leave it sitting there",
      means: "The checkout only ever accepts money as part of a payment that leaves again in the same step.",
      command: `cast call ${C} --value 0.01ether --from ${STRANGER} --rpc-url ${rpcForCommand}`,
      ...direct,
    },
    {
      title: "Ask the checkout who its owner is",
      means: "There is no owner to ask for, so nobody can pause it, change its fee or take money out. The same is true of pause() and withdraw().",
      command: `cast call ${C} "owner()(address)" --rpc-url ${rpcForCommand}`,
      ...owner,
      // the call reverts with no reason because the function does not exist at all
      why: owner.refused ? owner.why ?? "no such function" : owner.why,
    },
  ];
  // Paying a real name while claiming it belongs to someone else. Only where the fixture name exists.
  const name = "anish";
  const real = await publicClient.readContract({ address: ADDR.zone, abi: zoneAbi, functionName: "domainOwnerByName", args: [name, "qie"] }).catch(() => null);
  if (real) {
    const swapped = await attempt(() =>
      publicClient.simulateContract({
        address: C,
        abi: checkoutAbi,
        functionName: "payNative",
        args: [{ name, payee: STRANGER, ref: ZERO32, memoHash: ZERO32, affiliate: "0x0000000000000000000000000000000000000000" }],
        value: SMALL,
        account: STRANGER,
      }),
    );
    out.unshift({
      title: `Pay ${name}.qie, but slip in a different address to receive the money`,
      means: "The contract looks the name up again inside the payment and stops if the owner is not the one the payer was shown.",
      command: `cast call ${C} "payNative((string,address,bytes32,bytes32,address))" "(${name},${STRANGER},${ZERO32},${ZERO32},0x0000000000000000000000000000000000000000)" --value 0.01ether --from ${STRANGER} --rpc-url ${rpcForCommand}`,
      ...swapped,
    });
  }
  return out;
}

export default async function Proof() {
  const local = RPC_URLS[0].includes("127.0.0.1") || RPC_URLS[0].includes("localhost");
  const read = async <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
  const [fee, treasury, maxSwap, count, deposit, checkoutBalance] = await Promise.all([
    read(publicClient.readContract({ address: ADDR.checkout, abi: checkoutAbi, functionName: "feeBps" })),
    read(publicClient.readContract({ address: ADDR.checkout, abi: checkoutAbi, functionName: "treasury" })),
    read(publicClient.readContract({ address: ADDR.checkout, abi: checkoutAbi, functionName: "maxSwap" })),
    read(publicClient.readContract({ address: ADDR.receipts, abi: receiptsAbi, functionName: "count" })),
    read(publicClient.readContract({ address: ADDR.entryPoint, abi: entryPointAbi, functionName: "balanceOf", args: [ADDR.paymaster] })),
    read(publicClient.getBalance({ address: ADDR.checkout })),
  ]);
  const na = "could not be read just now";
  const attempts = await breakAttempts();
  return (
    <DocPage jp="しょうこ" title="Do not trust us. Check." lede="These numbers are read from the chain as this page loads. Each address can be opened in the explorer.">
      {NETWORK === "testnet" && (
        <p className="notice warn" role="status" data-testid="testnet-notice">
          This copy of the app runs on QIE testnet (chain 1983), with test QIE that has no value. Testnet has no name registry, QUSDC, exchange or price feed, so those four are stand-ins with the same functions; the price of a test QIE is set to $5,000. The product&apos;s own contracts are exactly the ones made for mainnet.
        </p>
      )}
      {local && NETWORK !== "testnet" && (
        <p className="notice warn" role="status">
          This copy of the app is connected to a local copy of QIE mainnet used for testing. Nothing on this page is on the real chain yet.
        </p>
      )}
      <DocCard title="Live from the chain" tint="bg-mint">
        <div className="kv"><span>Our fee, fixed in the checkout</span><span data-testid="fee">{fee === null ? na : `${Number(fee) / 100}%`}</span></div>
        <div className="kv"><span>Money sitting in the checkout</span><span data-testid="held">{checkoutBalance === null ? na : `${formatEther(checkoutBalance)} QIE`}</span></div>
        <div className="kv"><span>Receipts written so far</span><span>{count === null ? na : count.toString()}</span></div>
        <div className="kv"><span>Most that one payment may swap into QUSDC</span><span>{maxSwap === null ? na : `${Number(maxSwap) / 1e6} QUSDC`}</span></div>
        <div className="kv"><span>Set aside by us to pay network fees for users</span><span>{deposit === null ? na : `${Number(formatEther(deposit)).toFixed(2)} QIE`}</span></div>
        <div className="kv"><span>Where the fee goes</span><span className="mono" style={{ overflowWrap: "anywhere" }}>{treasury ?? na}</span></div>
      </DocCard>
      <DocCard title="We tried to break it, just now" tint="bg-butter">
        <p>Each line is a real attempt made against the live contract as this page loaded, without spending anything. Run the same command yourself: it needs no key and no wallet.</p>
        {attempts.map((a) => (
          <div key={a.title} className="stack" style={{ gap: 4 }} data-testid="attempt">
            <span className="strong">{a.title}</span>
            <span className={`pill ${a.refused ? "bg-mint" : "bg-pink-soft"}`} style={{ alignSelf: "flex-start" }} data-testid="attempt-result">{a.refused === null ? "could not be checked just now" : a.refused ? `refused${a.why ? `: ${a.why}` : ""}` : "NOT refused"}</span>
            <span className="muted" style={{ fontSize: 14 }}>{a.means}</span>
            <code className="mono" style={{ fontSize: 12.5, overflowWrap: "anywhere", background: "#fff6ec", color: "#3B2A3A", border: "var(--line-thin)", borderRadius: 12, padding: "8px 10px" }}>{a.command}</code>
          </div>
        ))}
      </DocCard>
      <DocCard title={`Contracts on ${CHAIN.name} (chain ${CHAIN.id})`}>
        {ROWS.map(([name, addr, what]) => (
          <div key={name} className="stack" style={{ gap: 2 }}>
            <span className="strong">{name}</span>
            <a href={`${CHAIN.explorer}/address/${addr}`} target="_blank" rel="noopener noreferrer" className="mono" style={{ overflowWrap: "anywhere" }}>{addr}</a>
            <span className="muted" style={{ fontSize: 14 }}>{what}</span>
          </div>
        ))}
      </DocCard>
      <DocCard title="What a payment costs">
        <div className="kv"><span>Our fee</span><span>1% of the payment, taken inside it</span></div>
        <div className="kv"><span>Network cost when you pay with your face</span><span>nothing for you; we pay it</span></div>
        <div className="kv"><span>Network cost from your own wallet</span><span>about 0.0003 QIE, far under a cent</span></div>
        <p className="muted" style={{ fontSize: 14 }}>Measured on QIE mainnet: a plain payment used 238,096 gas at about 1.1 gwei.</p>
      </DocCard>
      <DocCard title="What each promise rests on">
        <p><strong>The owner is paid in the same transaction.</strong> The checkout sends the money on before it finishes, and ends every payment holding exactly what it held before. A test asserts it after every payment.</p>
        <p><strong>Nobody can hold or freeze it.</strong> The checkout has no owner, no pause, no upgrade and no function that takes money out.</p>
        <p><strong>A name cannot be swapped under you.</strong> The app sends the owner it showed you. The contract looks the name up again and stops if they differ.</p>
        <p><strong>Held money has only two places to go.</strong> Escrow and campaigns hold money for a time. Each has no owner and no function that sends money to anyone but the two people in the deal, or the creator and the backer. A refund never needs anyone&apos;s permission.</p>
        <p><strong>Only your face moves your money.</strong> The account accepts a passkey signature only when the device confirmed it was you, not merely that someone was present.</p>
      </DocCard>
    </DocPage>
  );
}
