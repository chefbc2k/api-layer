import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildWireSchema } from "../packages/api/src/shared/validation.js";
import type { HttpMethodDefinition } from "../packages/api/src/shared/route-types.js";
import { validateWireParams } from "../packages/client/src/runtime/abi-codec.js";
import {
  ReplayLedger,
  buildWireMutations,
  inspectActorBinding,
  inspectDiamondCut,
  inspectEmergencyAction,
  inspectMultisig,
  inspectRpcSnapshots,
  inspectSignedRequestEnvelope,
  inspectStateTransition,
  inspectTimelock,
  inspectTransactionObservation,
  inspectValueConservation,
  replayFingerprint,
  redTeamHarnessInternals,
  sampleWireValue,
} from "./red-team-harness-lib.js";
import { generatedManifestDir, readJson } from "./utils.js";

type HttpRegistry = {
  methods: Record<string, HttpMethodDefinition>;
};

describe("red-team malformed payload mutation corpus", () => {
  it("accepts a deterministic valid corpus for every generated write endpoint", async () => {
    const registry = await readJson<HttpRegistry>(path.join(generatedManifestDir, "http-endpoint-registry.json"));
    const writes = Object.values(registry.methods).filter((definition) =>
      definition.mutability !== "view" && definition.mutability !== "pure",
    );

    expect(writes.length).toBeGreaterThan(250);
    for (const [methodIndex, definition] of writes.entries()) {
      const params = definition.inputs.map((input, inputIndex) => sampleWireValue(input, methodIndex + inputIndex + 1));
      expect(() => validateWireParams(definition, params), definition.key).not.toThrow();
      definition.inputs.forEach((input, inputIndex) => {
        expect(
          buildWireSchema(definition, input, [input.name || `arg${inputIndex}`]).safeParse(params[inputIndex]).success,
          `${definition.key} input ${inputIndex}`,
        ).toBe(true);
      });
    }
  });

  it("rejects type, range, length, tuple, address, and calldata mutations across the write inventory", async () => {
    const registry = await readJson<HttpRegistry>(path.join(generatedManifestDir, "http-endpoint-registry.json"));
    const writes = Object.values(registry.methods).filter((definition) =>
      definition.mutability !== "view" && definition.mutability !== "pure",
    );
    let mutationCount = 0;
    const mutationNames = new Set<string>();

    for (const [methodIndex, definition] of writes.entries()) {
      const validParams = definition.inputs.map((input, inputIndex) => sampleWireValue(input, methodIndex + inputIndex + 1));
      for (const [inputIndex, input] of definition.inputs.entries()) {
        for (const mutation of buildWireMutations(input, methodIndex + inputIndex + 1)) {
          mutationCount += 1;
          mutationNames.add(mutation.name);
          const mutatedParams = [...validParams];
          mutatedParams[inputIndex] = mutation.value;
          expect(
            () => validateWireParams(definition, mutatedParams),
            `${definition.key} input ${inputIndex} mutation ${mutation.name}`,
          ).toThrow();
          expect(
            buildWireSchema(definition, input, [input.name || `arg${inputIndex}`]).safeParse(mutation.value).success,
            `${definition.key} API schema input ${inputIndex} mutation ${mutation.name}`,
          ).toBe(false);
        }
      }
    }

    expect(mutationCount).toBeGreaterThan(1_900);
    expect([...mutationNames]).toEqual(expect.arrayContaining([
      "fractional-integer",
      "integer-overflow",
      "short-address",
      "string-boolean",
      "odd-length-calldata",
      "short-fixed-bytes",
      "null-tuple",
      "non-array",
    ]));
  });
});

describe("red-team replay, value, ordering, and signer oracles", () => {
  const scalar = (value: bigint) => value.toString(16).padStart(64, "0");
  const fullSignature = (r: bigint, s: bigint, recoveryId: number) =>
    `0x${scalar(r)}${scalar(s)}${recoveryId.toString(16).padStart(2, "0")}`;
  const baseReplay = {
    chainId: 84532,
    contract: "0x00000000000000000000000000000000000000aa",
    signerAddress: "0x00000000000000000000000000000000000000bb",
    calldata: "0x12345678000000000000000000000000000000000000000000000000000000000000000c",
    value: "500",
    nonce: "7",
    deadline: "1900000000",
  };

  it("rejects equivalent-calldata replays while domain-separating transaction authority and intent", () => {
    const ledger = new ReplayLedger();
    const fingerprint = replayFingerprint(baseReplay);

    expect(replayFingerprint({ ...baseReplay, value: undefined }))
      .toBe(replayFingerprint({ ...baseReplay, value: "0" }));

    expect(ledger.consume(fingerprint)).toBe(true);
    expect(ledger.consume(fingerprint)).toBe(false);
    expect(replayFingerprint({
      ...baseReplay,
      contract: baseReplay.contract.toUpperCase().replace("0X", "0x"),
      signerAddress: baseReplay.signerAddress.toUpperCase().replace("0X", "0x"),
      calldata: baseReplay.calldata.toUpperCase().replace("0X", "0x"),
      value: "000500",
      nonce: "0007",
      deadline: "001900000000",
    })).toBe(fingerprint);
    expect(replayFingerprint({ ...baseReplay, nonce: "8" })).not.toBe(fingerprint);
    expect(replayFingerprint({ ...baseReplay, deadline: "1900000001" })).not.toBe(fingerprint);
    expect(replayFingerprint({ ...baseReplay, chainId: 1 })).not.toBe(fingerprint);
    expect(replayFingerprint({
      ...baseReplay,
      signerAddress: "0x00000000000000000000000000000000000000cc",
    })).not.toBe(fingerprint);
    expect(replayFingerprint({ ...baseReplay, contract: "0x00000000000000000000000000000000000000cc" }))
      .not.toBe(fingerprint);
    expect(replayFingerprint({ ...baseReplay, calldata: `${baseReplay.calldata.slice(0, -1)}d` }))
      .not.toBe(fingerprint);
    expect(replayFingerprint({ ...baseReplay, value: "501" })).not.toBe(fingerprint);
  });

  it("fails closed on malformed replay-fingerprint domains", () => {
    expect(() => replayFingerprint({ ...baseReplay, chainId: 0 })).toThrow("positive safe integer");
    expect(() => replayFingerprint({ ...baseReplay, contract: "0x1234" })).toThrow("canonical address");
    expect(() => replayFingerprint({ ...baseReplay, signerAddress: "0x1234" })).toThrow("canonical address");
    expect(() => replayFingerprint({ ...baseReplay, calldata: "0x123" })).toThrow("complete hex bytes");
    expect(() => replayFingerprint({ ...baseReplay, value: "-1" })).toThrow("unsigned decimal integer");
    expect(() => replayFingerprint({ ...baseReplay, nonce: "0x07" })).toThrow("unsigned decimal integer");
    expect(() => replayFingerprint({ ...baseReplay, deadline: "tomorrow" })).toThrow("unsigned decimal integer");
  });

  it("detects double-spend balance creation and accepts explicit mint/burn accounting", () => {
    expect(inspectValueConservation({
      before: { buyer: 100n, seller: 0n, treasury: 0n },
      after: { buyer: 20n, seller: 70n, treasury: 10n },
    })).toEqual([]);

    expect(inspectValueConservation({
      before: { buyer: 100n, seller: 0n },
      after: { buyer: 20n, seller: 100n },
    })[0]?.id).toBe("value-conservation");

    expect(inspectValueConservation({
      before: { supply: 100n },
      after: { supply: 120n },
      allowedMint: 20n,
    })).toEqual([]);
  });

  it("flags illegal state-machine ordering and signer/wallet confused-deputy mismatches", () => {
    const allowed = {
      listed: ["purchased", "cancelled"],
      purchased: ["settled"],
      cancelled: [],
      settled: [],
    } as const;

    expect(inspectStateTransition({ from: "listed", to: "purchased", allowed })).toEqual([]);
    expect(inspectStateTransition({ from: "settled", to: "listed", allowed })[0]?.id).toBe("state-machine-ordering");
    expect(inspectActorBinding({
      apiKey: "buyer-key",
      signerId: "buyer",
      signerAddress: "0x00000000000000000000000000000000000000bb",
      claimedWallet: "0x00000000000000000000000000000000000000cc",
    })[0]?.id).toBe("confused-deputy-wallet-mismatch");
    expect(inspectActorBinding({ apiKey: "anonymous-write" })[0]?.id).toBe("signer-missing");
    expect(inspectActorBinding({
      apiKey: "buyer-key",
      signerId: "buyer",
      signerAddress: "0x00000000000000000000000000000000000000bb",
      claimedWallet: "0x00000000000000000000000000000000000000BB",
    })).toEqual([]);
    expect(inspectStateTransition({ from: "unknown", to: "listed", allowed: allowed as never })[0]?.id)
      .toBe("state-machine-ordering");
  });

  it("rejects replayed or skipped nonces, unsafe timestamps, malformed signatures, and substituted roles", () => {
    const validEnvelope = {
      issuedAt: 1_900_000_000n,
      deadline: 1_900_000_300n,
      observedAt: 1_900_000_100n,
      maximumValidityWindow: 600n,
      nonce: 7n,
      expectedNonce: 7n,
      signature: fullSignature(1n, 2n, 27),
      claimedRoleId: `0x${"11".repeat(32)}`,
      signerRoleIds: [`0x${"11".repeat(32)}`],
    };

    expect(inspectSignedRequestEnvelope(validEnvelope)).toEqual([]);
    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      signerRoleIds: undefined,
    }).map((finding) => finding.id)).toContain("signed-request-role-substitution");
    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      claimedRoleId: undefined,
    }).map((finding) => finding.id)).not.toContain("signed-request-role-substitution");
    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      signature: `0x${scalar(1n)}${scalar((1n << 255n) | 2n)}`,
    })).toEqual([]);

    const findings = inspectSignedRequestEnvelope({
      ...validEnvelope,
      issuedAt: 1_900_000_200n,
      deadline: 1_900_000_050n,
      nonce: 6n,
      signature: "0x1234",
      claimedRoleId: `0x${"22".repeat(32)}`,
    });
    expect(findings.map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "signed-request-future-timestamp",
      "signed-request-expired-deadline",
      "signed-request-invalid-validity-window",
      "signed-request-replayed-nonce",
      "signed-request-malformed-signature",
      "signed-request-role-substitution",
    ]));
    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      deadline: validEnvelope.issuedAt + validEnvelope.maximumValidityWindow + 1n,
      nonce: 8n,
    }).map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "signed-request-invalid-validity-window",
      "signed-request-nonce-gap",
    ]));
  });

  it("rejects invalid or malleable ECDSA scalars, recovery ids, role ids, and signed-domain values", () => {
    const validEnvelope = {
      issuedAt: 1_900_000_000n,
      deadline: 1_900_000_300n,
      observedAt: 1_900_000_100n,
      maximumValidityWindow: 600n,
      nonce: 7n,
      expectedNonce: 7n,
      signature: fullSignature(1n, 2n, 27),
      claimedRoleId: `0x${"11".repeat(32)}`,
      signerRoleIds: [`0x${"11".repeat(32)}`],
    };
    const curveOrder = BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141");
    const halfOrder = curveOrder >> 1n;

    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      signature: fullSignature(0n, 2n, 27),
    }).map((finding) => finding.id)).toEqual(["signed-request-invalid-signature-r"]);
    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      signature: fullSignature(curveOrder, curveOrder, 2),
    }).map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "signed-request-invalid-signature-r",
      "signed-request-invalid-signature-s",
      "signed-request-invalid-recovery-id",
    ]));
    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      signature: fullSignature(1n, halfOrder + 1n, 28),
    }).map((finding) => finding.id)).toEqual(["signed-request-malleable-signature"]);
    expect(inspectSignedRequestEnvelope({
      ...validEnvelope,
      signature: `0x${scalar(1n)}${scalar(halfOrder + 1n)}`,
    }).map((finding) => finding.id)).toEqual(["signed-request-malleable-signature"]);

    const domainFindings = inspectSignedRequestEnvelope({
      ...validEnvelope,
      issuedAt: -1n,
      nonce: -1n,
      expectedNonce: -1n,
      claimedRoleId: "0x1234",
      signerRoleIds: ["0x1234"],
    }).map((finding) => finding.id);
    expect(domainFindings).toEqual(expect.arrayContaining([
      "signed-request-negative-domain-value",
      "signed-request-invalid-validity-window",
      "signed-request-malformed-role-id",
    ]));
  });

  it("covers scalar, tuple, array, and canonicalization mutation edge cases", () => {
    expect(sampleWireValue({ type: "int8" }, 1)).toBe("-127");
    expect(sampleWireValue({ type: "int8" }, 2)).toBe("3");
    expect(sampleWireValue({ type: "function" })).toBe(`0x${"ab".repeat(24)}`);
    expect(sampleWireValue({ type: "opaque" })).toBe("red-team-opaque-1");
    expect(sampleWireValue({ type: "tuple" })).toEqual({});
    expect(sampleWireValue({ type: "tuple", components: [{ type: "bool" }] })).toEqual({ 0: true });
    expect(sampleWireValue({ type: "tuple", components: [{ name: "flag", type: "bool" }] })).toEqual({ flag: true });
    expect(sampleWireValue({ type: "uint8[1][2]" })).toEqual([["4", "5"]]);
    expect(sampleWireValue({ type: "uint8[1][]" })).toEqual([["4", "5"]]);

    expect(buildWireMutations({ type: "function" }).map((mutation) => mutation.name)).toEqual([
      "short-function-pointer",
      "long-function-pointer",
    ]);
    expect(buildWireMutations({ type: "opaque" })).toEqual([]);
    expect(buildWireMutations({ type: "tuple" })).toHaveLength(3);
    expect(buildWireMutations({ type: "tuple", components: [{ type: "bool" }, { type: "bool" }] })[1]?.value)
      .toEqual({ 0: false });
    expect(buildWireMutations({ type: "opaque[]" }).map((mutation) => mutation.name)).toEqual([
      "non-array",
      "null-array",
    ]);
    expect(buildWireMutations({ type: "address[0]" }).map((mutation) => mutation.name)).toEqual([
      "non-array",
      "null-array",
      "short-fixed-array",
      "long-fixed-array",
    ]);
    expect(buildWireMutations({ type: "address[1][1]" }).map((mutation) => mutation.name)).toContain("nested-non-array");
    expect(buildWireMutations({ type: "address[1][]" }).map((mutation) => mutation.name)).toContain("nested-non-array");

    expect(redTeamHarnessInternals.canonicalize({ z: 1n, a: [2n, null] })).toEqual({ a: ["2", null], z: "1" });
    expect(redTeamHarnessInternals.integerBounds("uint8")).toEqual({ minimum: 0n, maximum: 255n });
    expect(redTeamHarnessInternals.integerBounds("int")).toEqual({
      minimum: -(1n << 255n),
      maximum: (1n << 255n) - 1n,
    });
    expect(() => redTeamHarnessInternals.integerBounds("address")).toThrow("not an integer ABI type");
    expect(redTeamHarnessInternals.parseArrayType("bytes32[][2]")).toEqual({
      baseType: "bytes32",
      lengths: [null, 2],
    });
    expect(() => redTeamHarnessInternals.parseArrayType("uint]")).toThrow("invalid ABI array type uint]");
    expect(inspectActorBinding({
      apiKey: "unbound-key",
      signerAddress: "0x00000000000000000000000000000000000000aa",
      claimedWallet: "0x00000000000000000000000000000000000000bb",
    })).toHaveLength(2);
  });
});

describe("red-team RPC and protocol-admin oracles", () => {
  it("detects stale heads, same-height forks, and inconsistent state reads", () => {
    expect(inspectRpcSnapshots({
      primary: { blockNumber: 100, blockHash: "0xaaa", valueHash: "0x111" },
      secondary: { blockNumber: 96, blockHash: "0xbbb", valueHash: "0x222" },
      maxBlockLag: 2,
    }).map((finding) => finding.id)).toContain("stale-rpc-head");

    expect(inspectRpcSnapshots({
      primary: { blockNumber: 100, blockHash: "0xaaa", valueHash: "0x111" },
      secondary: { blockNumber: 100, blockHash: "0xbbb", valueHash: "0x111" },
      maxBlockLag: 2,
    }).map((finding) => finding.id)).toContain("rpc-fork-disagreement");

    expect(inspectRpcSnapshots({
      primary: { blockNumber: 100, blockHash: "0xaaa", valueHash: "0x111" },
      secondary: { blockNumber: 100, blockHash: "0xaaa", valueHash: "0x222" },
      maxBlockLag: 2,
    }).map((finding) => finding.id)).toContain("rpc-state-disagreement");

    expect(inspectRpcSnapshots({
      primary: { blockNumber: 100, blockHash: "0xaaa", valueHash: "0x111" },
      secondary: { blockNumber: 99, blockHash: "0xbbb", valueHash: "0x222" },
      maxBlockLag: 2,
    })).toEqual([]);
  });

  it("detects replaced, reverted, under-confirmed, and reorged transaction receipts", () => {
    const findings = inspectTransactionObservation({
      expectedTransactionHash: "0xaaa",
      receipt: {
        transactionHash: "0xbbb",
        blockNumber: 101,
        blockHash: "0xold",
        status: 0,
        eventKeys: ["Transfer(address,address,uint256)"],
      },
      canonicalBlockHash: "0xnew",
      observedHead: 101,
      requiredConfirmations: 3,
      expectedEventKeys: ["Purchased(uint256,address)", "Transfer(address,address,uint256)"],
    });

    expect(findings.map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "transaction-hash-substitution",
      "transaction-reverted",
      "transaction-reorg-detected",
      "transaction-insufficient-confirmations",
      "transaction-event-mismatch",
    ]));
  });

  it("detects missing receipts and unavailable canonical blocks", () => {
    expect(inspectTransactionObservation({
      expectedTransactionHash: "0xaaa",
      receipt: null,
      canonicalBlockHash: null,
      observedHead: 103,
      requiredConfirmations: 2,
      expectedEventKeys: [],
    }).map((finding) => finding.id)).toEqual(["transaction-receipt-missing"]);

    expect(inspectTransactionObservation({
      expectedTransactionHash: "0xaaa",
      receipt: {
        transactionHash: "0xaaa",
        blockNumber: 102,
        blockHash: "0xold",
        status: 1,
        eventKeys: [],
      },
      canonicalBlockHash: null,
      observedHead: 103,
      requiredConfirmations: 2,
      expectedEventKeys: [],
    }).map((finding) => finding.id)).toEqual(["transaction-block-unavailable"]);
  });

  it("detects missing or contradictory indexer evidence for confirmed transactions", () => {
    const base = {
      expectedTransactionHash: "0xaaa",
      receipt: {
        transactionHash: "0xaaa",
        blockNumber: 100,
        blockHash: "0xcanonical",
        status: 1,
        eventKeys: ["Purchased(uint256,address)"],
      },
      canonicalBlockHash: "0xcanonical",
      observedHead: 102,
      requiredConfirmations: 3,
      expectedEventKeys: ["Purchased(uint256,address)"],
    };

    expect(inspectTransactionObservation({ ...base, indexed: null }).map((finding) => finding.id))
      .toEqual(["indexer-transaction-missing"]);
    expect(inspectTransactionObservation({
      ...base,
      indexed: {
        transactionHash: "0xbbb",
        blockNumber: 99,
        blockHash: "0xorphaned",
        canonical: false,
        eventKeys: [],
      },
    }).map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "indexer-canonical-mismatch",
      "indexer-event-mismatch",
    ]));
  });

  it("accepts canonical confirmed receipts and matching indexed events case-insensitively", () => {
    expect(inspectTransactionObservation({
      expectedTransactionHash: "0xAAA",
      receipt: {
        transactionHash: "0xaaa",
        blockNumber: 100,
        blockHash: "0xABC",
        status: 1,
        eventKeys: ["Purchased(uint256,address)"],
      },
      canonicalBlockHash: "0xabc",
      observedHead: 101,
      requiredConfirmations: 2,
      expectedEventKeys: ["purchased(uint256,address)"],
      indexed: {
        transactionHash: "0xAAA",
        blockNumber: 100,
        blockHash: "0xabc",
        canonical: true,
        eventKeys: ["PURCHASED(UINT256,ADDRESS)"],
      },
    })).toEqual([]);
  });

  it("detects selector collisions, duplicate selectors, and malicious init contracts", () => {
    const findings = inspectDiamondCut({
      facetCuts: [
        {
          facetAddress: "0x00000000000000000000000000000000000000aa",
          action: 0,
          functionSelectors: ["0x12345678", "0x12345678"],
        },
        {
          facetAddress: "0x00000000000000000000000000000000000000bb",
          action: 1,
          functionSelectors: ["0x87654321"],
        },
      ],
      mountedSelectors: new Set(["0x12345678"]),
      trustedInitContracts: new Set(),
      initContract: "0x00000000000000000000000000000000000000cc",
      initCalldata: "0x1234",
    });

    expect(findings.map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "diamond-selector-collision",
      "diamond-selector-duplicate",
      "diamond-replace-missing-selector",
      "diamond-untrusted-init",
      "diamond-malformed-init-calldata",
    ]));

    expect(inspectDiamondCut({
      facetCuts: [],
      mountedSelectors: new Set(),
      trustedInitContracts: new Set(),
      initContract: "0x0000000000000000000000000000000000000000",
      initCalldata: "0x12345678",
    }).map((finding) => finding.id)).toEqual(["diamond-init-calldata-without-contract"]);

    expect(inspectDiamondCut({
      facetCuts: [],
      mountedSelectors: new Set(),
      trustedInitContracts: new Set(["0x00000000000000000000000000000000000000cc"]),
      initContract: "0x00000000000000000000000000000000000000CC",
      initCalldata: "0x12345678",
    })).toEqual([]);
  });

  it("rejects structurally unsafe add, replace, remove, and selector mutations", () => {
    const findings = inspectDiamondCut({
      facetCuts: [
        {
          facetAddress: "0x0000000000000000000000000000000000000000",
          action: 0,
          functionSelectors: ["0x1234"],
        },
        {
          facetAddress: "0x00000000000000000000000000000000000000aa",
          action: 2,
          functionSelectors: ["0x87654321"],
        },
        {
          facetAddress: "0x0000000000000000000000000000000000000000",
          action: 3,
          functionSelectors: [],
        },
      ],
      mountedSelectors: new Set(["0x12345678"]),
      trustedInitContracts: new Set(),
      initContract: "0x0000000000000000000000000000000000000000",
      initCalldata: "0x",
    });

    expect(findings.map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "diamond-zero-facet-target",
      "diamond-malformed-selector",
      "diamond-remove-nonzero-facet",
      "diamond-remove-missing-selector",
      "diamond-invalid-cut-action",
      "diamond-empty-selector-set",
    ]));

    expect(inspectDiamondCut({
      facetCuts: [{
        facetAddress: "0x00000000000000000000000000000000000000aa",
        action: 1,
        functionSelectors: ["0xABCDEF12"],
      }],
      mountedSelectors: new Set(["0xabcdef12"]),
      trustedInitContracts: new Set(["0x00000000000000000000000000000000000000CC"]),
      initContract: "0x00000000000000000000000000000000000000cc",
      initCalldata: "0x12345678",
    })).toEqual([]);

    expect(inspectDiamondCut({
      facetCuts: [],
      mountedSelectors: new Set(),
      trustedInitContracts: new Set(["0x00000000000000000000000000000000000000cc"]),
      initContract: "0x00000000000000000000000000000000000000cc",
      initCalldata: "0x1234567z",
    }).map((finding) => finding.id)).toEqual(["diamond-malformed-init-calldata"]);
  });

  it("detects timelock substitution/early execution and multisig threshold mistakes", () => {
    expect(inspectTimelock({
      scheduledAt: 100n,
      executeAfter: 105n,
      attemptedAt: 104n,
      minimumDelay: 10n,
      operationId: "0xaaa",
      expectedOperationId: "0xbbb",
    }).map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "timelock-delay-bypass",
      "timelock-early-execution",
      "timelock-operation-substitution",
    ]));

    expect(inspectMultisig({
      operators: ["0xaaa", "0xbbb", "0xccc"],
      approvals: ["0xaaa", "0xaaa"],
      threshold: 2,
    }).map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "multisig-duplicate-approval",
      "multisig-insufficient-unique-approvals",
    ]));

    expect(inspectMultisig({
      operators: ["0xaaa", "0xbbb"],
      approvals: ["0xaaa", "0xbbb"],
      threshold: 3,
    }).map((finding) => finding.id)).toContain("multisig-invalid-threshold");

    expect(inspectTimelock({
      scheduledAt: 100n,
      executeAfter: 110n,
      attemptedAt: 110n,
      minimumDelay: 10n,
      operationId: "0xaaa",
      expectedOperationId: "0xAAA",
    })).toEqual([]);
    expect(inspectMultisig({
      operators: ["0xaaa", "0xbbb"],
      approvals: ["0xAAA", "0xbbb"],
      threshold: 2,
    })).toEqual([]);
  });

  it("detects emergency state, approval, and timelock bypass attempts", () => {
    expect(inspectEmergencyAction({
      state: "NORMAL",
      action: "withdraw",
      approvals: 1,
      requiredApprovals: 2,
      timelockReady: false,
    }).map((finding) => finding.id)).toEqual(expect.arrayContaining([
      "emergency-normal-state-bypass",
      "emergency-approval-bypass",
      "emergency-timelock-bypass",
    ]));

    expect(inspectEmergencyAction({
      state: "PAUSED",
      action: "resume",
      approvals: 2,
      requiredApprovals: 2,
      timelockReady: true,
    })).toEqual([]);
    expect(inspectEmergencyAction({
      state: "NORMAL",
      action: "resume",
      approvals: 2,
      requiredApprovals: 2,
      timelockReady: true,
    }).map((finding) => finding.id)).toEqual(["emergency-resume-state-bypass"]);
    expect(inspectEmergencyAction({
      state: "NORMAL",
      action: "recover",
      approvals: 2,
      requiredApprovals: 2,
      timelockReady: true,
    }).map((finding) => finding.id)).toEqual(["emergency-normal-state-bypass"]);
  });
});
