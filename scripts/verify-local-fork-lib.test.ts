import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  acquireLocalForkRunLock,
  assertRunnerSafety,
  buildLocalForkProofPlan,
  collectStructuredGaps,
  parseLocalForkCliOptions,
  pinLocalForkDeploymentManifest,
  runProofStages,
  summarizeReviewedSurface,
  type ProofStage,
} from "./verify-local-fork-lib.js";
import { classifySafeReadGap, fixtureValue, proofFixtureOverrides, selectVestingBeneficiary, verifiedLicensingReads } from "./verify-local-fork-safe-read-values.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("local-fork CLI and safety guards", () => {
  it("pins code generation to the reviewed deployment selector snapshot", () => {
    const env = pinLocalForkDeploymentManifest({ API_LAYER_DEPLOYMENT_MANIFEST: "/tmp/unreviewed-manifest.json" });
    expect(env.API_LAYER_DEPLOYMENT_MANIFEST).toBe(path.resolve("reviewed/ci-deployment-selectors.json"));
  });

  it("defaults to a local runtime report and parses explicit live acknowledgements", () => {
    expect(parseLocalForkCliOptions([])).toEqual({
      outputPath: path.join(".runtime", "local-fork-assurance-report.json"),
      allowLive: false,
      allowLiveDestructive: false,
      continueOnGap: false,
    });
    expect(parseLocalForkCliOptions([
      "--",
      "--output",
      "proof.json",
      "--allow-live",
      "--allow-live-destructive",
      "--continue-on-gap",
    ])).toEqual({
      outputPath: "proof.json",
      allowLive: true,
      allowLiveDestructive: true,
      continueOnGap: true,
    });
    expect(() => parseLocalForkCliOptions(["--unknown"])).toThrow("unknown option");
    expect(() => parseLocalForkCliOptions(["--output"])).toThrow("requires a value");
  });

  it("allows loopback by default and requires two explicit flags for destructive live stages", () => {
    const stages = buildLocalForkProofPlan();
    expect(assertRunnerSafety("http://127.0.0.1:8548", { allowLive: false, allowLiveDestructive: false }, stages)).toBe("local-fork");
    expect(() => assertRunnerSafety("https://sepolia.base.org", { allowLive: false, allowLiveDestructive: false }, stages)).toThrow("--allow-live");
    expect(() => assertRunnerSafety("https://sepolia.base.org", { allowLive: true, allowLiveDestructive: false }, stages)).toThrow("both --allow-live");
    expect(assertRunnerSafety("https://sepolia.base.org", { allowLive: true, allowLiveDestructive: true }, stages)).toBe("live");
    expect(assertRunnerSafety(
      "https://sepolia.base.org",
      { allowLive: true, allowLiveDestructive: false },
      stages.filter((stage) => !stage.destructive),
    )).toBe("live");
  });

  it("prevents concurrent runners from sharing a loopback fork across worktrees", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-lock-"));
    tempDirs.push(dir);
    const first = await acquireLocalForkRunLock("http://127.0.0.1:8548", {
      lockDir: dir,
      pid: 4242,
      cwd: "/worktree/one",
      isProcessAlive: () => true,
    });

    await expect(acquireLocalForkRunLock("http://127.0.0.1:8548", {
      lockDir: dir,
      pid: 4343,
      cwd: "/worktree/two",
      isProcessAlive: () => true,
    })).rejects.toThrow("local-fork runner already active");

    await first.release();
    const second = await acquireLocalForkRunLock("http://127.0.0.1:8548", {
      lockDir: dir,
      pid: 4343,
      cwd: "/worktree/two",
      isProcessAlive: () => true,
    });
    await second.release();
  });

  it("reclaims a stale loopback runner lock", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-stale-lock-"));
    tempDirs.push(dir);
    const stale = await acquireLocalForkRunLock("http://127.0.0.1:8548", {
      lockDir: dir,
      pid: 4242,
      isProcessAlive: () => true,
    });

    const replacement = await acquireLocalForkRunLock("http://127.0.0.1:8548", {
      lockDir: dir,
      pid: 4343,
      isProcessAlive: (pid) => pid !== 4242,
    });
    await stale.release();
    expect(fs.existsSync(replacement.filePath)).toBe(true);
    await replacement.release();
  });

  it("does not steal a newly created lock before its owner metadata is written", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-initializing-lock-"));
    tempDirs.push(dir);
    const rpcUrl = "http://127.0.0.1:8548";
    const lock = await acquireLocalForkRunLock(rpcUrl, { lockDir: dir });
    fs.writeFileSync(lock.filePath, "");

    await expect(acquireLocalForkRunLock(rpcUrl, { lockDir: dir })).rejects.toThrow(
      "local-fork runner lock is initializing",
    );
    fs.rmSync(lock.filePath);
    await lock.release();
  });
});

describe("local-fork proof planning and reporting", () => {
  it("contains deterministic inventory, fixture, read, write, and lifecycle stages", () => {
    const plan = buildLocalForkProofPlan();
    expect(plan.map((stage) => stage.id)).toEqual([
      "generate-inventory",
      "provision-fixtures",
      "http-contract-proof",
      "control-plane-admin-proof",
      "layer1-core-proof",
      "layer1-completion-proof",
      "layer1-remaining-proof",
      "marketplace-purchase-proof",
      "governance-proof",
      "provision-read-fixtures",
      "probe-safe-reads",
      "access-control-indexer-proof",
      "event-indexer-proof",
    ]);
    expect(plan.filter((stage) => stage.destructive).length).toBeGreaterThan(0);
    expect(plan.find((stage) => stage.id === "http-contract-proof")?.artifactPath).toContain("http-contract-receipts.json");
    expect(plan.find((stage) => stage.id === "control-plane-admin-proof")?.args[0]).toContain("control-plane-admin-receipts.json");
    expect(plan.find((stage) => stage.id === "probe-safe-reads")?.artifactPath).toContain("safe-reads.json");
    expect(plan.find((stage) => stage.id === "event-indexer-proof")?.artifactPath).toContain("event-indexer.json");
    expect(plan.find((stage) => stage.id === "provision-read-fixtures")?.destructive).toBe(true);
    expect(plan.find((stage) => stage.id === "provision-read-fixtures")?.requiredArtifactStatus).toEqual(["created", "already_present"]);
    const accessControlProof = plan.find((stage) => stage.id === "access-control-indexer-proof");
    expect(accessControlProof?.args).toContain("proves reachable AccessControl writes, direct setPaused receipts, and the excluded HTTP route");
    expect(accessControlProof?.args).toContain("API_LAYER_PRESERVE_SET_PAUSED_RECEIPTS=1");
    expect(accessControlProof?.requiredMethodKeys).toEqual(["AccessControlFacet.setPaused"]);
  });

  it("executes sequentially, captures artifacts, and stops at the first failure by default", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-runner-"));
    tempDirs.push(dir);
    const artifactPath = path.join(dir, "nested", "proof.json");
    const stages: ProofStage[] = [
      { id: "one", description: "one", command: "test", args: [], destructive: false, artifactPath },
      { id: "two", description: "two", command: "test", args: [], destructive: true },
      { id: "three", description: "three", command: "test", args: [], destructive: false },
    ];
    const seen: string[] = [];
    const results = await runProofStages({
      stages,
      env: {},
      continueOnGap: false,
      execute: async (stage) => {
        seen.push(stage.id);
        if (stage.id === "one") {
          fs.writeFileSync(artifactPath, JSON.stringify({ summary: "proven working" }));
        }
        return { exitCode: stage.id === "two" ? 2 : 0, stdout: "x".repeat(5_000), stderr: "failure" };
      },
    });
    expect(seen).toEqual(["one", "two"]);
    expect(fs.existsSync(path.dirname(artifactPath))).toBe(true);
    expect(results[0].artifact).toEqual({ summary: "proven working" });
    expect(results[0].attemptCount).toBe(1);
    expect(results[0].stdoutTail).toHaveLength(4_000);
    expect(results[1].status).toBe("failed");
  });

  it("restores destructive-stage checkpoints before retries and after terminal failures", async () => {
    const stages: ProofStage[] = [
      { id: "retry", description: "retry", command: "test", args: [], destructive: true, maxAttempts: 2 },
      { id: "terminal", description: "terminal", command: "test", args: [], destructive: true },
      { id: "after", description: "after", command: "test", args: [], destructive: false },
    ];
    const attempts = new Map<string, number>();
    const checkpointCalls: string[] = [];
    let checkpointIndex = 0;
    const results = await runProofStages({
      stages,
      env: {},
      continueOnGap: true,
      checkpoint: {
        create: async (stage) => {
          const checkpointId = `${stage.id}-${++checkpointIndex}`;
          checkpointCalls.push(`create:${checkpointId}`);
          return checkpointId;
        },
        restore: async (stage, checkpointId) => {
          checkpointCalls.push(`restore:${stage.id}:${checkpointId}`);
        },
      },
      execute: async (stage) => {
        const attempt = (attempts.get(stage.id) ?? 0) + 1;
        attempts.set(stage.id, attempt);
        return {
          exitCode: stage.id === "retry" && attempt === 2 ? 0 : stage.id === "after" ? 0 : 1,
          stdout: "",
          stderr: "failed",
        };
      },
    });

    expect(checkpointCalls).toEqual([
      "create:retry-1",
      "restore:retry:retry-1",
      "create:retry-2",
      "create:terminal-3",
      "restore:terminal:terminal-3",
    ]);
    expect(results.map((result) => [result.id, result.status, result.attemptCount, result.checkpointRestores])).toEqual([
      ["retry", "passed", 2, 1],
      ["terminal", "failed", 1, 1],
      ["after", "passed", 1, 0],
    ]);
  });

  it("retries blocked proof artifacts only when a local-fork checkpoint is available", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-artifact-retry-"));
    tempDirs.push(dir);
    const artifactPath = path.join(dir, "proof.json");
    const stage: ProofStage = {
      id: "proof",
      description: "proof",
      command: "test",
      args: [],
      destructive: true,
      artifactPath,
      maxAttempts: 2,
      requiredArtifactSummary: "proven working",
    };
    let attempts = 0;
    const execute = async () => {
      attempts += 1;
      fs.writeFileSync(artifactPath, JSON.stringify({
        summary: attempts === 1 ? "blocked by setup/state" : "proven working",
      }));
      return { exitCode: 0, stdout: "", stderr: "" };
    };
    const checkpointed = await runProofStages({
      stages: [stage],
      env: {},
      continueOnGap: false,
      execute,
      checkpoint: {
        create: async () => `snapshot-${attempts + 1}`,
        restore: async () => undefined,
      },
    });
    expect(checkpointed[0]).toMatchObject({ status: "passed", attemptCount: 2, checkpointRestores: 1 });

    attempts = 0;
    const live = await runProofStages({
      stages: [stage],
      env: {},
      continueOnGap: false,
      execute,
    });
    expect(live[0]).toMatchObject({ status: "failed", attemptCount: 1, checkpointRestores: 0 });
    expect(live[0].artifact).toBeNull();
    expect(fs.existsSync(artifactPath)).toBe(false);
  });

  it.each(["created", "already_present"] as const)("validates stage artifacts with fixture status %s", async (status) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-status-artifact-"));
    tempDirs.push(dir);
    const artifactPath = path.join(dir, "proof.json");
    const stage: ProofStage = {
      id: "fixture",
      description: "fixture",
      command: "test",
      args: [],
      destructive: true,
      artifactPath,
      requiredArtifactStatus: ["created", "already_present"],
    };
    const results = await runProofStages({
      stages: [stage],
      env: {},
      continueOnGap: false,
      execute: async () => {
        fs.writeFileSync(artifactPath, JSON.stringify({ status }));
        return { exitCode: 0, stdout: "", stderr: "" };
      },
    });
    expect(results[0]).toMatchObject({ status: "passed", exitCode: 0 });
  });

  it("fails a successful command when its artifact omits required method evidence", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-method-evidence-"));
    tempDirs.push(dir);
    const artifactPath = path.join(dir, "proof.json");
    const stage: ProofStage = {
      id: "method-proof",
      description: "method proof",
      command: "test",
      args: [],
      destructive: false,
      artifactPath,
      requiredArtifactSummary: "proven working",
      requiredMethodKeys: ["AccessControlFacet.setPaused"],
    };
    const results = await runProofStages({
      stages: [stage],
      env: {},
      continueOnGap: false,
      execute: async () => {
        fs.writeFileSync(artifactPath, JSON.stringify({ summary: "proven working", methodEvidence: [] }));
        return { exitCode: 0, stdout: "", stderr: "" };
      },
    });
    expect(results[0]).toMatchObject({ status: "failed", exitCode: 1 });
    expect(results[0].stderrTail).toContain("AccessControlFacet.setPaused");
  });

  it("fails fixture provisioning when nested setup status is blocked", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-fork-nested-status-"));
    tempDirs.push(dir);
    const artifactPath = path.join(dir, "fixtures.json");
    const stage: ProofStage = {
      id: "fixture",
      description: "fixture",
      command: "test",
      args: [],
      destructive: false,
      artifactPath,
      requiredArtifactStatusPath: "setup.status",
      requiredArtifactStatus: "ready",
      retainArtifactOnFailure: true,
    };
    const results = await runProofStages({
      stages: [stage],
      env: {},
      continueOnGap: false,
      execute: async () => {
        fs.writeFileSync(artifactPath, JSON.stringify({ setup: { status: "blocked", blockers: ["expired listing"] } }));
        return { exitCode: 0, stdout: "", stderr: "" };
      },
    });
    expect(results[0]).toMatchObject({ status: "failed", exitCode: 1 });
    expect(results[0].stderrTail).toContain('"blocked"');
    expect(results[0].artifact).toEqual({ setup: { status: "blocked", blockers: ["expired listing"] } });
    expect(fs.existsSync(artifactPath)).toBe(true);
  });

  it("normalizes command, artifact, and safe-read gaps", () => {
    const plan = buildLocalForkProofPlan();
    const base = plan[0];
    const gaps = collectStructuredGaps([
      { ...base, status: "failed", exitCode: 1, attemptCount: 1, checkpointRestores: 0, stdoutTail: "", stderrTail: "boom", artifact: null },
      {
        ...plan.find((stage) => stage.id === "probe-safe-reads")!,
        status: "passed",
        exitCode: 0,
        attemptCount: 1,
        checkpointRestores: 0,
        stdoutTail: "",
        stderrTail: "",
        artifact: { gaps: [{ methodKey: "Facet.read", route: "GET /read", classification: "needs fixture", detail: "missing id" }] },
      },
      {
        ...plan.find((stage) => stage.id === "governance-proof")!,
        status: "passed",
        exitCode: 0,
        attemptCount: 1,
        checkpointRestores: 0,
        stdoutTail: "",
        stderrTail: "",
        artifact: { summary: "blocked by setup/state" },
      },
    ]);
    expect(gaps.map((gap) => gap.classification)).toEqual(["runner failure", "needs fixture", "proof gap"]);
  });

  it("summarizes read, regular write, admin write, and event inventory", () => {
    expect(summarizeReviewedSurface({
      methods: {
        read: { rateLimitKind: "read", classification: "query" },
        write: { rateLimitKind: "write", classification: "command" },
        admin: { rateLimitKind: "write", classification: "admin" },
      },
      events: { Event: {} },
    })).toEqual({
      methodCount: 3,
      safeReadCount: 1,
      fixtureCandidateWriteCount: 1,
      adminWriteCount: 1,
      eventCount: 1,
    });
  });
});

describe("safe-read fixture values", () => {
  const fixture = {
    actors: {
      founder: { address: "0x0000000000000000000000000000000000000001" },
      seller: { address: "0x0000000000000000000000000000000000000002" },
      licensee: { address: "0x0000000000000000000000000000000000000003" },
    },
    marketplace: {
      agedListingFixture: {
        voiceHash: `0x${"ab".repeat(32)}`,
        tokenId: "42",
        listing: { readback: { payload: { price: "1000" } } },
      },
    },
  };

  it("builds deterministic scalar, array, and tuple values from fixtures", () => {
    expect(fixtureValue({ name: "owner", type: "address" }, fixture, 99, 123)).toBe(fixture.actors.seller.address);
    expect(fixtureValue({ name: "tokenId", type: "uint256" }, fixture, 99, 123)).toBe("42");
    expect(fixtureValue({ name: "sharePercentage", type: "uint256" }, fixture, 99, 123)).toBe("10000");
    expect(fixtureValue({ name: "blockNumber", type: "uint256" }, fixture, 99, 123)).toBe("99");
    expect(fixtureValue({ name: "voiceHash", type: "bytes32" }, fixture, 99, 123)).toBe(fixture.marketplace.agedListingFixture.voiceHash);
    expect(fixtureValue({ name: "beneficiaries", type: "address[]" }, fixture, 99, 123)).toEqual([fixture.actors.founder.address]);
    expect(fixtureValue({
      name: "query",
      type: "tuple",
      components: [
        { name: "enabled", type: "bool" },
        { name: "at", type: "uint64" },
      ],
    }, fixture, 99, 123)).toEqual({ enabled: false, at: "0" });
  });

  it("distinguishes missing protocol fixtures from request-shape proof failures", () => {
    expect(classifySafeReadGap(500, { error: "execution reverted: CampaignNotFound(uint256)" })).toBe("needs fixture");
    expect(classifySafeReadGap(500, { error: "execution reverted: FingerprintNotRegistered(bytes32)" })).toBe("needs fixture");
    expect(classifySafeReadGap(500, { error: "Panic due to ARRAY_RANGE_ERROR(50)" })).toBe("needs fixture");
    expect(classifySafeReadGap(400, { error: "invalid tuple" })).toBe("proof gap");
  });

  it("reuses lifecycle proof identifiers for the final safe-read sweep", () => {
    const voiceHash = `0x${"cd".repeat(32)}`;
    const licenseeTopic = `0x${"0".repeat(24)}${"12".repeat(20)}`;
    const artifacts = {
      readFixtures: { status: "created", voiceHash, groupIndex: "0", upgradeId: `0x${"ab".repeat(32)}` },
      core: { reports: { datasets: { evidence: [
        { route: "dataset", postState: { payload: { result: "1001" } } },
        { route: "tokenA", postState: { payload: { result: "42" } } },
        { route: "template", postState: { templateHashHex: voiceHash } },
      ] } } },
      remaining: { reports: { licensing: { evidence: [{
        route: "POST /v1/licensing/licenses/create-license",
        postState: { license: { licensee: `0x${"12".repeat(20)}` } },
        eventQuery: { payload: [{ topics: ["topic0", voiceHash, licenseeTopic, "termsHash"] }] },
      }] } } },
      governance: { reports: { governance: { evidence: [{
        step: "submitProposal",
        postState: { payload: { proposal: { proposalId: "77" }, summary: { proposalId: "77", proposalType: "2" } } },
      }] } } },
    };
    expect(proofFixtureOverrides("ProposalFacet.state", artifacts)).toEqual({ proposalId: "77", proposalType: "2" });
    expect(proofFixtureOverrides("VoiceDatasetFacet.containsAsset", artifacts)).toEqual({ datasetId: "1001", assetId: "42" });
    expect(proofFixtureOverrides("VoiceLicenseFacet.getLicense", artifacts)).toEqual({
      voiceHash,
      licensee: `0x${"12".repeat(20)}`,
    });
    expect(proofFixtureOverrides("ProposalFacet.getProposalTypeConfig", artifacts)).toEqual({ proposalId: "77", proposalType: "2" });
    expect(proofFixtureOverrides("RightsFacet.getRightsGroup", artifacts)).toEqual({ voiceHash, groupIndex: "0" });
    expect(proofFixtureOverrides("UpgradeControllerFacet.getUpgrade", artifacts)).toEqual({ upgradeId: `0x${"ab".repeat(32)}` });
    expect(fixtureValue({ name: "proposalId", type: "uint256" }, fixture, 99, 123, { proposalId: "77" })).toBe("77");
  });

  it("reuses an upgrade identifier when the read fixture already exists", () => {
    const upgradeId = `0x${"ab".repeat(32)}`;
    expect(proofFixtureOverrides("UpgradeControllerFacet.getUpgrade", {
      readFixtures: { status: "already_present", upgradeId },
    })).toEqual({ upgradeId });
    expect(proofFixtureOverrides("UpgradeControllerFacet.isUpgradeApproved", {
      readFixtures: { status: "already_present", upgradeId },
    })).toEqual({ upgradeId });
  });

  it("credits successful license reads only when the fixture receipt is on the active fork", () => {
    const txHash = `0x${"ab".repeat(32)}`;
    const blockHash = `0x${"cd".repeat(32)}`;
    const receipt = { hash: txHash, blockHash, status: 1 };
    const successful = {
      methodKey: "VoiceLicenseFacet.getUsageCount",
      route: "/v1/licensing/queries/get-usage-count?voiceHash=fixture&licensee=actor",
      status: 200,
      payload: "1",
    };
    const report = {
      txHash,
      blockHash,
      reads: [
        successful,
        { ...successful, methodKey: "VoiceLicenseFacet.getLicense", status: 500 },
        { ...successful, methodKey: "VoiceLicenseFacet.getLicenseTerms", payload: null },
      ],
    };
    expect(verifiedLicensingReads(report, receipt)).toEqual([successful]);
    expect(verifiedLicensingReads(report, null)).toEqual([]);
    expect(verifiedLicensingReads(report, { ...receipt, blockHash: txHash })).toEqual([]);
    expect(verifiedLicensingReads(report, { ...receipt, status: 0 })).toEqual([]);
  });

  it("uses a verified vesting beneficiary instead of assuming the founder has a schedule", async () => {
    const unavailable = `0x${"12".repeat(20)}`;
    const valid = `0x${"34".repeat(20)}`;
    const actors = {
      transferee: { address: unavailable },
      licensee: { address: unavailable },
      buyer: { address: valid },
      founder: { address: "invalid" },
    };
    const checked: string[] = [];
    expect(await selectVestingBeneficiary({ actors }, async (address) => {
      checked.push(address);
      return address === valid;
    })).toBe(valid);
    expect(checked).toEqual([unavailable, valid]);
    expect(await selectVestingBeneficiary({ actors }, async () => false)).toBeNull();
  });
});
