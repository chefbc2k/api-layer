import { beforeEach, describe, expect, it, vi } from "vitest";

import abiRegistryJson from "../../../../generated/manifests/abi-method-registry.json";
import apiSurfaceJson from "../../../../reviewed/reviewed-api-surface.json";
import writeInvariantsJson from "../../../../reviewed/reviewed-write-invariants.json";

const mocked = vi.hoisted(() => {
  const invokeRead = vi.fn();
  const queryEvent = vi.fn();
  const validateWireParams = vi.fn();
  const decodeParamsFromWire = vi.fn();
  const serializeResultToWire = vi.fn();
  const submitSmartWalletCall = vi.fn();
  const walletSendTransaction = vi.fn().mockResolvedValue({
    hash: "0xsubmitted",
  });
  const contractStaticCall = vi.fn().mockResolvedValue(["preview-value"]);
  const contractPopulateTransaction = vi.fn().mockResolvedValue({
    to: "0x0000000000000000000000000000000000000001",
    data: "0xfeed",
  });
  const contractGetFunction = vi.fn((_signature: string) => ({
    staticCall: contractStaticCall,
    populateTransaction: contractPopulateTransaction,
  }));
  const buildDebugTransaction = vi.fn().mockImplementation((request, signer) => ({ request, signer }));
  const createAlchemyClient = vi.fn().mockReturnValue({ mocked: true });
  const decodeReceiptLogs = vi.fn().mockReturnValue([]);
  const readActorStates = vi.fn().mockResolvedValue([]);
  const simulateTransactionWithAlchemy = vi.fn().mockResolvedValue({ topLevelCall: {} });
  const traceCallWithAlchemy = vi.fn().mockResolvedValue({ status: "ok" });
  const traceTransactionWithAlchemy = vi.fn().mockResolvedValue({ status: "ok" });
  const loadApiKeys = vi.fn().mockReturnValue({ founderKey: { apiKey: "founder-key" } });
  const assertWriteAuthorized = vi.fn();
  const assertRequestedWalletAuthorized = vi.fn();
  const assertAdminAuthorized = vi.fn();
  const assertAdminNetworkAuthorized = vi.fn();
  return {
    invokeRead,
    queryEvent,
    validateWireParams,
    decodeParamsFromWire,
    serializeResultToWire,
    submitSmartWalletCall,
    walletSendTransaction,
    contractStaticCall,
    contractPopulateTransaction,
    contractGetFunction,
    buildDebugTransaction,
    createAlchemyClient,
    decodeReceiptLogs,
    readActorStates,
    simulateTransactionWithAlchemy,
    traceCallWithAlchemy,
    traceTransactionWithAlchemy,
    loadApiKeys,
    assertWriteAuthorized,
    assertRequestedWalletAuthorized,
    assertAdminAuthorized,
    assertAdminNetworkAuthorized,
  };
});

vi.mock("../../../client/src/runtime/invoke.js", () => ({
  invokeRead: mocked.invokeRead,
  queryEvent: mocked.queryEvent,
}));

vi.mock("../../../client/src/runtime/abi-codec.js", () => ({
  validateWireParams: mocked.validateWireParams,
  decodeParamsFromWire: mocked.decodeParamsFromWire,
  serializeResultToWire: mocked.serializeResultToWire,
}));

vi.mock("./cdp-smart-wallet.js", () => ({
  submitSmartWalletCall: mocked.submitSmartWalletCall,
}));

vi.mock("./alchemy-diagnostics.js", () => ({
  buildDebugTransaction: mocked.buildDebugTransaction,
  createAlchemyClient: mocked.createAlchemyClient,
  decodeReceiptLogs: mocked.decodeReceiptLogs,
  readActorStates: mocked.readActorStates,
  simulateTransactionWithAlchemy: mocked.simulateTransactionWithAlchemy,
  traceCallWithAlchemy: mocked.traceCallWithAlchemy,
  traceTransactionWithAlchemy: mocked.traceTransactionWithAlchemy,
}));

vi.mock("./auth.js", async () => ({
  ...await vi.importActual<typeof import("./auth.js")>("./auth.js"),
  loadApiKeys: mocked.loadApiKeys,
  assertWriteAuthorized: mocked.assertWriteAuthorized,
  assertRequestedWalletAuthorized: mocked.assertRequestedWalletAuthorized,
  assertAdminAuthorized: mocked.assertAdminAuthorized,
  assertAdminNetworkAuthorized: mocked.assertAdminNetworkAuthorized,
}));

vi.mock("ethers", async () => {
  const actual = await vi.importActual<typeof import("ethers")>("ethers");

  class MockVoidSigner {
    constructor(
      readonly address: string,
      readonly provider: unknown,
    ) {}
  }

  class MockWallet {
    readonly address: string;
    constructor(
      readonly privateKey: string,
      readonly provider: unknown,
    ) {
      this.address = `wallet:${privateKey}`;
    }

    async getAddress() {
      return this.address;
    }

    async sendTransaction(request: unknown) {
      const response = await mocked.walletSendTransaction(request);
      return {
        request,
        ...response,
      };
    }
  }

  class MockContract {
    constructor(
      readonly address: string,
      readonly abi: unknown,
      readonly runner: unknown,
    ) {}

    getFunction(_signature: string) {
      return mocked.contractGetFunction(_signature);
    }
  }

  return {
    ...actual,
    Contract: MockContract,
    VoidSigner: MockVoidSigner,
    Wallet: MockWallet,
  };
});

import {
  __testOnly,
  createApiExecutionContext,
  enforceRateLimit,
  executeHttpEventDefinition,
  executeHttpMethodDefinition,
  getTransactionRequest,
  getTransactionStatus,
  resolveBufferedGasLimit,
  resolveRetryNonce,
  resolveSubmissionNonce,
} from "./execution-context.js";

beforeEach(() => {
  vi.clearAllMocks();
  mocked.assertAdminNetworkAuthorized.mockReset();
  delete process.env.API_LAYER_GASLESS_ALLOWLIST;
  delete process.env.API_LAYER_GASLESS_SPEND_CAPS_JSON;
  delete process.env.API_LAYER_SIGNER_MAP_JSON;
  process.env.RPC_URL = "http://127.0.0.1:8545";
  process.env.ALCHEMY_RPC_URL = "http://127.0.0.1:8545";
  process.env.DIAMOND_ADDRESS = "0x0000000000000000000000000000000000000001";
  mocked.walletSendTransaction.mockResolvedValue({
    hash: "0xsubmitted",
  });
  mocked.contractStaticCall.mockResolvedValue(["preview-value"]);
  mocked.contractPopulateTransaction.mockResolvedValue({
    to: "0x0000000000000000000000000000000000000001",
    data: "0xfeed",
  });
  mocked.contractGetFunction.mockImplementation((_signature: string) => ({
    staticCall: mocked.contractStaticCall,
    populateTransaction: mocked.contractPopulateTransaction,
  }));
  mocked.buildDebugTransaction.mockImplementation((request, signer) => ({ request, signer }));
  mocked.createAlchemyClient.mockReturnValue({ mocked: true });
  mocked.decodeReceiptLogs.mockReturnValue([]);
  mocked.readActorStates.mockResolvedValue([]);
  mocked.simulateTransactionWithAlchemy.mockResolvedValue({ topLevelCall: {} });
  mocked.traceCallWithAlchemy.mockResolvedValue({ status: "ok" });
  mocked.traceTransactionWithAlchemy.mockResolvedValue({ status: "ok" });
  mocked.loadApiKeys.mockReturnValue({ founderKey: { apiKey: "founder-key" } });
  mocked.assertWriteAuthorized.mockImplementation((auth: { roles?: string[] }) => {
    const writeRoles = new Set(["service", "founder", "admin", "operator", "buyer", "seller", "licensee", "collaborator"]);
    if (!auth.roles?.some((role) => writeRoles.has(role.toLowerCase()))) {
      throw new Error("API key not permitted for write execution");
    }
  });
  mocked.assertRequestedWalletAuthorized.mockImplementation((auth: { walletAddress?: string }, walletAddress?: string) => {
    if (auth.walletAddress && walletAddress && auth.walletAddress.toLowerCase() !== walletAddress.toLowerCase()) {
      throw new Error("API key not permitted: configured walletAddress does not match x-wallet-address");
    }
  });
  mocked.assertAdminAuthorized.mockImplementation((auth: { roles?: string[] }) => {
    const adminRoles = new Set(["service", "founder", "admin", "operator"]);
    if (!auth.roles?.some((role) => adminRoles.has(role.trim().toLowerCase()))) {
      throw new Error("API key not permitted for admin execution");
    }
  });
});

function buildReadDefinition(overrides: Record<string, unknown> = {}) {
  return {
    key: "Facet.readMethod",
    facetName: "VoiceAssetFacet",
    wrapperKey: "readMethod",
    methodName: "readMethod",
    signature: "readMethod()",
    category: "read",
    mutability: "view",
    liveRequired: false,
    cacheClass: "none",
    cacheTtlSeconds: null,
    executionSources: ["auto", "live", "cache"],
    gaslessModes: [],
    inputs: [],
    outputs: [{ type: "uint256" }],
    domain: "test",
    resource: "test",
    classification: "read",
    httpMethod: "GET",
    path: "/read",
    inputShape: { kind: "none", bindings: [] },
    outputShape: { kind: "scalar" },
    operationId: "readMethod",
    rateLimitKind: "read",
    supportsGasless: false,
    notes: "",
    ...overrides,
  };
}

function buildWriteDefinition(overrides: Record<string, unknown> = {}) {
  return {
    ...buildReadDefinition({
      key: "VoiceAssetFacet.setApprovalForAll",
      facetName: "VoiceAssetFacet",
      wrapperKey: "setApprovalForAll",
      methodName: "setApprovalForAll",
      signature: "setApprovalForAll",
      category: "write",
      mutability: "nonpayable",
      executionSources: ["auto", "live", "indexed"],
      gaslessModes: ["signature", "cdpSmartWallet"],
      inputs: [
        { type: "address" },
        { type: "bool" },
      ],
      outputs: [{ type: "bool" }],
      httpMethod: "POST",
      path: "/write",
      outputShape: { kind: "scalar" },
      operationId: "delegate",
      rateLimitKind: "write",
      supportsGasless: true,
    }),
    ...overrides,
  };
}

function buildContext(overrides: Record<string, unknown> = {}) {
  return {
    addressBook: {
      resolveFacetAddress: vi.fn().mockReturnValue("0x0000000000000000000000000000000000000001"),
      toJSON: vi.fn().mockReturnValue({ diamond: "0x0000000000000000000000000000000000000001" }),
    },
    cache: {},
    providerRouter: {
      withProvider: vi.fn().mockImplementation(async (_kind: string, _label: string, work: (provider: unknown, providerName: string) => Promise<unknown>) => {
        const provider = {
          getTransactionReceipt: vi.fn().mockResolvedValue(null),
          getTransactionCount: vi.fn().mockResolvedValue(4),
          estimateGas: vi.fn().mockResolvedValue(50_000n),
        };
        return work(provider, "primary");
      }),
    },
    config: {
      alchemyDiagnosticsEnabled: false,
      alchemySimulationEnabled: false,
      alchemySimulationEnforced: false,
      allowLiveAdminWrites: false,
      alchemyEndpointDetected: false,
      cbdpRpcUrl: "https://rpc.example.test",
      alchemyRpcUrl: "https://alchemy.example",
      alchemySimulationBlock: "latest",
      alchemyTraceTimeout: 5_000,
    },
    alchemy: null,
    rateLimiter: {
      enforce: vi.fn().mockResolvedValue(undefined),
    },
    txStore: {
      insert: vi.fn().mockResolvedValue("req-1"),
      update: vi.fn().mockResolvedValue(undefined),
      getOwned: vi.fn().mockResolvedValue({ id: "req-1" }),
    },
    signerRunners: new Map(),
    signerQueues: new Map(),
    signerNonces: new Map(),
    ...overrides,
  };
}

function buildRequest(overrides: Record<string, unknown> = {}) {
  return {
    auth: {
      apiKey: "founder-key",
      label: "founder",
      signerId: "founder",
      allowGasless: true,
      roles: ["service"],
    },
    api: {
      gaslessMode: "none",
      executionSource: "auto",
    },
    walletAddress: undefined,
    wireParams: [],
    ...overrides,
  };
}

describe("resolveBufferedGasLimit", () => {
  it("buffers a populated gasLimit without re-estimating", async () => {
    const provider = {
      estimateGas: vi.fn(),
    };

    const gasLimit = await resolveBufferedGasLimit(
      provider,
      {
        to: "0x0000000000000000000000000000000000000001",
        gasLimit: 100_000n,
      },
      "0x0000000000000000000000000000000000000002",
    );

    expect(gasLimit).toBe(170_000n);
    expect(provider.estimateGas).not.toHaveBeenCalled();
  });

  it("estimates gas when missing and includes the signer as from", async () => {
    const provider = {
      estimateGas: vi.fn().mockResolvedValue(200_000n),
    };

    const gasLimit = await resolveBufferedGasLimit(
      provider,
      {
        to: "0x0000000000000000000000000000000000000001",
        data: "0x1234",
      },
      "0x0000000000000000000000000000000000000002",
    );

    expect(provider.estimateGas).toHaveBeenCalledWith({
      to: "0x0000000000000000000000000000000000000001",
      data: "0x1234",
      from: "0x0000000000000000000000000000000000000002",
    });
    expect(gasLimit).toBe(290_000n);
  });
});

describe("resolveRetryNonce", () => {
  it("advances beyond both pending and local nonce tracking on the first retry", () => {
    expect(resolveRetryNonce(7, 7)).toBe(8);
    expect(resolveRetryNonce(7, 9)).toBe(10);
  });

  it("keeps advancing monotonically across repeated nonce-expired retries", () => {
    const firstRetryNonce = resolveRetryNonce(12, 12);
    const secondRetryNonce = resolveRetryNonce(12, firstRetryNonce, firstRetryNonce);
    const thirdRetryNonce = resolveRetryNonce(13, secondRetryNonce, secondRetryNonce);

    expect(firstRetryNonce).toBe(13);
    expect(secondRetryNonce).toBe(14);
    expect(thirdRetryNonce).toBe(15);
  });
});

describe("resolveSubmissionNonce", () => {
  it("trusts the fork pending nonce after a local snapshot rewind", () => {
    expect(resolveSubmissionNonce(7, 11, true)).toBe(7);
  });

  it("retains the local high-water mark for live providers", () => {
    expect(resolveSubmissionNonce(7, 11, false)).toBe(11);
    expect(resolveSubmissionNonce(12, 11, false)).toBe(12);
  });
});

describe("enforceRateLimit", () => {
  it("uses read, write, and gasless buckets for API-key and wallet throttles", async () => {
    const context = {
      rateLimiter: {
        enforce: vi.fn().mockResolvedValue(undefined),
      },
    };
    const auth = { apiKey: "read-key" };

    await enforceRateLimit(context as never, { rateLimitKind: "read" }, auth as never, { gaslessMode: "none", executionSource: "auto" });
    await enforceRateLimit(context as never, { rateLimitKind: "write" }, auth as never, { gaslessMode: "none", executionSource: "auto" }, "0xabc");
    await enforceRateLimit(context as never, { rateLimitKind: "write" }, auth as never, { gaslessMode: "signature", executionSource: "auto" }, "0xdef");

    expect(context.rateLimiter.enforce.mock.calls).toEqual([
      ["read", "read-key"],
      ["write", "read-key"],
      ["write", "read-key:0xabc"],
      ["gasless", "read-key"],
      ["gasless", "read-key:0xdef"],
    ]);
  });
});

describe("getTransactionStatus", () => {
  it("decodes logs and traces Alchemy receipts when diagnostics are enabled", async () => {
    const receipt = {
      logs: [{ address: "0x0000000000000000000000000000000000000001" }],
      status: 1,
    };
    mocked.decodeReceiptLogs.mockReturnValueOnce([{ eventName: "AssetRegistered" }]);
    mocked.traceTransactionWithAlchemy.mockResolvedValueOnce({ status: "ok", steps: 1 });
    const context = {
      alchemy: {
        core: {
          getTransactionReceipt: vi.fn().mockResolvedValue(receipt),
        },
      },
      config: {
        alchemyDiagnosticsEnabled: true,
        alchemySimulationEnabled: true,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemyTraceTimeout: 7_500,
      },
    };

    await expect(getTransactionStatus(context as never, "0xtx")).resolves.toEqual({
      source: "alchemy",
      receipt: {
        logs: [{ address: "0x0000000000000000000000000000000000000001" }],
        status: 1,
      },
      diagnostics: {
        alchemy: {
          enabled: true,
          simulationEnabled: true,
          simulationEnforced: false,
          endpointDetected: true,
          rpcUrl: "https://alchemy.example",
          available: true,
        },
        decodedLogs: [{ eventName: "AssetRegistered" }],
        trace: { status: "ok", steps: 1 },
      },
    });

    expect(mocked.decodeReceiptLogs).toHaveBeenCalledWith({ logs: receipt.logs });
    expect(mocked.traceTransactionWithAlchemy).toHaveBeenCalledWith(context.alchemy, "0xtx", 7_500);
  });

  it("returns Alchemy-backed status when diagnostics are available", async () => {
    const context = {
      alchemy: {
        core: {
          getTransactionReceipt: vi.fn().mockResolvedValue(null),
        },
      },
      config: {
        alchemyDiagnosticsEnabled: false,
        alchemySimulationEnabled: true,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
      },
    };

    await expect(getTransactionStatus(context as never, "0xtx")).resolves.toEqual({
      source: "alchemy",
      receipt: null,
      diagnostics: {
        alchemy: {
          enabled: false,
          simulationEnabled: true,
          simulationEnforced: false,
          endpointDetected: true,
          rpcUrl: "https://alchemy.example",
          available: true,
        },
        decodedLogs: [],
        trace: { status: "disabled" },
      },
    });
  });

  it("falls back to the provider router when no Alchemy client exists", async () => {
    const context = {
      alchemy: null,
      providerRouter: {
        withProvider: vi.fn().mockImplementation(async (_kind: string, _label: string, work: (provider: unknown) => Promise<unknown>) => {
          const provider = {
            getTransactionReceipt: vi.fn().mockResolvedValue(null),
          };
          return work(provider);
        }),
      },
      config: {
        alchemyDiagnosticsEnabled: false,
        alchemySimulationEnabled: false,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: false,
        alchemyRpcUrl: "https://alchemy.example",
      },
    };

    await expect(getTransactionStatus(context as never, "0xtx")).resolves.toEqual({
      source: "rpc",
      receipt: null,
      diagnostics: {
        alchemy: {
          enabled: false,
          simulationEnabled: false,
          simulationEnforced: false,
          endpointDetected: false,
          rpcUrl: "https://alchemy.example",
          available: false,
        },
        decodedLogs: [],
        trace: { status: "disabled" },
      },
    });
    expect(context.providerRouter.withProvider).toHaveBeenCalledWith("read", "tx.status", expect.any(Function));
  });

  it("decodes rpc receipt logs when falling back from Alchemy", async () => {
    const receipt = {
      logs: [{ address: "0x0000000000000000000000000000000000000009" }],
      status: 1,
    };
    mocked.decodeReceiptLogs.mockReturnValueOnce([{ eventName: "FallbackDecoded" }]);
    const context = {
      alchemy: null,
      providerRouter: {
        withProvider: vi.fn().mockImplementation(async (_kind: string, _label: string, work: (provider: unknown) => Promise<unknown>) => {
          const provider = {
            getTransactionReceipt: vi.fn().mockResolvedValue(receipt),
          };
          return work(provider);
        }),
      },
      config: {
        alchemyDiagnosticsEnabled: false,
        alchemySimulationEnabled: false,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: false,
        alchemyRpcUrl: "https://alchemy.example",
      },
    };

    await expect(getTransactionStatus(context as never, "0xtx")).resolves.toEqual({
      source: "rpc",
      receipt,
      diagnostics: {
        alchemy: {
          enabled: false,
          simulationEnabled: false,
          simulationEnforced: false,
          endpointDetected: false,
          rpcUrl: "https://alchemy.example",
          available: false,
        },
        decodedLogs: [{ eventName: "FallbackDecoded" }],
        trace: { status: "disabled" },
      },
    });

    expect(mocked.decodeReceiptLogs).toHaveBeenCalledWith(receipt);
  });
});

describe("__testOnly helpers", () => {
  it("rejects a direct-write wallet identity that does not match the API-key signer", () => {
    expect(() => __testOnly.assertRequestedWalletMatchesSigner(
      {
        apiKey: "founder-key",
        label: "founder",
        signerId: "founder",
        allowGasless: false,
        roles: ["founder"],
      },
      "0x00000000000000000000000000000000000000aa",
      "0x00000000000000000000000000000000000000bb",
    )).toThrow("API key not permitted: signerId founder does not match x-wallet-address");
  });

  it("reports wallet mismatches when a signer identity is absent", () => {
    expect(() => __testOnly.assertRequestedWalletMatchesSigner(
      {
        apiKey: "unbound-key",
        label: "unbound",
        allowGasless: false,
        roles: ["service"],
      },
      "0x00000000000000000000000000000000000000aa",
      "0x00000000000000000000000000000000000000bb",
    )).toThrow("API key not permitted: signerId <none> does not match x-wallet-address");
  });

  it("accepts an omitted or matching direct-write wallet identity", () => {
    const auth = {
      apiKey: "seller-key",
      label: "seller",
      signerId: "seller",
      allowGasless: false,
      roles: ["seller"],
    };
    expect(() => __testOnly.assertRequestedWalletMatchesSigner(
      auth,
      "0x00000000000000000000000000000000000000aa",
      undefined,
    )).not.toThrow();
    expect(() => __testOnly.assertRequestedWalletMatchesSigner(
      auth,
      "0x00000000000000000000000000000000000000aA",
      "0x00000000000000000000000000000000000000Aa",
    )).not.toThrow();
  });

  it("accepts numeric and rejects negative pending nonces from raw loopback RPC", async () => {
    const numericProvider = { send: vi.fn().mockResolvedValue(4) };
    await expect(__testOnly.readPendingNonce(
      numericProvider as never,
      "0x0000000000000000000000000000000000000001",
      true,
    )).resolves.toBe(4);

    const negativeProvider = { send: vi.fn().mockResolvedValue(-1) };
    await expect(__testOnly.readPendingNonce(
      negativeProvider as never,
      "0x0000000000000000000000000000000000000001",
      true,
    )).rejects.toThrow("invalid pending nonce returned by loopback RPC: -1");
  });

  it("surfaces unmapped signer ids directly from signerRunnerFor", async () => {
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({});

    await expect(__testOnly.signerRunnerFor(
      buildContext() as never,
      {
        apiKey: "founder-key",
        label: "founder",
        signerId: "founder",
        allowGasless: false,
        roles: ["service"],
      },
      { label: "provider" } as never,
      "read",
    )).rejects.toThrow("missing private key for signer founder");
  });

  it("uses an anonymous signer queue key when no signer id is present", () => {
    expect(__testOnly.signerQueueKey("primary")).toBe(JSON.stringify([null, "primary"]));
  });

  it("recognizes only loopback RPC URLs as rewindable", () => {
    expect(__testOnly.isLoopbackRpcUrl("http://127.0.0.1:8548")).toBe(true);
    expect(__testOnly.isLoopbackRpcUrl("http://localhost:8548")).toBe(true);
    expect(__testOnly.isLoopbackRpcUrl("http://[::1]:8548")).toBe(true);
    expect(__testOnly.isLoopbackRpcUrl("https://rpc.example.test")).toBe(false);
    expect(__testOnly.isLoopbackRpcUrl("not a URL")).toBe(false);
  });

  it("binds signer queue identity to the resolved wallet address", () => {
    expect(__testOnly.signerQueueKey("primary", "0x00000000000000000000000000000000000000AA"))
      .toBe(__testOnly.signerQueueKey("primary", "0x00000000000000000000000000000000000000aa"));
    expect(__testOnly.signerQueueKey("primary", "0x00000000000000000000000000000000000000aa"))
      .not.toBe(__testOnly.signerQueueKey("primary", "0x00000000000000000000000000000000000000bb"));
    expect(__testOnly.signerQueueKey("primary", "0x00000000000000000000000000000000000000aa"))
      .not.toBe(__testOnly.signerQueueKey("secondary", "0x00000000000000000000000000000000000000aa"));
  });

  it("does not clear a queue entry that has been replaced while work is still unwinding", async () => {
    const context = buildContext();
    const replacement = Promise.resolve();

    await expect(__testOnly.withSignerQueue(context as never, "shared", async () => {
      context.signerQueues.set("shared", replacement);
      return "done";
    })).resolves.toBe("done");

    expect(context.signerQueues.get("shared")).toBe(replacement);
  });

  it("formats canonical nested tuple arrays directly from ABI component metadata", () => {
    expect(__testOnly.formatCanonicalAbiType("tuple[]", [
      { type: "address" },
      {
        type: "tuple[2]",
        components: [
          { type: "uint256" },
          { type: "bool" },
        ],
      },
    ])).toBe("(address,(uint256,bool)[2])[]");

    expect(__testOnly.canonicalMethodSignature(buildWriteDefinition({
      methodName: "setOperators",
      inputs: [{
        type: "tuple[]",
        components: [
          { type: "address" },
          { type: "bool" },
        ],
      }],
    }) as never)).toBe("setOperators((address,bool)[])");

    expect(__testOnly.formatCanonicalAbiType("tuple")).toBe("()");
  });

  it("resolves contract methods through the canonical signature fallback only for fragment errors", () => {
    const canonicalMethod = { populateTransaction: vi.fn() };
    const contract = {
      getFunction: vi.fn((signature: string) => {
        if (signature === "setOperators(tuple[])") {
          throw new Error("invalid function fragment");
        }
        if (signature === "setOperators((address,bool)[])") {
          return canonicalMethod;
        }
        throw new Error(`unexpected signature ${signature}`);
      }),
    };
    const definition = buildWriteDefinition({
      signature: "setOperators(tuple[])",
      methodName: "setOperators",
      inputs: [{
        type: "tuple[]",
        components: [
          { type: "address" },
          { type: "bool" },
        ],
      }],
    });

    expect(__testOnly.resolveContractMethod(contract as never, definition as never)).toBe(canonicalMethod);
    expect(contract.getFunction).toHaveBeenNthCalledWith(1, "setOperators(tuple[])");
    expect(contract.getFunction).toHaveBeenNthCalledWith(2, "setOperators((address,bool)[])");

    const explodingContract = {
      getFunction: vi.fn(() => {
        throw new Error("resolver exploded");
      }),
    };

    expect(() => __testOnly.resolveContractMethod(explodingContract as never, definition as never)).toThrow("resolver exploded");
    expect(explodingContract.getFunction).toHaveBeenCalledTimes(1);

    const stringThrowingContract = {
      getFunction: vi.fn((signature: string) => {
        if (signature === "setOperators(tuple[])") {
          throw "invalid function fragment";
        }
        if (signature === "setOperators((address,bool)[])") {
          return canonicalMethod;
        }
        throw new Error(`unexpected signature ${signature}`);
      }),
    };

    expect(__testOnly.resolveContractMethod(stringThrowingContract as never, definition as never)).toBe(canonicalMethod);
    expect(stringThrowingContract.getFunction).toHaveBeenNthCalledWith(1, "setOperators(tuple[])");
    expect(stringThrowingContract.getFunction).toHaveBeenNthCalledWith(2, "setOperators((address,bool)[])");
  });

  it("fails write execution when the signer id has no configured private key", async () => {
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({});
    mocked.decodeParamsFromWire.mockReturnValue(["0x0000000000000000000000000000000000000001", true]);

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: {
            apiKey: "founder-key",
            label: "founder",
            signerId: "founder",
            allowGasless: false,
            roles: ["service"],
          },
          api: { gaslessMode: "none", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toThrow("missing private key for signer founder");
  });

  it("rejects an API-key wallet binding that does not match its configured signer", async () => {
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(__testOnly.signerRunnerFor(
      buildContext() as never,
      {
        apiKey: "founder-key",
        label: "founder",
        signerId: "founder",
        walletAddress: "0x00000000000000000000000000000000000000aa",
        allowGasless: false,
        roles: ["founder"],
      },
      { label: "provider" } as never,
      "read",
    )).rejects.toThrow("API key not permitted: configured walletAddress does not match signerId");
  });
});

describe("executeHttpMethodDefinition", () => {
  it("rejects read-only API keys before decoding or touching a provider for writes", async () => {
    const context = buildContext();
    const abiMethods = (abiRegistryJson as { methods: Record<string, Record<string, unknown> & { category: string }> }).methods;
    const surfaceMethods = (apiSurfaceJson as { methods: Record<string, Record<string, unknown>> }).methods;
    const writeDefinitions = Object.entries(abiMethods)
      .filter(([key, method]) => method.category === "write" && Boolean(surfaceMethods[key]))
      .map(([key, method]) => ({ key, ...method, ...surfaceMethods[key] }));

    expect(writeDefinitions).toHaveLength(258);
    for (const definition of writeDefinitions) {
      await expect(executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          auth: {
            apiKey: "read-only-key",
            label: "read-only",
            signerId: "reader",
            allowGasless: false,
            roles: ["read-only"],
          },
        }) as never,
      ), definition.key).rejects.toThrow("API key not permitted for write execution");
    }

    expect(mocked.decodeParamsFromWire).not.toHaveBeenCalled();
    expect(context.providerRouter.withProvider).not.toHaveBeenCalled();
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("rejects configured API-key/wallet confusion for every mounted write before decoding or provider access", async () => {
    const context = buildContext();
    const abiMethods = (abiRegistryJson as { methods: Record<string, Record<string, unknown> & { category: string; gaslessModes?: string[] }> }).methods;
    const surfaceMethods = (apiSurfaceJson as { methods: Record<string, Record<string, unknown>> }).methods;
    const writeDefinitions = Object.entries(abiMethods)
      .filter(([key, method]) => method.category === "write" && Boolean(surfaceMethods[key]))
      .map(([key, method]) => ({ key, ...method, ...surfaceMethods[key] }));

    expect(writeDefinitions).toHaveLength(258);
    for (const definition of writeDefinitions) {
      await expect(executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          auth: {
            apiKey: "buyer-key",
            label: "buyer",
            signerId: "buyer",
            walletAddress: "0x00000000000000000000000000000000000000aa",
            allowGasless: true,
            roles: ["buyer"],
          },
          api: {
            gaslessMode: definition.gaslessModes?.includes("cdpSmartWallet") ? "cdpSmartWallet" : "none",
            executionSource: "auto",
          },
          walletAddress: "0x00000000000000000000000000000000000000bb",
          wireParams: [],
        }) as never,
      ), definition.key).rejects.toThrow(
        "API key not permitted: configured walletAddress does not match x-wallet-address",
      );
    }

    expect(mocked.assertRequestedWalletAuthorized).toHaveBeenCalledTimes(writeDefinitions.length);
    expect(mocked.decodeParamsFromWire).not.toHaveBeenCalled();
    expect(context.providerRouter.withProvider).not.toHaveBeenCalled();
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.submitSmartWalletCall).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("rejects actor-scoped write roles across every admin route before decoding or provider access", async () => {
    const context = buildContext();
    const abiMethods = (abiRegistryJson as { methods: Record<string, Record<string, unknown> & { category: string }> }).methods;
    const surfaceMethods = (apiSurfaceJson as { methods: Record<string, Record<string, unknown> & { classification?: string }> }).methods;
    const adminDefinitions = Object.entries(abiMethods)
      .filter(([key, method]) => method.category === "write" && surfaceMethods[key]?.classification === "admin")
      .map(([key, method]) => ({ key, ...method, ...surfaceMethods[key] }));
    const actorRoles = ["buyer", "seller", "licensee", "collaborator"];

    expect(adminDefinitions).toHaveLength(49);
    for (const role of actorRoles) {
      for (const definition of adminDefinitions) {
        await expect(executeHttpMethodDefinition(
          context as never,
          definition as never,
          buildRequest({
            auth: {
              apiKey: `${role}-key`,
              label: role,
              signerId: role,
              allowGasless: false,
              roles: [role],
            },
          }) as never,
        ), `${role}: ${definition.key}`).rejects.toThrow("API key not permitted for admin execution");
      }
    }

    expect(mocked.assertAdminAuthorized).toHaveBeenCalledTimes(adminDefinitions.length * actorRoles.length);
    expect(mocked.assertAdminNetworkAuthorized).not.toHaveBeenCalled();
    expect(mocked.decodeParamsFromWire).not.toHaveBeenCalled();
    expect(context.providerRouter.withProvider).not.toHaveBeenCalled();
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("rejects every admin route on a non-loopback RPC before decoding or provider access", async () => {
    const context = buildContext();
    context.config.cbdpRpcUrl = "https://sepolia.base.org";
    context.config.alchemyRpcUrl = "http://127.0.0.1:8545";
    const abiMethods = (abiRegistryJson as { methods: Record<string, Record<string, unknown> & { category: string }> }).methods;
    const surfaceMethods = (apiSurfaceJson as { methods: Record<string, Record<string, unknown> & { classification?: string }> }).methods;
    const adminDefinitions = Object.entries(abiMethods)
      .filter(([key, method]) => method.category === "write" && surfaceMethods[key]?.classification === "admin")
      .map(([key, method]) => ({ key, ...method, ...surfaceMethods[key] }));

    mocked.assertAdminNetworkAuthorized.mockImplementation(() => {
      throw new Error("API key not permitted for live admin execution");
    });

    expect(adminDefinitions).toHaveLength(49);
    for (const definition of adminDefinitions) {
      await expect(executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          auth: {
            apiKey: "founder-key",
            label: "founder",
            signerId: "founder",
            allowGasless: false,
            roles: ["founder"],
          },
        }) as never,
      ), definition.key).rejects.toThrow("API key not permitted for live admin execution");
    }

    expect(mocked.assertAdminNetworkAuthorized).toHaveBeenCalledTimes(adminDefinitions.length);
    expect(mocked.assertAdminNetworkAuthorized).toHaveBeenCalledWith("https://sepolia.base.org", false);
    expect(mocked.decodeParamsFromWire).not.toHaveBeenCalled();
    expect(context.providerRouter.withProvider).not.toHaveBeenCalled();
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("gates admin writes against cbdp while allowing a remote diagnostics provider", async () => {
    const context = buildContext();
    context.config.cbdpRpcUrl = "http://127.0.0.1:8545";
    context.config.alchemyRpcUrl = "https://alchemy.example/base-sepolia";
    const decodeSentinel = new Error("admin request reached wire decoding");
    mocked.decodeParamsFromWire.mockImplementationOnce(() => {
      throw decodeSentinel;
    });

    await expect(executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition({ classification: "admin" }) as never,
      buildRequest({
        auth: {
          apiKey: "founder-key",
          label: "founder",
          signerId: "founder",
          allowGasless: false,
          roles: ["founder"],
        },
      }) as never,
    )).rejects.toBe(decodeSentinel);

    expect(mocked.assertAdminNetworkAuthorized).toHaveBeenCalledOnce();
    expect(mocked.assertAdminNetworkAuthorized).toHaveBeenCalledWith("http://127.0.0.1:8545", false);
    expect(context.providerRouter.withProvider).not.toHaveBeenCalled();
  });

  it("passes the parsed live-admin opt-in to the network gate", async () => {
    const context = buildContext();
    context.config.cbdpRpcUrl = "https://sepolia.base.org";
    context.config.allowLiveAdminWrites = true;
    const decodeSentinel = new Error("opted-in admin request reached wire decoding");
    mocked.decodeParamsFromWire.mockImplementationOnce(() => {
      throw decodeSentinel;
    });

    await expect(executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition({ classification: "admin" }) as never,
      buildRequest() as never,
    )).rejects.toBe(decodeSentinel);

    expect(mocked.assertAdminNetworkAuthorized).toHaveBeenCalledOnce();
    expect(mocked.assertAdminNetworkAuthorized).toHaveBeenCalledWith("https://sepolia.base.org", true);
    expect(context.providerRouter.withProvider).not.toHaveBeenCalled();
  });

  it("rejects direct-write API-key/signer confusion across every mounted write before persistence or submission", async () => {
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.decodeParamsFromWire.mockReturnValue([]);
    const context = buildContext();
    const abiMethods = (abiRegistryJson as { methods: Record<string, Record<string, unknown> & { category: string }> }).methods;
    const surfaceMethods = (apiSurfaceJson as { methods: Record<string, Record<string, unknown>> }).methods;
    const writeDefinitions = Object.entries(abiMethods)
      .filter(([key, method]) => method.category === "write" && Boolean(surfaceMethods[key]))
      .map(([key, method]) => ({ key, ...method, ...surfaceMethods[key] }));

    expect(writeDefinitions).toHaveLength(258);
    for (const definition of writeDefinitions) {
      await expect(executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          auth: {
            apiKey: "founder-key",
            label: "founder",
            signerId: "founder",
            allowGasless: false,
            roles: ["founder"],
          },
          walletAddress: "0x00000000000000000000000000000000000000bb",
          wireParams: [],
        }) as never,
      ), definition.key).rejects.toThrow("API key not permitted: signerId founder does not match x-wallet-address");
    }

    expect(mocked.contractStaticCall).not.toHaveBeenCalled();
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it.each([
    "stale role membership",
    "revoked role membership",
    "expired role validity window",
    "unauthorized ownership-controlled mutation",
  ])("preserves %s preflight rejections without submitting a transaction", async (reason) => {
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractStaticCall.mockRejectedValueOnce(new Error(reason));
    const context = buildContext();

    await expect(executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition({ outputs: [] }) as never,
      buildRequest({
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    )).rejects.toThrow(reason);

    expect(mocked.contractStaticCall).toHaveBeenCalledWith("0x0000000000000000000000000000000000000001", true);
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("rejects stale, revoked, and expired roles for every actor on every role-gated write", async () => {
    const actorRoles = ["founder", "admin", "operator", "buyer", "seller", "licensee", "collaborator"];
    const lifecycleDenials = [
      "stale role membership",
      "revoked role membership",
      "expired role validity window",
    ];
    const abiMethods = (abiRegistryJson as {
      methods: Record<string, Record<string, unknown> & { category: string }>;
    }).methods;
    const surfaceMethods = (apiSurfaceJson as {
      methods: Record<string, Record<string, unknown> & { classification?: string }>;
    }).methods;
    const invariantMethods = (writeInvariantsJson as {
      methods: Record<string, { requiredActor: { kind: string } }>;
    }).methods;
    const roleGatedDefinitions = Object.entries(abiMethods)
      .filter(([key, method]) => method.category === "write"
        && Boolean(surfaceMethods[key])
        && invariantMethods[key]?.requiredActor.kind === "role")
      .map(([key, method]) => ({ key, ...method, ...surfaceMethods[key] }));
    const context = buildContext();
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify(Object.fromEntries(
      actorRoles.map((role, index) => [role, `0x${String(index + 1).repeat(64)}`]),
    ));
    mocked.decodeParamsFromWire.mockReturnValue([]);

    expect(roleGatedDefinitions).toHaveLength(147);
    expect(roleGatedDefinitions.filter(({ classification }) => classification === "admin")).toHaveLength(45);

    let rejectionCount = 0;
    let apiRoleRejectionCount = 0;
    let contractLifecycleRejectionCount = 0;
    for (const denial of lifecycleDenials) {
      mocked.contractStaticCall.mockReset();
      mocked.contractStaticCall.mockRejectedValue(new Error(denial));

      for (const role of actorRoles) {
        for (const definition of roleGatedDefinitions) {
          const apiRoleRejected = definition.classification === "admin"
            && !["founder", "admin", "operator"].includes(role);
          await expect(executeHttpMethodDefinition(
            context as never,
            definition as never,
            buildRequest({
              auth: {
                apiKey: `${role}-key`,
                label: role,
                signerId: role,
                allowGasless: false,
                roles: [role],
              },
              walletAddress: undefined,
              wireParams: [],
            }) as never,
          ), `${denial}: ${role}: ${definition.key}`).rejects.toThrow(
            apiRoleRejected ? "API key not permitted for admin execution" : denial,
          );
          rejectionCount += 1;
          if (apiRoleRejected) {
            apiRoleRejectionCount += 1;
          } else {
            contractLifecycleRejectionCount += 1;
          }
        }
      }
      expect(mocked.contractStaticCall).toHaveBeenCalledTimes(849);
    }

    expect(rejectionCount).toBe(3_087);
    expect(apiRoleRejectionCount).toBe(540);
    expect(contractLifecycleRejectionCount).toBe(2_547);
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.contractPopulateTransaction).toHaveBeenCalledTimes(2_547);
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("enforces admin role boundaries and contract-preflights every authorized actor case before mutation", async () => {
    const actorRoles = ["founder", "admin", "operator", "buyer", "seller", "licensee", "collaborator"];
    const abiMethods = (abiRegistryJson as { methods: Record<string, Record<string, unknown> & { category: string }> }).methods;
    const surfaceMethods = (apiSurfaceJson as { methods: Record<string, Record<string, unknown>> }).methods;
    const writeDefinitions = Object.entries(abiMethods)
      .filter(([key, method]) => method.category === "write" && Boolean(surfaceMethods[key]))
      .map(([key, method]) => ({ key, ...method, ...surfaceMethods[key] }));
    const context = buildContext();
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify(Object.fromEntries(
      actorRoles.map((role, index) => [role, `0x${String(index + 1).repeat(64)}`]),
    ));
    mocked.decodeParamsFromWire.mockReturnValue([]);
    mocked.contractStaticCall.mockReset();
    mocked.contractStaticCall.mockRejectedValue(new Error("contract authorization preflight rejected actor"));

    expect(writeDefinitions).toHaveLength(258);
    let rejectionCount = 0;
    let adminRoleRejectionCount = 0;
    for (const role of actorRoles) {
      for (const definition of writeDefinitions) {
        const adminRoleRejected = definition.classification === "admin" && !["founder", "admin", "operator"].includes(role);
        try {
          await executeHttpMethodDefinition(
            context as never,
            definition as never,
            buildRequest({
              auth: {
                apiKey: `${role}-key`,
                label: role,
                signerId: role,
                allowGasless: false,
                roles: [role],
              },
              walletAddress: undefined,
              wireParams: [],
            }) as never,
          );
        } catch (error) {
          expect(error).toMatchObject({
            message: adminRoleRejected
              ? "API key not permitted for admin execution"
              : "contract authorization preflight rejected actor",
          });
          rejectionCount += 1;
          if (adminRoleRejected) adminRoleRejectionCount += 1;
        }
      }
    }

    expect(rejectionCount).toBe(1_806);
    expect(adminRoleRejectionCount).toBe(196);
    expect(mocked.contractStaticCall).toHaveBeenCalledTimes(1_610);
    expect(context.txStore.insert).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("rejects invalid execution sources before any downstream work", async () => {
    const definition = buildReadDefinition({ liveRequired: true });
    const request = buildRequest({ api: { gaslessMode: "none", executionSource: "cache" } });

    await expect(executeHttpMethodDefinition(buildContext() as never, definition as never, request as never)).rejects.toThrow(
      "Facet.readMethod requires live chain execution; cached or indexed execution is not allowed",
    );
    expect(mocked.validateWireParams).toHaveBeenCalledWith(definition, []);
  });

  it("rejects unsupported indexed and gasless modes", async () => {
    const definition = buildWriteDefinition({ gaslessModes: ["signature"] });

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        definition as never,
        buildRequest({
          api: { gaslessMode: "none", executionSource: "indexed" },
          wireParams: ["0x0000000000000000000000000000000000000001"],
        }) as never,
      ),
    ).rejects.toThrow("VoiceAssetFacet.setApprovalForAll indexed execution is not implemented");

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        definition as never,
        buildRequest({
          auth: { apiKey: "founder-key", label: "founder", signerId: "founder", allowGasless: false, roles: ["service"] },
          api: { gaslessMode: "signature", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001"],
        }) as never,
      ),
    ).rejects.toThrow("API key not permitted for gasless execution");

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        definition as never,
        buildRequest({
          api: { gaslessMode: "cdpSmartWallet", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001"],
        }) as never,
      ),
    ).rejects.toThrow("VoiceAssetFacet.setApprovalForAll does not allow gaslessMode=cdpSmartWallet");
  });

  it("rejects execution sources that are outside the declared route allowlist", async () => {
    const definition = buildReadDefinition({
      executionSources: ["auto", "live"],
      liveRequired: false,
    });

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        definition as never,
        buildRequest({
          api: { gaslessMode: "none", executionSource: "cache" },
        }) as never,
      ),
    ).rejects.toThrow("Facet.readMethod does not allow executionSource=cache");
  });

  it("uses invokeRead for view methods and serializes the result", async () => {
    const definition = buildReadDefinition();
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce([]);
    mocked.invokeRead.mockResolvedValueOnce(9n);
    mocked.serializeResultToWire.mockReturnValueOnce("9");

    await expect(
      executeHttpMethodDefinition(context as never, definition as never, buildRequest() as never),
    ).resolves.toEqual({
      statusCode: 200,
      body: "9",
    });

    expect(mocked.invokeRead).toHaveBeenCalledWith(
      expect.objectContaining({
        addressBook: context.addressBook,
        providerRouter: context.providerRouter,
        cache: context.cache,
        executionSource: "auto",
      }),
      "VoiceAssetFacet",
      "readMethod",
      [],
      false,
      null,
    );
    expect(mocked.serializeResultToWire).toHaveBeenCalledWith(definition, 9n);
  });

  it("omits signerFactory for reads without signer or wallet context", async () => {
    const definition = buildReadDefinition();
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce([]);
    mocked.invokeRead.mockResolvedValueOnce("plain-provider-read");
    mocked.serializeResultToWire.mockReturnValueOnce("plain-provider-read");

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          auth: { apiKey: "read-key", label: "reader", allowGasless: false, roles: ["service"] },
          walletAddress: undefined,
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: "plain-provider-read",
    });

    expect(mocked.invokeRead).toHaveBeenCalledWith(
      expect.objectContaining({
        signerFactory: undefined,
      }),
      "VoiceAssetFacet",
      "readMethod",
      [],
      false,
      null,
    );
  });

  it("continues write submission after a previously rejected signer queue entry", async () => {
    const privateKey = "0x" + "11".repeat(32);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: privateKey });
    const context = buildContext();
    const queueKey = __testOnly.signerQueueKey("primary", `wallet:${privateKey}`);
    const priorFailure = Promise.reject(new Error("prior failure"));
    void priorFailure.catch(() => undefined);
    context.signerQueues.set(queueKey, priorFailure);
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValueOnce(true);

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xsubmitted",
        result: true,
      },
    });
  });

  it("uses a wallet-backed signerFactory for wallet-scoped reads", async () => {
    const definition = buildReadDefinition();
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce([]);
    mocked.invokeRead.mockImplementationOnce(async (runtime) => {
      const runner = await runtime.signerFactory?.({ name: "provider" });
      return runner;
    });
    mocked.serializeResultToWire.mockReturnValueOnce("ok");

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          auth: { apiKey: "reader-key", label: "reader", allowGasless: false, roles: ["service"] },
          walletAddress: "0x00000000000000000000000000000000000000bb",
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: "ok",
    });

    const walletRunner = mocked.serializeResultToWire.mock.calls[0]?.[1];
    const { VoidSigner } = await import("ethers");
    expect(walletRunner).toBeInstanceOf(VoidSigner);
    expect(walletRunner).toMatchObject({
      address: "0x00000000000000000000000000000000000000bb",
    });
  });

  it("falls back to a wallet-backed void signer for reads when no signer key is available", async () => {
    const definition = buildReadDefinition();
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce([]);
    mocked.invokeRead.mockImplementationOnce(async (runtime) => {
      const runner = await runtime.signerFactory?.({ name: "provider" });
      return runner;
    });
    mocked.serializeResultToWire.mockReturnValueOnce("ok");

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          auth: { apiKey: "reader-key", label: "reader", allowGasless: false, roles: ["service"] },
          walletAddress: "0x00000000000000000000000000000000000000cc",
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: "ok",
    });

    const walletRunner = mocked.serializeResultToWire.mock.calls.at(-1)?.[1];
    const { VoidSigner } = await import("ethers");
    expect(walletRunner).toBeInstanceOf(VoidSigner);
    expect(walletRunner).toMatchObject({
      address: "0x00000000000000000000000000000000000000cc",
    });
  });

  it("uses signer-backed reads when the API key maps to a private key", async () => {
    const definition = buildReadDefinition();
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce([]);
    mocked.invokeRead.mockImplementationOnce(async (runtime) => {
      const runner = await runtime.signerFactory?.({ name: "provider" });
      return runner;
    });
    mocked.serializeResultToWire.mockReturnValueOnce("signer-read");
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          walletAddress: undefined,
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: "signer-read",
    });

    const signerRunner = mocked.serializeResultToWire.mock.calls.at(-1)?.[1];
    expect(signerRunner).toMatchObject({
      address: "wallet:0xabc",
    });
    expect(context.signerRunners.get("founder:read")).toBe(signerRunner);
  });

  it("reuses cached signer runners for repeated signer-backed reads on the same provider", async () => {
    const definition = buildReadDefinition();
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValue([]);
    mocked.invokeRead.mockImplementation(async (runtime) => runtime.signerFactory?.({ name: "provider" } as never));
    mocked.serializeResultToWire
      .mockReturnValueOnce("signer-read-one")
      .mockReturnValueOnce("signer-read-two");
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({ walletAddress: undefined }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: "signer-read-one",
    });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({ walletAddress: undefined }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: "signer-read-two",
    });

    const firstRunner = mocked.serializeResultToWire.mock.calls[0]?.[1];
    const secondRunner = mocked.serializeResultToWire.mock.calls[1]?.[1];
    expect(firstRunner).toBe(secondRunner);
    expect(context.signerRunners.size).toBe(1);
  });

  it("falls back to canonical tuple signatures when ethers rejects shorthand tuple fragments", async () => {
    const context = buildContext();
    const definition = buildWriteDefinition({
      key: "VoiceAssetFacet.configureNestedTuple",
      wrapperKey: "configureNestedTuple",
      methodName: "configureNestedTuple",
      signature: "configureNestedTuple(tuple)",
      inputs: [{
        type: "tuple",
        components: [
          { type: "address" },
          {
            type: "tuple[]",
            components: [
              { type: "uint256" },
              { type: "address" },
            ],
          },
        ],
      }],
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce([
      [
        "0x0000000000000000000000000000000000000001",
        [[1n, "0x0000000000000000000000000000000000000002"]],
      ],
    ]);
    mocked.serializeResultToWire.mockReturnValueOnce(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.contractGetFunction.mockImplementation((signature: string) => {
      if (signature === "configureNestedTuple(tuple)") {
        throw new Error("invalid function fragment");
      }
      expect(signature).toBe("configureNestedTuple((address,(uint256,address)[]))");
      return {
        staticCall: mocked.contractStaticCall,
        populateTransaction: mocked.contractPopulateTransaction,
      };
    });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          wireParams: [[
            "0x0000000000000000000000000000000000000001",
            [["1", "0x0000000000000000000000000000000000000002"]],
          ]],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xsubmitted",
        result: false,
      },
    });

    expect(mocked.contractGetFunction).toHaveBeenNthCalledWith(1, "configureNestedTuple(tuple)");
    expect(mocked.contractGetFunction).toHaveBeenNthCalledWith(2, "configureNestedTuple((address,(uint256,address)[]))");
  });

  it("falls back to the provider runner when signer resolution fails for a read without a wallet", async () => {
    const definition = buildReadDefinition();
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce([]);
    mocked.invokeRead.mockImplementationOnce(async (runtime) => {
      const provider = { name: "provider-fallback" };
      return runtime.signerFactory?.(provider as never);
    });
    mocked.serializeResultToWire.mockReturnValueOnce("provider-read");

    await expect(
      executeHttpMethodDefinition(
        context as never,
        definition as never,
        buildRequest({
          walletAddress: undefined,
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: "provider-read",
    });

    expect(mocked.serializeResultToWire.mock.calls.at(-1)?.[1]).toEqual({
      name: "provider-fallback",
    });
  });

  it("rejects writes without a signer for direct submission", async () => {
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", 1n]);

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: { apiKey: "read-key", label: "reader", allowGasless: true, roles: ["service"] },
          api: { gaslessMode: "none", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001"],
        }) as never,
      ),
    ).rejects.toThrow("write method VoiceAssetFacet.setApprovalForAll requires signerFactory");
  });

  it("rejects direct writes when the auth context omits signer identity", async () => {
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({
      founder: "0x" + "11".repeat(32),
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: {
            apiKey: "founder-key",
            label: "founder",
            signerId: undefined,
            allowGasless: false,
            roles: ["service"],
          },
          api: { gaslessMode: "none", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toThrow("write method VoiceAssetFacet.setApprovalForAll requires signerFactory");
  });

  it("rejects signature-relay writes without a signer during final submission", async () => {
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractStaticCall.mockResolvedValueOnce([true]);
    mocked.serializeResultToWire.mockReturnValueOnce(true);

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: { apiKey: "reader-key", label: "reader", allowGasless: true, roles: ["service"] },
          api: { gaslessMode: "signature", executionSource: "auto" },
          walletAddress: "0x00000000000000000000000000000000000000bb",
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toThrow("write method VoiceAssetFacet.setApprovalForAll requires signerFactory");
  });

  it("uses the provider runner for preview-only writes when neither signer nor wallet context is available", async () => {
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractStaticCall.mockResolvedValueOnce([true]);

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: { apiKey: "reader-key", label: "reader", allowGasless: true, roles: ["service"] },
          api: { gaslessMode: "signature", executionSource: "auto" },
          walletAddress: undefined,
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toThrow("write method VoiceAssetFacet.setApprovalForAll requires signerFactory");

    expect(mocked.contractStaticCall).toHaveBeenCalledWith("0x0000000000000000000000000000000000000001", true);
  });

  it("wraps missing signer-key preview failures with null write diagnostics", async () => {
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          walletAddress: undefined,
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "missing private key for signer founder",
      diagnostics: expect.objectContaining({
        signer: null,
        provider: null,
        actors: [],
        trace: { status: "disabled" },
      }),
    });
  });

  it("enforces the cdp smart-wallet allowlist and spend cap after preview", async () => {
    mocked.decodeParamsFromWire.mockReturnValue(["0x0000000000000000000000000000000000000001", true]);

    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    process.env.API_LAYER_GASLESS_ALLOWLIST = "SomeOtherFacet.other";
    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          api: { gaslessMode: "cdpSmartWallet", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toThrow("gasless smart-wallet action not allowlisted: VoiceAssetFacet.setApprovalForAll");

    process.env.API_LAYER_GASLESS_ALLOWLIST = "VoiceAssetFacet.setApprovalForAll";
    process.env.API_LAYER_GASLESS_SPEND_CAPS_JSON = JSON.stringify({ "VoiceAssetFacet.setApprovalForAll": "1" });
    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          api: { gaslessMode: "cdpSmartWallet", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toThrow("non-zero spend caps are not yet supported for VoiceAssetFacet.setApprovalForAll");

    process.env.API_LAYER_GASLESS_SPEND_CAPS_JSON = JSON.stringify({ "SomeOtherFacet.other": "7" });
    mocked.submitSmartWalletCall.mockResolvedValueOnce({
      userOperationHash: "0xuserop-zero-cap",
      status: "submitted",
    });

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          api: { gaslessMode: "cdpSmartWallet", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toMatchObject({
      statusCode: 202,
      body: {
        relay: {
          userOperationHash: "0xuserop-zero-cap",
        },
      },
    });
  });

  it("uses the built-in cdp smart-wallet allowlist when no override is configured", async () => {
    mocked.decodeParamsFromWire.mockReset();
    mocked.decodeParamsFromWire.mockReturnValue(["0x0000000000000000000000000000000000000001"]);
    mocked.submitSmartWalletCall.mockResolvedValue({
      userOperationHash: "0xdefault-allowlist-userop",
      status: "submitted",
    });
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition({
          key: "DelegationFacet.delegate",
          facetName: "DelegationFacet",
          wrapperKey: "delegate",
          methodName: "delegate",
          signature: "delegate",
          inputs: [{ type: "address" }],
          outputs: [],
        }) as never,
        buildRequest({
          api: { gaslessMode: "cdpSmartWallet", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001"],
        }) as never,
      ),
    ).resolves.toMatchObject({
      statusCode: 202,
      body: {
        relay: {
          userOperationHash: "0xdefault-allowlist-userop",
          status: "submitted",
        },
      },
    });
  });

  it("submits cdp smart-wallet requests and persists relay metadata", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValue(true);
    mocked.submitSmartWalletCall.mockResolvedValueOnce({
      userOperationHash: "0xuserop",
      status: "submitted",
    });
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    process.env.API_LAYER_GASLESS_ALLOWLIST = "VoiceAssetFacet.setApprovalForAll";

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          api: { gaslessMode: "cdpSmartWallet", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        relay: {
          userOperationHash: "0xuserop",
          status: "submitted",
        },
        result: true,
      },
    });

    expect(context.txStore.insert).toHaveBeenCalledWith(expect.objectContaining({
      ownerHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      status: "queued",
      relayMode: "cdpSmartWallet",
      apiKeyLabel: "founder",
    }));
    expect(mocked.submitSmartWalletCall).toHaveBeenCalledWith({
      to: "0x0000000000000000000000000000000000000001",
      data: expect.any(String),
      value: "0x0",
    });
    expect(context.txStore.update).toHaveBeenCalledWith("req-1", expect.objectContaining({
      status: "submitted",
      requestHash: "0xuserop",
    }));
  });

  it("returns null request ids for cdp smart-wallet submissions when persistence is skipped", async () => {
    const context = buildContext({
      txStore: {
        insert: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockResolvedValue(undefined),
        get: vi.fn().mockResolvedValue(null),
      },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.submitSmartWalletCall.mockResolvedValueOnce({
      userOperationHash: "0xuserop",
      status: "submitted",
    });
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    process.env.API_LAYER_GASLESS_ALLOWLIST = "VoiceAssetFacet.setApprovalForAll";

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition({
          outputs: [],
        }) as never,
        buildRequest({
          api: { gaslessMode: "cdpSmartWallet", executionSource: "auto" },
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: null,
        relay: {
          userOperationHash: "0xuserop",
          status: "submitted",
        },
        result: null,
      },
    });

    expect(context.txStore.update).not.toHaveBeenCalled();
  });

  it("falls back to the canonical ABI signature when the manifest signature is rejected", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce([
      [{ owner: "0x0000000000000000000000000000000000000001", enabled: true }],
    ]);
    mocked.serializeResultToWire.mockReturnValue(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.contractGetFunction
      .mockImplementationOnce(() => {
        throw new Error("invalid function fragment");
      })
      .mockImplementation((_signature: string) => ({
        staticCall: mocked.contractStaticCall,
        populateTransaction: mocked.contractPopulateTransaction,
      }));

    await executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition({
        signature: "setOperators(tuple[])",
        methodName: "setOperators",
        inputs: [{
          type: "tuple[]",
          components: [
            { name: "owner", type: "address" },
            { name: "enabled", type: "bool" },
          ],
        }],
      }) as never,
      buildRequest({
        wireParams: [[{ owner: "0x0000000000000000000000000000000000000001", enabled: true }]],
      }) as never,
    );

    expect(mocked.contractGetFunction).toHaveBeenCalledWith("setOperators(tuple[])");
    expect(mocked.contractGetFunction).toHaveBeenCalledWith("setOperators((address,bool)[])");
  });

  it("rethrows non-fragment contract lookup failures without canonical fallback", async () => {
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0x" + "11".repeat(32) });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractGetFunction.mockImplementation(() => {
      throw new Error("resolver exploded");
    });

    await expect(
      executeHttpMethodDefinition(
        buildContext() as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toThrow("resolver exploded");

    expect(mocked.contractGetFunction).toHaveBeenCalledWith("setApprovalForAll");
    expect(mocked.contractGetFunction).not.toHaveBeenCalledWith("setApprovalForAll(address,bool)");
  });

  it("submits direct writes and stores the tx hash", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValue(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xsubmitted",
        result: false,
      },
    });

    expect(context.txStore.insert).toHaveBeenCalledWith(expect.objectContaining({
      ownerHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      status: "submitting",
      relayMode: "direct",
    }));
    expect(context.txStore.update).toHaveBeenCalledWith("req-1", expect.objectContaining({
      status: "submitted",
      txHash: "0xsubmitted",
    }));
  });

  it("reuses the cached signer runner across repeated direct writes on the same provider", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValue(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toMatchObject({
      statusCode: 202,
      body: { txHash: "0xsubmitted" },
    });

    const firstRunner = context.signerRunners.get("founder:primary");
    expect(firstRunner).toBeDefined();

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toMatchObject({
      statusCode: 202,
      body: { txHash: "0xsubmitted" },
    });

    expect(context.signerRunners.get("founder:primary")).toBe(firstRunner);
    expect(context.signerRunners.size).toBe(1);
  });

  it("preserves submissions that return no transaction hash", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValueOnce(false);
    mocked.walletSendTransaction.mockResolvedValueOnce({ status: "pending" });
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: undefined,
        result: false,
      },
    });

    expect(context.txStore.update).toHaveBeenCalledWith("req-1", expect.objectContaining({
      status: "submitted",
      txHash: undefined,
      responsePayload: { request: expect.any(Object), status: "pending" },
    }));
  });

  it("marks signature-mode writes as relaying-signature before direct submission", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValueOnce(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          api: { gaslessMode: "signature", executionSource: "auto" },
          walletAddress: "0x00000000000000000000000000000000000000aa",
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xsubmitted",
        result: false,
      },
    });

    expect(context.txStore.insert).toHaveBeenCalledWith(expect.objectContaining({
      ownerHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      status: "relaying-signature",
      relayMode: "signature",
    }));
  });

  it("returns null previews for write methods without outputs", async () => {
    const context = buildContext({
      txStore: {
        insert: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockResolvedValue(undefined),
        get: vi.fn().mockResolvedValue(null),
      },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition({
          outputs: [],
        }) as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: null,
        txHash: "0xsubmitted",
        result: null,
      },
    });

    expect(context.txStore.update).not.toHaveBeenCalled();
  });

  it("retries nonce-expired submissions and advances the local nonce", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValue(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.walletSendTransaction
      .mockRejectedValueOnce(new Error("nonce too low"))
      .mockResolvedValueOnce({ hash: "0xretried" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xretried",
        result: false,
      },
    });

    expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(2);
    const queueKey = __testOnly.signerQueueKey("primary", "wallet:0xabc");
    expect(context.signerNonces.get(queueKey)).toBe(6);
  });

  it("reconciles local nonce state after a loopback fork rewind", async () => {
    const context = buildContext();
    context.config.cbdpRpcUrl = "http://127.0.0.1:8548";
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValue(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    const queueKey = __testOnly.signerQueueKey("primary", "wallet:0xabc");
    context.signerNonces.set(queueKey, 9);

    await executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition() as never,
      buildRequest({
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    );

    expect(mocked.walletSendTransaction).toHaveBeenCalledWith(expect.objectContaining({ nonce: 4 }));
    expect(context.signerNonces.get(queueKey)).toBe(5);
  });

  it("bypasses cached provider nonces when reconciling a loopback fork rewind", async () => {
    const rawNonceProvider = {
      getTransactionReceipt: vi.fn().mockResolvedValue(null),
      getTransactionCount: vi.fn().mockResolvedValue(9),
      estimateGas: vi.fn().mockResolvedValue(50_000n),
      send: vi.fn().mockResolvedValue("0x4"),
    };
    const context = buildContext({
      providerRouter: {
        withProvider: vi.fn().mockImplementation(async (
          _kind: string,
          _label: string,
          work: (provider: unknown, providerName: string) => Promise<unknown>,
        ) => work(rawNonceProvider, "primary")),
      },
    });
    context.config.cbdpRpcUrl = "http://127.0.0.1:8548";
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValue(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    const queueKey = __testOnly.signerQueueKey("primary", "wallet:0xabc");
    context.signerNonces.set(queueKey, 9);

    await executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition() as never,
      buildRequest({
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    );

    expect(rawNonceProvider.send).toHaveBeenCalledWith(
      "eth_getTransactionCount",
      ["wallet:0xabc", "pending"],
    );
    expect(rawNonceProvider.getTransactionCount).not.toHaveBeenCalled();
    expect(mocked.walletSendTransaction).toHaveBeenCalledWith(expect.objectContaining({ nonce: 4 }));
    expect(context.signerNonces.get(queueKey)).toBe(5);
  });

  it("shares nonce state across wallet aliases without carrying it across signer-map rotation", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValue(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValue(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc", alias: "0xabc" });

    await executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition() as never,
      buildRequest({
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    );

    await executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition() as never,
      buildRequest({
        auth: { ...buildRequest().auth, apiKey: "alias-key", signerId: "alias" },
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    );

    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xdef" });
    await executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition() as never,
      buildRequest({
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    );

    expect(mocked.walletSendTransaction).toHaveBeenNthCalledWith(1, expect.objectContaining({ nonce: 4 }));
    expect(mocked.walletSendTransaction).toHaveBeenNthCalledWith(2, expect.objectContaining({ nonce: 5 }));
    expect(mocked.walletSendTransaction).toHaveBeenNthCalledWith(3, expect.objectContaining({ nonce: 4 }));
    expect(context.signerNonces.get(
      __testOnly.signerQueueKey("primary", "wallet:0xabc"),
    )).toBe(6);
    expect(context.signerNonces.get(
      __testOnly.signerQueueKey("primary", "wallet:0xdef"),
    )).toBe(5);
  });

  it("preserves the active signer queue entry until a queued write finishes", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValue(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValue(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    let releaseFirst!: () => void;
    const firstSubmission = new Promise<{ hash: string }>((resolve) => {
      releaseFirst = () => resolve({ hash: "0xfirst" });
    });
    mocked.walletSendTransaction
      .mockImplementationOnce(() => firstSubmission)
      .mockResolvedValueOnce({ hash: "0xsecond" });

    const firstWrite = executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition() as never,
      buildRequest({
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    );

    await vi.waitFor(() => {
      expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(1);
    });

    const secondWrite = executeHttpMethodDefinition(
      context as never,
      buildWriteDefinition() as never,
      buildRequest({
        wireParams: ["0x0000000000000000000000000000000000000001", true],
      }) as never,
    );

    await Promise.resolve();
    expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(1);

    releaseFirst();

    await expect(firstWrite).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xfirst",
        result: false,
      },
    });
    await expect(secondWrite).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xsecond",
        result: false,
      },
    });

    expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(2);
    expect(context.signerQueues.size).toBe(0);
  });

  it("fails after exhausting nonce-expired retries and returns the last retry diagnostics", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.walletSendTransaction
      .mockRejectedValueOnce(new Error("nonce too low"))
      .mockRejectedValueOnce(new Error("nonce expired"))
      .mockRejectedValueOnce(new Error("nonce has already been used"));

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "nonce has already been used",
      diagnostics: expect.objectContaining({
        signer: "wallet:0xabc",
        provider: "primary",
        cause: "nonce has already been used",
      }),
    });

    expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(3);
    const queueKey = __testOnly.signerQueueKey("primary", "wallet:0xabc");
    expect(context.signerNonces.has(queueKey)).toBe(false);

    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValueOnce(false);
    mocked.walletSendTransaction.mockResolvedValueOnce({ hash: "0xrecovered" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toMatchObject({
      statusCode: 202,
      body: { txHash: "0xrecovered" },
    });

    expect(mocked.walletSendTransaction).toHaveBeenNthCalledWith(4, expect.objectContaining({ nonce: 4 }));
    expect(context.signerNonces.get(queueKey)).toBe(5);
  });

  it("surfaces primitive nonce-expired failures after all retries are exhausted", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.walletSendTransaction
      .mockRejectedValueOnce("nonce expired")
      .mockRejectedValueOnce("nonce has already been used")
      .mockRejectedValueOnce("nonce too low");

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "nonce too low",
      diagnostics: expect.objectContaining({
        cause: "nonce too low",
      }),
    });

    const queueKey = __testOnly.signerQueueKey("primary", "wallet:0xabc");
    expect(context.signerNonces.has(queueKey)).toBe(false);
  });

  it.each([
    "already known",
    "replacement fee too low",
    "replacement transaction underpriced",
    "transaction underpriced",
  ])("fails closed without resubmission for the ambiguous RPC outcome: %s", async (message) => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.walletSendTransaction.mockRejectedValueOnce(new Error(message));

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message,
      diagnostics: expect.objectContaining({
        signer: "wallet:0xabc",
        provider: "primary",
        cause: message,
      }),
    });

    expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(1);
    const queueKey = __testOnly.signerQueueKey("primary", "wallet:0xabc");
    expect(context.signerNonces.has(queueKey)).toBe(false);
  });

  it("retries direct writes across the alternate nonce-expired message variants before succeeding", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValueOnce(false);
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });
    mocked.walletSendTransaction
      .mockRejectedValueOnce(new Error("nonce has already been used"))
      .mockRejectedValueOnce(new Error("nonce expired"))
      .mockResolvedValueOnce({ hash: "0xrecovered" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xrecovered",
        result: false,
      },
    });

    expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(3);
    const queueKey = __testOnly.signerQueueKey("primary", "wallet:0xabc");
    expect(context.signerNonces.get(queueKey)).toBe(7);
  });

  it("wraps non-nonce submission failures with failure diagnostics and simulation output", async () => {
    const context = buildContext({
      config: {
        alchemyDiagnosticsEnabled: true,
        alchemySimulationEnabled: true,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemySimulationBlock: "latest",
        alchemyTraceTimeout: 5_000,
      },
      alchemy: { mocked: true },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.simulateTransactionWithAlchemy.mockResolvedValueOnce({ topLevelCall: { gasUsed: "123" } });
    mocked.traceCallWithAlchemy.mockResolvedValueOnce({ status: "failed", reason: "execution reverted" });
    mocked.readActorStates.mockResolvedValueOnce([{ address: "wallet:0xabc", nonce: "4" }]);
    mocked.walletSendTransaction.mockRejectedValueOnce(new Error("execution reverted"));
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "execution reverted",
      diagnostics: expect.objectContaining({
        signer: "wallet:0xabc",
        provider: "primary",
        simulation: { topLevelCall: { gasUsed: "123" } },
        trace: { status: "failed", reason: "execution reverted" },
        actors: [{ address: "wallet:0xabc", nonce: "4" }],
      }),
    });
  });

  it("wraps primitive submission failures without simulation payloads", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.walletSendTransaction.mockRejectedValueOnce("plain failure");
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "plain failure",
      diagnostics: expect.objectContaining({
        cause: "plain failure",
        trace: { status: "disabled" },
      }),
    });
  });

  it("blocks writes when enforced Alchemy simulation reports an error", async () => {
    const context = buildContext({
      config: {
        alchemyDiagnosticsEnabled: false,
        alchemySimulationEnabled: true,
        alchemySimulationEnforced: true,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemySimulationBlock: "latest",
        alchemyTraceTimeout: 5_000,
      },
      alchemy: { mocked: true },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.simulateTransactionWithAlchemy.mockResolvedValueOnce({
      topLevelCall: { error: "simulation reverted" },
    });
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "simulation reverted",
      diagnostics: expect.objectContaining({
        signer: "wallet:0xabc",
        provider: "primary",
        simulation: { topLevelCall: { error: "simulation reverted" } },
      }),
    });

    expect(mocked.walletSendTransaction).not.toHaveBeenCalled();
  });

  it("continues enforced writes when Alchemy returns an empty simulation error field", async () => {
    const context = buildContext({
      config: {
        alchemyDiagnosticsEnabled: false,
        alchemySimulationEnabled: true,
        alchemySimulationEnforced: true,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemySimulationBlock: "latest",
        alchemyTraceTimeout: 5_000,
      },
      alchemy: { mocked: true },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.serializeResultToWire.mockReturnValueOnce(false);
    mocked.simulateTransactionWithAlchemy.mockResolvedValueOnce({
      topLevelCall: { error: undefined },
    });
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).resolves.toEqual({
      statusCode: 202,
      body: {
        requestId: "req-1",
        txHash: "0xsubmitted",
        result: false,
      },
    });

    expect(mocked.walletSendTransaction).toHaveBeenCalledTimes(1);
  });

  it("preserves simulation diagnostics when nonce retries are exhausted", async () => {
    const context = buildContext({
      config: {
        alchemyDiagnosticsEnabled: false,
        alchemySimulationEnabled: true,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemySimulationBlock: "latest",
        alchemyTraceTimeout: 5_000,
      },
      alchemy: { mocked: true },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.simulateTransactionWithAlchemy.mockResolvedValueOnce({ topLevelCall: { gasUsed: "999" } });
    mocked.walletSendTransaction
      .mockRejectedValueOnce(new Error("nonce too low"))
      .mockRejectedValueOnce(new Error("nonce expired"))
      .mockRejectedValueOnce(new Error("nonce has already been used"));
    process.env.API_LAYER_SIGNER_MAP_JSON = JSON.stringify({ founder: "0xabc" });

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "nonce has already been used",
      diagnostics: expect.objectContaining({
        simulation: { topLevelCall: { gasUsed: "999" } },
        cause: "nonce has already been used",
      }),
    });
  });

  it("wraps preview failures with diagnostics and wallet fallback context", async () => {
    const context = buildContext({
      config: {
        alchemyDiagnosticsEnabled: true,
        alchemySimulationEnabled: false,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemySimulationBlock: "latest",
        alchemyTraceTimeout: 5_000,
      },
      alchemy: { mocked: true },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractStaticCall.mockRejectedValueOnce(new Error("preview reverted"));

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: { apiKey: "reader-key", label: "reader", allowGasless: true, roles: ["service"] },
          api: { gaslessMode: "signature", executionSource: "auto" },
          walletAddress: "0x00000000000000000000000000000000000000aa",
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "preview reverted",
      diagnostics: expect.objectContaining({
        signer: "0x00000000000000000000000000000000000000aa",
        provider: null,
        trace: { status: "disabled" },
      }),
    });
  });

  it("preserves preview diagnostics when signer preparation also fails", async () => {
    const context = buildContext();
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractStaticCall.mockRejectedValueOnce(new Error("preview reverted"));

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "missing private key for signer founder",
      diagnostics: expect.objectContaining({
        provider: null,
        signer: null,
        cause: "missing private key for signer founder",
      }),
    });
  });

  it("stringifies non-Error preview failures before attaching diagnostics", async () => {
    const context = buildContext({
      config: {
        alchemyDiagnosticsEnabled: true,
        alchemySimulationEnabled: false,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemySimulationBlock: "latest",
        alchemyTraceTimeout: 5_000,
      },
      alchemy: { mocked: true },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractStaticCall.mockRejectedValueOnce("preview reverted");

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: { apiKey: "reader-key", label: "reader", allowGasless: true, roles: ["service"] },
          api: { gaslessMode: "signature", executionSource: "auto" },
          walletAddress: "0x00000000000000000000000000000000000000aa",
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "preview reverted",
      diagnostics: expect.objectContaining({
        cause: "preview reverted",
        signer: "0x00000000000000000000000000000000000000aa",
        trace: { status: "disabled" },
      }),
    });
  });

  it("preserves preview failures when auth omits signer identity and write preparation is skipped", async () => {
    const context = buildContext({
      config: {
        alchemyDiagnosticsEnabled: true,
        alchemySimulationEnabled: false,
        alchemySimulationEnforced: false,
        alchemyEndpointDetected: true,
        alchemyRpcUrl: "https://alchemy.example",
        alchemySimulationBlock: "latest",
        alchemyTraceTimeout: 5_000,
      },
      alchemy: { mocked: true },
    });
    mocked.decodeParamsFromWire.mockReturnValueOnce(["0x0000000000000000000000000000000000000001", true]);
    mocked.contractStaticCall.mockRejectedValueOnce(new Error("preview reverted"));

    await expect(
      executeHttpMethodDefinition(
        context as never,
        buildWriteDefinition() as never,
        buildRequest({
          auth: { apiKey: "reader-key", label: "reader", signerId: undefined, allowGasless: true, roles: ["service"] },
          api: { gaslessMode: "signature", executionSource: "auto" },
          walletAddress: undefined,
          wireParams: ["0x0000000000000000000000000000000000000001", true],
        }) as never,
      ),
    ).rejects.toMatchObject({
      message: "preview reverted",
      diagnostics: expect.objectContaining({
        signer: null,
        provider: null,
        trace: { status: "disabled" },
        cause: "preview reverted",
      }),
    });
  });
});

describe("executeHttpEventDefinition", () => {
  it("queries events and normalizes bigint payloads", async () => {
    mocked.queryEvent.mockResolvedValueOnce([
      { amount: 3n, holder: "0x0000000000000000000000000000000000000003" },
    ]);

    await expect(
      executeHttpEventDefinition(
        buildContext() as never,
        {
          key: "VoiceAssetFacet.AssetRegistered",
          facetName: "VoiceAssetFacet",
          wrapperKey: "assetRegisteredEvent",
          eventName: "AssetRegistered",
          signature: "AssetRegistered(bytes32,address)",
          topicHash: null,
          anonymous: false,
          inputs: [],
          projection: { domain: "voice", projectionMode: "rawOnly", targets: [] },
          domain: "voice",
          operationId: "assetRegistered",
          httpMethod: "POST",
          path: "/events",
          notes: "",
        } as never,
        {
          auth: { apiKey: "read-key", label: "reader", allowGasless: false, roles: ["service"] },
          fromBlock: 1n,
          toBlock: "latest",
        } as never,
      ),
    ).resolves.toEqual({
      statusCode: 200,
      body: [
        { amount: "3", holder: "0x0000000000000000000000000000000000000003" },
      ],
    });
  });
});

describe("getTransactionRequest", () => {
  const apiKeys = {
    "founder-key": {
      apiKey: "founder-key", label: "founder", signerId: "founder", allowGasless: true, roles: ["service"],
    },
  };

  it("authenticates before private storage access", async () => {
    const context = buildContext({ apiKeys: {} });
    await expect(getTransactionRequest(context as never, "invalid", "revoked")).rejects.toThrow("invalid x-api-key");
    expect(context.txStore.getOwned).not.toHaveBeenCalled();
  });

  it("returns only the authenticated owner’s transaction request payload", async () => {
    const context = buildContext({ apiKeys });
    context.txStore.getOwned = vi.fn().mockResolvedValue({ id: "req-1", owner_hash: "private", status: "confirmed" });

    await expect(getTransactionRequest(context as never, "11111111-1111-4111-8111-111111111111", "founder-key"))
      .resolves.toEqual({ id: "req-1", status: "confirmed" });
    expect(context.txStore.getOwned).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      expect.any(String),
    );
  });

  it("returns not found when no request belongs to the authenticated owner", async () => {
    const context = buildContext({ apiKeys });
    context.txStore.getOwned = vi.fn().mockResolvedValue(null);

    await expect(getTransactionRequest(context as never, "11111111-1111-4111-8111-111111111111", "founder-key"))
      .rejects.toMatchObject({ statusCode: 404, message: "Transaction request not found" });
  });

  it("maps transaction request storage failures to service unavailable", async () => {
    const context = buildContext({ apiKeys });
    context.txStore.getOwned = vi.fn().mockRejectedValue(new Error("database credentials are private"));

    await expect(getTransactionRequest(context as never, "11111111-1111-4111-8111-111111111111", "founder-key"))
      .rejects.toMatchObject({ statusCode: 503, message: "Transaction request lookup unavailable" });
  });

  it("rejects a malformed request ID before private storage access", async () => {
    const context = buildContext({
      apiKeys: {
        "reader-key": {
          apiKey: "reader-key",
          label: "reader",
          roles: ["read-only"],
          allowGasless: false,
        },
      },
    });

    await expect(getTransactionRequest(context as never, "not-a-uuid", "reader-key"))
      .rejects.toMatchObject({ statusCode: 400, message: "Invalid transaction request ID" });
    expect(context.rateLimiter.enforce).toHaveBeenCalledWith("read", expect.stringMatching(/^tx-request:/u));
    expect(context.txStore.getOwned).not.toHaveBeenCalled();
  });
});

describe("createApiExecutionContext", () => {
  it("builds the execution context from config and helper factories", () => {
    const context = createApiExecutionContext();

    expect(mocked.loadApiKeys).toHaveBeenCalled();
    expect(mocked.createAlchemyClient).toHaveBeenCalled();
    expect(context.apiKeys).toEqual({ founderKey: { apiKey: "founder-key" } });
    expect(context.alchemy).toEqual({ mocked: true });
    expect(context.signerRunners.size).toBe(0);
    expect(context.signerQueues.size).toBe(0);
    expect(context.signerNonces.size).toBe(0);
  });
});
