import json, sys, os
import soundfile as sf
from kokoro_onnx import Kokoro

LINES = {
 "hook": "Sending money with crypto still means a wallet app, twelve secret words, and gas. Tapname changes that. Pay anyone by name, with your face.",
 "magic": "Open someone's page. A name is all you need. Tap an amount, and smile. Face I D creates your account, right in the browser. Nothing to install, and nothing to write down. If you are new, we put a dollar ten in your account so you can try it. And you are done. The money reaches its owner in the same step, and you never pay gas.",
 "proof": "Don't trust us. Check. Every payment is a public receipt on the Q I E explorer. Our fee is one percent, fixed forever. Our checkout never holds money. All nine contracts are verified, and none that touches a payment has an owner.",
 "c0": "Your page. Claim a name, add blocks for everything you offer, pick a look, and share one link.",
 "c1": "Get support, with a treat jar, goals, a thank you wall, supporter levels, and a stamp card.",
 "c2": "Sell things. Files, licence keys and courses, with discount codes, and splits paid at once.",
 "c3": "Run a club, with monthly seats, posts for members only, and a board for your people.",
 "c4": "Take bookings and paid questions. The money is held by a contract, and comes back if you don't deliver.",
 "c5": "Host events with tickets checked at the door, and campaigns that refund everyone if the goal is missed.",
 "c6": "Between people: pay or request by name, send money links, settle shared costs, or pay over time.",
 "c7": "Pay any way you like. Face I D, Q I E Wallet, or dollars, swapped inside the payment.",
 "c8": "And for developers: a hosted checkout, an A P I, signed webhooks, and a one file kit.",
 "how": "Here is how it works. Your face unlocks a passkey. That passkey owns your account on the chain, checked by Q I E's own signature check. The checkout looks the name up again, takes one percent, and pays the owner in the same transaction.",
 "break": "We attack it ourselves. Every time the proof page loads, it tries three attacks on the live checkout. All three are refused. Behind that are one hundred and twenty five tests, and two independent reviews.",
 "vision": "The business is simple. One percent, inside every payment, with no balances to hold. Our vision: every dot Q I E name becomes a place to be paid.",
 "close": "Tapname. Pay anyone by name, with your face. Live on Q I E mainnet today.",
}
voice = sys.argv[1] if len(sys.argv) > 1 else "af_heart"
k = Kokoro("models/kokoro-v1.0.onnx", "models/voices-v1.0.bin")
out = "../public/voice"; os.makedirs(out, exist_ok=True)
dur = {}
for name, text in LINES.items():
    samples, sr = k.create(text, voice=voice, speed=1.0, lang="en-us")
    sf.write(f"{out}/{name}.wav", samples, sr)
    dur[name] = round(len(samples) / sr, 2)
json.dump(dur, open("../src/voice.json", "w"), indent=1)
print(voice, dur, "total", round(sum(dur.values()), 1))
