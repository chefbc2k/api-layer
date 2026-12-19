import { describe, expect, it } from "vitest";

import policyJson from "../reviewed/reviewed-method-policy.json";
import surfaceJson from "../reviewed/reviewed-api-surface.json";
import reviewedJson from "../reviewed/reviewed-write-invariants.json";
import {
  ADDITIONAL_HTTP_WRITES,
  ADMIN_API_ROLES,
  ACTOR_ROLES,
  buildActorNegativePathReport,
  validateActorNegativePathInputs,
  type ApiSurfaceFile,
  type MethodPolicyFile,
} from "./actor-negative-paths-lib.js";
import type { ReviewedWriteInvariantFile } from "./write-invariants-lib.js";

const policy = policyJson as MethodPolicyFile;
const surface = surfaceJson as ApiSurfaceFile;
const reviewed = reviewedJson as ReviewedWriteInvariantFile;

describe("actor negative-path coverage", () => {
  it("covers every reviewed ABI write and every HTTP write domain", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");

    expect(report.schemaVersion).toBe(4);
    expect(report.totals).toMatchObject({
      abiWriteMethodCount: 260,
      writeMethodCount: 258,
      domainCount: 13,
      actorMethodCaseCount: 1_806,
      apiBoundaryCaseCount: 1_032,
      adminApiRoleCaseCount: 196,
      additionalHttpWriteCount: 6,
      totalMountedHttpWriteCount: 264,
      additionalHttpDomainCount: 1,
      totalMountedHttpDomainCount: 14,
      additionalHttpBoundaryCaseCount: 60,
    });
    expect(report.methods.map((method) => method.method)).toEqual(
      Object.keys(reviewed.methods).filter((key) => surface.methods[key]).sort((left, right) => left.localeCompare(right)),
    );
    expect(report.excludedAbiWrites).toEqual([
      "AccessControlFacet.setPaused",
      "ProposalFacet.propose(string,string,address[],uint256[],bytes[],uint8)",
    ]);
    expect(Object.values(report.domains).reduce((sum, count) => sum + count, 0)).toBe(258);
    expect(report.additionalHttpWrites).toEqual(ADDITIONAL_HTTP_WRITES);
  });

  it("tracks role-only, read-only, unknown, and wallet-mismatch denials for non-contract writes", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");

    expect(report.additionalHttpWrites).toEqual(["/v1/funding/quotes", "/v1/funding/orders", "/v1/funding/sessions", "/v1/funding/approval-requests", "/v1/funding/purchase-requests", "/v1/funding/purchase-requests/:id/receipt"].map(path => expect.objectContaining({
      method: "POST",
      path,
      requiredIdentity: "funding-customer",
      deniedActors: [...ACTOR_ROLES, "read-only", "unknown-key"],
      boundaryDenials: ["missing-funding-user-id", "unknown-api-key", "read-only-api-key", "wallet-binding-mismatch"],
    })));
  });

  it("records every actor-scoped denial at the admin API boundary", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");
    const adminMethods = report.methods.filter((method) => surface.methods[method.method]?.classification === "admin");
    const nonAdminMethods = report.methods.filter((method) => surface.methods[method.method]?.classification !== "admin");

    expect(adminMethods).toHaveLength(49);
    expect(report.totals.adminApiRoleCaseCount).toBe(196);
    for (const method of adminMethods) {
      for (const actor of method.actors) {
        expect(actor.apiRoleDenials).toEqual(
          ADMIN_API_ROLES.includes(actor.actor as typeof ADMIN_API_ROLES[number])
            ? []
            : ["non-admin-api-role"],
        );
      }
    }
    expect(nonAdminMethods.every((method) => method.actors.every((actor) => actor.apiRoleDenials.length === 0))).toBe(true);
  });

  it("applies unknown-key, read-only, and confused-deputy checks to every actor/write pair", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");

    for (const method of report.methods) {
      expect(method.apiBoundaryDenials).toEqual([
        "unknown-api-key",
        "read-only-api-key",
        "api-key-signer-mismatch",
        "api-key-wallet-mismatch",
      ]);
      expect(method.actors.map((actor) => actor.actor)).toEqual(ACTOR_ROLES);
    }
  });

  it("requires stale, revoked, and expired role denials for every role-gated actor case", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");
    const roleGated = report.methods.filter((method) => method.requiredActor.kind === "role");

    expect(roleGated).toHaveLength(138);
    expect(report.totals.roleLifecycleCaseCount).toBe(2_898);
    for (const method of roleGated) {
      expect(method.roleLifecycleDenials).toEqual(["stale-role", "revoked-role", "expired-validity-window"]);
      expect(method.actors.every((actor) => actor.contractDenials.includes("missing-required-role"))).toBe(true);
    }
  });

  it("models configured EchoScore oracle methods as address-gated rather than role-gated", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");
    for (const methodKey of ["EchoScoreFacetV3.batchUpdateScores", "EchoScoreFacetV3.updateScore"]) {
      const method = report.methods.find((candidate) => candidate.method === methodKey);
      expect(method?.requiredActor).toMatchObject({ kind: "configured-address", roles: [] });
      expect(method?.actors.every((actor) => actor.contractDenials.includes("wrong-configured-address"))).toBe(true);
      expect(method?.roleLifecycleDenials).toEqual([]);
    }
  });

  it("locks source-reviewed access-control and payment role boundaries", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");
    const expectedRoles = {
      "AccessControlFacet.configureRole": ["TIMELOCK_ROLE", "FOUNDER_ROLE"],
      "AccessControlFacet.setMinValidations": ["TIMELOCK_ROLE", "FOUNDER_ROLE"],
      "PaymentFacet.pauseBuybacks": ["GOVERNANCE_ROLE"],
      "PaymentFacet.setPaymentPaused": ["EMERGENCY_ADMIN_ROLE"],
      "PaymentFacet.setTreasuryWithdrawalLimit": ["FEE_MANAGER_ROLE"],
      "PaymentFacet.updateDevFundAddress": ["FEE_MANAGER_ROLE"],
      "PaymentFacet.updateFeeConfiguration": ["FEE_MANAGER_ROLE"],
      "PaymentFacet.updateTreasuryAddress": ["FEE_MANAGER_ROLE"],
      "PaymentFacet.updateUnionTreasuryAddress": ["GOVERNANCE_ROLE"],
    } as const;

    for (const [methodKey, roles] of Object.entries(expectedRoles)) {
      const method = report.methods.find(({ method }) => method === methodKey);
      expect(method?.requiredActor).toMatchObject({ kind: "role", roles });
      expect(method?.roleLifecycleDenials).toEqual(["stale-role", "revoked-role", "expired-validity-window"]);
      expect(method?.actors.every((actor) => actor.contractDenials.includes("missing-required-role"))).toBe(true);
    }

    const diamondSelfCall = report.methods.find(
      ({ method }) => method === "VoiceAssetFacet.registerVoiceAssetForCaller",
    );
    expect(diamondSelfCall?.requiredActor).toMatchObject({ kind: "contract", roles: ["DIAMOND_SELF_CALL"] });
    expect(diamondSelfCall?.roleLifecycleDenials).toEqual([]);
    expect(diamondSelfCall?.actors.every((actor) =>
      actor.contractDenials.includes("eoa-not-authorized-protocol-contract"),
    )).toBe(true);
  });

  it("maps ownership, pending-owner, self, contract-only, and permissionless writes to their correct negative condition", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");
    const expected = {
      "owner-or-approved": "not-owner-or-approved",
      "pending-owner": "not-current-pending-owner",
      self: "signer-subject-mismatch",
      contract: "eoa-not-authorized-protocol-contract",
    } as const;

    for (const [kind, denial] of Object.entries(expected)) {
      const methods = report.methods.filter((method) => method.requiredActor.kind === kind);
      expect(methods.length).toBeGreaterThan(0);
      expect(methods.every((method) => method.actors.every((actor) => actor.contractDenials.includes(denial)))).toBe(true);
    }
    const allowanceMethod = report.methods.find(({ method }) => method === "BurnThresholdFacet.thresholdBurnTokensFrom");
    expect(allowanceMethod?.requiredActor.kind).toBe("allowance");
    expect(allowanceMethod?.actors.every((actor) => actor.contractDenials.includes("insufficient-token-allowance"))).toBe(true);
    expect(report.methods.filter((method) => method.requiredActor.kind === "permissionless")
      .every((method) => method.actors.every((actor) => actor.contractDenials.length === 0))).toBe(true);
  });

  it("tracks every protected commercialization and control-plane capability", () => {
    const report = buildActorNegativePathReport(policy, surface, reviewed, "2026-08-03T00:00:00.000Z");

    expect(Object.keys(report.capabilities)).toEqual([
      "commercialize",
      "list",
      "transfer",
      "mint",
      "vote",
      "upgrade",
      "pause",
      "recover",
      "withdraw",
      "ownership-controlled-state",
    ]);
    expect(Object.values(report.capabilities).every((target) =>
      target.methods.length > 0 && target.workflows.length > 0 && target.deniedActors.length === ACTOR_ROLES.length,
    )).toBe(true);
    expect(report.capabilities["ownership-controlled-state"]).toMatchObject({
      methods: expect.arrayContaining([
        "AccessControlFacet.configureRole",
        "AccessControlFacet.setDefaultValidityPeriod",
        "AccessControlFacet.setMinValidations",
        "AccessControlFacet.setRoleAdmin",
        "AccessControlFacet.revokeRole",
        "AccessControlFacet.renounceRole",
        "VoiceDatasetFacet.appendAssets",
        "VoiceDatasetFacet.burnDataset",
        "VoiceDatasetFacet.removeAsset",
        "VoiceDatasetFacet.setDatasetStatus",
        "VoiceDatasetFacet.setLicense",
        "VoiceDatasetFacet.setMetadata",
        "VoiceDatasetFacet.setRoyalty",
      ]),
      workflows: expect.arrayContaining(["/v1/workflows/manage-access-control"]),
    });
  });

  it("fails closed for missing HTTP coverage, missing invariants, stale invariants, and stale capability targets", () => {
    const missingPolicy = structuredClone(policy);
    missingPolicy.methods["MissingFacet.write"] = { category: "write" };
    const staleReviewed = structuredClone(reviewed);
    staleReviewed.methods["StaleFacet.write"] = structuredClone(Object.values(reviewed.methods)[0]!);

    expect(validateActorNegativePathInputs(missingPolicy, surface, staleReviewed)).toEqual(expect.arrayContaining([
      "missing actor invariant MissingFacet.write",
      "missing HTTP write surface MissingFacet.write",
      "stale actor invariant StaleFacet.write",
    ]));
  });
});
