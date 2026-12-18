import { describe, expect, it, vi } from "vitest";
import { ethers } from "ethers";

import {
  advanceLocalForkPastMarketplaceTradingLock,
  buildMarketplacePurchaseVerifyOutput,
  buildBlockedFundingOutput,
  buildBlockedPurchaseOutput,
  estimateBuyerNativeMinimum,
  extractTxHash,
  paymentClaimCommitmentStorageSlots,
  readPaymentStakingConfig,
  resolveMarketplaceWithdrawalApiKey,
  selectMarketplacePurchaseTarget,
  shouldAttemptMarketplaceRefresh,
} from "./verify-marketplace-purchase-live.js";

describe("verify marketplace purchase live target selection", () => {
  it("derives claimant commitment mapping slots from PaymentStorage", () => {
    const claimant = "0x00000000000000000000000000000000000000aa";
    const paymentStoragePosition = BigInt(ethers.keccak256(ethers.toUtf8Bytes("speak.payment.storage")));
    for (const mappingSlot of [40, 41] as const) {
      const entrySlot = BigInt(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(
        ["address", "uint256"],
        [claimant, paymentStoragePosition + BigInt(mappingSlot)],
      )));
      expect(paymentClaimCommitmentStorageSlots(claimant, mappingSlot)).toEqual({
        commitHash: ethers.toBeHex(entrySlot, 32),
        commitBlock: ethers.toBeHex(entrySlot + 1n, 32),
        revealed: ethers.toBeHex(entrySlot + 2n, 32),
      });
    }
  });

  it("reads the staking configuration from its namespaced PaymentStorage slots", async () => {
    const base = BigInt(ethers.keccak256(ethers.toUtf8Bytes("speak.payment.storage")));
    const provider = {
      getStorage: vi.fn()
        .mockResolvedValueOnce(`0x${"0".repeat(24)}00000000000000000000000000000000000000aa`)
        .mockResolvedValueOnce(ethers.toBeHex(3000n, 32)),
    } as never;
    const result = await readPaymentStakingConfig(provider, "0x0000000000000000000000000000000000000001");

    expect(provider.getStorage).toHaveBeenNthCalledWith(1, "0x0000000000000000000000000000000000000001", ethers.toBeHex(base + 34n, 32));
    expect(provider.getStorage).toHaveBeenNthCalledWith(2, "0x0000000000000000000000000000000000000001", ethers.toBeHex(base + 35n, 32));
    expect(result).toMatchObject({
      stakingFacet: "0x00000000000000000000000000000000000000AA",
      stakingAllocationBps: "3000",
    });
  });

  it("extracts nested withdrawal transaction hashes and rejects malformed values", () => {
    expect(extractTxHash({ withdrawal: { txHash: "0xwithdraw" } })).toBe("0xwithdraw");
    expect(extractTxHash({ withdrawal: { txHash: "withdraw" } })).toBeNull();
    expect(extractTxHash({ withdrawal: null })).toBeNull();
  });

  it("selects the configured withdrawal signer case-insensitively", () => {
    expect(resolveMarketplaceWithdrawalApiKey("0xSELLER", "0xseller", "0xfounder")).toBe("seller-key");
    expect(resolveMarketplaceWithdrawalApiKey("0xFOUNDER", "0xseller", "0xfounder")).toBe("founder-key");
    expect(resolveMarketplaceWithdrawalApiKey("0xunknown", "0xseller", "0xfounder")).toBeNull();
  });

  it("uses the aged fixture only when setup marked it purchase-ready", () => {
    expect(selectMarketplacePurchaseTarget({
      tokenId: "11",
      voiceHash: "0xvoice",
      activeListing: true,
      purchaseReadiness: "purchase-ready",
    }, "0xseller")).toEqual({
      source: "aged-fixture",
      tokenId: "11",
      voiceHash: "0xvoice",
      sellerAddress: "0xseller",
      listing: null,
    });
  });

  it("rejects partial, inactive, or missing setup fixtures", () => {
    expect(selectMarketplacePurchaseTarget({
      tokenId: "12",
      voiceHash: "0xyoung",
      activeListing: true,
      purchaseReadiness: "listed-not-yet-purchase-proven",
    }, "0xseller")).toBeNull();

    expect(selectMarketplacePurchaseTarget({
      tokenId: "13",
      voiceHash: "0xinactive",
      activeListing: false,
      purchaseReadiness: "purchase-ready",
    }, "0xseller")).toBeNull();

    expect(selectMarketplacePurchaseTarget({
      tokenId: null,
      voiceHash: "0xmissing",
      activeListing: true,
      purchaseReadiness: "purchase-ready",
    }, "0xseller")).toBeNull();
  });

  it("skips seller refresh when setup already proved the saved fixture is blocked and inactive", () => {
    expect(shouldAttemptMarketplaceRefresh(null as never)).toBe(true);

    expect(shouldAttemptMarketplaceRefresh({
      tokenId: "13",
      voiceHash: "0xinactive",
      activeListing: false,
      status: "blocked",
      purchaseReadiness: "unverified",
    })).toBe(false);

    expect(shouldAttemptMarketplaceRefresh({
      tokenId: "11",
      voiceHash: "0xvoice",
      activeListing: true,
      status: "partial",
      purchaseReadiness: "listed-not-yet-purchase-proven",
    })).toBe(true);

    expect(shouldAttemptMarketplaceRefresh({
      tokenId: "14",
      voiceHash: "0xyoung",
      activeListing: false,
      status: "partial",
      purchaseReadiness: "unverified",
    })).toBe(false);

    expect(shouldAttemptMarketplaceRefresh({
      tokenId: "15",
      voiceHash: "0xexpired",
      activeListing: true,
      status: "blocked",
      purchaseReadiness: "unverified",
      reason: "listing remains active in readback, but its expiration time has already passed",
    })).toBe(true);
  });

  it("renders a structured blocked report for known gas-funding limits", () => {
    expect(buildBlockedFundingOutput({
      chainId: 84532,
      diamondAddress: "0xdiamond",
      sellerAddress: "0xseller",
      buyerAddress: "0xbuyer",
      fundingWallet: "0xfounder",
      funding: {
        ok: false,
        balance: 100n,
        minimum: 500n,
        missing: 400n,
        fundingWallet: "0xfounder",
        recipient: "0xbuyer",
      },
      target: {
        source: "aged-fixture",
        tokenId: "11",
        voiceHash: "0xvoice",
        sellerAddress: "0xseller",
        listing: null,
      },
    })).toEqual({
      target: {
        source: "aged-fixture",
        chainId: 84532,
        diamond: "0xdiamond",
        tokenId: "11",
        voiceHash: "0xvoice",
      },
      actors: {
        seller: "0xseller",
        buyer: "0xbuyer",
        fundingWallet: "0xfounder",
      },
      classification: "blocked by setup/state",
      failureKind: "environment limitation",
      notes: {
        reason: "buyer lacks enough native gas for live marketplace purchase proof and the configured funding wallet cannot top up the gap",
        requiredMinimumWei: "500",
        buyerBalanceWei: "100",
        missingWei: "400",
        fundingWallet: "0xfounder",
        recipient: "0xbuyer",
      },
    });
  });

  it("marks funding failures as unresolved when no marketplace target was found yet", () => {
    expect(buildBlockedFundingOutput({
      chainId: 84532,
      diamondAddress: "0xdiamond",
      sellerAddress: "0xseller",
      buyerAddress: "0xbuyer",
      fundingWallet: "0xfounder",
      funding: {
        ok: false,
        balance: 100n,
        minimum: 500n,
        missing: 400n,
        fundingWallet: "0xfounder",
        recipient: "0xbuyer",
      },
      target: null,
    })).toMatchObject({
      target: {
        source: "unresolved",
        chainId: 84532,
        diamond: "0xdiamond",
        tokenId: null,
        voiceHash: null,
      },
      actors: {
        seller: "0xseller",
        buyer: "0xbuyer",
        fundingWallet: "0xfounder",
      },
      classification: "blocked by setup/state",
      failureKind: "environment limitation",
    });
  });

  it("wraps marketplace purchase outputs in the shared verify-report shape", () => {
    const output = buildMarketplacePurchaseVerifyOutput({
      classification: "proven working",
      executionResult: "purchase completed",
      actors: ["seller-key", "buyer-key", "read-key"],
      details: {
        target: {
          source: "aged-fixture",
          chainId: 84532,
          diamond: "0xdiamond",
          tokenId: "11",
          voiceHash: "0xvoice",
        },
        actorWallets: {
          seller: "0xseller",
          buyer: "0xbuyer",
        },
        preState: {
          listing: {
            tokenId: "11",
            isActive: true,
          },
        },
        purchase: {
          status: 202,
          payload: {
            txHash: "0xtx",
          },
        },
        withdrawal: {
          status: 202,
          payload: {
            withdrawal: {
              txHash: "0xwithdraw",
            },
          },
          txHash: "0xwithdraw",
          deadline: "1770003600",
          receipt: {
            status: 1,
            blockNumber: 101,
          },
          pendingBefore: "915",
          pendingAfter: "0",
        },
        buybackConfigUpdate: {
          status: 202,
          txHash: "0xbuyback-config",
          receipt: { status: 1, blockNumber: 102, logCount: 1 },
          configBefore: ["0", "0", "0", "0", "0x0", "0x0", "0x0"],
          configTarget: ["0", "0", "1", "1", "0x0", "0x0", "0x0"],
          configAfter: ["0", "0", "1", "1", "0x0", "0x0", "0x0"],
          event: "PaymentFacet.BuybackConfigUpdated",
        },
        buybackConfigStructUpdate: {
          status: 202,
          txHash: "0xbuyback-config-struct",
          receipt: { status: 1, blockNumber: 103, logCount: 1 },
          configAfter: ["0", "0", "1", "1", "0x0", "0x0", "0x0"],
          event: "PaymentFacet.BuybackConfigUpdated",
        },
        claimCommitmentUpdates: [
          {
            methodKey: "PaymentFacet.commitDistribution",
            route: "/v1/marketplace/commands/commit-distribution",
            actor: "0xfounder",
            status: 202,
            txHash: "0xcommit-distribution",
            receipt: { status: 1, blockNumber: 104, logCount: 1 },
            event: { claimant: "0xfounder", commitHash: "0xhash", commitBlock: "104" },
            storageBefore: { commitHash: ethers.ZeroHash, commitBlock: "0", revealed: false },
            storageAfter: { commitHash: "0xhash", commitBlock: "104", revealed: false },
            balanceBefore: "100",
            balanceAfter: "100",
          },
          {
            methodKey: "PaymentFacet.commitWithdraw",
            route: "/v1/marketplace/commands/commit-withdraw",
            actor: "0xbuyer",
            status: 202,
            txHash: "0xcommit-withdraw",
            receipt: { status: 1, blockNumber: 105, logCount: 1 },
            event: { claimant: "0xbuyer", commitHash: "0xhash2", commitBlock: "105" },
            storageBefore: { commitHash: ethers.ZeroHash, commitBlock: "0", revealed: false },
            storageAfter: { commitHash: "0xhash2", commitBlock: "105", revealed: false },
            balanceBefore: "100",
            balanceAfter: "100",
          },
        ],
        stakingConfigUpdate: {
          status: 202,
          txHash: "0xstaking-config",
          receipt: { status: 1, blockNumber: 106, logCount: 0 },
          configBefore: { stakingFacet: ethers.ZeroAddress, stakingAllocationBps: "3000" },
          configAfter: { stakingFacet: "0xdiamond", stakingAllocationBps: "3000" },
          balanceBefore: { caller: "100", diamond: "1000" },
          balanceAfter: { caller: "100", diamond: "1000" },
        },
        postState: {
          listing: {
            tokenId: "11",
            isActive: false,
          },
        },
        events: {
          assetPurchased: [{ transactionHash: "0xtx" }],
        },
      },
    });

    expect(output.summary).toBe("proven working");
    expect(output.totals).toEqual({
      domainCount: 1,
      routeCount: 15,
      evidenceCount: 10,
    });
    expect(output.statusCounts).toEqual({
      "proven working": 1,
      "blocked by setup/state": 0,
      "semantically clarified but not fully proven": 0,
      "deeper issue remains": 0,
    });
    expect(output.reports["marketplace-purchase"]).toMatchObject({
      classification: "proven working",
      result: "proven working",
      executionResult: "purchase completed",
      actors: ["seller-key", "buyer-key", "read-key"],
      routes: expect.arrayContaining([
        "PATCH /v1/marketplace/commands/set-buyback-config",
        "POST /v1/marketplace/commands/commit-distribution",
        "POST /v1/marketplace/commands/commit-withdraw",
        "PATCH /v1/marketplace/commands/set-staking-config",
      ]),
      buybackConfigUpdate: {
        event: "PaymentFacet.BuybackConfigUpdated",
        configAfter: ["0", "0", "1", "1", "0x0", "0x0", "0x0"],
      },
      buybackConfigStructUpdate: {
        event: "PaymentFacet.BuybackConfigUpdated",
        configAfter: ["0", "0", "1", "1", "0x0", "0x0", "0x0"],
      },
      target: {
        source: "aged-fixture",
        tokenId: "11",
      },
      actorWallets: {
        seller: "0xseller",
        buyer: "0xbuyer",
      },
    });
    expect(output.reports["marketplace-purchase"].evidence).toHaveLength(10);
    expect(output.reports["marketplace-purchase"].withdrawal).toMatchObject({
      txHash: "0xwithdraw",
      deadline: "1770003600",
      pendingBefore: "915",
      pendingAfter: "0",
    });
  });

  it("renders a structured blocked report for known contract-state purchase failures", () => {
    expect(buildBlockedPurchaseOutput({
      chainId: 84532,
      diamondAddress: "0xdiamond",
      sellerAddress: "0xseller",
      buyerAddress: "0xbuyer",
      target: {
        source: "aged-fixture",
        tokenId: "11",
        voiceHash: "0xvoice",
        sellerAddress: "0xseller",
        listing: null,
      },
      purchaseResponse: {
        status: 409,
        payload: {
          message: "purchase-marketplace-asset blocked by setup/state: listing for token 11 has expired",
          diagnostics: {
            expiresAt: 1776286314n,
          },
        },
      },
      listingBefore: {
        tokenId: "11",
        isActive: true,
        expiresAt: 1776286314n,
      },
    })).toEqual({
      target: {
        source: "aged-fixture",
        chainId: 84532,
        diamond: "0xdiamond",
        tokenId: "11",
        voiceHash: "0xvoice",
      },
      actors: {
        seller: "0xseller",
        buyer: "0xbuyer",
      },
      preState: {
        listing: {
          tokenId: "11",
          isActive: true,
          expiresAt: "1776286314",
        },
      },
      purchase: {
        status: 409,
        payload: {
          message: "purchase-marketplace-asset blocked by setup/state: listing for token 11 has expired",
          diagnostics: {
            expiresAt: "1776286314",
          },
        },
      },
      classification: "blocked by setup/state",
      failureKind: "contract constraint",
    });
  });

  it("sizes the buyer gas floor from the estimated purchase cost", async () => {
    const provider = {
      getFeeData: async () => ({ gasPrice: 2_000_000_000n, maxFeePerGas: null }),
    };
    const marketplace = {
      purchaseAsset: {
        estimateGas: async () => 80_000n,
      },
    };

    await expect(
      estimateBuyerNativeMinimum(
        provider as never,
        marketplace as never,
        "0xbuyer",
        "11",
      ),
    ).resolves.toBe(192_000_000_000_000n);
  });

  it("falls back to the static minimum when fee data does not expose a usable gas price", async () => {
    const provider = {
      getFeeData: async () => ({ gasPrice: null, maxFeePerGas: 0n }),
    };
    const marketplace = {
      purchaseAsset: {
        estimateGas: async () => 80_000n,
      },
    };

    await expect(
      estimateBuyerNativeMinimum(
        provider as never,
        marketplace as never,
        "0xbuyer",
        "11",
      ),
    ).resolves.toBe(50_000_000_000_000n);
  });

  it("keeps the static minimum when the estimated purchase cost is smaller", async () => {
    const provider = {
      getFeeData: async () => ({ gasPrice: 1n, maxFeePerGas: null }),
    };
    const marketplace = {
      purchaseAsset: {
        estimateGas: async () => 21_000n,
      },
    };

    await expect(
      estimateBuyerNativeMinimum(
        provider as never,
        marketplace as never,
        "0xbuyer",
        "11",
      ),
    ).resolves.toBe(50_000_000_000_000n);
  });

  it("falls back to the static minimum when purchase gas estimation reverts", async () => {
    const provider = {
      getFeeData: async () => ({ gasPrice: 2_000_000_000n, maxFeePerGas: null }),
    };
    const marketplace = {
      purchaseAsset: {
        estimateGas: async () => {
          throw new Error("execution reverted");
        },
      },
    };

    await expect(
      estimateBuyerNativeMinimum(
        provider as never,
        marketplace as never,
        "0xbuyer",
        "11",
      ),
    ).resolves.toBe(50_000_000_000_000n);
  });

  it("advances a local fork past the marketplace trading lock for active fresh listings", async () => {
    const provider = {
      getBlock: async () => ({ timestamp: 1_000 }),
      send: vi.fn(async () => null),
    };

    await expect(
      advanceLocalForkPastMarketplaceTradingLock(
        provider as never,
        "http://127.0.0.1:8548",
        {
          isActive: true,
          createdAt: "1000",
          expiresAt: String(1_000 + 10 * 86_400),
        },
      ),
    ).resolves.toEqual({
      advanced: true,
      secondsAdvanced: "86401",
      readyAt: "87401",
    });

    expect(provider.send).toHaveBeenNthCalledWith(1, "evm_increaseTime", [86401]);
    expect(provider.send).toHaveBeenNthCalledWith(2, "evm_mine", []);
  });

  it("does not advance non-loopback or already-mature marketplace listings", async () => {
    const provider = {
      getBlock: async () => ({ timestamp: 90_000 }),
      send: vi.fn(async () => null),
    };

    await expect(
      advanceLocalForkPastMarketplaceTradingLock(
        provider as never,
        "https://base-sepolia.example.invalid",
        {
          isActive: true,
          createdAt: "1000",
          expiresAt: "999999",
        },
      ),
    ).resolves.toEqual({
      advanced: false,
      secondsAdvanced: "0",
      readyAt: "87401",
    });

    expect(provider.send).not.toHaveBeenCalled();

    await expect(
      advanceLocalForkPastMarketplaceTradingLock(
        provider as never,
        "http://127.0.0.1:8548",
        {
          isActive: true,
          createdAt: "1000",
          expiresAt: "999999",
        },
      ),
    ).resolves.toEqual({
      advanced: false,
      secondsAdvanced: "0",
      readyAt: "87401",
    });

    expect(provider.send).not.toHaveBeenCalled();
  });

  it("does not advance expired, inactive, or missing-createdAt listings", async () => {
    const provider = {
      getBlock: async () => ({ timestamp: 1_500 }),
      send: vi.fn(async () => null),
    };

    await expect(
      advanceLocalForkPastMarketplaceTradingLock(
        provider as never,
        "http://127.0.0.1:8548",
        {
          isActive: true,
          createdAt: "1000",
          expiresAt: "1200",
        },
      ),
    ).resolves.toEqual({
      advanced: false,
      secondsAdvanced: "0",
      readyAt: "87401",
    });

    await expect(
      advanceLocalForkPastMarketplaceTradingLock(
        provider as never,
        "http://127.0.0.1:8548",
        {
          isActive: false,
          createdAt: "1000",
        },
      ),
    ).resolves.toEqual({
      advanced: false,
      secondsAdvanced: "0",
      readyAt: "87401",
    });

    await expect(
      advanceLocalForkPastMarketplaceTradingLock(
        provider as never,
        "http://127.0.0.1:8548",
        {
          isActive: true,
        },
      ),
    ).resolves.toEqual({
      advanced: false,
      secondsAdvanced: "0",
      readyAt: null,
    });

    expect(provider.send).not.toHaveBeenCalled();
  });
});
