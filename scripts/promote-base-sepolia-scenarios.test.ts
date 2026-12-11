import { Wallet } from "ethers";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { describe, expect, it, vi } from "vitest";

import path from "node:path";

import { assessPromotionReadiness, collectPromotionEvidence, createPromotionProvider, executePromotion, isLoopbackRpcUrl, main, readJson, reportClassification, resolvePromotionEnv, resolvePromotionEnvPath, runCommand, runDefaultPromotionMain, runPromotionCli, scenarioGate, writeOutput, type PromotionRunnerDependencies } from "./promote-base-sepolia-scenarios.js";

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

function readyFixture() {
  return {
    network: { chainId: 84532, runtimeRpcUrl: "https://base-sepolia.example.invalid/rpc", forkedFrom: null },
    setup: { status: "ready" },
    governance: { status: "ready" },
    marketplace: {
      agedListingFixture: {
        status: "ready",
        purchaseReadiness: "purchase-ready",
        listing: { readback: { payload: { price: "100" } } },
      },
      usdcFunding: { buyerBalance: "100", buyerAllowance: "100" },
    },
  };
}

function runnerDependencies(overrides: Partial<PromotionRunnerDependencies> = {}) {
  const fixture = readyFixture();
  const provider = {
    getNetwork: async () => ({ chainId: 84532n }),
    getCode: async () => "0x1234",
    destroy: vi.fn(async () => undefined),
  };
  const statCounts = new Map<string, number>();
  const dependencies: PromotionRunnerDependencies = {
    fileEnv: readyEnv(),
    runtimeEnv: {},
    envFilePresent: true,
    argv: [],
    providerFactory: () => provider,
    exists: () => true,
    stat: (filePath) => {
      const count = (statCounts.get(filePath) ?? 0) + 1;
      statCounts.set(filePath, count);
      return { mtimeMs: count };
    },
    readJson: ((filePath: string) => {
      if (filePath.endsWith("base-sepolia-operator-fixtures.json")) return fixture;
      return { summary: "proven working" };
    }) as <T>(filePath: string) => T,
    writeOutput: () => undefined,
    runCommand: async () => 0,
    log: () => undefined,
    logError: () => undefined,
    ...overrides,
  };
  return { dependencies, provider, fixture };
}

describe("Base Sepolia promotion readiness", () => {
  it("lets explicit runtime configuration override file defaults", () => {
    expect(resolvePromotionEnv(
      { RPC_URL: "http://127.0.0.1:8548", NETWORK: "local" },
      { RPC_URL: "https://sepolia.base.org", NETWORK: "base-sepolia", API_LAYER_BASE_SEPOLIA_PROMOTION_READY: "true" },
    )).toEqual({
      RPC_URL: "https://sepolia.base.org",
      NETWORK: "base-sepolia",
      API_LAYER_BASE_SEPOLIA_PROMOTION_READY: "true",
    });
  });

  it("defaults the runtime environment to the process environment", () => {
    const previous = process.env.API_LAYER_BASE_SEPOLIA_PROMOTION_READY;
    process.env.API_LAYER_BASE_SEPOLIA_PROMOTION_READY = "true";
    try {
      expect(resolvePromotionEnv({ API_LAYER_BASE_SEPOLIA_PROMOTION_READY: "false" })
        .API_LAYER_BASE_SEPOLIA_PROMOTION_READY).toBe("true");
    } finally {
      if (previous === undefined) delete process.env.API_LAYER_BASE_SEPOLIA_PROMOTION_READY;
      else process.env.API_LAYER_BASE_SEPOLIA_PROMOTION_READY = previous;
    }
  });

  it("uses runtime RPC and diamond overrides for a read-only preflight", async () => {
    const { dependencies } = runnerDependencies({
      fileEnv: { ...readyEnv(), RPC_URL: "https://file-default.example.invalid/rpc", DIAMOND_ADDRESS: "0x0000000000000000000000000000000000000001" },
      runtimeEnv: { ...readyEnv(), RPC_URL: "https://runtime-override.example.invalid/rpc", DIAMOND_ADDRESS: "0x0000000000000000000000000000000000000002" },
      argv: ["--preflight"],
      providerFactory: vi.fn(() => ({
        getNetwork: async () => ({ chainId: 84532n }),
        getCode: async () => "0x1234",
        destroy: vi.fn(async () => undefined),
      })),
    });
    const providerFactory = dependencies.providerFactory as ReturnType<typeof vi.fn>;

    const result = await executePromotion(dependencies);

    expect(result.output.finalClassification).toBe("semantically clarified but not fully proven");
    expect(providerFactory).toHaveBeenCalledWith("https://runtime-override.example.invalid/rpc");
  });

  it("supports an explicit env path for isolated automation worktrees", () => {
    expect(resolvePromotionEnvPath({ API_LAYER_BASE_SEPOLIA_ENV_PATH: "../api-layer/.env" })).toBe(
      path.resolve("../api-layer/.env"),
    );
    expect(resolvePromotionEnvPath({})).toBe(path.resolve(".env"));
    expect(resolvePromotionEnvPath()).toBe(path.resolve(".env"));
  });

  it("classifies malformed loopback hints conservatively", () => {
    expect(isLoopbackRpcUrl("not a url pointing to localhost" )).toBe(true);
    expect(isLoopbackRpcUrl("not a url pointing to 127.0.0.1" )).toBe(true);
    expect(isLoopbackRpcUrl("https://rpc.example.invalid" )).toBe(false);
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

  it("rejects nonempty malformed actor keys", () => {
    const env = readyEnv();
    env.ORACLE_SIGNER_PRIVATE_KEY_1 = "invalid-private-key";
    const result = assessPromotionReadiness(env);
    expect(result.checks.find(({ name }) => name === "required-actors")?.ready).toBe(false);
    expect(result.checks.find(({ name }) => name === "distinct-actors")?.ready).toBe(false);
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

  it("records object-valued actor labels even when they have no address", () => {
    expect(collectPromotionEvidence([{ actors: { service: {}, invalid: { address: "not-an-address" }, missing: null, empty: "" } }]).actors).toEqual(["service", "invalid", "missing", "empty"]);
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

describe("Base Sepolia promotion orchestration", () => {
  it("stops before RPC or subprocess work when live readiness is blocked", async () => {
    const providerFactory = vi.fn();
    const runCommand = vi.fn(async () => 0);
    const writeOutput = vi.fn();
    const { dependencies } = runnerDependencies({
      fileEnv: {},
      envFilePresent: false,
      providerFactory,
      runCommand,
      writeOutput,
    });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.readiness.status).toBe("blocked");
    expect(providerFactory).not.toHaveBeenCalled();
    expect(runCommand).not.toHaveBeenCalled();
    expect(writeOutput).toHaveBeenCalledOnce();
  });

  it.each([
    [{ chainId: 1n }, "0x1234", "RPC chain"],
    [{ chainId: 84532n }, "0x", "RPC chain"],
  ])("rejects a mismatched live deployment (%s, %s)", async (network, code, reason) => {
    const provider = {
      getNetwork: async () => network,
      getCode: async () => code,
      destroy: vi.fn(async () => undefined),
    };
    const providerFactory = vi.fn(() => provider);
    const runCommand = vi.fn(async () => 0);
    const { dependencies } = runnerDependencies({ providerFactory, runCommand });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.liveTarget).toMatchObject({ checked: true, diamondCodePresent: code !== "0x" });
    expect(result.output.readiness.blockers.join(" ")).toContain(reason);
    expect(provider.destroy).toHaveBeenCalledOnce();
    expect(runCommand).not.toHaveBeenCalled();
  });

  it("sanitizes provider errors and always destroys the provider", async () => {
    const provider = {
      getNetwork: async () => { throw new Error("https://user:sensitive-secret@rpc.invalid/sensitive-path-credential"); },
      getCode: async () => "0x1234",
      destroy: vi.fn(async () => undefined),
    };
    const { dependencies } = runnerDependencies({ providerFactory: () => provider });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.liveTarget.error).toBe("Error");
    expect(JSON.stringify(result.output)).not.toMatch(/sensitive-secret|sensitive-path-credential/);
    expect(provider.destroy).toHaveBeenCalledOnce();
  });

  it("classifies non-Error provider failures without exposing thrown values",async()=>{
    const provider={
      getNetwork:async()=>{throw "private RPC detail";},
      getCode:async()=>"0x1234",
      destroy:vi.fn(async()=>undefined),
    };
    const {dependencies}=runnerDependencies({providerFactory:()=>provider});
    const result=await executePromotion(dependencies);
    expect(result.output.liveTarget.error).toBe("Unknown provider error");
    expect(JSON.stringify(result.output)).not.toContain("private RPC detail");
    expect(provider.destroy).toHaveBeenCalledOnce();
  });

  it("performs read-only preflight and never runs setup or scenario commands", async () => {
    const runCommand = vi.fn(async () => 0);
    const writeOutput = vi.fn();
    const log = vi.fn();
    const { dependencies, provider } = runnerDependencies({
      argv: ["--preflight"],
      runCommand,
      writeOutput,
      log,
    });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBeUndefined();
    expect(result.output.finalClassification).toBe("semantically clarified but not fully proven");
    expect(result.output.liveTarget).toMatchObject({ checked: true, chainId: 84532, diamondCodePresent: true });
    expect(runCommand).not.toHaveBeenCalled();
    expect(writeOutput).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
    expect(provider.destroy).toHaveBeenCalledOnce();
  });

  it("accepts the documented RPC and diamond aliases for a read-only preflight",async()=>{
    const fileEnv=readyEnv();
    fileEnv.CBDP_RPC_URL=fileEnv.RPC_URL;
    fileEnv.API_LAYER_DIAMOND_ADDRESS=fileEnv.DIAMOND_ADDRESS;
    delete fileEnv.RPC_URL;
    delete fileEnv.DIAMOND_ADDRESS;
    const {dependencies}=runnerDependencies({fileEnv,argv:["--preflight"]});
    const result=await executePromotion(dependencies);
    expect(result.output.target.rpcOrigin).toBe("https://base-sepolia.example.invalid");
    expect(result.output.target.diamondAddress).toBe(fileEnv.API_LAYER_DIAMOND_ADDRESS);
    expect(result.exitCode).toBeUndefined();
  });

  it.each([
    [1, true],
    [0, false],
  ])("blocks setup failure or a stale fixture artifact", async (setupExit, refreshed) => {
    const runCommand = vi.fn(async () => setupExit);
    const writeOutput = vi.fn();
    const { dependencies } = runnerDependencies({
      runCommand,
      writeOutput,
      stat: (() => {
        let count = 0;
        return () => ({ mtimeMs: refreshed ? ++count : 1 });
      })(),
    });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.readiness.status).toBe("blocked");
    expect(result.output.scenarios).toEqual([]);
    expect(runCommand).toHaveBeenCalledOnce();
    expect(writeOutput).toHaveBeenCalledOnce();
  });

  it.each([
    [{ setup: { status: "blocked", blockers: ["fixture setup blocked"] } }, "fixture setup blocked"],
    [{ network: { chainId: 84532, runtimeRpcUrl: "http://127.0.0.1:8545", forkedFrom: null } }, "direct, ready Base Sepolia runtime"],
    [{ network: { chainId: 1, runtimeRpcUrl: "https://base-sepolia.example.invalid/rpc", forkedFrom: null } }, "direct, ready Base Sepolia runtime"],
    [{ network: { chainId: 84532, runtimeRpcUrl: "https://base-sepolia.example.invalid/rpc", forkedFrom: "base-sepolia" } }, "direct, ready Base Sepolia runtime"],
  ])("rejects an unsafe or incomplete setup fixture (%s)", async (fixtureOverride, reason) => {
    const fixture = { ...readyFixture(), ...fixtureOverride };
    const runCommand = vi.fn(async () => 0);
    const readJson = (() => fixture) as <T>(filePath: string) => T;
    const { dependencies } = runnerDependencies({ runCommand, readJson });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.readiness.blockers.join(" ")).toContain(reason);
    expect(result.output.scenarios).toEqual([]);
    expect(result.output.setup).toEqual(fixture);
    expect(runCommand).toHaveBeenCalledOnce();
  });

  it("runs only scenarios whose fixture gates are ready and records proof evidence", async () => {
    const fixture = { ...readyFixture(), marketplace: { agedListingFixture: { status: "blocked", reason: "listing too young" } } };
    const runCommand = vi.fn(async () => 0);
    const readJson = ((filePath: string) => filePath.endsWith("base-sepolia-operator-fixtures.json")
      ? fixture
      : { summary: "proven working", transactionHash: `0x${"ab".repeat(32)}`, blockNumber: 123 }) as <T>(filePath: string) => T;
    const { dependencies } = runnerDependencies({ runCommand, readJson });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.scenarios.map(({ id, status, reason }) => ({ id, status, reason }))).toEqual([
      { id: "marketplace-purchase", status: "skipped", reason: "listing too young" },
      { id: "governance", status: "proven", reason: "proof report classified proven working" },
    ]);
    expect(runCommand).toHaveBeenCalledTimes(2);
    expect(result.output.evidence.txHashes).toEqual([`0x${"ab".repeat(32)}`]);
    expect(result.output.evidence.blockNumbers).toEqual([123]);
  });

  it("accepts only refreshed reports proving both opted-in scenarios",async()=>{
    const txHash=`0x${"cd".repeat(32)}`;
    const runCommand=vi.fn(async()=>0);
    const readJson=((filePath:string)=>filePath.endsWith("base-sepolia-operator-fixtures.json")
      ? readyFixture()
      : {summary:"proven working",transactionHash:txHash,blockNumber:456}) as <T>(filePath:string)=>T;
    const {dependencies}=runnerDependencies({runCommand,readJson});
    const result=await executePromotion(dependencies);
    expect(result.exitCode).toBeUndefined();
    expect(result.output.finalClassification).toBe("proven working");
    expect(result.output.scenarios.map(({status})=>status)).toEqual(["proven","proven"]);
    expect(result.output.evidence.txHashes).toEqual([txHash]);
    expect(result.output.evidence.blockNumbers).toEqual([456]);
    expect(runCommand).toHaveBeenCalledTimes(3);
  });

  it("blocks setup when a successful setup command fails to refresh the fixture",async()=>{
    const exists=(filePath:string)=>!filePath.endsWith("base-sepolia-operator-fixtures.json");
    const runCommand=vi.fn(async()=>0);
    const {dependencies}=runnerDependencies({exists,runCommand});
    const result=await executePromotion(dependencies);
    expect(result.exitCode).toBe(2);
    expect(result.output.finalClassification).toBe("blocked by setup/state");
    expect(result.output.readiness.blockers.join(" ")).toContain("did not refresh its fixture artifact");
    expect(runCommand).toHaveBeenCalledOnce();
  });

  it("classifies a nonzero scenario command as a deeper issue", async () => {
    const runCommand = vi.fn(async (_command: string, args: string[]) => args[0] === "run" && args[1] === "verify:marketplace:purchase:base-sepolia" ? 1 : 0);
    const { dependencies } = runnerDependencies({ runCommand });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.finalClassification).toBe("deeper issue remains");
    expect(result.output.scenarios[0]).toMatchObject({ status: "failed", finalClassification: "deeper issue remains", reason: "command exited 1" });
  });

  it("does not trust an unchanged scenario report and classifies blocked reports", async () => {
    const readJson = ((filePath: string) => filePath.endsWith("base-sepolia-operator-fixtures.json")
      ? readyFixture()
      : { summary: "blocked by setup/state" }) as <T>(filePath: string) => T;
    const fixtureStat = (() => {
      let count = 0;
      return (filePath: string) => ({ mtimeMs: filePath.endsWith("base-sepolia-operator-fixtures.json") ? ++count : 1 });
    })();
    const stat = fixtureStat;
    const { dependencies } = runnerDependencies({ readJson, stat });

    const result = await executePromotion(dependencies);

    expect(result.exitCode).toBe(2);
    expect(result.output.finalClassification).toBe("deeper issue remains");
    expect(result.output.scenarios.every(({ status }) => status === "blocked")).toBe(true);
    expect(result.output.scenarios.every(({ report }) => report === null)).toBe(true);
  });

  it("does not accept a successful scenario command with no output artifact",async()=>{
    const exists=(filePath:string)=>!filePath.endsWith("verify-marketplace-purchase-output.json");
    const runCommand=vi.fn(async()=>0);
    const {dependencies}=runnerDependencies({exists,runCommand});
    const result=await executePromotion(dependencies);
    expect(result.exitCode).toBe(2);
    expect(result.output.scenarios[0]).toMatchObject({status:"blocked",report:null,finalClassification:"deeper issue remains"});
    expect(runCommand).toHaveBeenCalledTimes(3);
  });
});

describe("Base Sepolia promotion file and process helpers", () => {
  it("reads and writes JSON artifacts at the requested temporary paths", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "promotion-json-"));
    const inputPath = path.join(directory, "input.json");
    const outputPath = path.join(directory, "output.json");
    try {
      await writeFile(inputPath, JSON.stringify({ status: "ready" }));
      expect(readJson(inputPath)).toEqual({ status: "ready" });
      expect(() => readJson(path.join(directory, "missing.json"))).toThrow();
      writeOutput({ status: "blocked" } as never, outputPath);
      expect(JSON.parse(await readFile(outputPath, "utf8"))).toEqual({ status: "blocked" });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("writes to and restores the default output path when no path is supplied",()=>{
    const outputPath=path.resolve("verify-base-sepolia-promotion-output.json");
    const previous=existsSync(outputPath)?readFileSync(outputPath):undefined;
    try {
      writeOutput({status:"blocked"} as never);
      expect(JSON.parse(readFileSync(outputPath,"utf8"))).toEqual({status:"blocked"});
    } finally {
      if(previous)writeFileSync(outputPath,previous);
      else if(existsSync(outputPath))unlinkSync(outputPath);
    }
  });

  it("returns child exit codes, maps signal exits to failure, and rejects spawn errors", async () => {
    expect(await runCommand(process.execPath, ["-e", "process.exit(7)"], process.env)).toBe(7);
    expect(await runCommand(process.execPath, ["-e", "process.kill(process.pid, 'SIGTERM')"], process.env)).toBe(1);
    await expect(runCommand("/codex-missing-command-for-promotion-test", [], process.env)).rejects.toThrow();
  });

  it("runs the CLI main with an env file and preserves read-only exit status", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "promotion-main-"));
    const envPath = path.join(directory, ".env");
    const env = readyEnv();
    await writeFile(envPath, Object.entries(env).map(([key, value]) => `${key}=${value}`).join("\n"));
    const provider = {
      getNetwork: async () => ({ chainId: 84532n }),
      getCode: async () => "0x1234",
      destroy: vi.fn(async () => undefined),
    };
    const write = vi.fn();
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;
    try {
      await main({
        envPath,
        argv: ["--preflight"],
        dependencies: {
          providerFactory: () => provider,
          exists: () => true,
          stat: () => ({ mtimeMs: 1 }),
          readJson: (() => readyFixture()) as <T>(filePath: string) => T,
          writeOutput: write,
          runCommand: async () => 0,
          log: () => undefined,
          logError: () => undefined,
        },
      });
      expect(write).toHaveBeenCalledOnce();
      expect(provider.destroy).toHaveBeenCalledOnce();
      expect(process.exitCode).toBeUndefined();
    } finally {
      process.exitCode = previousExitCode;
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("sets the blocked CLI exit code for a missing env file without calling RPC", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "promotion-main-missing-"));
    const providerFactory = vi.fn();
    const write = vi.fn();
    const previousExitCode = process.exitCode;
    process.exitCode = undefined;
    try {
      await main({
        envPath: path.join(directory, "missing.env"),
        argv: [],
        dependencies: {
          providerFactory,
          exists: () => false,
          stat: () => ({ mtimeMs: 1 }),
          readJson: (() => ({})) as <T>(filePath: string) => T,
          writeOutput: write,
          runCommand: async () => 0,
          log: () => undefined,
          logError: () => undefined,
        },
      });
      expect(process.exitCode).toBe(2);
      expect(providerFactory).not.toHaveBeenCalled();
      expect(write).toHaveBeenCalledOnce();
    } finally {
      process.exitCode = previousExitCode;
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("uses environment and process defaults safely when the promotion env file is absent",async()=>{
    const envKey="API_LAYER_BASE_SEPOLIA_ENV_PATH";
    const previousEnv=process.env[envKey];
    const previousArgv=process.argv;
    const previousExitCode=process.exitCode;
    const missingPath=path.join(os.tmpdir(),`promotion-missing-${process.pid}.env`);
    const write=vi.fn();
    process.env[envKey]=missingPath;
    process.argv=["node","promotion-runner.ts"];
    process.exitCode=undefined;
    try {
      await main({dependencies:{
        exists:()=>false,
        stat:()=>({mtimeMs:1}),
        readJson:(()=>({})) as <T>(filePath:string)=>T,
        writeOutput:write,
        runCommand:async()=>0,
        log:()=>undefined,
        logError:()=>undefined,
      }});
      expect(write).toHaveBeenCalledOnce();
      expect(process.exitCode).toBe(2);
    } finally {
      if(previousEnv===undefined)delete process.env[envKey];else process.env[envKey]=previousEnv;
      process.argv=previousArgv;
      process.exitCode=previousExitCode;
    }
  });

  it("dispatches the promotion CLI only for its entrypoint and handles run failures",async()=>{
    const run=vi.fn().mockResolvedValue(undefined);
    const logError=vi.fn();
    const exit=vi.fn();
    expect(await runPromotionCli(false,run,logError,exit)).toBe(false);
    expect(await runPromotionCli(true,run,logError,exit)).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    const failure=new Error("promotion runner failed");
    expect(await runPromotionCli(true,vi.fn().mockRejectedValue(failure),logError,exit)).toBe(true);
    expect(logError).toHaveBeenCalledWith(failure);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it("constructs the Base Sepolia provider without making a request",async()=>{
    const provider=createPromotionProvider("http://127.0.0.1:1");
    expect(provider).toHaveProperty("getNetwork");
    expect(provider).toHaveProperty("getCode");
    await provider.destroy();
  });

  it("runs the default CLI main safely when its configured env file is absent",async()=>{
    const envKey="API_LAYER_BASE_SEPOLIA_ENV_PATH";
    const previousEnv=process.env[envKey];
    const previousExitCode=process.exitCode;
    const outputPath=path.resolve("verify-base-sepolia-promotion-output.json");
    const previousOutput=existsSync(outputPath)?readFileSync(outputPath):undefined;
    const oldLog=vi.spyOn(console,"log").mockImplementation(()=>undefined);
    const oldError=vi.spyOn(console,"error").mockImplementation(()=>undefined);
    process.env[envKey]=path.join(os.tmpdir(),`promotion-default-${process.pid}.env`);
    process.exitCode=undefined;
    try {
      await runDefaultPromotionMain();
      expect(process.exitCode).toBe(2);
      expect(JSON.parse(readFileSync(outputPath,"utf8")).readiness.status).toBe("blocked");
    } finally {
      if(previousEnv===undefined)delete process.env[envKey];else process.env[envKey]=previousEnv;
      process.exitCode=previousExitCode;
      oldLog.mockRestore();
      oldError.mockRestore();
      if(previousOutput)writeFileSync(outputPath,previousOutput);
      else if(existsSync(outputPath))unlinkSync(outputPath);
    }
  });
});
