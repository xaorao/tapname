import Link from "next/link";
import { ClaimBox } from "@/components/ClaimBox";
import { Mochi } from "@/components/Mochi";
import { PublicPage } from "@/components/PublicPage";
import { PayNameBox } from "@/components/PayNameBox";
import { ADDR, CHAIN, PRODUCT } from "@/lib/config";
import { formatUsd } from "@/lib/price";
import type { Block } from "@/lib/blocks";
import { publicWallOf } from "@/server/indexer";
import { labelFor } from "@/server/labels";
import { liveFacts } from "@/server/live";
import { lookup } from "@/server/profile";
import "./landing.css";

/** Our own demo page. When it exists on this deployment, the front page shows it as it really is. */
const DEMO_PAGE = "momo";
const SAMPLE_BLOCKS: Block[] = [
  { id: "sample1", type: "tips", title: "Send Momo a treat", amounts: [100, 300, 500], unit: "", hidden: false },
  { id: "sample2", type: "link", title: "My sticker shop", url: "https://example.com", hidden: false },
  { id: "sample3", type: "link", title: "Cat drawings, daily", url: "https://example.com", hidden: false },
];

const STEPS = [
  ["1", "bg-butter", "Pick a name", "Type the name you want. If it is free, the page is yours."],
  ["2", "bg-mint", "Lock it with your face", "Face ID or fingerprint is your key. Nothing to install and nothing to write down."],
  ["3", "bg-lavender", "Share and get paid", "Put your link in your bio. People pay with one smile and the money is yours right away."],
] as const;

const FAQ = [
  ["Do I need a crypto wallet?", "No. Your account is made in your browser and locked with Face ID, fingerprint or your device PIN. There is no app to install and no secret words."],
  ["I already have QIE Wallet. Can I use it?", "Yes. Press Continue with QIE Wallet. You approve one plain sentence to sign in, and you pay from your own wallet. If your wallet owns a .qie name, your page can sit at that name."],
  ["What if I lose my phone?", "Add a spare passkey or a backup wallet address from the Me tab. If you add nothing and lose your only device, nobody can open the account, including us. The app reminds you until a spare exists."],
  ["Where does my money sit?", "In your own account, the moment someone pays. We never hold it, so there is nothing to withdraw and nothing we could freeze."],
  ["What money does it use?", "QIE, the coin of the QIE network. Prices are shown in dollars so they are easy to read, and the exact QIE amount is shown before you approve. A page can also ask to be paid in dollars (QUSDC): the payer's QIE is changed on QIE's own exchange inside the same payment."],
  ["Can someone new to crypto pay me?", "Yes, once they have some QIE: from an exchange, or from a friend who sends it to their new account. Paying by card is not available yet, and the pay screen says so."],
  ["Can I pay any .qie name?", "Yes. Type any real .qie name and you get a pay page for it, even if its owner has never been here."],
] as const;

// Read from the chain at most every half minute, so the numbers on the page are real and the page stays fast.
export const revalidate = 30;

export default async function Landing() {
  const live = await liveFacts();
  // The page in the hero is a real one when it exists: our own demo page, with its real payments. Otherwise a sample.
  const demo = await lookup(DEMO_PAGE).then((r) => ("profile" in r && r.profile.page ? r.profile : null), () => null);
  const demoWall = demo ? publicWallOf(demo.payee, 2).map((w) => ({ id: w.id, who: w.anonymous ? "Someone kind" : labelFor(w.payer), cents: w.usd_cents, body: w.body, reply: w.reply })) : [];
  return (
    <div className="landing">
      <header className="l-wrap l-header">
        <Link href="/" className="row" style={{ textDecoration: "none", gap: 10 }}>
          <Mochi size={38} />
          <span className="display" style={{ fontSize: 24 }}>{PRODUCT.wordmark}</span>
        </Link>
        <nav className="l-nav" aria-label="Site">
          <a href="#how">How it works</a>
          <a href="#promise">Our promise</a>
          <a href="#honest">Pricing</a>
          <a href="#faq">Questions</a>
          <Link href="/app" className="btn small">Sign in</Link>
        </nav>
      </header>
      <main>

      <section className="l-wrap l-hero">
        <div className="stack" style={{ gap: 22 }}>
          <span className="pill bg-butter l-eyebrow" lang="ja" style={{ alignSelf: "flex-start", transform: "rotate(-2deg)", padding: "4px 16px", letterSpacing: 2 }}>なまえで おくろう</span>
          <h1 className="display l-h1">{PRODUCT.tagline}</h1>
          <p className="l-lede">One cute page for your links and treats. People pay you by name with a smile. No wallet app. No secret words. No gas.</p>
          <ClaimBox />
          <div className="row wrap">
            <span className="pill bg-mint" style={{ fontSize: 14, padding: "4px 14px" }}>Nothing to install</span>
            <span className="pill bg-lavender" style={{ fontSize: 14, padding: "4px 14px" }}>We never hold your money</span>
            <span className="pill bg-pink-soft" style={{ fontSize: 14, padding: "4px 14px" }}>1% fee, nothing hidden</span>
          </div>
        </div>
        {/* a picture of our demo page: tapping anywhere on it opens the real one */}
        <div style={{ position: "relative" }}>
        <div className="l-mock" aria-hidden="true" inert>
          <div className="l-blob" />
          <div className="l-mock-phone bob">
            <PublicPage
              slug={demo?.slug ?? "momo"}
              qieName={null}
              payee={demo?.payee ?? "0x0000000000000000000000000000000000000000"}
              displayName={demo?.page?.displayName ?? "Momo"}
              bio={demo?.page?.bio ?? "Tiny cats and big feelings."}
              theme={demo?.page?.theme ?? "ichigo"}
              blocks={demo?.page?.blocks.filter((b) => !b.hidden).slice(0, 3) ?? SAMPLE_BLOCKS}
              received={demo?.received ?? 0}
              supporters={demo?.supporters ?? 0}
              wall={demoWall}
              raised={{}}
              earnedCents={null}
              preview
            />
          </div>
          <div className="l-bubble bg-mint" style={{ right: 0, top: 28, borderRadius: "20px 20px 20px 4px", transform: "rotate(4deg)" }}>one smile to pay</div>
          <div className="l-bubble bg-butter" style={{ left: 0, bottom: 40, borderRadius: "20px 20px 4px 20px", transform: "rotate(-5deg)" }}>arrives in seconds</div>
        </div>
        {/* laid over the picture rather than wrapped round it: the picture holds links of its own */}
        <Link href={`/${demo?.slug ?? "momo"}`} aria-label="Open our demo page" style={{ position: "absolute", inset: 0, zIndex: 2, borderRadius: 32 }} />
        </div>
        {demo && (
          <p className="l-demo-link">
            This is a real page, our own demo. <Link href={`/${demo.slug}`} className="strong">Open it and pay it $1</Link> to see a real receipt.
          </p>
        )}
      </section>

      {live && (
        <section className="l-wrap l-live" aria-label="Live numbers from the chain">
          <div className="l-live-row">
            <span className="pill bg-mint"><span className="l-dot" aria-hidden="true" /> {live.real ? "Live on QIE mainnet" : `Running on ${live.where}`}</span>
            <a href={`${CHAIN.explorer}/address/${ADDR.receipts}`} target="_blank" rel="noopener noreferrer"><strong data-testid="live-receipts">{live.receipts.toLocaleString("en-US")}</strong> {live.receipts === 1 ? "payment" : "payments"} with a public receipt</a>
            <a href={`${CHAIN.explorer}/address/${ADDR.checkout}`} target="_blank" rel="noopener noreferrer"><strong data-testid="live-held">{live.heldInCheckout} QIE</strong> held by our checkout</a>
            {live.latest && <Link href={`/r/${live.latest.id}`}>Latest: <strong>{formatUsd(live.latest.cents)}</strong> to {live.latest.to}</Link>}
            <Link href="/proof">Check it yourself</Link>
          </div>
          <p className="small muted">{live.real ? "Read from the chain as this page loads." : "Read from the chain this copy is connected to, not from the real network."}</p>
        </section>
      )}

      <section id="how" className="l-band" style={{ background: "var(--band-pink)" }}>
        <div className="l-wrap l-section">
          <div className="stack center" style={{ alignItems: "center", gap: 8 }}>
            <span className="l-eyebrow" lang="ja">つかいかた</span>
            <h2 className="display l-h2">Three little steps</h2>
          </div>
          <div className="l-grid3">
            {STEPS.map(([n, tint, title, body]) => (
              <div key={n} className="l-card bg-cream">
                <span className={`l-num ${tint}`}>{n}</span>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="l-wrap l-section">
        <div className="stack" style={{ gap: 8 }}>
          <span className="l-eyebrow muted" lang="ja">だれでも</span>
          <h2 className="display l-h2">Pay any .qie name, today</h2>
          <p className="l-lede">A .qie name is a name people own on the QIE network. Every one of them already has a pay page here, even if its owner never signed up, and the money goes to the name&apos;s owner in the same step. Try yours. (A name you claim here is a page on Tapname; if you own the matching .qie name, your page carries the real-name mark.)</p>
          <PayNameBox />
        </div>
        <div className="l-grid3">
          <div className="l-card bg-mint"><h3>Know who you pay</h3><p>The pay screen shows the exact name, whether it is a real .qie name, and how many payments it has received.</p></div>
          <div className="l-card bg-butter"><h3>A name cannot be swapped</h3><p>If a name changes hands between the moment you see it and the moment you pay, the payment stops and you keep your money.</p></div>
          <div className="l-card bg-lavender"><h3>A receipt every time</h3><p>Each payment gets a numbered receipt on the chain that anyone can check. Your note rides along with it.</p></div>
        </div>
      </section>

      <section id="blocks" className="l-wrap l-section">
        <div className="stack" style={{ gap: 8 }}>
          <span className="l-eyebrow muted" lang="ja">なんでも のせよう</span>
          <h2 className="display l-h2">Put anything you offer on your page</h2>
          <p className="l-lede">Everything is a block, and every block uses the same pay screen and gives the same kind of receipt. Add what fits you, hide what does not.</p>
        </div>
        <div className="l-grid3">
          <div className="l-card bg-butter"><h3>Get support</h3><p>A treat jar, goals, a thank-you wall, supporter levels and streaks, and a stamp card for regulars.</p></div>
          <div className="l-card bg-mint"><h3>Sell things</h3><p>Files, links, licence keys and parcels. Courses with lessons. Discount codes, order extras and a share for whoever sent the buyer.</p></div>
          <div className="l-card bg-lavender"><h3>Run a club</h3><p>Monthly seats, posts for members or supporters, and a board where your people talk.</p></div>
          <div className="l-card bg-cream"><h3>Take bookings and questions</h3><p>The money is held by a contract with no owner until you deliver, and goes back by itself if you do not.</p></div>
          <div className="l-card bg-butter"><h3>Hold events and campaigns</h3><p>Free and paid tickets checked at the door. All-or-nothing funding: miss the goal and every backer is refunded automatically.</p></div>
          <div className="l-card bg-mint"><h3>Money between people</h3><p>Split costs with friends and pay back for real. Pay several people at once, or pay someone over time and stop whenever you like.</p></div>
        </div>
        <p className="l-lede" style={{ fontSize: 16 }}>
          Building something? <Link href="/developers" className="strong">Take payments by name in your own app</Link>. Looking for people? <Link href="/discover" className="strong">Discover pages</Link>.
        </p>
      </section>

      <section id="promise" className="l-band" style={{ background: "var(--band-lavender)" }}>
        <div className="l-wrap l-section">
          <div className="l-two">
            <div className="stack" style={{ gap: 18 }}>
              <span className="l-eyebrow" lang="ja">やくそく</span>
              <h2 className="display l-h2">One promise: your money goes straight to you.</h2>
              <p style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.6 }}>Money sent to a name reaches its owner in the same step. Nobody can hold it, freeze it or send it elsewhere. That includes us.</p>
              <Link href="/proof" className="btn bg-cream" style={{ alignSelf: "flex-start" }}>See the proof</Link>
            </div>
            <div className="stack" style={{ gap: 16 }}>
              {[
                ["No balance with us", "There is no “withdraw” button because there is nothing to withdraw."],
                ["No off switch", "The payment code has no owner, no pause and no upgrade. Its fee is fixed forever and it is open for anyone to read."],
                ["Every payment has a public receipt", "You do not have to trust our screen. Check it yourself on the QIE explorer."],
              ].map(([t, b]) => (
                <div key={t} className="card bg-cream stack" style={{ borderRadius: 24, gap: 4, padding: "18px 22px" }}>
                  <span className="display" style={{ fontSize: 18 }}>{t}</span>
                  <span style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.5 }}>{b}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="honest" className="l-wrap l-section">
        <div className="stack center" style={{ alignItems: "center", gap: 8 }}>
          <span className="l-eyebrow muted" lang="ja">ほんとうの こと</span>
          <h2 className="display l-h2">Simple, fair pricing</h2>
          <p className="l-lede center">One small fee, shown before you pay. Nothing hidden, nothing monthly.</p>
        </div>
        <div className="l-grid3">
          <div className="l-card bg-mint"><span className="display" style={{ fontSize: 52, lineHeight: 1 }}>1%</span><h3>One fee, shown before you pay</h3><p>On a $3 treat the creator gets $2.97. No monthly plan to unlock features.</p></div>
          <div className="l-card bg-butter"><span className="display" style={{ fontSize: 52, lineHeight: 1 }}>$0</span><h3>Network cost for you</h3><p>Sending costs a tiny fraction of a cent on QIE, so we pay it for everyone who pays with their face. People who choose to pay from their own QIE Wallet pay it themselves.</p></div>
          <div className="l-card" style={{ borderStyle: "dashed", boxShadow: "none", background: "var(--surface)" }}>
            <h3>Open by design</h3>
            <p>Every payment has a public receipt anyone can check, and the code is open source.</p>
            <p>Coming next: topping up by card.</p>
            <p><Link href="/limits" className="strong">Good to know before you start</Link></p>
          </div>
        </div>
      </section>

      <section id="faq" className="l-band" style={{ background: "var(--band-butter)" }}>
        <div className="l-wrap l-section l-faq" style={{ maxWidth: 860, gap: 18 }}>
          <div className="stack center" style={{ alignItems: "center", gap: 8, marginBottom: 10 }}>
            <span className="l-eyebrow" lang="ja">しつもん</span>
            <h2 className="display l-h2">Questions people ask</h2>
          </div>
          {FAQ.map(([q, a], i) => (
            <details key={q} open={i === 0}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="l-wrap l-section" style={{ alignItems: "center", textAlign: "center", gap: 22 }}>
        <div className="bob"><Mochi mood="joy" size={150} title="Mochi waving" /></div>
        <h2 className="display l-h2" style={{ fontSize: 48 }}>Your name is waiting.</h2>
        <p className="l-lede">Claim it, dress it up, and share one small link.</p>
        <ClaimBox cta="Claim my name" />
      </section>

      </main>
      <footer className="l-footer">
        <div className="l-wrap">
          <span><span className="display" style={{ fontSize: 17 }}>{PRODUCT.wordmark}</span> · built on QIE</span>
          <div className="row" style={{ gap: 24 }}>
            <Link href="/discover">Discover</Link>
            <Link href="/developers">Developers</Link>
            <Link href="/proof">Contracts and proof</Link>
            <Link href="/limits">Good to know</Link>
            <a href="https://github.com/xaorao/tapname" target="_blank" rel="noopener noreferrer">Source code</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
