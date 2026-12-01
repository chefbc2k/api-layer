import { Wallet } from "ethers";
import { describe, expect, it } from "vitest";

import path from "node:path";

import { assessPromotionReadiness, collectPromotionEvidence, reportClassification, resolvePromotionEnvPath, scenarioGate } from "./promote-base-sepolia-scenarios.js";

const founder = Wallet.createRandom();
const seller = Wallet.createRandom();
const buyer = Wallet.createRandom();

function readyEnv(): NodeJS.ProcessEnv {
  return {
    API_LAYER_BASE_SEPOLIA_PROMOTION_READY: "true",
    NETWORK: "base-sepolia",
    CHAIN_ID: "84532",
    RPC_URL: "https://base-sepolia.example.invalid/rpc",
    ALCHEMY_RPC_URL: "https://base-sepolia.g.alchemy.com/v2/example",
    DIAMOND_ADDRESS: "0xa14088AcbF0639EF1C3655768a3001E6B8DC9669",
    PRIVATE_KEY: founder.privateKey,
    SENDER: founder.address,
    ORACLE_SIGNER_PRIVATE_KEY_1: seller.privateKey,
    ORACLE_SIGNER_PRIVATE_KEY_2: buyer.privateKey,
  };
}

describe("Base Sepolia promotion readiness", () => {
  it("supports an explicit env path for isolated automation worktrees", () => {
    expect(resolvePromotionEnvPath({ API_LAYER_BASE_SEPOLIA_ENV_PATH: "../api-layer/.env" })).toBe(
      path.resolve("../api-layer/.env"),
    );
    expect(resolvePromotionEnvPath({})).toBe(path.resolve(".env"));
  });

  it("accepts only an explicitly opted-in direct Base Sepolia target with distinct actors", () => {
    expect(assessPromotionReadiness(readyEnv())).toEqual(expect.objectContaining({
      status: "ready",
      blockers: [],
    }));
  });

  it("refuses missing opt-in, loopback RPC, and aliased actors", () => {
    const env = readyEnv();
    delete env.API_LAYER_BASE_SEPOLIA_PROMOTION_READY;
    env.RPC_URL = "http://127.0.0.1:8548";
    env.ALCHEMY_RPC_URL = "http://127.0.0.1:8548";
    env.ORACLE_SIGNER_PRIVATE_KEY_2 = env.ORACLE_SIGNER_PRIVATE_KEY_1;
    env.SENDER = buyer.address;

    const result = assessPromotionReadiness(env);
    expect(result.status).toBe("blocked");
    expect(result.blockers).toEqual(expect.arrayContaining([
      expect.stringContaining("explicit-live-opt-in"),
      expect.stringContaining("direct-live-rpc"),
      expect.stringContaining("direct-diagnostics-rpc"),
      expect.stringContaining("distinct-actors"),
      expect.stringContaining("founder-sender"),
    ]));
  });

  it("refuses a missing .env and malformed configuration without throwing", () => {
    const result = assessPromotionReadiness({
      NETWORK: "mainnet",
      CHAIN_ID: "1",
      RPC_URL: "not a url",
      DIAMOND_ADDRESS: "0xdead",
    }, false);

    expect(result.status).toBe("blocked");
    expect(result.blockers.length).toBeGreaterThanOrEqual(6);
  });
});

describe("Base Sepolia promotion evidence", () => {
  it("extracts and deduplicates transaction, block, actor, state-delta, and decoded-event evidence", () => {
    const txHash = `0x${"ab".repeat(32)}`;
    const events = [{ eventName: "AssetPurchased", transactionHash: txHash }];
    const evidence = collectPromotionEvidence([
      {
        actors: ["buyer-key", "read-key"],
        purchase: { txHash, receipt: { blockNumber: 123 } },
        settlement: { pendingDelta: { seller: "915", treasury: "60" } },
        events,
      },
      { transactionHash: txHash, blockNumber: "123", decodedLogs: events },
    ]);

    expect(evidence.txHashes).toEqual([txHash]);
    expect(evidence.blockNumbers).toEqual([123, "123"]);
    expect(evidence.actors).toEqual(["buyer-key", "read-key"]);
    expect(evidence.stateDeltas).toEqual([
      expect.objectContaining({ path: expect.stringContaining("pendingDelta") }),
    ]);
    expect(evidence.decodedEvents).toHaveLength(2);
  });

  it("captures labeled actor addresses from setup and workflow evidence", () => {
    expect(collectPromotionEvidence([{
      actors: { founder: { address: founder.address } },
      actorWallets: { buyer: buyer.address },
    }]).actors).toEqual([
      "founder",
      founder.address,
      "buyer",
      buyer.address,
    ]);
  });
});

describe("Base Sepolia promotion scenario gates", () => {
  it.each([
    ["proven working", "proven working"],
    ["blocked by setup/state", "blocked by setup/state"],
    ["semantically clarified but not fully proven", "semantically clarified but not fully proven"],
    ["deeper issue remains", "deeper issue remains"],
    [null, "deeper issue remains"],
    ["unexpected classification", "deeper issue remains"],
  ])("accepts only known proof classifications (%s)", (report, expected) => {
    expect(reportClassification(report === null ? report : { summary: report })).toBe(expected);
  });

  it("requires an explicit ready governance fixture and preserves its blocker reason", () => {
    expect(scenarioGate({ governance: { status: "ready" } }, "governance")).toEqual({
      ready: true,
      reason: "governance proposer role and voting power are ready",
    });
    expect(scenarioGate({ governance: { status: "blocked", reason: "proposer role missing" } }, "governance")).toEqual({
      ready: false,
      reason: "proposer role missing",
    });
    expect(scenarioGate({}, "governance")).toEqual({
      ready: false,
      reason: "governance readiness is incomplete",
    });
  });

  it("requires an active aged listing and sufficient buyer balance and allowance", () => {
    const readyFixture = {
      marketplace: {
        agedListingFixture: {
          status: "ready",
          purchaseReadiness: "purchase-ready",
          listing: { readback: { payload: { price: "100" } } },
        },
        usdcFunding: { buyerBalance: "100", buyerAllowance: "100" },
      },
    };
    expect(scenarioGate(readyFixture, "marketplace-purchase")).toEqual({
      ready: true,
      reason: "aged listing, buyer funds, and allowance are ready",
    });
    for (const fixture of [
      { ...readyFixture, marketplace: { ...readyFixture.marketplace, usdcFunding: { buyerBalance: "99", buyerAllowance: "100" } } },
      { ...readyFixture, marketplace: { ...readyFixture.marketplace, usdcFunding: { buyerBalance: "100", buyerAllowance: "99" } } },
      { ...readyFixture, marketplace: { ...readyFixture.marketplace, agedListingFixture: { ...readyFixture.marketplace.agedListingFixture, purchaseReadiness: "not-ready" } } },
      { ...readyFixture, marketplace: { ...readyFixture.marketplace, agedListingFixture: { ...readyFixture.marketplace.agedListingFixture, listing: { readback: { payload: { price: "not-a-number" } } } } } },
    ]) {
      expect(scenarioGate(fixture, "marketplace-purchase").ready).toBe(false);
    }
    expect(scenarioGate({ marketplace: { agedListingFixture: { reason: "fixture too young" } } }, "marketplace-purchase")).toEqual({
      ready: false,
      reason: "fixture too young",
    });
  });
});
