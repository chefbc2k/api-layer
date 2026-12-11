import express from "express";
import { Interface } from "ethers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadApiKeys } from "../shared/auth.js";
import type { ApiExecutionContext } from "../shared/execution-context.js";
import { RateLimiter } from "../shared/rate-limit.js";
import { BASE_SEPOLIA_USDC } from "./config.js";
import { createReadinessRouter } from "./readiness.js";

const wallet = "0x00000000000000000000000000000000000000aa";
const diamond = "0x00000000000000000000000000000000000000dd";
const seller = "0x00000000000000000000000000000000000000bb";
const abi = new Interface([
  "function getUsdcToken() view returns(address)",
  "function getListing(uint256) view returns(tuple(uint256 tokenId,address seller,uint256 price,uint256 createdAt,uint256 createdBlock,uint256 lastUpdateBlock,uint256 expiresAt,bool isActive))",
  "function decimals() view returns(uint8)",
  "function balanceOf(address) view returns(uint256)",
  "function allowance(address,address) view returns(uint256)",
]);
const servers: Array<ReturnType<ReturnType<typeof express>["listen"]>> = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }));
});

async function start(providerOverrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const block = { number: 100, timestamp: now, hash: `0x${"ab".repeat(32)}` };
  const rpc = {
    getNetwork: vi.fn(async () => ({ chainId: 84532n })),
    getBlockNumber: vi.fn(async () => 100),
    getBlock: vi.fn(async () => block),
    getBalance: vi.fn(async () => 10n ** 18n),
    getCode: vi.fn(async () => "0x"),
    estimateGas: vi.fn(async () => 100_000n),
    getFeeData: vi.fn(async () => ({ maxFeePerGas: 2n, gasPrice: 1n })),
    call: vi.fn(async (tx: { data: string }) => {
      const parsed = abi.parseTransaction(tx)!;
      const result: Record<string, unknown[]> = {
        getUsdcToken: [BASE_SEPOLIA_USDC],
        getListing: [[1, seller, 1_000_001n, 0, 0, 0, 0, true]],
        decimals: [6],
        balanceOf: [2_000_000n],
        allowance: [2_000_000n],
      };
      return abi.encodeFunctionResult(parsed.name, result[parsed.name]);
    }),
    ...providerOverrides,
  };
  const context = {
    apiKeys: loadApiKeys({ API_LAYER_KEYS_JSON: JSON.stringify({
      buyer: { label: "buyer", roles: ["buyer"], fundingUserId: "buyer-1", walletAddress: wallet },
    }) }),
    rateLimiter: new RateLimiter(),
    config: { chainId: 84532, diamondAddress: diamond },
    providerRouter: {
      withProvider: vi.fn(async (_mode: string, _label: string, work: (provider: unknown) => Promise<unknown>) => work(rpc)),
    },
  } as unknown as ApiExecutionContext;
  const app = express();
  app.use(createReadinessRouter(context));
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Readiness test server did not bind");
  return { rpc, context, url: `http://127.0.0.1:${address.port}/v1/funding/readiness` };
}

describe("funding readiness HTTP route", () => {
  it("returns the customer-bound live readiness snapshot", async () => {
    const fixture = await start();
    const response = await fetch(`${fixture.url}?tokenId=1`, { headers: { "x-api-key": "buyer" } });
    expect(response.status).toBe(200);
    const body = await response.json() as { walletAddress: string; tokenAddress: string; [key: string]: unknown };
    expect(body).toMatchObject({
      chainId: 84532,
      tokenId: "1",
      requiredUsdcUnits: "1000001",
      readiness: "ready_for_user_signature",
      purchaseAuthorized: false,
    });
    expect(body.walletAddress.toLowerCase()).toBe(wallet.toLowerCase());
    expect(body.tokenAddress.toLowerCase()).toBe(BASE_SEPOLIA_USDC.toLowerCase());
    expect(fixture.context.providerRouter.withProvider).toHaveBeenCalledWith("read", "funding.readiness", expect.any(Function));
  });

  it("rejects malformed query input before calling the provider", async () => {
    const fixture = await start();
    const response = await fetch(`${fixture.url}?tokenId=01`, { headers: { "x-api-key": "buyer" } });
    expect(response.status).toBe(400);
    expect(fixture.context.providerRouter.withProvider).not.toHaveBeenCalled();
  });

  it("fails closed without exposing provider errors", async () => {
    const fixture = await start({ getBlockNumber: vi.fn(async () => { throw new Error("private provider detail"); }) });
    const response = await fetch(`${fixture.url}?tokenId=1`, { headers: { "x-api-key": "buyer" } });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Funding readiness unavailable" });
  });
});
