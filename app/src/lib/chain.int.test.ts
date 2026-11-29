import { describe, expect, it, vi } from "vitest";

/** If the first RPC endpoint is dead, reads move to the next one. QIE's own endpoints do go down. */
describe("RPC failover", () => {
  it("reads through the second endpoint when the first refuses connections", async () => {
    vi.stubEnv("NEXT_PUBLIC_RPC_URLS", "http://127.0.0.1:9,http://127.0.0.1:8545");
    vi.resetModules();
    const { publicClient } = await import("./chain");
    const { RPC_URLS } = await import("./config");
    expect(RPC_URLS[0]).toBe("http://127.0.0.1:9");
    expect(await publicClient.getChainId()).toBe(1990);
    expect(await publicClient.getBlockNumber()).toBeGreaterThan(0n);
    vi.unstubAllEnvs();
  });
});
