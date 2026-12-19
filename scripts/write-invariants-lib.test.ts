import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildWriteInvariantRegistry,
  validateWriteInvariantMetadata,
  type AbiMethod,
  type AbiRegistry,
  type ReviewedWriteInvariantFile,
  type WriteInvariant,
} from "./write-invariants-lib.js";
import { deriveWriteInvariant, syncReviewedWriteInvariants } from "./sync-reviewed-write-invariants.js";
import { generatedManifestDir, readJson } from "./utils.js";

const registry: AbiRegistry = {
  methods: {
    "ExampleFacet.getValue": {
      facetName: "ExampleFacet",
      wrapperKey: "getValue",
      methodName: "getValue",
      signature: "getValue(uint256)",
      category: "read",
      inputs: [{ name: "id", type: "uint256" }],
    },
    "ExampleFacet.setValue": {
      facetName: "ExampleFacet",
      wrapperKey: "setValue",
      methodName: "setValue",
      signature: "setValue(uint256,uint256)",
      category: "write",
      inputs: [{ name: "id", type: "uint256" }, { name: "value", type: "uint256" }],
    },
  },
  events: {
    "ExampleFacet.ValueUpdated": {
      facetName: "ExampleFacet",
      wrapperKey: "ValueUpdated",
      eventName: "ValueUpdated",
      projection: { projectionMode: "current", targets: [{ table: "values", mode: "current" }] },
    },
  },
};

function invariant(): WriteInvariant {
  return {
    abiSignature: "setValue(uint256,uint256)",
    requiredActor: { kind: "role", roles: ["CONFIG_ADMIN_ROLE"], description: "Configuration administrator." },
    preconditions: [{ kind: "authorization", description: "Caller has CONFIG_ADMIN_ROLE." }],
    postStateReadbacks: {
      mode: "required",
      checks: [{ method: "ExampleFacet.getValue", assertion: "Value equals the submitted value." }],
      rationale: "The stored value has a direct getter.",
    },
    emittedEvents: {
      mode: "all",
      events: ["ExampleFacet.ValueUpdated"],
      rationale: "The update must emit its canonical event.",
    },
    balanceEffects: { mode: "none", effects: [], rationale: "This configuration write moves no value." },
    replayConstraints: { mode: "idempotent", keyFields: ["id", "value"], assertion: "Replaying the same value is a no-op." },
    liveNetworkSafety: {
      classification: "fork-only",
      requiresExplicitOptIn: true,
      rationale: "Configuration mutation is destructive outside a fork.",
    },
    indexerExpectations: {
      mode: "required",
      events: ["ExampleFacet.ValueUpdated"],
      projections: ["values:current"],
      assertion: "The current-value projection converges after the event is replayed.",
    },
  };
}

function reviewed(method: WriteInvariant = invariant()): ReviewedWriteInvariantFile {
  return { version: 1, reviewedAt: "2026-08-03", methods: { "ExampleFacet.setValue": method } };
}

describe("write invariant metadata", () => {
  it("models GovernorFacet onlyGovernance setters as Diamond self-calls with truthful readbacks", () => {
    const names = [
      "setDefaultGasLimit",
      "setTrustedTarget",
      "updateProposalThreshold",
      "updateQuorumNumerator",
      "updateVotingDelay",
      "updateVotingPeriod",
    ];
    const governorRegistry: AbiRegistry = {
      methods: {
        "GovernorFacet.getVotingConfig": {
          facetName: "GovernorFacet", wrapperKey: "getVotingConfig", methodName: "getVotingConfig",
          signature: "getVotingConfig()", category: "read", inputs: [],
        },
        ...Object.fromEntries(names.map((methodName) => [`GovernorFacet.${methodName}`, {
          facetName: "GovernorFacet", wrapperKey: methodName, methodName,
          signature: `${methodName}()`, category: "write", inputs: [],
        } satisfies AbiMethod])),
      },
      events: {},
    };

    for (const methodName of names) {
      const key = `GovernorFacet.${methodName}`;
      const derived = deriveWriteInvariant(key, governorRegistry.methods[key]!, governorRegistry);
      expect(derived.requiredActor).toMatchObject({ kind: "contract", roles: ["DIAMOND_SELF_CALL"] });
      if (methodName.startsWith("update")) {
        expect(derived.postStateReadbacks).toMatchObject({ mode: "required", checks: [{ method: "GovernorFacet.getVotingConfig" }] });
      } else {
        expect(derived.postStateReadbacks).toMatchObject({ mode: "none", checks: [] });
      }
    }
  });

  it("builds a generated registry containing every and only ABI write method", () => {
    const output = buildWriteInvariantRegistry(registry, reviewed(), "2026-08-03T12:00:00.000Z");
    expect(output.totals).toEqual({ writeMethodCount: 1, metadataCount: 1 });
    expect(Object.keys(output.methods)).toEqual(["ExampleFacet.setValue"]);
    expect(output.methods["ExampleFacet.setValue"]?.invariants.requiredActor.roles).toEqual(["CONFIG_ADMIN_ROLE"]);
  });

  it("rejects missing and stale metadata instead of silently deriving it", () => {
    expect(validateWriteInvariantMetadata(registry, { version: 1, reviewedAt: "2026-08-03", methods: {} }))
      .toContain("missing reviewed write invariant metadata ExampleFacet.setValue");
    const stale = reviewed();
    stale.methods["ExampleFacet.removedWrite"] = invariant();
    expect(validateWriteInvariantMetadata(registry, stale))
      .toContain("stale reviewed write invariant metadata ExampleFacet.removedWrite");
  });

  it("rejects ABI drift and stale read/event references", () => {
    const value = invariant();
    value.abiSignature = "setValue(uint256)";
    value.postStateReadbacks.checks[0]!.method = "ExampleFacet.removedRead";
    value.emittedEvents.events[0] = "ExampleFacet.RemovedEvent";
    value.indexerExpectations.events[0] = "ExampleFacet.RemovedEvent";
    const problems = validateWriteInvariantMetadata(registry, reviewed(value));
    expect(problems).toEqual(expect.arrayContaining([
      expect.stringContaining("ABI signature mismatch"),
      expect.stringContaining("references non-read ABI method ExampleFacet.removedRead"),
      expect.stringContaining("emitted event reference is stale or missing ExampleFacet.RemovedEvent"),
      expect.stringContaining("indexer event reference is stale or missing ExampleFacet.RemovedEvent"),
    ]));
  });

  it("rejects structurally empty invariant sections", () => {
    const value = invariant();
    value.requiredActor.roles = [];
    value.preconditions = [];
    value.postStateReadbacks.checks = [];
    value.balanceEffects = { mode: "tracked", effects: [], rationale: "Expected movement." };
    value.liveNetworkSafety.requiresExplicitOptIn = false;
    const problems = validateWriteInvariantMetadata(registry, reviewed(value));
    expect(problems).toEqual(expect.arrayContaining([
      expect.stringContaining("must name at least one role"),
      expect.stringContaining("preconditions must contain at least one assertion"),
      expect.stringContaining("required post-state readbacks must contain at least one check"),
      expect.stringContaining("tracked balance effects must contain at least one assertion"),
      expect.stringContaining("writes must require explicit opt-in"),
    ]));
  });

  it("covers every write in the current generated ABI registry", async () => {
    const [currentRegistry, currentReviewed] = await Promise.all([
      readJson<AbiRegistry>(path.join(generatedManifestDir, "abi-method-registry.json")),
      readJson<ReviewedWriteInvariantFile>(path.resolve("reviewed", "reviewed-write-invariants.json")),
    ]);
    const output = buildWriteInvariantRegistry(currentRegistry, currentReviewed, "2026-08-03T12:00:00.000Z");
    const writeCount = Object.values(currentRegistry.methods).filter((method) => method.category === "write").length;
    expect(writeCount).toBe(260);
    expect(output.totals).toEqual({ writeMethodCount: writeCount, metadataCount: writeCount });
    expect(Object.values(output.methods).every((method) => method.invariants.preconditions.length > 0)).toBe(true);
  });

  it("preserves reviewed entries while scaffolding missing writes and dropping stale keys", () => {
    const current = reviewed();
    current.methods["ExampleFacet.setValue"]!.requiredActor.description = "Human-reviewed actor requirement.";
    current.methods["ExampleFacet.removedWrite"] = invariant();
    const expandedRegistry: AbiRegistry = {
      ...registry,
      methods: {
        ...registry.methods,
        "ExampleFacet.resetValue": {
          facetName: "ExampleFacet",
          wrapperKey: "resetValue",
          methodName: "resetValue",
          signature: "resetValue(uint256)",
          category: "write",
          inputs: [{ name: "id", type: "uint256" }],
        },
      },
    };

    const output = syncReviewedWriteInvariants(expandedRegistry, current, { reviewedAt: "2026-10-06" });

    expect(output.reviewedAt).toBe("2026-10-06");
    expect(output.methods["ExampleFacet.setValue"]).toBe(current.methods["ExampleFacet.setValue"]);
    expect(output.methods["ExampleFacet.setValue"]?.requiredActor.description).toBe("Human-reviewed actor requirement.");
    expect(output.methods["ExampleFacet.resetValue"]?.abiSignature).toBe("resetValue(uint256)");
    expect(output.methods["ExampleFacet.removedWrite"]).toBeUndefined();
  });

  it("does not churn the review date when the ABI inventory is unchanged", () => {
    const current = reviewed();
    const output = syncReviewedWriteInvariants(registry, current, { reviewedAt: "2026-10-06" });

    expect(output).toEqual(current);
  });

  it("derives the AccessControl pause transition from its delegated emergency facet", async () => {
    const currentRegistry = await readJson<AbiRegistry>(path.join(generatedManifestDir, "abi-method-registry.json"));
    const method = currentRegistry.methods["AccessControlFacet.setPaused"];
    expect(method).toBeDefined();

    const output = deriveWriteInvariant("AccessControlFacet.setPaused", method!, currentRegistry);
    expect(output.requiredActor.roles).toEqual(["FOUNDER_ROLE", "TIMELOCK_ROLE"]);
    expect(output.postStateReadbacks.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: "EmergencyFacet.getEmergencyState" }),
    ]));
    expect(output.emittedEvents.events).toContain("EmergencyFacet.EmergencyStateChanged");
    expect(output.indexerExpectations.events).toContain("EmergencyFacet.EmergencyStateChanged");
  });

  it("derives EchoScore admin and configured-oracle actors with the paused-state readback", async () => {
    const currentRegistry = await readJson<AbiRegistry>(path.join(generatedManifestDir, "abi-method-registry.json"));
    const currentReviewed = await readJson<ReviewedWriteInvariantFile>(path.resolve("reviewed", "reviewed-write-invariants.json"));
    const adminMethods = ["pauseEchoScoreV3", "unpauseEchoScoreV3", "setEchoScoreOracleV3", "setOracleFutureDriftConfig", "setOracleQuorumSigners", "setOracleStalenessConfig"];
    for (const methodName of adminMethods) {
      const key = `EchoScoreFacetV3.${methodName}`;
      const derived = deriveWriteInvariant(key, currentRegistry.methods[key]!, currentRegistry);
      expect(derived.requiredActor).toMatchObject({ kind: "role", roles: ["PLATFORM_ADMIN_ROLE"] });
      expect(currentReviewed.methods[key]?.requiredActor.roles).toEqual(["PLATFORM_ADMIN_ROLE"]);
      if (methodName === "pauseEchoScoreV3" || methodName === "unpauseEchoScoreV3") {
        expect(derived.postStateReadbacks.checks).toEqual([
          expect.objectContaining({ method: "EchoScoreFacetV3.isEchoScorePausedV3" }),
        ]);
      }
    }

    for (const methodName of ["batchUpdateScores", "updateScore"]) {
      const key = `EchoScoreFacetV3.${methodName}`;
      const derived = deriveWriteInvariant(key, currentRegistry.methods[key]!, currentRegistry);
      expect(derived.requiredActor).toMatchObject({ kind: "configured-address", roles: [] });
      expect(derived.requiredActor.description).toContain("EchoScoreStorageV3.getOracleAddress()");
    }
  });

  it("derives AccessControl recovery writes from their contract roles and event behavior", async () => {
    const currentRegistry = await readJson<AbiRegistry>(path.join(generatedManifestDir, "abi-method-registry.json"));
    const currentReviewed = await readJson<ReviewedWriteInvariantFile>(path.resolve("reviewed", "reviewed-write-invariants.json"));
    const forceKey = "AccessControlFacet.emergencyForceAdd";
    const recoveryKey = "AccessControlFacet.setRecoveryActive";
    const force = deriveWriteInvariant(forceKey, currentRegistry.methods[forceKey]!, currentRegistry);
    const recovery = deriveWriteInvariant(recoveryKey, currentRegistry.methods[recoveryKey]!, currentRegistry);

    expect(force.requiredActor.roles).toEqual(["EMERGENCY_ADMIN_ROLE"]);
    expect(force.preconditions.map((condition) => condition.description).join(" "))
      .toContain("BOARD_MEMBER_ROLE, FOUNDER_ROLE, or TREASURY_ROLE");
    expect(force.postStateReadbacks.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: "AccessControlFacet.hasRole" }),
    ]));
    expect(force.emittedEvents).toMatchObject({ mode: "none", events: [] });
    expect(force.indexerExpectations).toMatchObject({ mode: "none", events: [], projections: [] });
    expect(currentReviewed.methods[forceKey]).toMatchObject({
      requiredActor: { roles: ["EMERGENCY_ADMIN_ROLE"] },
      emittedEvents: { mode: "none", events: [] },
      indexerExpectations: { mode: "none", events: [], projections: [] },
    });

    expect(recovery.requiredActor.roles).toEqual(["TIMELOCK_ROLE"]);
    expect(recovery.postStateReadbacks.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ method: "AccessControlFacet.getRoleConfig" }),
    ]));
    expect(recovery.emittedEvents).toMatchObject({ mode: "none", events: [] });
    expect(recovery.indexerExpectations).toMatchObject({ mode: "none", events: [], projections: [] });
    expect(currentReviewed.methods[recoveryKey]).toMatchObject({
      requiredActor: { roles: ["TIMELOCK_ROLE"] },
      postStateReadbacks: { checks: [expect.objectContaining({ method: "AccessControlFacet.getRoleConfig" })] },
      emittedEvents: { mode: "none", events: [] },
      indexerExpectations: { mode: "none", events: [], projections: [] },
    });
  });
});
