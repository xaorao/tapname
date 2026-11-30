import { execSync } from "node:child_process";
import { proof } from "./lib.mjs";
const R = "https://rpc1mainnet.qie.digital", C = "0xB61f4Bdd45853bbC91D8E1d20B3708385786275C";
const run = (cmd) => { try { return { ok: true, out: execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim() }; } catch (e) { return { ok: false, out: (e.stderr || e.message).trim().split("\n").pop() }; } };
const checks = [
  ["read receipt 2 from the chain", `cast call 0x144057B2d1345ad99DC5AdCEdcF10d454B151347 'get(uint256)((address,address,address,address,uint128,uint128,uint64,bytes32))' 2 --rpc-url ${R}`, (r) => r.ok && /5930000000000000000/.test(r.out) && /59300000000000000/.test(r.out)],
  ["checkout holds nothing", `cast balance ${C} --rpc-url ${R}`, (r) => r.ok && r.out === "0"],
  ["fee is 100 basis points", `cast call ${C} 'feeBps()(uint256)' --rpc-url ${R}`, (r) => r.ok && r.out.startsWith("100")],
  ["owner() reverts: there is no owner", `cast call ${C} 'owner()(address)' --rpc-url ${R}`, (r) => !r.ok && /revert/.test(r.out)],
  ["sending money straight in is refused (OnlyRouter)", `cast call ${C} --value 0.01ether --from 0x000000000000000000000000000000000000dEaD --rpc-url ${R}`, (r) => !r.ok && /0x9e41bdd7/.test(r.out)],
  ["swapping the receiver is refused (PayeeChanged)", `cast call ${C} "payNative((string,address,bytes32,bytes32,address))" "(anish,0x000000000000000000000000000000000000dEaD,0x0000000000000000000000000000000000000000000000000000000000000000,0x0000000000000000000000000000000000000000000000000000000000000000,0x0000000000000000000000000000000000000000)" --value 0.01ether --from 0x000000000000000000000000000000000000dEaD --rpc-url ${R}`, (r) => !r.ok && /0x2053f52c/.test(r.out)],
];
for (const [action, cmd, good] of checks) {
  const r = run(cmd);
  proof({ level: "P0", action: `JUDGE.md: ${action}`, persona: "judge (terminal)", size: "-", theme: "-", verdict: good(r) ? "PASS" : "FAIL", note: r.out.slice(0, 160) });
}
