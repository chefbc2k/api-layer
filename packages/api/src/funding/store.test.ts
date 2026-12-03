import { describe, expect, it, vi } from "vitest";
import { FundingStore, type FundingAttempt, type FundingQuoteInsert } from "./store.js";

const quote: FundingQuoteInsert["quote"] = {
  paymentTotal: "10.50",
  paymentSubtotal: "10",
  paymentCurrency: "USD",
  purchaseAmount: "10.000001",
  purchaseCurrency: "USDC",
  destinationAddress: "0x00000000000000000000000000000000000000aa",
  destinationNetwork: "base",
  fees: [{ type: "NETWORK", amount: "0.50", currency: "USD" }],
};

function attempt(fingerprint = "fingerprint"): FundingAttempt {
  return {
    id: "attempt-id",
    user_id: "owner",
    kind: "hosted",
    fingerprint,
    wallet_address: "0x00000000000000000000000000000000000000aa",
    chain_id: "8453",
    sandbox: true,
    state: "creating",
    provider_order_id: null,
    provider_status: null,
    checkout_ciphertext: null,
    checkout_expires_at: null,
    created_at: new Date("2026-01-01T00:00:00.000Z"),
  };
}

describe("FundingStore ownership and idempotency boundary", () => {
  it("normalizes quote identity fields and serializes the provider quote", async () => {
    const expiresAt = new Date("2026-01-01T00:01:00.000Z");
    const query = vi.fn().mockResolvedValue({ rows: [{ id: "quote-id", expires_at: expiresAt }], rowCount: 1 });
    const store = new FundingStore({ query } as never);

    await expect(store.insertQuote({
      userId: "owner",
      wallet: "0x00000000000000000000000000000000000000AA",
      chainId: 8453,
      token: "0x00000000000000000000000000000000000000BB",
      paymentMethod: "GUEST_CHECKOUT_APPLE_PAY",
      requestAmount: "10.50",
      amountKind: "payment",
      sandbox: true,
      quote,
    })).resolves.toEqual({ id: "quote-id", expiresAt: expiresAt.toISOString() });

    expect(query.mock.calls[0][1]).toEqual([
      "owner", "0x00000000000000000000000000000000000000aa", 8453,
      "0x00000000000000000000000000000000000000bb", "GUEST_CHECKOUT_APPLE_PAY", "10.50", "payment", true, JSON.stringify(quote),
    ]);
  });

  it("returns only owner-scoped quote records and treats expired or foreign quotes as absent", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ quote }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ wallet_address: "wallet", quote }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const store = new FundingStore({ query } as never);

    await expect(store.getQuote("quote-id", "owner")).resolves.toEqual(quote);
    await expect(store.getQuote("quote-id", "other-owner")).resolves.toBeNull();
    await expect(store.getQuoteRecord("quote-id", "owner")).resolves.toMatchObject({ wallet_address: "wallet", quote });
    await expect(store.getQuoteRecord("quote-id", "other-owner")).resolves.toBeNull();
  });

  it("finds existing owner attempts and returns null when none match", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [attempt()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const store = new FundingStore({ query } as never);

    await expect(store.findAttempt("owner", "hosted", "key-1")).resolves.toEqual(attempt());
    await expect(store.findAttempt("other-owner", "hosted", "key-1")).resolves.toBeNull();
  });

  it("creates an attempt with normalized identity and a sandbox-scoped provider reference", async () => {
    const created = attempt();
    const query = vi.fn().mockResolvedValue({ rows: [created], rowCount: 1 });
    const store = new FundingStore({ query } as never);

    await expect(store.beginAttempt({
      userId: "owner", kind: "hosted", key: "key-1", fingerprint: "fingerprint", wallet: "0x00000000000000000000000000000000000000AA", chainId: 8453, sandbox: true,
    })).resolves.toEqual({ created: true, attempt: created });

    const [, params] = query.mock.calls[0];
    expect(params.slice(0, 8)).toEqual(["owner", "hosted", "key-1", "fingerprint", null, "0x00000000000000000000000000000000000000aa", 8453, true]);
    expect(params[8]).toMatch(/^[0-9a-f-]{36}$/u);
    expect(params[9]).toBe(`sandbox-${String(params[8]).replaceAll("-", "")}`);
  });

  it("returns an idempotent attempt, rejects changed fingerprints, and rejects unresolved conflicts", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [attempt()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [attempt("different")], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const store = new FundingStore({ query } as never);
    const input = { userId: "owner", kind: "hosted" as const, key: "key-1", fingerprint: "fingerprint", wallet: "wallet", chainId: 8453, sandbox: false };

    await expect(store.beginAttempt(input)).resolves.toEqual({ created: false, attempt: attempt() });
    await expect(store.beginAttempt(input)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("different checkout") });
    await expect(store.beginAttempt(input)).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("unresolved funding attempt") });
  });

  it("maps a PostgreSQL uniqueness race to a safe conflict", async () => {
    const query = vi.fn().mockRejectedValue(Object.assign(new Error("private unique detail"), { code: "23505" }));
    const store = new FundingStore({ query } as never);

    await expect(store.beginAttempt({
      userId: "owner", kind: "hosted", key: "key-1", fingerprint: "fingerprint", wallet: "wallet", chainId: 8453, sandbox: false,
    })).rejects.toMatchObject({ statusCode: 409, message: expect.stringContaining("Another checkout") });
  });

  it("completes only an eligible owner attempt and rejects a missing readback", async () => {
    const ready = { ...attempt(), state: "ready" as const, checkout_ciphertext: "encrypted" };
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [ready], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const store = new FundingStore({ query } as never);

    await expect(store.completeAttempt("attempt-id", "owner", "encrypted", new Date(), "order-id", "PROCESSING", "10000001")).resolves.toEqual(ready);
    await expect(store.completeAttempt("attempt-id", "other-owner", "replacement", new Date())).rejects.toThrow("Funding attempt could not be completed");
  });

  it("keeps uncertainty updates owner-scoped and reads attempts and history for the owner", async () => {
    const existing = attempt();
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [existing], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [existing], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const store = new FundingStore({ query } as never);

    await store.markUncertain("attempt-id", "owner");
    await expect(store.getAttempt("attempt-id", "owner")).resolves.toEqual(existing);
    await expect(store.getAttempt("attempt-id", "other-owner")).resolves.toBeNull();
    await expect(store.history("owner", 10)).resolves.toEqual([existing]);
    await expect(store.history("other-owner", 10, existing.id)).resolves.toEqual([]);
  });
});
