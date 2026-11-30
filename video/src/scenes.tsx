import type { ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Mochi } from "./Mochi";
import ratios from "./ratios.json";
import { Blobs, Browser, C, Card, Heading, Phone, Pill, Rise, Scene, Text, display, usePop } from "./ui";

const R = ratios as Record<string, number>;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const P = (props: { shot: string; at?: number; from?: number; to?: number; length?: number; tilt?: number; height?: number }) => <Phone {...props} ratio={R[props.shot]} />;

/** A small line saying where the screens on show were captured. */
function Source({ children }: { children: ReactNode }) {
  return <div style={{ position: "absolute", left: 90, bottom: 44, fontSize: 22, fontWeight: 700, color: C.muted }}>{children}</div>;
}

// ───────────────────────── 1. the hook ─────────────────────────
export const HOOK = 300;
export function Hook() {
  const frame = useCurrentFrame();
  const pains = ["Install a wallet app", "Write down 12 secret words", "Buy gas before you can pay"];
  const out = interpolate(frame, [150, 168], [1, 0], clamp);
  const tag = usePop(172);
  return (
    <Scene bg={C.paper} length={HOOK}>
      <Blobs />
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 36, opacity: out }}>
        <Text size={44} at={4}>Sending money with crypto still starts like this:</Text>
        <div style={{ display: "flex", gap: 30 }}>
          {pains.map((t, i) => {
            const cross = interpolate(frame, [70 + i * 22, 84 + i * 22], [0, 1], clamp);
            return (
              <Rise key={t} at={14 + i * 12}>
                <Card bg={[C.butter, C.lavender, C.mint][i]} style={{ width: 470, textAlign: "center", position: "relative" }}>
                  <div style={{ fontFamily: display, fontSize: 36, opacity: 1 - cross * 0.55 }}>{t}</div>
                  <div style={{ position: "absolute", left: 40, right: 40, top: "50%", height: 9, borderRadius: 9, background: C.heart, transform: `scaleX(${cross}) rotate(-4deg)`, transformOrigin: "left" }} />
                </Card>
              </Rise>
            );
          })}
        </div>
      </div>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 26, opacity: Math.min(1, tag * 1.5) }}>
        <div style={{ transform: `scale(${tag})` }}><Mochi mood="joy" size={190} /></div>
        <div style={{ fontFamily: display, fontSize: 104, textAlign: "center", lineHeight: 1.1, transform: `translateY(${(1 - tag) * 30}px)` }}>Pay anyone by name,<br />with your face.</div>
        <Rise at={200}><Pill bg={C.mint} size={32}>tapname · live on QIE mainnet</Pill></Rise>
      </div>
    </Scene>
  );
}

// ───────────────────────── 2. the magic ─────────────────────────
export const MAGIC = 720;
export function Magic() {
  const frame = useCurrentFrame();
  const steps: [number, string, string, string][] = [
    [0, "live-momo.png", "Open someone's page", "A name is all you need. No address to copy."],
    [105, "mainnet-pay.png", "Tap an amount and smile", "Face ID makes your account. Nothing to install."],
    [300, "mainnet-trial-offer.png", "New here? Try it on us", "We put $1.10 in a newcomer's account, once."],
    [450, "mainnet-trial-paid.png", "Paid. Receipt on the chain.", "No wallet app. No secret words. No gas."],
  ];
  const now = steps.reduce((n, s, i) => (frame >= s[0] ? i : n), 0);
  return (
    <Scene bg={C.pinkSoft} length={MAGIC}>
      <Blobs colors={[C.butter, C.mint, C.lavender]} />
      <div style={{ position: "absolute", left: 110, top: 110, width: 900 }}>
        <Rise at={4}><Pill bg={C.butter} rotate={-2}>how it feels</Pill></Rise>
        <Heading size={76} at={10} style={{ marginTop: 26 }}>One smile to pay.</Heading>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: 44 }}>
          {steps.map((s, i) => {
            const on = i === now;
            const seen = frame >= s[0];
            return (
              <div key={s[2]} style={{ opacity: seen ? 1 : 0.28, transform: `translateX(${on ? 14 : 0}px)`, transition: "none" }}>
                <Card bg={on ? C.white : C.paper} style={{ padding: "20px 28px", display: "flex", gap: 22, alignItems: "center", boxShadow: on ? `0 9px 0 ${C.ink}` : `0 4px 0 ${C.ink}` }}>
                  <span style={{ fontFamily: display, fontSize: 34, width: 62, height: 62, borderRadius: 20, border: `3px solid ${C.ink}`, background: on ? C.pink : C.butter, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
                  <div>
                    <div style={{ fontFamily: display, fontSize: 34 }}>{s[2]}</div>
                    <div style={{ fontSize: 25, fontWeight: 700, color: C.muted }}>{s[3]}</div>
                  </div>
                </Card>
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ position: "absolute", right: 210, top: 96 }}>
        {steps.map((s, i) => {
          const end = steps[i + 1]?.[0] ?? MAGIC;
          if (frame < s[0] || frame >= end + 8) return null;
          const fade = interpolate(frame, [end - 6, end + 8], [1, 0], clamp);
          return <div key={s[1]} style={{ position: "absolute", right: 0, top: 0, opacity: fade }}><P shot={s[1]} at={s[0]} length={end - s[0]} from={0} to={i === 3 ? 0.42 : i === 0 ? 0.35 : 0.5} height={890} /></div>;
        })}
      </div>
      <Source>Real screens from tapname.vercel.app, on QIE mainnet.</Source>
    </Scene>
  );
}

// ───────────────────────── 3. the proof ─────────────────────────
export const PROOF = 540;
export function Proof() {
  const stats: [string, string, string][] = [["1%", "one fee, fixed forever", C.mint], ["0 QIE", "ever held by our checkout", C.butter], ["9", "contracts, source verified", C.lavender], ["none", "owner, pause or upgrade where money moves", C.pinkSoft]];
  return (
    <Scene bg={C.paper} length={PROOF}>
      <div style={{ position: "absolute", left: 90, top: 70 }}>
        <Rise at={4}><Pill bg={C.mint} rotate={-2}>do not trust us. check.</Pill></Rise>
        <Heading size={64} at={10} style={{ marginTop: 20 }}>Every payment is on the QIE explorer.</Heading>
      </div>
      <div style={{ position: "absolute", left: 90, top: 270 }}><Browser shot="explorer-tx.png" width={1090} at={20} url="mainnet.qie.digital/tx/0x2770…03ad" /></div>
      {([["Success", 700, 578, 60], ["Confirmed in 3.6 seconds", 800, 690, 95], ["Gas $0.00036, paid by us", 700, 838, 130]] as [string, number, number, number][]).map(([t, x, y, at]) => (
        <div key={t} style={{ position: "absolute", left: x, top: y }}><Rise at={at}><Pill bg={C.pink} size={26} rotate={-3}>{t}</Pill></Rise></div>
      ))}
      <div style={{ position: "absolute", right: 90, top: 250, width: 590, display: "flex", flexDirection: "column", gap: 22 }}>
        {stats.map(([n, t, bg], i) => (
          <Rise key={t} at={[170, 255, 320, 365][i]}>
            <Card bg={bg} style={{ display: "flex", alignItems: "center", gap: 24, padding: "18px 28px" }}>
              <span style={{ fontFamily: display, fontSize: 54, minWidth: 200, whiteSpace: "nowrap" }}>{n}</span>
              <span style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.25 }}>{t}</span>
            </Card>
          </Rise>
        ))}
      </div>
      <Source>A real payment: a new passkey account paid a page, and our relayer paid the gas.</Source>
    </Scene>
  );
}

// ───────────────────────── 4. the feature tour ─────────────────────────
export const CHAPTER = 240;
export const CHAPTERS: { title: string; bg: string; points: string[]; shots: string[] }[] = [
  { title: "Your page", bg: C.butter, points: ["Claim a name in seconds", "Add blocks: links, tips, shop, club", "Themes, share link and QR code"], shots: ["14-builder.png", "13-add-block.png", "16-look.png", "17-share.png"] },
  { title: "Get support", bg: C.pinkSoft, points: ["Treat jar and goals", "Thank-you wall", "Supporter levels and streaks", "Stamp card for regulars"], shots: ["41-page-goal.png", "44-public-wall.png", "141-standing.png", "150-stamp-full.png"] },
  { title: "Sell things", bg: C.mint, points: ["Files, links and licence keys", "Courses with lessons", "Discount codes and order extras", "Splits and affiliates, paid at once"], shots: ["51-page-products.png", "211-course.png", "71-code-applied.png", "100-shares.png"] },
  { title: "Run a club", bg: C.lavender, points: ["Monthly seats with limits", "Posts for members only", "A board where your people talk"], shots: ["81-page-club.png", "84-club-member.png", "221-board.png"] },
  { title: "Bookings and questions", bg: C.sky, points: ["Money held by a contract with no owner", "Paid out when you deliver", "Refunded by itself if you do not"], shots: ["91-book.png", "93-deal-held.png", "96-answer-ready.png"] },
  { title: "Events and campaigns", bg: C.butter, points: ["Free and paid tickets", "Check-in at the door", "All-or-nothing funding", "Miss the goal: everyone is refunded"], shots: ["111-event.png", "113-checkin.png", "202-campaign-funded.png", "203-campaign-missed.png"] },
  { title: "Money between people", bg: C.pinkSoft, points: ["Pay or request by name", "Money links for people not here yet", "Shared costs, settled for real", "Pay many at once, or over time"], shots: ["23-send.png", "30-link-made.png", "181-group-settled.png", "196-payouts-paid.png"] },
  { title: "Any way to pay", bg: C.mint, points: ["Face ID, with gas on us", "QIE Wallet", "Dollars (QUSDC), swapped inside the payment", "Trial money for newcomers"], shots: ["mainnet-pay.png", "262-wallet-pay.png", "301-pay-with-qusdc.png", "290-trial-offer.png"] },
  { title: "For developers", bg: C.lavender, points: ["Hosted checkout by link", "Public API and signed webhooks", "A one-file kit", "Statistics for every page"], shots: ["191-checkout.png", "live-developers.png", "170-stats.png"] },
];
export function Chapter({ index }: { index: number }) {
  const c = CHAPTERS[index];
  return (
    <Scene bg={c.bg} length={CHAPTER}>
      <div style={{ position: "absolute", left: 90, top: 150, width: 640 }}>
        <Rise at={2}><Pill bg={C.white} size={26}>{index + 1} of {CHAPTERS.length}</Pill></Rise>
        <Heading size={78} at={6} style={{ marginTop: 22 }}>{c.title}</Heading>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 34 }}>
          {c.points.map((t, i) => (
            <Rise key={t} at={22 + i * 14}>
              <div style={{ display: "flex", gap: 16, alignItems: "flex-start", fontSize: 33, fontWeight: 900, lineHeight: 1.3 }}>
                <span style={{ width: 22, height: 22, marginTop: 11, borderRadius: 8, background: C.heart, border: `3px solid ${C.ink}`, flexShrink: 0 }} />
                {t}
              </div>
            </Rise>
          ))}
        </div>
      </div>
      <div style={{ position: "absolute", left: 760, right: 50, top: 150, display: "flex", gap: 22, justifyContent: "center", alignItems: "flex-start" }}>
        {c.shots.map((s, i) => (
          <div key={s} style={{ marginTop: i % 2 ? 90 : 0 }}>
            <P shot={s} at={12 + i * 16} length={CHAPTER - 30} from={0} to={0.55} height={c.shots.length > 3 ? 540 : 740} tilt={i % 2 ? 1.5 : -1.5} />
          </div>
        ))}
      </div>
      <Source>Real screens, captured on our test copy of QIE mainnet.</Source>
    </Scene>
  );
}

// ───────────────────────── 5. how it works ─────────────────────────
export const HOW = 540;
export function How() {
  const frame = useCurrentFrame();
  const boxes: [string, string, string][] = [["Your face", "Face ID makes a passkey that never leaves your device", C.pinkSoft], ["Your account", "The passkey is the owner, checked by QIE's own P-256 check", C.butter], ["Checkout", "Looks the name up again, takes 1%, keeps nothing", C.mint], ["The owner", "Paid in the same transaction, with a numbered receipt", C.lavender]];
  const pieces = [".qie names (QIE ID)", "P-256 check at 0x100", "QIE price oracle", "QUSDC", "QIEDEX", "QIE Wallet"];
  return (
    <Scene bg={C.paper} length={HOW}>
      <div style={{ position: "absolute", left: 90, top: 70 }}>
        <Rise at={4}><Pill bg={C.lavender} rotate={-2}>how it works</Pill></Rise>
        <Heading size={64} at={10} style={{ marginTop: 20 }}>One step from your face to their pocket.</Heading>
      </div>
      <div style={{ position: "absolute", left: 90, right: 90, top: 330, display: "flex", alignItems: "stretch", gap: 0 }}>
        {boxes.map(([t, d, bg], i) => {
          const arrow = interpolate(frame, [70 + i * 50, 95 + i * 50], [0, 1], clamp);
          return (
            <div key={t} style={{ display: "flex", alignItems: "center", flex: 1 }}>
              <Rise at={30 + i * 50} style={{ flex: 1 }}>
                <Card bg={bg} style={{ height: 300, padding: "26px 26px" }}>
                  <div style={{ fontFamily: display, fontSize: 40 }}>{t}</div>
                  <div style={{ fontSize: 25, fontWeight: 700, lineHeight: 1.4, marginTop: 14 }}>{d}</div>
                </Card>
              </Rise>
              {i < boxes.length - 1 && <div style={{ width: 62, height: 10, borderRadius: 9, margin: "0 6px", background: C.ink, transform: `scaleX(${arrow})`, transformOrigin: "left" }} />}
            </div>
          );
        })}
      </div>
      <div style={{ position: "absolute", left: 90, right: 90, top: 740 }}>
        <Text size={30} at={250}>Built on QIE's own pieces:</Text>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 20 }}>
          {pieces.map((t, i) => <Rise key={t} at={268 + i * 12}><Pill bg={[C.mint, C.butter, C.pinkSoft, C.lavender, C.sky, C.mint][i]} size={28}>{t}</Pill></Rise>)}
        </div>
      </div>
    </Scene>
  );
}

// ───────────────────────── 6. try to break it ─────────────────────────
export const BREAK = 450;
export function Break() {
  const tries: [string, string][] = [["Swap the receiver of a name payment", "refused: PayeeChanged"], ["Park money inside the checkout", "refused: OnlyRouter"], ["Ask the checkout for its owner", "refused: there is none"]];
  return (
    <Scene bg={C.butter} length={BREAK}>
      <div style={{ position: "absolute", left: 90, top: 80, width: 1150 }}>
        <Rise at={4}><Pill bg={C.white} rotate={-2}>we attack it ourselves</Pill></Rise>
        <Heading size={62} at={10} style={{ marginTop: 20 }}>Three attacks on the live checkout, every time the proof page loads.</Heading>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 34 }}>
          {tries.map(([t, r], i) => (
            <Rise key={t} at={50 + i * 40}>
              <Card style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "20px 28px" }}>
                <span style={{ fontSize: 30, fontWeight: 900 }}>{t}</span>
                <Rise at={80 + i * 40}><Pill bg={C.mint} size={24} rotate={-2}>{r}</Pill></Rise>
              </Card>
            </Rise>
          ))}
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: 34 }}>
          {["125 contract tests", "76 of 76 safeguards caught", "2 independent reviews"].map((t, i) => <Rise key={t} at={230 + i * 22}><Pill bg={C.pinkSoft} size={27}>{t}</Pill></Rise>)}
        </div>
      </div>
      <div style={{ position: "absolute", right: 130, top: 100 }}><P shot="live-proof.png" at={20} from={0.16} to={0.36} length={BREAK - 40} height={880} tilt={2} /></div>
      <Source>tapname.vercel.app/proof, with commands anyone can run.</Source>
    </Scene>
  );
}

// ───────────────────────── 7. business and vision ─────────────────────────
export const VISION = 390;
export function Vision() {
  return (
    <Scene bg={C.lavender} length={VISION}>
      <Blobs colors={[C.butter, C.pinkSoft, C.mint]} />
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 30, padding: "0 140px", textAlign: "center" }}>
        <Rise at={4}><Pill bg={C.white} rotate={-2}>the business</Pill></Rise>
        <Heading size={84} at={12}>1% inside every payment.</Heading>
        <Text size={38} at={40}>No balances to hold. No card networks. No monthly plan.</Text>
        <div style={{ display: "flex", gap: 26, marginTop: 26 }}>
          {[["A tip jar", C.butter], ["A shop", C.mint], ["A club", C.pinkSoft], ["A paycheque", C.sky]].map(([t, bg], i) => <Rise key={t} at={110 + i * 18}><Card bg={bg} style={{ fontFamily: display, fontSize: 40, padding: "24px 38px" }}>{t}</Card></Rise>)}
        </div>
        <Text size={40} at={205} style={{ marginTop: 10 }}>Every .qie name becomes a place to be paid.</Text>
      </div>
    </Scene>
  );
}

// ───────────────────────── 8. the close ─────────────────────────
export const CLOSE = 270;
export function Close() {
  const p = usePop(6);
  return (
    <Scene bg={C.pinkSoft} length={CLOSE}>
      <Blobs colors={[C.butter, C.mint, C.lavender]} />
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 24, textAlign: "center" }}>
        <div style={{ transform: `scale(${p})` }}><Mochi mood="love" size={200} /></div>
        <Heading size={92} at={14}>tapname</Heading>
        <Text size={42} at={30}>Pay anyone by name, with your face.</Text>
        <Rise at={60}><Pill bg={C.white} size={40}>tapname.vercel.app</Pill></Rise>
        <Text size={28} at={90} style={{ color: C.muted }}>Live on QIE mainnet · open source at github.com/xaorao/tapname</Text>
        <Text size={28} at={120} style={{ color: C.muted }}>Built for creators, small shops and friends.</Text>
      </div>
    </Scene>
  );
}
