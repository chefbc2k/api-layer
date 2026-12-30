import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  assertLocalForkReceiptRpcUrl,
  buildWriteSelectorMap,
  collectTransactionHashes,
  describeProvenMethodSurface,
  defaultReceiptProofArtifactProducers,
  evaluateReceiptExpectation,
  indexedEventKeys,
  mergePersistentProofReports,
  projectionTableNames,
  receiptProofArtifactEligibility,
  summarizePersistentProofReports,
} from "./indexer-receipt-proof-lib.js";

describe("local-fork receipt-to-indexer proof", () => {
  it("cross-checks the six new usage rights, registry, attribution and license-terms receipts", () => {
    const cumulative = JSON.parse(readFileSync("verify-local-fork-indexer-output.json", "utf8"));
    const groups = [
      ["api05-rights-usage-receipts-2026-12-30.json", "api05-rights-usage-indexer-proof-2026-12-30.json", 2, 0],
      ["api05-rights-registry-receipts-2026-12-30.json", "api05-rights-registry-indexer-proof-2026-12-30.json", 2, 0],
      ["api05-voice-usage-from-receipt-2026-12-30.json", "api05-voice-usage-from-indexer-proof-2026-12-30.json", 1, 1],
      ["api05-license-terms-update-receipt-2026-12-30.json", "api05-license-terms-update-indexer-proof-2026-12-30.json", 1, 1],
    ] as const;
    for (const [receiptName, indexerName, count, rows] of groups) {
      const source = JSON.parse(readFileSync(`output/${receiptName}`, "utf8"));
      const indexer = JSON.parse(readFileSync(`output/${indexerName}`, "utf8"));
      const receipts = source.evidence ?? [source];
      expect(receipts).toHaveLength(count);
      expect(indexer.totals).toMatchObject({ provenWriteMethods: count, rawEvents: count, projectionRows: rows });
      for (const entry of receipts) {
        expect(entry).toMatchObject({ http: { status: 202 }, receiptStatus: 1, replay: { unchanged: true } });
        expect(indexer.receipts.find((row: { txHash: string }) => row.txHash === entry.txHash)).toMatchObject({ receiptStatus: 1, replay: { status: "idempotent" }, postgres: { rawEvents: { rowCount: 1 }, blockJournal: { rowCount: 1 } } });
        expect(cumulative.reports[entry.methodKey].evidence[0]).toMatchObject({ txHash: entry.txHash, localFork: true, replay: { unchanged: true } });
      }
    }
    const usage = JSON.parse(readFileSync("output/api05-rights-usage-receipts-2026-12-30.json", "utf8"));
    expect(usage.evidence[0].after).toHaveLength(1);
    expect(usage.evidence[1]).toMatchObject({ after: [], replay: { duplicateSemanticRevokeRejected: true } });
    const registry = JSON.parse(readFileSync("output/api05-rights-registry-receipts-2026-12-30.json", "utf8"));
    expect(registry.unauthorizedBeforeGrantRejected).toBe(true);
    expect(registry.evidence[1].before.contractAddress).not.toBe(registry.evidence[1].after.contractAddress);
    const attribution = JSON.parse(readFileSync("output/api05-voice-usage-from-receipt-2026-12-30.json", "utf8"));
    expect(attribution).toMatchObject({ before: { usageCount: "0" }, after: { usageCount: "1" }, replay: { duplicateSemanticUsageRejected: true } });
    const terms = JSON.parse(readFileSync("output/api05-license-terms-update-receipt-2026-12-30.json", "utf8"));
    expect(terms.before.defaultPrice).not.toBe(terms.after.defaultPrice);
    expect(terms.before.termsHash).not.toBe(terms.after.termsHash);
  });

  it("cross-checks three mounted collaborator lifecycle receipts and replay evidence", () => {
    const source = JSON.parse(readFileSync("output/api05-rights-collaborator-receipts-2026-12-29.json", "utf8"));
    const indexer = JSON.parse(readFileSync("output/api05-rights-collaborator-indexer-proof-2026-12-29.json", "utf8"));
    const cumulative = JSON.parse(readFileSync("verify-local-fork-indexer-output.json", "utf8"));
    const expected = ["RightsFacet.addCollaborator", "RightsFacet.updateCollaboratorShare", "RightsFacet.removeCollaborator"];
    expect(source.evidence.map((entry: { methodKey: string }) => entry.methodKey)).toEqual(expected);
    expect(source.evidence.map((entry: { after: unknown }) => entry.after)).toEqual([{ active: true, share: "2500" }, { active: true, share: "1750" }, { active: false, share: "0" }]);
    expect([...indexer.provenMethodKeys].sort()).toEqual([...expected].sort());
    for (const entry of source.evidence) {
      expect(entry).toMatchObject({ http: { status: 202 }, receiptStatus: 1, event: { name: "CollaboratorUpdated" }, replay: { unchanged: true } });
      expect(indexer.receipts.find((row: { txHash: string }) => row.txHash === entry.txHash)).toMatchObject({ receiptStatus: 1, replay: { status: "idempotent" }, postgres: { rawEvents: { rowCount: 1 }, blockJournal: { rowCount: 1 } } });
      expect(cumulative.reports[entry.methodKey].evidence[0]).toMatchObject({ txHash: entry.txHash, localFork: true, replay: { unchanged: true } });
    }
  });

  it("cross-checks the new mounted rights-group receipt with durable PostgreSQL replay evidence", () => {
    const source = JSON.parse(readFileSync("output/api05-rights-group-receipt-2026-12-29.json", "utf8"));
    const indexer = JSON.parse(readFileSync("output/api05-rights-group-indexer-proof-2026-12-29.json", "utf8"));
    const ledger = JSON.parse(readFileSync("verify-local-fork-indexer-output.json", "utf8"));
    expect(defaultReceiptProofArtifactProducers["rights-group-receipt.json"]).toBe("scripts/prove-local-fork-rights-group.ts");
    expect(source).toMatchObject({ methodKey: "RightsFacet.createRightsGroup", http: { status: 202 }, receiptStatus: 1, stateBefore: { exists: false }, stateAfter: { active: true }, replay: { unchanged: true, secondGroupAbsent: true } });
    expect(source.event.name).toBe("RightsGroupCreated");
    expect(indexer.provenMethodKeys).toEqual([source.methodKey]);
    expect(indexer.receipts[0]).toMatchObject({ txHash: source.txHash, receiptStatus: 1, replay: { status: "idempotent" }, postgres: { rawEvents: { rowCount: 1 }, blockJournal: { rowCount: 1 } } });
    expect(ledger.reports[source.methodKey].evidence[0]).toMatchObject({ txHash: source.txHash, localFork: true, replay: { unchanged: true } });
  });

  it("accepts only parsed loopback HTTP(S) receipt proof RPC URLs", () => {
    for (const url of ["http://127.0.0.1:8545", "http://localhost:8545", "https://[::1]:8545"]) {
      expect(() => assertLocalForkReceiptRpcUrl(url)).not.toThrow();
    }
    for (const url of [
      "https://sepolia.base.org", "https://localhost.example.org", "https://localhost@rpc.example.org",
      "https://rpc.example.org/127.0.0.1?token=private-token", "file://localhost/tmp/rpc",
    ]) {
      expect(() => assertLocalForkReceiptRpcUrl(url)).toThrow("refuses non-loopback HTTP(S) RPC URLs");
    }
    expect(() => assertLocalForkReceiptRpcUrl("invalid localhost URL")).toThrow("requires a valid loopback HTTP(S) RPC URL");
    try {
      assertLocalForkReceiptRpcUrl("https://rpc.example.org/secret-token");
    } catch (error) {
      expect(String(error)).not.toContain("secret-token");
    }
  });

  it("describes contract-only writes without inventing HTTP routes", () => {
    expect(describeProvenMethodSurface(undefined)).toEqual({
      routes: [],
      surface: "contract-only",
      executionResult: "Contract-only method receipt, decoded-event, PostgreSQL persistence, and idempotent-replay proof passed; no HTTP route is exposed",
    });
  });

  it("retains the exact route for HTTP-mounted writes", () => {
    expect(describeProvenMethodSurface({ httpMethod: "POST", path: "/v1/example" })).toEqual({
      routes: ["POST /v1/example"],
      surface: "http-mounted",
      executionResult: "HTTP-mounted method receipt, decoded-event, PostgreSQL persistence, and idempotent-replay proof passed",
    });
  });

  it("includes the AccessControl receipt batch in durable proof inputs", () => {
    expect(defaultReceiptProofArtifactProducers["access-control-indexer-receipts.json"])
      .toBe("packages/api/src/app.contract-integration.test.ts");
  });

  it("includes the control-plane admin receipt batch in durable proof inputs", () => {
    expect(defaultReceiptProofArtifactProducers["control-plane-admin-receipts.json"])
      .toBe("packages/api/src/app.contract-integration.test.ts");
  });

  it("keeps the checked-in cumulative receipt proof totals consistent", () => {
    const ledger = JSON.parse(readFileSync(
      new URL("../verify-local-fork-indexer-output.json", import.meta.url),
      "utf8",
    )) as {
      totals: {
        indexedReceipts: number;
        provenWriteMethods: number;
        catalogWriteMethods: number;
        remainingWriteMethods: number;
        rawEvents: number;
        projectionRows: number;
      };
      reports: Record<string, {
        evidence: Array<{
          txHash: string;
          postgres: {
            rawEvents: { rowCount: number };
            projections: Array<{ rowCount: number }>;
          };
        }>;
      }>;
    };
    const evidence = Object.values(ledger.reports).flatMap((report) => report.evidence);

    expect(Object.keys(ledger.reports)).toHaveLength(ledger.totals.provenWriteMethods);
    expect(new Set(evidence.map((entry) => entry.txHash)).size).toBe(ledger.totals.indexedReceipts);
    expect(ledger.totals.catalogWriteMethods - ledger.totals.provenWriteMethods)
      .toBe(ledger.totals.remainingWriteMethods);
    expect(evidence.reduce((sum, entry) => sum + entry.postgres.rawEvents.rowCount, 0))
      .toBe(ledger.totals.rawEvents);
    expect(evidence.reduce(
      (sum, entry) => sum + entry.postgres.projections.reduce(
        (projectionSum, projection) => projectionSum + projection.rowCount,
        0,
      ),
      0,
    )).toBe(ledger.totals.projectionRows);
  });

  it("collects and deduplicates transaction hashes from nested workflow artifacts", () => {
    const first = `0x${"11".repeat(32)}`;
    const second = `0x${"22".repeat(32)}`;
    expect([...collectTransactionHashes({
      reports: [{ txHash: first }, { receipt: { hash: second } }, { transactionHash: first }],
      transactionHashes: [second, "not-a-hash", 12],
      malformed: "not-a-hash",
      missing: null,
    })])
      .toEqual([first, second]);
  });

  it("rejects failed workflow artifacts before collecting reverted fork receipts", () => {
    expect(receiptProofArtifactEligibility(null)).toEqual({ eligible: false, reason: "artifact root is not an object" });
    expect(receiptProofArtifactEligibility([])).toEqual({ eligible: false, reason: "artifact root is not an object" });
    expect(receiptProofArtifactEligibility({ status: "proven working", transactionHashes: [] }))
      .toEqual({ eligible: true, reason: null });
    expect(receiptProofArtifactEligibility({ summary: "proven working", reports: {} }))
      .toEqual({ eligible: true, reason: null });
    expect(receiptProofArtifactEligibility({ summary: "deeper issues remain", reports: {} }))
      .toEqual({ eligible: false, reason: 'summary is "deeper issues remain"' });
    expect(receiptProofArtifactEligibility({ status: "failed", transactionHashes: [] }))
      .toEqual({ eligible: false, reason: 'status is "failed"' });
  });

  it("attributes every generated write selector without collisions", () => {
    const selectors = buildWriteSelectorMap();
    expect(selectors.size).toBe(260);
    expect([...selectors.values()].some(({ methodKey }) => methodKey === "MarketplaceFacet.purchaseAsset")).toBe(true);
  });

  it("rejects duplicate write selectors in a supplied inventory", () => {
    const definition = { signature: "same(uint256)" };
    expect(() => buildWriteSelectorMap({
      "First.write": definition,
      "Second.write": definition,
    } as never)).toThrow(/write selector collision/);
  });

  it("normalizes projection declarations to table names", () => {
    const writes = [...buildWriteSelectorMap().values()];
    const purchase = writes
      .find(({ methodKey }) => methodKey === "MarketplaceFacet.purchaseAsset")!;
    expect(projectionTableNames(purchase.definition)).toEqual(["market_sales"]);
    const createCampaign = writes
      .find(({ methodKey }) => methodKey === "CommunityRewardsFacet.createCampaign")!;
    expect(projectionTableNames(createCampaign.definition)).toEqual(["reward_campaigns"]);
    const claim = writes
      .find(({ methodKey }) => methodKey === "CommunityRewardsFacet.claim")!;
    expect(projectionTableNames(claim.definition)).toEqual(["reward_claims"]);
    const withdraw = writes.find(({ methodKey }) => methodKey === "PaymentFacet.withdrawPayments")!;
    expect(projectionTableNames(withdraw.definition)).toEqual(["payment_flows", "payment_withdrawals"]);
  });

  it("accepts all-event and one-of evidence and reports missing projections", () => {
    const writes = [...buildWriteSelectorMap().values()];
    const purchase = writes.find(({ methodKey }) => methodKey === "MarketplaceFacet.purchaseAsset")!;
    const result = evaluateReceiptExpectation({
      txHash: `0x${"33".repeat(32)}`,
      methodKey: purchase.methodKey,
      definition: purchase.definition,
      indexedRows: purchase.definition.invariants.emittedEvents.events.map((eventKey) => {
        const [facetName, wrapperKey] = eventKey.split(".", 2);
        return { facet_name: facetName, event_name: wrapperKey, event_signature: eventKey };
      }),
      projectedTables: [],
      eventDefinitions: Object.fromEntries(purchase.definition.invariants.emittedEvents.events.map((eventKey) => {
        const [facetName, eventName] = eventKey.split(".", 2);
        return [eventKey, { facetName, eventName, signature: eventKey }];
      })) as never,
    });
    expect(result.failures).toEqual(["missing declared projections: market_sales"]);

    const oneOf = writes.find(({ definition }) => definition.invariants.emittedEvents.mode === "one-of")!;
    const selected = oneOf.definition.invariants.emittedEvents.events[0];
    const [facetName, eventName] = selected.split(".", 2);
    const oneOfResult = evaluateReceiptExpectation({
      txHash: `0x${"44".repeat(32)}`,
      methodKey: oneOf.methodKey,
      definition: oneOf.definition,
      indexedRows: [{ facet_name: facetName, event_name: eventName, event_signature: selected }],
      projectedTables: projectionTableNames(oneOf.definition),
      eventDefinitions: Object.fromEntries(oneOf.definition.invariants.emittedEvents.events.map((eventKey) => {
        const [candidateFacet, candidateEvent] = eventKey.split(".", 2);
        return [eventKey, { facetName: candidateFacet, eventName: candidateEvent, signature: eventKey }];
      })) as never,
    });
    expect(oneOfResult.failures).toEqual([]);
  });

  it("reports missing all-event and one-of evidence and rejects malformed eventless metadata", () => {
    const writes = [...buildWriteSelectorMap().values()];
    const all = writes.find(({ methodKey }) => methodKey === "MarketplaceFacet.purchaseAsset")!;
    const oneOf = writes.find(({ definition }) => definition.invariants.emittedEvents.mode === "one-of")!;
    const definitions = Object.fromEntries([...all.definition.invariants.emittedEvents.events, ...oneOf.definition.invariants.emittedEvents.events].map((eventKey) => {
      const [facetName, eventName] = eventKey.split(".", 2);
      return [eventKey, { facetName, eventName, signature: eventKey }];
    }));
    const mismatchRows = [
      { facet_name: "wrong", event_name: "wrong", event_signature: "wrong" },
      { facet_name: "wrong", event_name: "wrong", event_signature: "wrong" },
    ];
    const allResult = evaluateReceiptExpectation({ txHash: "all", methodKey: all.methodKey, definition: all.definition,
      indexedRows: mismatchRows, projectedTables: ["z_table", "a_table"], eventDefinitions: definitions as never });
    expect(allResult.projectedTables).toEqual(["a_table", "z_table"]);
    expect(allResult.failures).toEqual([`missing declared events: ${all.definition.invariants.emittedEvents.events.join(", ")}`,
      `missing declared projections: ${projectionTableNames(all.definition).join(", ")}`].filter(Boolean));
    expect(evaluateReceiptExpectation({ txHash: "one", methodKey: oneOf.methodKey, definition: oneOf.definition,
      indexedRows: [], projectedTables: projectionTableNames(oneOf.definition), eventDefinitions: definitions as never }).failures)
      .toEqual([`missing every declared event variant: ${oneOf.definition.invariants.emittedEvents.events.join(", ")}`]);
    const malformed = structuredClone(all.definition);
    malformed.invariants.emittedEvents = { mode: "none", events: ["Unexpected.event"] } as never;
    expect(evaluateReceiptExpectation({ txHash: "none", methodKey: all.methodKey, definition: malformed,
      indexedRows: [], projectedTables: [], eventDefinitions: definitions as never }).failures).toContain("event mode none contains declared events");
  });

  it("accepts an eventless write receipt without inventing a projection", () => {
    const write = [...buildWriteSelectorMap().values()]
      .find(({ methodKey }) => methodKey === "EmergencyFacet.setEmergencyTimeout")!;
    expect(write.definition.invariants.emittedEvents).toMatchObject({ mode: "none", events: [] });
    expect(write.definition.invariants.indexerExpectations).toMatchObject({ mode: "none", events: [], projections: [] });

    expect(evaluateReceiptExpectation({
      txHash: `0x${"55".repeat(32)}`,
      methodKey: write.methodKey,
      definition: write.definition,
      indexedRows: [],
      projectedTables: [],
    }).failures).toEqual([]);
  });

  it("handles empty event batches and event rows with partially matching metadata", () => {
    expect(indexedEventKeys([])).toEqual([]);
    const definitions = {
      "Facet.Event": { facetName: "Facet", eventName: "Event", signature: "Facet.Event" },
      "Facet.OtherEvent": { facetName: "Facet", eventName: "OtherEvent", signature: "Facet.OtherEvent" },
    } as never;
    expect(indexedEventKeys([
      { facet_name: "wrong", event_name: "Event", event_signature: "Facet.Event" },
      { facet_name: "Facet", event_name: "wrong", event_signature: "Facet.Event" },
      { facet_name: "Facet", event_name: "Event", event_signature: "wrong" },
      { facet_name: "Facet", event_name: "Event", event_signature: "Facet.Event" },
      { facet_name: "Facet", event_name: "OtherEvent", event_signature: "Facet.OtherEvent" },
    ], definitions)).toEqual(["Facet.Event", "Facet.OtherEvent"]);
  });

  it("merges durable method proof without losing receipts from earlier fork runs", () => {
    const first = `0x${"66".repeat(32)}`;
    const second = `0x${"77".repeat(32)}`;
    const reports = mergePersistentProofReports({
      "ExistingFacet.write": {
        result: "proven working",
        evidence: [{
          txHash: first,
          postgres: { rawEvents: { rowCount: 2 }, projections: [{ rowCount: 1 }] },
          source: { workflowArtifacts: ["previous.json"] },
        }],
      },
    }, {
      "ExistingFacet.write": {
        result: "proven working",
        evidence: [{ txHash: first }],
      },
      "NewFacet.write": {
        result: "proven working",
        evidence: [{
          txHash: second,
          postgres: { rawEvents: { rowCount: 1 }, projections: [] },
          source: { workflowArtifacts: ["current.json"] },
        }],
      },
    });

    expect(Object.keys(reports)).toEqual(["ExistingFacet.write", "NewFacet.write"]);
    expect(reports["ExistingFacet.write"].evidence).toHaveLength(1);
    expect(summarizePersistentProofReports(reports, 260)).toEqual({
      artifactTransactionHashes: 2,
      includedArtifacts: 1,
      skippedArtifacts: 0,
      indexedReceipts: 2,
      provenWriteMethods: 2,
      catalogWriteMethods: 260,
      remainingWriteMethods: 258,
      rawEvents: 1,
      projectionRows: 0,
    });
  });

  it("preserves a prior report when it is omitted from the current batch", () => {
    const reports = mergePersistentProofReports({ "Prior.write": { result: "proven working", evidence: [] } }, {});
    expect(reports["Prior.write"]).toMatchObject({ result: "proven working", evidence: [] });
  });

  it("sorts distinct receipt evidence by normalized transaction hash", () => {
    const lower = `0x${"aa".repeat(32)}`;
    const higher = `0x${"bb".repeat(32)}`;
    const reports = mergePersistentProofReports({}, {
      "Sorted.write": { evidence: [{ txHash: higher }, { txHash: lower }] },
    });
    expect(reports["Sorted.write"].evidence?.map((entry) => entry.txHash)).toEqual([lower, higher]);
  });

  it("ignores malformed hashes and unsafe database counts when summarizing evidence", () => {
    const txHash = `0x${"88".repeat(32)}`;
    const invalidRowsHash = `0x${"99".repeat(32)}`;
    const reports = mergePersistentProofReports({}, {
      "Invalid.write": { evidence: [
        { txHash: "invalid" },
        { txHash: invalidRowsHash, postgres: { rawEvents: { rowCount: -1 }, projections: [{ rowCount: Number.MAX_SAFE_INTEGER + 1 }, { rowCount: 2.5 }] }, source: { workflowArtifacts: ["ok.json", 4] } },
      ] },
      "Valid.write": { evidence: [{ txHash, source: { workflowArtifacts: ["valid.json"] } }] },
    });
    expect(summarizePersistentProofReports(reports, 260, 3)).toEqual({
      artifactTransactionHashes: 2, includedArtifacts: 2, skippedArtifacts: 3, indexedReceipts: 2,
      provenWriteMethods: 2, catalogWriteMethods: 260, remainingWriteMethods: 258, rawEvents: 0, projectionRows: 0,
    });
  });

  it("ignores receipt rows with non-string transaction hashes", () => {
    expect(summarizePersistentProofReports({ "Bad.write": { evidence: [{ txHash: 42 }] }, "NoEvidence.write": {} }, 260)).toMatchObject({
      artifactTransactionHashes: 0, indexedReceipts: 0, rawEvents: 0, projectionRows: 0,
    });
  });
});
