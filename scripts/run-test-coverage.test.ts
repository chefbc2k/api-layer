import { EventEmitter } from "node:events";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  buildCoverageEnv,
  discoverCoverageShards,
  dedicatedCoverageShardFiles,
  coverageVitestArgs,
  mergeCoverageArtifactsByLocation,
  resetCoverageDir,
  runCoverage,
  startDisposableCoverageDatabase,
} from "./run-test-coverage.js";

describe("run-test-coverage helpers", () => {
  it("merges coverage counters by source location when generated IDs differ", () => {
    const target: Record<string, any> = {};
    const states = new Map();
    const statement = { start: { line: 10, column: 4 }, end: { line: 10, column: 20 } };
    const branch = { type: "if", line: 10, loc: statement, locations: [statement, { start: {}, end: {} }] };
    const fn = { name: "work", line: 10, decl: statement, loc: statement };
    mergeCoverageArtifactsByLocation(target, { "/tmp/source.ts": {
      path: "/tmp/source.ts", statementMap: { "0": statement }, s: { "0": 0 },
      fnMap: { "0": fn }, f: { "0": 0 }, branchMap: { "0": branch }, b: { "0": [0, 2] },
    } }, states);
    mergeCoverageArtifactsByLocation(target, { "/tmp/source.ts": {
      path: "/tmp/source.ts", statementMap: { "17": structuredClone(statement) }, s: { "17": 3 },
      fnMap: { "12": structuredClone(fn) }, f: { "12": 5 }, branchMap: { "8": structuredClone(branch) }, b: { "8": [4, 0] },
    } }, states);
    const [coverage] = Object.values(target) as Array<Record<string, any>>;
    expect(Object.values(coverage.s)).toEqual([3]);
    expect(Object.values(coverage.f)).toEqual([5]);
    expect(Object.values(coverage.b)).toEqual([[4, 2]]);
    expect(Object.keys(coverage.statementMap)).toHaveLength(1);
    expect(Object.keys(coverage.branchMap)).toHaveLength(1);
  });
  it("starts and closes an isolated PostgreSQL instance for integration coverage", async () => {
    const database = await startDisposableCoverageDatabase();
    try {
      expect(database.url).toMatch(/^postgresql:\/\/postgres@127\.0\.0\.1:\d+\/postgres$/);
    } finally {
      await database.close();
    }
  }, 20_000);

  it("forces live contract integration off during coverage runs", () => {
    expect(buildCoverageEnv({
      API_LAYER_RUN_CONTRACT_INTEGRATION: "1",
      NODE_OPTIONS: "--inspect",
    })).toEqual(expect.objectContaining({
      API_LAYER_RUN_CONTRACT_INTEGRATION: "0",
      NODE_OPTIONS: expect.stringContaining("--inspect"),
    }));
    expect(buildCoverageEnv({
      API_LAYER_RUN_CONTRACT_INTEGRATION: "1",
      NODE_OPTIONS: "--inspect",
    }).NODE_OPTIONS).toMatch(/--require .*scripts\/coverage-fs-patch\.cjs --inspect$/);
  });

  it("resets the coverage directory before running", async () => {
    const rmFn = vi.fn().mockResolvedValue(undefined);
    const mkdirFn = vi.fn().mockResolvedValue(undefined);

    await resetCoverageDir(rmFn as any, mkdirFn as any);

    expect(rmFn).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/coverage$/),
      {
        recursive: true,
        force: true,
      },
    );
    expect(rmFn).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/\.runtime\/coverage-shards$/),
      {
        recursive: true,
        force: true,
      },
    );
    expect(mkdirFn).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/coverage$/),
      { recursive: true },
    );
    expect(mkdirFn).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/coverage\/\.tmp$/),
      { recursive: true },
    );
    expect(mkdirFn).toHaveBeenNthCalledWith(
      3,
      expect.stringMatching(/\/\.runtime\/coverage-shards$/),
      { recursive: true },
    );
  });

  it("spawns the coverage shards, merges reports, and exits after success", async () => {
    const spawnFn = vi.fn().mockImplementation(() => {
      const child = new EventEmitter() as EventEmitter & { on: typeof EventEmitter.prototype.on };
      queueMicrotask(() => {
        child.emit("exit", 0, null);
      });
      return child;
    });
    const readdirFn = vi.fn()
      .mockImplementation(async (target: string) => {
        if (target.endsWith("/packages")) {
          return [{ name: "api", isDirectory: () => true }] as any;
        }
        if (target.endsWith("/packages/api")) {
          return [{ name: "src", isDirectory: () => true }] as any;
        }
        if (target.endsWith("/packages/api/src")) {
          return [{ name: "workflows", isDirectory: () => true }, { name: "shared", isDirectory: () => true }] as any;
        }
        if (target.endsWith("/packages/api/src/workflows")) {
          return [
            { name: "alpha.test.ts", isDirectory: () => false },
            { name: "beta.test.ts", isDirectory: () => false },
          ] as any;
        }
        if (target.endsWith("/packages/api/src/shared")) {
          return [{ name: "delta.test.ts", isDirectory: () => false }] as any;
        }
        if (target.endsWith("/scripts") || target.endsWith("/scenario-adapter")) {
          throw Object.assign(new Error("missing"), { code: "ENOENT" });
        }
        if (target.endsWith("/.runtime/coverage-shards")) {
          return ["workflow-unit-01", "workflow-unit-02", "non-workflow-01"] as any;
        }
        if (target.endsWith("/workflow-unit-01/.tmp")) {
          return ["coverage-0.json"] as any;
        }
        if (target.endsWith("/workflow-unit-02/.tmp")) {
          return ["coverage-0.json"] as any;
        }
        if (target.endsWith("/non-workflow-01/.tmp")) {
          return ["coverage-0.json"] as any;
        }
        throw Object.assign(new Error(`unexpected path ${target}`), { code: "ENOENT" });
      }) as any;
    const executionContextPath = path.resolve("packages/api/src/shared/execution-context.ts");
    const executionContextLocation = { start: { line: 81, column: 0 }, end: { line: 81, column: 10 } };
    const alpha = { "/tmp/alpha.ts": { path: "/tmp/alpha.ts", statementMap: {}, fnMap: {}, branchMap: {}, s: {}, f: {}, b: {} } };
    const beta = { "/tmp/beta.ts": { path: "/tmp/beta.ts", statementMap: {}, fnMap: {}, branchMap: {}, s: {}, f: {}, b: {} } };
    const executionContext = { [executionContextPath]: {
      path: executionContextPath, statementMap: { "31": executionContextLocation }, fnMap: {}, branchMap: {},
      s: { "31": 0 }, f: {}, b: {},
    } };
    const readFileFn = vi.fn().mockImplementation(async (filename: string) => {
      if (filename.includes("workflow-unit-01")) return JSON.stringify(filename.endsWith(".tmp/coverage-0.json") ? alpha : alpha);
      if (filename.includes("workflow-unit-02")) return JSON.stringify(filename.endsWith(".tmp/coverage-0.json") ? beta : beta);
      if (filename.includes("non-workflow-01")) return JSON.stringify(executionContext);
      throw new Error(`unexpected file ${filename}`);
    }) as any;
    const writeFileFn = vi.fn().mockResolvedValue(undefined);
    const processExit = vi.fn((code?: number) => {
      throw new Error(`exit:${code}`);
    });

    const runPromise = runCoverage({
      env: { NODE_OPTIONS: "--inspect", API_LAYER_COVERAGE_SKIP_POSTGRES: "true" },
      mkdirFn: vi.fn().mockResolvedValue(undefined) as any,
      processExit: processExit as any,
      readFileFn,
      readdirFn,
      rmFn: vi.fn().mockResolvedValue(undefined) as any,
      spawnFn: spawnFn as any,
      writeFileFn: writeFileFn as any,
    });

    await expect(runPromise).rejects.toThrow("exit:0");

    const rawFinalWrite = writeFileFn.mock.calls.find(([filename]) => String(filename).endsWith("/coverage-raw-final.json"));
    const rawSummaryWrite = writeFileFn.mock.calls.find(([filename]) => String(filename).endsWith("/coverage-raw-summary.json"));
    const finalWrite = writeFileFn.mock.calls.find(([filename]) => String(filename).endsWith("/coverage-final.json"));
    const rawCounters = JSON.parse(rawFinalWrite![1] as string)[executionContextPath].s;
    expect(Object.values(rawCounters)).toEqual([0]);
    expect(JSON.parse(rawSummaryWrite![1] as string).total.statements).toMatchObject({ total: 1, covered: 0 });
    expect(JSON.parse(finalWrite![1] as string)[executionContextPath].s).toEqual(rawCounters);

    expect(spawnFn).toHaveBeenCalledWith(
      "pnpm",
      expect.arrayContaining([
        ...coverageVitestArgs,
        "--coverage.clean",
        "false",
        "--coverage.reporter",
        "json",
      ]),
      expect.objectContaining({
        stdio: "inherit",
        env: {
          API_LAYER_COVERAGE_SKIP_POSTGRES: "true",
          API_LAYER_RUN_CONTRACT_INTEGRATION: "0",
          NODE_OPTIONS: expect.stringMatching(/--require .*scripts\/coverage-fs-patch\.cjs --inspect$/),
        },
      }),
    );
    expect(spawnFn).toHaveBeenCalledTimes(3);
    expect(writeFileFn).toHaveBeenCalledWith(
      expect.stringMatching(/\/coverage\/coverage-final\.json$/),
      expect.any(String),
    );
    expect(writeFileFn).toHaveBeenCalledWith(
      expect.stringMatching(/\/coverage\/coverage-raw-final\.json$/),
      expect.any(String),
    );
    expect(writeFileFn).toHaveBeenCalledWith(
      expect.stringMatching(/\/coverage\/coverage-raw-summary\.json$/),
      expect.any(String),
    );

  }, 20_000);

  it("prefers the completed per-shard coverage report over partial worker fragments", async () => {
    const spawnFn = vi.fn().mockImplementation(() => {
      const child = new EventEmitter() as EventEmitter & { on: typeof EventEmitter.prototype.on };
      queueMicrotask(() => child.emit("exit", 0, null));
      return child;
    });
    const readdirFn = vi.fn().mockImplementation(async (target: string) => {
      if (target.endsWith("/packages") || target.endsWith("/scripts") || target.endsWith("/scenario-adapter")) {
        throw Object.assign(new Error("missing"), { code: "ENOENT" });
      }
      if (target.endsWith("/.runtime/coverage-shards")) return ["workflow-unit-01"] as any;
      if (target.endsWith("/workflow-unit-01/.tmp")) return ["coverage-0.json"] as any;
      throw Object.assign(new Error(`unexpected path ${target}`), { code: "ENOENT" });
    }) as any;
    const statement = { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } };
    const coverage = {
      "/tmp/alpha.ts": { path: "/tmp/alpha.ts", statementMap: { "9": statement }, fnMap: {}, branchMap: {}, s: { "9": 2 }, f: {}, b: {} },
      "/tmp/beta.ts": { path: "/tmp/beta.ts", statementMap: { "0": statement }, fnMap: {}, branchMap: {}, s: { "0": 0 }, f: {}, b: {} },
    };
    const readFileFn = vi.fn().mockImplementation(async (filename: string) => {
      if (filename.endsWith("/workflow-unit-01/.tmp/coverage-0.json")) {
        return JSON.stringify({ "/tmp/alpha.ts": { s: { "8": 0 } } });
      }
      if (filename.endsWith("/workflow-unit-01/coverage-final.json")) return JSON.stringify(coverage);
      throw new Error(`unexpected file ${filename}`);
    }) as any;
    const writeFileFn = vi.fn().mockResolvedValue(undefined);
    const processExit = vi.fn((code?: number) => { throw new Error(`exit:${code}`); });

    await expect(runCoverage({
      env: { NODE_OPTIONS: "--inspect", API_LAYER_COVERAGE_SKIP_POSTGRES: "true" },
      mkdirFn: vi.fn().mockResolvedValue(undefined) as any,
      processExit: processExit as any,
      readFileFn,
      readdirFn,
      rmFn: vi.fn().mockResolvedValue(undefined) as any,
      spawnFn: spawnFn as any,
      writeFileFn: writeFileFn as any,
    })).rejects.toThrow("exit:0");

    expect(readFileFn).toHaveBeenCalledTimes(2);
    expect(readFileFn.mock.calls.map(([filename]) => filename)).toEqual([
      expect.stringMatching(/\/workflow-unit-01\/\.tmp\/coverage-0\.json$/),
      expect.stringMatching(/\/workflow-unit-01\/coverage-final\.json$/),
    ]);
    const rawFinalWrite = writeFileFn.mock.calls.find(([filename]) => String(filename).endsWith("/coverage-raw-final.json"));
    const merged = JSON.parse(rawFinalWrite![1] as string);
    expect(merged["/tmp/alpha.ts"].s).toEqual({ "0": 2 });
    expect(merged["/tmp/beta.ts"]).toBeUndefined();
  });

  it("defers provider selection to the repo vitest config", () => {
    expect(coverageVitestArgs).not.toContain("--coverage.provider=v8");
    expect(coverageVitestArgs).not.toContain("--coverage.reporter=text");
  });

  it("runs coverage with quiet reporting to avoid vitest worker RPC backpressure", () => {
    expect(coverageVitestArgs).toContain("--silent");
    expect(coverageVitestArgs).toContain("passed-only");
    expect(coverageVitestArgs).toContain("--hideSkippedTests");
  });

  it("reports spawn errors through processExit", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const processExit = vi.fn((code?: number) => {
      throw new Error(`exit:${code}`);
    });

    await expect(runCoverage({
      mkdirFn: vi.fn().mockResolvedValue(undefined) as any,
      processExit: processExit as any,
      readdirFn: vi.fn().mockRejectedValue(new Error("spawn failed")) as any,
      rmFn: vi.fn().mockResolvedValue(undefined) as any,
      spawnFn: vi.fn() as any,
    })).rejects.toThrow("exit:1");
    errorSpy.mockRestore();
  });

  it("discovers deterministic shard groups for workflow-heavy suites", async () => {
    const readdirFn = vi.fn()
      .mockImplementation(async (target: string) => {
        if (target.endsWith("/packages")) {
          return [{ name: "api", isDirectory: () => true }] as any;
        }
        if (target.endsWith("/scripts")) {
          return [{ name: "gap-builder-plan.test.ts", isDirectory: () => false }] as any;
        }
        if (target.endsWith("/packages/api")) {
          return [{ name: "src", isDirectory: () => true }] as any;
        }
        if (target.endsWith("/packages/api/src")) {
          return [
            { name: "workflows", isDirectory: () => true },
            { name: "shared", isDirectory: () => true },
            { name: "app.contract-integration.test.ts", isDirectory: () => false },
          ] as any;
        }
        if (target.endsWith("/packages/api/src/workflows")) {
          return [
            { name: "alpha.test.ts", isDirectory: () => false },
            { name: "beta.test.ts", isDirectory: () => false },
            { name: "catalog-listing-operations.test.ts", isDirectory: () => false },
            { name: "gamma.integration.test.ts", isDirectory: () => false },
          ] as any;
        }
        if (target.endsWith("/packages/api/src/shared")) {
          return [
            { name: "delta.test.ts", isDirectory: () => false },
            { name: "epsilon.test.ts", isDirectory: () => false },
            { name: "zeta.test.ts", isDirectory: () => false },
          ] as any;
        }
        throw Object.assign(new Error("missing"), { code: "ENOENT" });
      }) as any;

    await expect(discoverCoverageShards(readdirFn)).resolves.toEqual([
      { name: "coverage-dedicated-01", files: ["packages/api/src/workflows/catalog-listing-operations.test.ts"] },
      { name: "coverage-dedicated-02", files: ["scripts/gap-builder-plan.test.ts"] },
      { name: "workflow-unit-01", files: ["packages/api/src/workflows/alpha.test.ts"] },
      { name: "workflow-unit-02", files: ["packages/api/src/workflows/beta.test.ts"] },
      { name: "workflow-integration-01", files: ["packages/api/src/workflows/gamma.integration.test.ts"] },
      { name: "non-workflow-01", files: ["packages/api/src/shared/delta.test.ts"] },
      { name: "non-workflow-02", files: ["packages/api/src/shared/epsilon.test.ts"] },
      { name: "non-workflow-03", files: ["packages/api/src/shared/zeta.test.ts"] },
    ]);
  });

  it("runs coverage-attribution-sensitive tests exactly once in dedicated shards", async () => {
    const shards = await discoverCoverageShards();
    for (const file of dedicatedCoverageShardFiles) {
      const matches = shards.filter((shard) => shard.files.includes(file));
      expect(matches).toHaveLength(1);
      expect(matches[0]?.name).toMatch(/^coverage-dedicated-/u);
    }
  });

  it("excludes live contract-integration suites from the standard coverage sweep", async () => {
    const readdirFn = vi.fn()
      .mockImplementation(async (target: string) => {
        if (target.endsWith("/packages")) {
          return [{ name: "api", isDirectory: () => true }] as any;
        }
        if (target.endsWith("/packages/api")) {
          return [
            { name: "src", isDirectory: () => true },
            { name: "app.contract-integration.test.ts", isDirectory: () => false },
          ] as any;
        }
        if (target.endsWith("/packages/api/src")) {
          return [{ name: "shared", isDirectory: () => true }] as any;
        }
        if (target.endsWith("/packages/api/src/shared")) {
          return [{ name: "delta.test.ts", isDirectory: () => false }] as any;
        }
        throw Object.assign(new Error("missing"), { code: "ENOENT" });
      }) as any;

    await expect(discoverCoverageShards(readdirFn)).resolves.toEqual([
      { name: "non-workflow-01", files: ["packages/api/src/shared/delta.test.ts"] },
    ]);
  });
});
