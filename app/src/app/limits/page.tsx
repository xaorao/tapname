import type { Metadata } from "next";
import { DocCard, DocPage } from "@/components/DocPage";

export const metadata: Metadata = { title: "Good to know" };

export default function Limits() {
  return (
    <DocPage jp="しっておくこと" title="Good to know before you start" lede="How your account, your money and your privacy work here, in plain words.">
      <DocCard title="Losing your only key loses the account" tint="bg-butter">
        <p>Your account is opened by a passkey on your device. If you lose every device that holds one, and you never added a spare passkey or a backup wallet, nobody can open the account. We cannot reset it, because we never had a key.</p>
        <p>Most phones keep passkeys in the maker&apos;s cloud, which covers a lost phone for most people. Add a spare from the Me tab anyway.</p>
      </DocCard>
      <DocCard title="No card payments yet">
        <p>No card service sells QIE today; six were checked. Money gets in by a transfer from an exchange or wallet, or from a friend who sends it to your account.</p>
      </DocCard>
      <DocCard title="Payments are public">
        <p>Who paid whom, how much and when is on the QIE chain for anyone to read. Notes are kept off the chain; only a scrambled fingerprint of a note is public.</p>
      </DocCard>
      <DocCard title="Dollar figures are estimates">
        <p>You pay in QIE. The dollar value comes from a price feed that can be hours old, or from the exchange pool when the feed is stale. The QIE amount you approve is exact; the dollar figure beside it is not.</p>
      </DocCard>
      <DocCard title="No refunds by us, no chargebacks">
        <p>A payment goes to the other person in the same step and cannot be pulled back by us or by you. Only the person you paid can send it back.</p>
      </DocCard>
      <DocCard title="The code has not been audited by an outside firm">
        <p>The payment contracts are small, have no owner, and are tested against a copy of the real chain with hostile cases. Before they went live they were read twice by independent reviewers, who found flaws that were then fixed. They have not had a paid audit by an outside firm. Keep amounts small until one is done.</p>
      </DocCard>
      <DocCard title="Our servers can go down; your money cannot go with them">
        <p>Pages, notes and lists live on our servers. Money and receipts live on the chain. If we vanish, your balance and every receipt are still there and still yours. Your page would not be.</p>
      </DocCard>
      <DocCard title="We pay the network fee, within limits">
        <p>The relayer pays gas for payments through our checkout, for managing your keys and for sending your own money out. It has hourly and daily limits per account. It can never move your money: it only delivers a request you approved, and any change to that request breaks your approval.</p>
      </DocCard>
      <DocCard title="Held money has rules, not a referee">
        <p>Bookings, paid questions, campaigns and payments over time are held by contracts with no owner. Clocks and totals fixed at the start decide where the money goes. Nobody, including us, can settle a disagreement or reverse an outcome.</p>
      </DocCard>
      <DocCard title="A funded campaign is not a delivered promise">
        <p>If a campaign reaches its goal, the creator gets the money. Nothing holds it back until they deliver. A creator can also pledge to their own campaign from another account to reach the goal. Every pledge is public, so you can look before you back.</p>
      </DocCard>
      <DocCard title="Some limits are kept by our server, not the chain">
        <p>Booking times, club seats, event places and limited products are counted by our server. The last one is held for a few minutes for the first person who starts paying, and anyone else is told it was taken before they pay. Someone paying from their own QIE Wallet does not pass through that check, so they and another payer reaching the last place in the same instant could both get it. The money itself is never affected.</p>
      </DocCard>
      <DocCard title="Nothing renews by itself">
        <p>There are no automatic monthly charges. A membership runs for the months paid for and then ends unless the member pays again. We send no reminders yet: there are no emails or push messages. Payments to you show in the app as they arrive.</p>
      </DocCard>
      <DocCard title="Words and files you upload are stored as they are">
        <p>Notes, posts, lessons, board messages, files and parcel addresses are kept on our servers in readable form and shown only to the people allowed to see them. They are not encrypted so that only you can read them.</p>
      </DocCard>
      <DocCard title="What we keep about you">
        <p>One cookie keeps you signed in. There are no ads, no analytics and no trackers. Your browser remembers how you sign in and any money links you made. Our server keeps your page, what people send you and the public half of your passkeys; the private half never leaves your device. Your connection&apos;s address is not stored: to limit trial money and network-fee help per connection, and to count page views, we keep only a scrambled fingerprint of it. Traffic passes through Vercel and Cloudflare, which see connection addresses as any host does.</p>
      </DocCard>
      <DocCard title="A real name mark means one thing">
        <p>It means the account owns that .qie name on the chain right now. It does not mean we checked who the person is.</p>
      </DocCard>
      <DocCard title="A verified person mark is QIE's word, not ours">
        <p>It means QIE Pass told us, within the last hour, that a checked person holds that account. QIE did the checking. We never see their documents and do not know who they are. If the QIE Pass service cannot be reached, the mark is simply not shown; a missing mark does not mean someone failed a check. This mark is switched on only once we hold QIE Pass partner keys.</p>
      </DocCard>
      <DocCard title="Being paid in dollars">
        <p>A page can ask to be paid in dollars (QUSDC). A payer who has QIE has it changed into the exact dollars on QIE&apos;s own exchange inside the same payment, up to $20; above that, the payment is in QIE. Your dollars show in Money, and Send can pay or send them, including every last one.</p>
      </DocCard>
      <DocCard title="Leaving">
        <p>You can delete your page from the Me tab. Its blocks, files, codes, orders received and notes are removed, and the name becomes free. Your account on the chain, every coin in it and your keys stay yours, so you can still sign in and send everything out. While a booking, question or campaign still holds money for your page, it waits until that has settled.</p>
      </DocCard>
      <DocCard title="Paying with a wallet is a little different">
        <p>Someone who signs in with QIE Wallet pays from their own wallet and pays their own network fee, a tiny fraction of a cent. Their wallet asks once for each payment, so a purchase made of several parts can stop part-way; the parts already paid stay paid and are shown.</p>
      </DocCard>
    </DocPage>
  );
}
