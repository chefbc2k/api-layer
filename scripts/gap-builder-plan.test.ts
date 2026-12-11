import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { buildGapBuilderPlan, invokeCliIfEntrypoint, main, renderGapBuilderPlanMarkdown } from "./gap-builder-plan.js";

const temporaryDirectories: string[] = [];

function item(id: string, classification: "ready" | "needs fixture" | "needs indexer proof" | "unsafe on live network" | "needs contract change" | "needs API guard", facetName = "PaymentFacet") {
  return {
    id,
    kind: id.includes(".Event") ? "event" as const : "function" as const,
    facetName,
    name: id.split(".").at(-1) ?? id,
    category: id.includes(".Event") ? "event" as const : "write" as const,
    classification,
    gaps: [
      "no workflow proof reference",
      "no negative-path proof reference",
      "no successful verify-artifact route evidence",
    ],
    endpoint: { method: "POST", path: `/v1/${facetName}/${id}` },
    proofDepth: { level: "inventory", score: 0, maximumScore: 8 },
  };
}

function report() {
  return {
    generatedAt: "2026-09-27T00:00:00.000Z",
    totals: {
      classificationCounts: {
        ready: 1,
        "needs fixture": 3,
        "unsafe on live network": 2,
        "needs contract change": 0,
        "needs API guard": 0,
        "needs indexer proof": 1,
      },
    },
    facets: [{
      facetName: "PaymentFacet",
      functions: [
        item("PaymentFacet.ready", "ready"),
        item("PaymentFacet.distributePayment", "needs fixture"),
        item("PaymentFacet.setPaymentPaused", "needs fixture"),
        item("PaymentFacet.emergencyWithdraw", "unsafe on live network"),
      ],
      events: [item("PaymentFacet.Event.PaymentDistributed", "needs indexer proof")],
    }, {
      facetName: "GovernanceFacet",
      functions: [
        item("GovernanceFacet.cancelProposal", "needs fixture", "GovernanceFacet"),
        item("GovernanceFacet.diamondCut", "unsafe on live network", "GovernanceFacet"),
      ],
      events: [],
    }],
  };
}

function refreshClassificationCounts(data: ReturnType<typeof report>) {
  const counts = Object.fromEntries(
    ["ready", "needs fixture", "unsafe on live network", "needs contract change", "needs API guard", "needs indexer proof"]
      .map((classification) => [classification, 0]),
  ) as Record<string, number>;
  for (const entry of data.facets.flatMap((facet) => [...facet.functions, ...facet.events])) {
    counts[entry.classification] += 1;
  }
  data.totals.classificationCounts = counts as typeof data.totals.classificationCounts;
}

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(temporaryDirectories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("gap-builder plan", () => {
  it("selects and groups multiple actionable gaps instead of one-item slices", () => {
    const plan = buildGapBuilderPlan(report(), { maxItems: 5, minBatchItems: 5 });

    expect(plan.totals).toMatchObject({ nonReady: 6, selected: 5 });
    expect(plan.batches.map((batch) => batch.facetName)).toEqual(["GovernanceFacet", "PaymentFacet"]);
    expect(plan.batches.flatMap((batch) => batch.items).map((entry) => entry.id)).toEqual([
      "GovernanceFacet.diamondCut",
      "GovernanceFacet.cancelProposal",
      "PaymentFacet.emergencyWithdraw",
      "PaymentFacet.distributePayment",
      "PaymentFacet.setPaymentPaused",
    ]);
    expect(plan.batches[0].verification).toContain("pnpm run test:actor-negative-paths");
  });

  it("fails when a run would select fewer than the required batch size", () => {
    expect(() => buildGapBuilderPlan(report(), { maxItems: 2, minBatchItems: 3 }))
      .toThrow("below minimum batch size");
  });

  it("fails when facet grouping leaves the selected batch below the minimum", () => {
    expect(() => buildGapBuilderPlan(report(), { maxItems: 3, minBatchItems: 3 }))
      .toThrow("gap-builder selected 2 items, below minimum batch size 3");
  });

  it("rejects contradictory fixed batch limits before producing an empty selection", () => {
    const data = report();
    data.facets[0].functions.push(
      ...Array.from({ length: 4 }, (_, index) => item(`PaymentFacet.extraOperation${index}`, "needs fixture")),
    );
    refreshClassificationCounts(data);

    expect(() => buildGapBuilderPlan(data, { maxItems: 0, minBatchItems: 10 }))
      .toThrow("max items 0 is below minimum batch size 10");
  });

  it("selects every remaining item when fewer than the minimum batch size remain", () => {
    const plan = buildGapBuilderPlan(report(), { maxItems: 40, minBatchItems: 10 });

    expect(plan.totals).toMatchObject({ nonReady: 6, selected: 6 });
    expect(plan.batches.flatMap((batch) => batch.items)).toHaveLength(6);
  });

  it("can target at least a percentage of remaining gaps without one-item slices", () => {
    const plan = buildGapBuilderPlan(report(), { maxItems: 40, minBatchItems: 1, targetPercent: 50 });

    expect(plan.totals).toMatchObject({ nonReady: 6, selected: 4 });
    expect(plan.batches.flatMap((batch) => batch.items).map((entry) => entry.id)).toEqual([
      "GovernanceFacet.diamondCut",
      "GovernanceFacet.cancelProposal",
      "PaymentFacet.emergencyWithdraw",
      "PaymentFacet.distributePayment",
    ]);
  });

  it("raises percentage targets to the required minimum batch size", () => {
    const plan = buildGapBuilderPlan(report(), { maxItems: 40, minBatchItems: 4, targetPercent: 1 });

    expect(plan.totals).toMatchObject({ nonReady: 6, selected: 4 });
  });

  it("selects all remaining items when a percentage target leaves fewer than the minimum batch size", () => {
    const plan = buildGapBuilderPlan(report(), { maxItems: 40, minBatchItems: 10, targetPercent: 1 });

    expect(plan.totals).toMatchObject({ nonReady: 6, selected: 6 });
  });

  it("builds required work and verification for every blocker class and gap signal",()=>{
    const data=report();
    data.facets[0].functions.push(
      {...item("PaymentFacet.guarded","needs API guard"),gaps:["verify-artifact missing","workflow gap","negative-path gap"]},
      {...item("PaymentFacet.contract","needs contract change"),gaps:[]},
      {...item("PaymentFacet.read","needs fixture"),category:"read",gaps:[]},
    );
    refreshClassificationCounts(data);
    const plan=buildGapBuilderPlan(data,{maxItems:20,minBatchItems:1,focus:"paymentfacet"});
    const byId=new Map(plan.batches.flatMap(batch=>batch.items).map(entry=>[entry.id,entry]));
    expect(byId.get("PaymentFacet.guarded")?.requiredWork).toEqual([
      "Add or restore the reviewed HTTP/API guard for this ABI surface.",
      "Add or refresh local-fork/Base Sepolia verification artifact evidence for the mounted route.",
      "Route the proof through an executable workflow or route-level integration test.",
      "Add explicit unauthorized, stale-state, or replay rejection coverage.",
    ]);
    expect(byId.get("PaymentFacet.read")?.requiredWork).toContain("Add a direct unit or workflow fixture that exercises the read with realistic state.");
    expect(byId.get("PaymentFacet.contract")?.requiredWork).toEqual([
      "Add or restore the ABI-backed RPC registry/wrapper entry before exposing or proving this surface.",
    ]);
    expect(plan.batches.flatMap(batch=>batch.verification)).toContain("pnpm run test:indexer:assurance");
    expect(plan.batches.flatMap(batch=>batch.verification)).toContain("pnpm run test:actor-negative-paths");
  });

  it("uses read fixtures without requesting write actor checks and renders ABI-only singleton batches",()=>{
    const data=report();
    data.facets=[{facetName:"ReadFacet",functions:[{...item("ReadFacet.lookup","needs fixture"),category:"read",endpoint:null}],events:[]}];
    refreshClassificationCounts(data);
    const plan=buildGapBuilderPlan(data,{maxItems:1,minBatchItems:1});
    expect(plan.batches[0].objective).toContain("1 gap item.");
    expect(plan.batches[0].verification).not.toContain("pnpm run test:actor-negative-paths");
    const markdown=renderGapBuilderPlanMarkdown(plan);
    expect(markdown).toContain("`ABI-only`");
  });

  it("uses the percentage target instead of the fixed item limit", () => {
    const plan = buildGapBuilderPlan(report(), { maxItems: 1, minBatchItems: 1, targetPercent: 100 });

    expect(plan.totals).toMatchObject({ nonReady: 6, selected: 6 });
  });

  it("does not create a one-item facet slice at the batch cutoff", () => {
    const plan = buildGapBuilderPlan(report(), { maxItems: 3, minBatchItems: 1 });

    expect(plan.totals.selected).toBe(2);
    expect(plan.batches).toHaveLength(1);
    expect(plan.batches[0].items).toHaveLength(2);
  });

  it("renders direct implementation instructions and verification commands", () => {
    const markdown = renderGapBuilderPlanMarkdown(buildGapBuilderPlan(report(), { maxItems: 6, minBatchItems: 1 }));

    expect(markdown).toContain("# Gap Builder Plan");
    expect(markdown).toContain("Add unit, workflow, and negative-path fixtures");
    expect(markdown).toContain("pnpm run test:indexer:assurance");
    expect(markdown).toContain("pnpm run coverage:check");
  });

  it("writes persistent JSON and Markdown artifacts from the repository report", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-27T01:02:03.000Z"));
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "gap-builder-plan-"));
    temporaryDirectories.push(tempDir);
    const reportPath = path.join(tempDir, "report.json");
    await writeFile(reportPath, JSON.stringify(report()), "utf8");

    await main([
      "--report", reportPath,
      "--output-dir", tempDir,
      "--max-items", "4",
      "--min-batch-items", "4",
    ]);

    const [json, markdown] = await Promise.all([
      readFile(path.join(tempDir, "gap-builder-plan.json"), "utf8"),
      readFile(path.join(tempDir, "gap-builder-plan.md"), "utf8"),
    ]);
    expect(JSON.parse(json)).toMatchObject({
      generatedAt: "2026-09-27T01:02:03.000Z",
      totals: { selected: 4 },
    });
    expect(markdown).toContain("Selected this run: `4`");
  });

  it("uses CLI defaults when main receives the process arguments",async()=>{
    const tempDir=await mkdtemp(path.join(os.tmpdir(),"gap-builder-plan-defaults-"));
    temporaryDirectories.push(tempDir);
    const originalArgv=process.argv;
    process.argv=["node","scripts/gap-builder-plan.ts","--output-dir",tempDir,"--report"];
    try {
      await main();
      const plan=JSON.parse(await readFile(path.join(tempDir,"gap-builder-plan.json"),"utf8"));
      expect(plan.totals).toMatchObject({nonReady:0,selected:0});
    } finally {
      process.argv=originalArgv;
    }
  });

  it("dispatches only the matching CLI entrypoint and reports rejected runs",async()=>{
    const entry="/tmp/gap-builder-plan-cli.ts";
    const moduleUrl=pathToFileURL(entry).href;
    const run=vi.fn().mockResolvedValue(undefined);
    expect(await invokeCliIfEntrypoint(undefined,moduleUrl,run)).toBe(false);
    expect(await invokeCliIfEntrypoint("/tmp/another-script.ts",moduleUrl,run)).toBe(false);
    expect(await invokeCliIfEntrypoint(entry,moduleUrl,run)).toBe(true);
    expect(run).toHaveBeenCalledOnce();

    const previousExitCode=process.exitCode;
    const error=vi.spyOn(console,"error").mockImplementation(()=>undefined);
    try {
      expect(await invokeCliIfEntrypoint(entry,moduleUrl,vi.fn().mockRejectedValue(new Error("invalid CLI input")))).toBe(true);
      expect(error).toHaveBeenCalledWith(expect.objectContaining({message:"invalid CLI input"}));
      expect(process.exitCode).toBe(1);
    } finally {
      process.exitCode=previousExitCode;
      error.mockRestore();
    }
  });

  it("writes a percent-targeted plan from the CLI", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-27T01:02:03.000Z"));
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "gap-builder-plan-"));
    temporaryDirectories.push(tempDir);
    const reportPath = path.join(tempDir, "report.json");
    await writeFile(reportPath, JSON.stringify(report()), "utf8");

    await main([
      "--report", reportPath,
      "--output-dir", tempDir,
      "--target-percent", "50",
      "--min-batch-items", "1",
    ]);

    const plan = JSON.parse(await readFile(path.join(tempDir, "gap-builder-plan.json"), "utf8"));
    expect(plan.totals).toMatchObject({ nonReady: 6, selected: 4 });
  });

  it("rejects invalid numeric CLI arguments", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "gap-builder-plan-"));
    temporaryDirectories.push(tempDir);
    const reportPath = path.join(tempDir, "report.json");
    await writeFile(reportPath, JSON.stringify(report()), "utf8");

    await expect(main(["--report", reportPath, "--max-items", "-1"]))
      .rejects.toThrow("--max-items must be a non-negative integer");
  });

  it.each(["0", "-1", "not-a-number", "101"])("rejects invalid percentage CLI argument %s", async (value) => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "gap-builder-plan-"));
    temporaryDirectories.push(tempDir);
    const reportPath = path.join(tempDir, "report.json");
    await writeFile(reportPath, JSON.stringify(report()), "utf8");

    await expect(main(["--report", reportPath, "--target-percent", value]))
      .rejects.toThrow("--target-percent must be a number greater than 0 and at most 100");
  });

  it("fails loudly when a zero-sized plan leaves actionable gaps", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "gap-builder-plan-"));
    temporaryDirectories.push(tempDir);
    const reportPath = path.join(tempDir, "report.json");
    await writeFile(reportPath, JSON.stringify(report()), "utf8");

    await expect(main([
      "--report", reportPath,
      "--output-dir", tempDir,
      "--max-items", "0",
      "--fail-on-empty",
    ])).rejects.toThrow("gap-builder found non-ready items but selected none");
  });

  it("allows an empty plan when the report has no actionable gaps", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "gap-builder-plan-"));
    temporaryDirectories.push(tempDir);
    const reportPath = path.join(tempDir, "report.json");
    const cleanReport = report();
    cleanReport.facets = [];
    refreshClassificationCounts(cleanReport);
    await writeFile(reportPath, JSON.stringify(cleanReport), "utf8");

    await expect(main([
      "--report", reportPath,
      "--output-dir", tempDir,
      "--fail-on-empty",
    ])).resolves.toBeUndefined();

    const plan = JSON.parse(await readFile(path.join(tempDir, "gap-builder-plan.json"), "utf8"));
    expect(plan.totals).toMatchObject({ nonReady: 0, selected: 0 });
  });

  it("rejects stale classification totals that disagree with facet items", () => {
    const staleReport = report();
    staleReport.totals.classificationCounts["needs fixture"] = 0;

    expect(() => buildGapBuilderPlan(staleReport, { maxItems: 40, minBatchItems: 10 }))
      .toThrow("needs fixture: reported 0, actual 3");
  });
});
