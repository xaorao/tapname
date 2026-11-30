import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getAddress, zeroAddress } from "viem";
import { describe, expect, it } from "vitest";
import { movesFromTrace, type TraceCall } from "./trace";

// Real traces of QIE mainnet transactions made during the human QA run.
const load = (n: string) => JSON.parse(readFileSync(join(__dirname, "fixtures", `trace-${n}.json`), "utf8")) as TraceCall;
const QUSDC = getAddress("0x3F43DA82eC9A4f5285F10FaF1F26EcA7319E5DA5");
const creator = getAddress("0xad169b5486e76c6e036868fdba0814103bab952d");
const fan = getAddress("0x51976d072bc048c073699adff464e5028fb7625a");
const checkout = getAddress("0xb61f4bdd45853bbc91d8e1d20b3708385786275c");
const escrow = getAddress("0xb2d2afb83db1c0a46571868b197a1d2a9a3e1e7b");
const fees = getAddress("0xd87be887d2c788c32a8c1427bb4fac48c8d001f8");
const relayer = getAddress("0xe662abc130406c56481ddbbd9c67d5eda3e1857e");
const qie = (s: string) => BigInt(Math.round(Number(s) * 1e6)) * 10n ** 12n;

describe("moves read from a traced transaction", () => {
  it("a plain send between two accounts, relayed by us", () => {
    const m = movesFromTrace(load("send"), [QUSDC]);
    expect(m.filter((x) => x.from === creator)).toEqual([{ idx: 0, from: creator, to: fan, token: zeroAddress, amount: qie("2.9304") }]);
    expect(m.some((x) => x.to === relayer)).toBe(true); // the gas refund to our relayer is a move too, between our own addresses
  });

  it("a checkout payment: in from the payer, out to the owner and the fee", () => {
    const m = movesFromTrace(load("pay"), [QUSDC]).filter((x) => x.to !== relayer);
    expect(m).toEqual([
      { idx: 0, from: fan, to: checkout, token: zeroAddress, amount: qie("2.96") },
      { idx: 1, from: checkout, to: fees, token: zeroAddress, amount: qie("0.0296") },
      { idx: 2, from: checkout, to: creator, token: zeroAddress, amount: qie("2.9304") },
    ]);
  });

  it("money put in the locked box, and later released to the seller", () => {
    expect(movesFromTrace(load("escrow-open"), [QUSDC]).filter((x) => x.to !== relayer)).toEqual([{ idx: 0, from: fan, to: escrow, token: zeroAddress, amount: qie("2.96") }]);
    const out = movesFromTrace(load("escrow-release"), [QUSDC]).filter((x) => x.to !== relayer);
    expect(out.map((x) => [x.from, x.to, x.amount])).toEqual([[escrow, creator, qie("2.9304")], [escrow, fees, qie("0.0296")]]);
  });

  it("a failed call moves nothing, nor anything inside it", () => {
    const trace: TraceCall = {
      type: "CALL", from: fan, to: escrow, value: "0x0", calls: [
        { type: "CALL", from: escrow, to: creator, value: "0x10", error: "execution reverted", calls: [{ type: "CALL", from: creator, to: fan, value: "0x5" }] },
        { type: "DELEGATECALL", from: escrow, to: checkout, value: "0x99" },
        { type: "CALL", from: escrow, to: fan, value: "0x7" },
      ],
    };
    expect(movesFromTrace(trace, [QUSDC])).toEqual([{ idx: 0, from: escrow, to: fan, token: zeroAddress, amount: 7n }]);
  });

  it("QUSDC moved by transfer and transferFrom", () => {
    const transfer = "0xa9059cbb" + fan.slice(2).toLowerCase().padStart(64, "0") + (1_500_000n).toString(16).padStart(64, "0");
    const transferFrom = "0x23b872dd" + fan.slice(2).toLowerCase().padStart(64, "0") + creator.slice(2).toLowerCase().padStart(64, "0") + (500_000n).toString(16).padStart(64, "0");
    const trace: TraceCall = { type: "CALL", from: relayer, to: creator, calls: [
      { type: "CALL", from: creator, to: QUSDC, input: transfer },
      { type: "CALL", from: checkout, to: QUSDC, input: transferFrom },
    ] };
    expect(movesFromTrace(trace, [QUSDC])).toEqual([
      { idx: 0, from: creator, to: fan, token: QUSDC, amount: 1_500_000n },
      { idx: 1, from: fan, to: creator, token: QUSDC, amount: 500_000n },
    ]);
  });
});
