import { describe, expect, it, vi } from "vitest";

import { ensureForkPaymentTokenBalance } from "./local-fork-payment-token-funding.js";

function fixture(overrides: Record<string, unknown> = {}) {
  const balances = new Map<string, bigint>([["funder", 1_000n], ["recipient", 0n]]);
  const simulateMint = vi.fn(async (_recipient: string, _amount: bigint) => undefined);
  const mint = vi.fn(async (recipient: string, amount: bigint) => {
    balances.set(recipient, (balances.get(recipient) ?? 0n) + amount);
    return { status: 1 as const };
  });
  const transferFromFunder = vi.fn(async (recipient: string, amount: bigint) => {
    balances.set("funder", (balances.get("funder") ?? 0n) - amount);
    balances.set(recipient, (balances.get(recipient) ?? 0n) + amount);
    return { status: 1 as const };
  });
  const args = {
    isLoopbackFork: true,
    recipient: "recipient",
    minimumBalance: 101n,
    readBalance: async (account: string) => balances.get(account) ?? 0n,
    simulateMint,
    mint,
    readFunderBalance: async () => balances.get("funder") ?? 0n,
    transferFromFunder,
    ...overrides,
  };
  return { args, balances, simulateMint, mint, transferFromFunder };
}

describe("local-fork payment-token funding", () => {
  it("does not fund a recipient that already meets the requested balance", async () => {
    const f = fixture({ readBalance: async () => 101n });
    await ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]);
    expect(f.simulateMint).not.toHaveBeenCalled();
    expect(f.transferFromFunder).not.toHaveBeenCalled();
  });

  it("refuses funding outside a loopback fork before attempting mint or transfer", async () => {
    const f = fixture({ isLoopbackFork: false });
    await expect(ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]))
      .rejects.toThrow("restricted to an isolated loopback fork");
    expect(f.simulateMint).not.toHaveBeenCalled();
    expect(f.transferFromFunder).not.toHaveBeenCalled();
  });

  it("uses a token's authorized fork mint path and verifies the recipient balance", async () => {
    const f = fixture();
    await ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]);
    expect(f.mint).toHaveBeenCalledWith("recipient", 101n);
    expect(f.balances.get("recipient")).toBe(101n);
    expect(f.transferFromFunder).not.toHaveBeenCalled();
  });

  it("falls back to a funded transfer when the token has no authorized mint method", async () => {
    const f = fixture({ simulateMint: async () => { throw new Error("mint unavailable"); } });
    await ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]);
    expect(f.mint).not.toHaveBeenCalled();
    expect(f.transferFromFunder).toHaveBeenCalledWith("recipient", 101n);
    expect(f.balances.get("recipient")).toBe(101n);
  });

  it("fails clearly when neither an authorized mint nor a funded transfer source exists", async () => {
    const f = fixture({
      simulateMint: async () => { throw new Error("mint unavailable"); },
      readFunderBalance: async () => 0n,
    });
    await expect(ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]))
      .rejects.toThrow("no authorized mint path or sufficient funded transfer source");
    expect(f.transferFromFunder).not.toHaveBeenCalled();
  });

  it("rejects a nominal mint receipt that did not update recipient balance", async () => {
    const f = fixture({ mint: async () => ({ status: 1 as const }) });
    await expect(ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]))
      .rejects.toThrow("mint succeeded without funding");
  });

  it("rejects a failed mint transaction receipt", async () => {
    const f = fixture({ mint: async () => ({ status: 0 as const }) });
    await expect(ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]))
      .rejects.toThrow("payment-token mint transaction failed");
  });

  it("rejects a failed fallback transfer receipt", async () => {
    const f = fixture({
      simulateMint: async () => { throw new Error("mint unavailable"); },
      transferFromFunder: async () => ({ status: 0 as const }),
    });
    await expect(ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]))
      .rejects.toThrow("payment-token funding transfer failed");
  });

  it("rejects a successful transfer receipt that did not fund the recipient", async () => {
    const f = fixture({
      simulateMint: async () => { throw new Error("mint unavailable"); },
      transferFromFunder: async () => ({ status: 1 as const }),
    });
    await expect(ensureForkPaymentTokenBalance(f.args as Parameters<typeof ensureForkPaymentTokenBalance>[0]))
      .rejects.toThrow("transfer did not fund the requested recipient balance");
  });
});
