import { readdir, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { promisify } from "node:util";

const rootDir = path.resolve(__dirname, "..");
const coverageDir = path.join(rootDir, "coverage");
const coverageTmpDir = path.join(coverageDir, ".tmp");
const coverageShardDir = path.join(rootDir, ".runtime", "coverage-shards");
const require = createRequire(import.meta.url);
const runFile = promisify(execFile);
const testRoots = [
  path.join(rootDir, "packages"),
  path.join(rootDir, "scripts"),
  path.join(rootDir, "scenario-adapter"),
] as const;

export const coverageVitestArgs = [
  "exec",
  "vitest",
  "run",
  "--coverage.enabled",
  "true",
  "--silent",
  "passed-only",
  "--hideSkippedTests",
  "--maxWorkers",
  "1",
  "--hookTimeout",
  "600000",
  "--teardownTimeout",
  "600000",
] as const;

export type CoverageShard = {
  name: string;
  files: string[];
};

export const dedicatedCoverageShardFiles = [
  "packages/api/src/shared/alchemy-diagnostics.test.ts",
  "packages/api/src/funding/approval.test.ts",
  "packages/api/src/funding/checkout.test.ts",
  "packages/api/src/funding/reconciliation.test.ts",
  "packages/api/src/shared/execution-context.test.ts",
  "packages/api/src/workflows/catalog-listing-operations.test.ts",
  "packages/api/src/workflows/collaborator-license-lifecycle.test.ts",
  "packages/api/src/workflows/multisig-protocol-change-helpers.test.ts",
  "packages/api/src/workflows/recover-from-emergency.test.ts",
  "packages/api/src/workflows/register-whisper-block.test.ts",
  "packages/api/src/workflows/reward-campaign-helpers.test.ts",
  "packages/api/src/workflows/claim-reward-campaign.test.ts",
  "packages/api/src/workflows/release-beneficiary-vesting.test.ts",
  "packages/api/src/workflows/stake-and-delegate.test.ts",
  "packages/api/src/workflows/vesting-admin-policy.test.ts",
  "packages/api/src/workflows/vesting-helpers.test.ts",
  "scripts/alchemy-debug-lib.test.ts",
  "scripts/gap-builder-plan.test.ts",
  "scripts/api-surface-lib.test.ts",
  "scripts/base-sepolia-operator-setup.test.ts",
] as const;

const excludedCoverageTestPatterns = [
  ".contract-integration.test.ts",
] as const;

export type CoverageRuntimeDeps = {
  env?: NodeJS.ProcessEnv;
  mkdirFn?: typeof mkdir;
  processExit?: (code?: number) => never;
  processKill?: typeof process.kill;
  readFileFn?: typeof readFile;
  readdirFn?: typeof readdir;
  rmFn?: typeof rm;
  spawnFn?: typeof spawn;
  writeFileFn?: typeof writeFile;
};

type DisposableCoverageDatabase = { url: string; close: () => Promise<void> };

export async function startDisposableCoverageDatabase(): Promise<DisposableCoverageDatabase> {
  const commandPath = async (command: string) => (await runFile("which", [command])).stdout.trim();
  const [initdb, pgCtl, psql] = await Promise.all([commandPath("initdb"), commandPath("pg_ctl"), commandPath("psql")]);
  const root = await mkdtemp(path.join(os.tmpdir(), "api-coverage-postgres-"));
  const data = path.join(root, "data");
  const log = path.join(root, "postgres.log");
  let server: number;
  try {
    server = await new Promise<number>((resolve, reject) => {
      const listener = createServer();
      listener.once("error", reject);
      listener.listen(0, "127.0.0.1", () => {
        const address = listener.address();
        if (!address || typeof address === "string") return reject(new Error("could not allocate coverage PostgreSQL port"));
        listener.close((error) => error ? reject(error) : resolve(address.port));
      });
    });
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
  let started = false;
  try {
    await runFile(initdb, ["-D", data, "-A", "trust", "-U", "postgres", "--no-locale"]);
    const socket = path.join(root, "socket");
    await mkdir(socket);
    const quotedSocket = "'" + socket.replaceAll("'", "'\\''") + "'";
    await runFile(pgCtl, ["-D", data, "-o", `-p ${server} -h 127.0.0.1 -k ${quotedSocket}`, "-l", log, "start"]);
    started = true;
    const dbArgs = ["-h", "127.0.0.1", "-p", String(server), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"];
    await runFile(psql, [...dbArgs, "-f", "db/bootstrap/standalone-postgres.sql", "-f", "db/bootstrap/standalone-postgres.sql"]);
    for (let pass = 0; pass < 2; pass += 1) {
      await runFile(psql, [...dbArgs,
        "-f", "db/migrations/0001_initial.sql", "-f", "db/migrations/0002_hardening.sql",
        "-f", "db/migrations/0003_indexer_block_journal.sql", "-f", "db/migrations/0004_reward_campaign_projections.sql",
        "-f", "db/migrations/0005_funding_quotes.sql", "-f", "db/migrations/0006_funding_attempts.sql",
        "-f", "db/migrations/0007_funding_webhook_inbox.sql", "-f", "db/migrations/0008_transaction_request_owner.sql",
        "-f", "db/migrations/0009_funding_processing.sql", "-f", "db/migrations/0010_funding_reconciliation.sql",
        "-f", "db/migrations/0011_funding_settlement.sql", "-f", "db/migrations/0012_funding_purchase_requests.sql"]);
    }
    return {
      url: `postgresql://postgres@127.0.0.1:${server}/postgres`,
      close: async () => {
        await runFile(pgCtl, ["-D", data, "stop"]).catch(() => undefined);
        await rm(root, { recursive: true, force: true });
      },
    };
  } catch (error) {
    if (started) await runFile(pgCtl, ["-D", data, "stop"]).catch(() => undefined);
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

function isErrnoException(error: unknown): error is NodeJS.ErrnoException {
  return typeof error === "object" && error !== null && "code" in error;
}

type CoverageMergeState = {
  statements: Map<string, string>;
  functions: Map<string, string>;
  branches: Map<string, string>;
};

function stableCoverageKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableCoverageKey).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableCoverageKey(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "undefined";
}

/** Merge Istanbul fragments by source-map location rather than generated counter IDs. */
export function mergeCoverageArtifactsByLocation(
  target: Record<string, any>,
  incoming: Record<string, any>,
  states: Map<string, CoverageMergeState>,
): Record<string, any> {
  for (const [filename, source] of Object.entries(incoming)) {
    if (!source || typeof source !== "object") continue;
    let destination = target[filename];
    let state = states.get(filename);
    if (!destination) {
      destination = { ...source, statementMap: {}, fnMap: {}, branchMap: {}, s: {}, f: {}, b: {} };
      target[filename] = destination;
      state = { statements: new Map(), functions: new Map(), branches: new Map() };
      states.set(filename, state);
    }
    if (!state) throw new Error(`missing coverage merge state for ${filename}`);

    const mergeCounters = (
      mapName: "statementMap" | "fnMap" | "branchMap",
      counterName: "s" | "f" | "b",
      index: Map<string, string>,
      vector: boolean,
    ) => {
      const sourceMap = source[mapName] as Record<string, unknown> | undefined;
      const sourceCounters = source[counterName] as Record<string, number | number[]> | undefined;
      if (!sourceMap || !sourceCounters) return;
      for (const [sourceId, location] of Object.entries(sourceMap)) {
        const signature = stableCoverageKey(location);
        let targetId = index.get(signature);
        if (!targetId) {
          targetId = String(Object.keys(destination[mapName]).length);
          index.set(signature, targetId);
          destination[mapName][targetId] = location;
          destination[counterName][targetId] = vector
            ? Array.from(sourceCounters[sourceId] as number[])
            : Number(sourceCounters[sourceId] ?? 0);
          continue;
        }
        if (vector) {
          const current = destination[counterName][targetId] as number[];
          const next = sourceCounters[sourceId] as number[];
          for (let branchIndex = 0; branchIndex < Math.max(current.length, next.length); branchIndex += 1) {
            current[branchIndex] = (current[branchIndex] ?? 0) + (next[branchIndex] ?? 0);
          }
        } else {
          destination[counterName][targetId] += Number(sourceCounters[sourceId] ?? 0);
        }
      }
    };

    mergeCounters("statementMap", "s", state.statements, false);
    mergeCounters("fnMap", "f", state.functions, false);
    mergeCounters("branchMap", "b", state.branches, true);
  }
  return target;
}

export function buildCoverageEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const patchPath = path.join(rootDir, "scripts", "coverage-fs-patch.cjs");
  const nodeOptions = env.NODE_OPTIONS?.trim();
  const patchOption = `--require ${patchPath}`;

  return {
    ...env,
    API_LAYER_RUN_CONTRACT_INTEGRATION: "0",
    NODE_OPTIONS: nodeOptions ? `${patchOption} ${nodeOptions}` : patchOption,
  };
}

export async function resetCoverageDir(
  rmFn: typeof rm = rm,
  mkdirFn: typeof mkdir = mkdir,
): Promise<void> {
  await rmFn(coverageDir, { recursive: true, force: true });
  await rmFn(coverageShardDir, { recursive: true, force: true });
  await mkdirFn(coverageDir, { recursive: true });
  await mkdirFn(coverageTmpDir, { recursive: true });
  await mkdirFn(coverageShardDir, { recursive: true });
}

function shardArgs(shard: CoverageShard): string[] {
  return [
    ...coverageVitestArgs,
    "--coverage.clean",
    "false",
    "--coverage.reporter",
    "json",
    "--coverage.reportsDirectory",
    path.join(coverageShardDir, shard.name),
    ...shard.files,
  ];
}

function splitIntoShards(files: string[], shardCount: number, prefix: string): CoverageShard[] {
  if (files.length === 0) {
    return [];
  }
  const normalizedShardCount = Math.max(1, Math.min(shardCount, files.length));
  const shards = Array.from({ length: normalizedShardCount }, (_, index) => ({
    name: `${prefix}-${String(index + 1).padStart(2, "0")}`,
    files: [] as string[],
  }));
  files.forEach((file, index) => {
    shards[index % normalizedShardCount].files.push(file);
  });
  return shards;
}

async function collectTestFiles(
  readdirFn: typeof readdir = readdir,
  currentPath: string,
): Promise<string[]> {
  const entries = await readdirFn(currentPath, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const entryPath = path.join(currentPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectTestFiles(readdirFn, entryPath));
      continue;
    }
    if (entryPath.endsWith(".test.ts")) {
      files.push(path.relative(rootDir, entryPath));
    }
  }
  return files;
}

function shouldExcludeFromCoverage(file: string): boolean {
  return excludedCoverageTestPatterns.some((pattern) => file.endsWith(pattern));
}

export async function discoverCoverageShards(
  readdirFn: typeof readdir = readdir,
): Promise<CoverageShard[]> {
  const discovered = (await Promise.all(testRoots.map(async (root) => {
    try {
      return await collectTestFiles(readdirFn, root);
    } catch (error) {
      const nodeError = error as NodeJS.ErrnoException;
      if (nodeError?.code === "ENOENT") {
        return [];
      }
      throw error;
    }
  })))
    .flat()
    .filter((file) => !shouldExcludeFromCoverage(file))
    .sort((left, right) => left.localeCompare(right));

  const dedicatedCoverageShards = dedicatedCoverageShardFiles
    .filter((file) => discovered.includes(file))
    .map((file, index) => ({
      name: `coverage-dedicated-${String(index + 1).padStart(2, "0")}`,
      files: [file],
    }));
  const dedicatedFileSet = new Set(dedicatedCoverageShards.flatMap((shard) => shard.files));

  const workflowUnit = discovered.filter((file) => (
    file.includes("packages/api/src/workflows/")
    && !file.includes(".integration.")
    && !dedicatedFileSet.has(file)
  ));
  const workflowIntegration = discovered.filter((file) => file.includes("packages/api/src/workflows/") && file.includes(".integration."));
  const everythingElse = discovered.filter((file) => (
    !file.includes("packages/api/src/workflows/")
    && !dedicatedFileSet.has(file)
  ));

  return [
    ...dedicatedCoverageShards,
    ...splitIntoShards(workflowUnit, 2, "workflow-unit"),
    ...splitIntoShards(workflowIntegration, 1, "workflow-integration"),
    ...splitIntoShards(everythingElse, 3, "non-workflow"),
  ];
}

async function runCoverageShard(
  shard: CoverageShard,
  coverageEnv: NodeJS.ProcessEnv,
  spawnFn: typeof spawn,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawnFn(
      "pnpm",
      shardArgs(shard),
      {
        cwd: rootDir,
        stdio: "inherit",
        env: coverageEnv,
      },
    );

    child.on("exit", (code, signal) => {
      if (signal) {
        reject(new Error(`coverage shard ${shard.name} exited with signal ${signal}`));
        return;
      }
      if ((code ?? 1) !== 0) {
        reject(new Error(`coverage shard ${shard.name} failed with exit code ${code ?? 1}`));
        return;
      }
      resolve();
    });

    child.on("error", reject);
  });
}

async function runCoverageMonolith(
  coverageEnv: NodeJS.ProcessEnv,
  spawnFn: typeof spawn,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawnFn(
      "pnpm",
      [...coverageVitestArgs],
      {
        cwd: rootDir,
        stdio: "inherit",
        env: coverageEnv,
      },
    );

    child.on("exit", (code, signal) => {
      if (signal) {
        reject(new Error(`coverage run exited with signal ${signal}`));
        return;
      }
      if ((code ?? 1) !== 0) {
        reject(new Error(`coverage run failed with exit code ${code ?? 1}`));
        return;
      }
      resolve();
    });

    child.on("error", reject);
  });
}

async function mergeCoverageReports(
  shards: CoverageShard[],
  readFileFn: typeof readFile = readFile,
  readdirFn: typeof readdir = readdir,
  writeFileFn: typeof writeFile = writeFile,
): Promise<void> {
  const coveragePackageEntry = require.resolve("@vitest/coverage-istanbul");
  const coveragePackageNodeModulesDir = path.resolve(path.dirname(coveragePackageEntry), "../../..");
  const [{ default: libCoverage }, { default: libReport }, { default: reports }] = await Promise.all([
    import(path.join(coveragePackageNodeModulesDir, "istanbul-lib-coverage", "index.js")),
    import(path.join(coveragePackageNodeModulesDir, "istanbul-lib-report", "index.js")),
    import(path.join(coveragePackageNodeModulesDir, "istanbul-reports", "index.js")),
  ]);
  const rawCoverage: Record<string, any> = {};
  const mergeStates = new Map<string, CoverageMergeState>();
  const fallbackShardNames = shards.map((shard) => shard.name);
  let shardNames = fallbackShardNames;
  try {
    const entries = await readdirFn(coverageShardDir);
    const discovered = entries
      .map((entry) => typeof entry === "string" ? entry : entry?.name)
      .filter((entry): entry is string => typeof entry === "string" && entry.length > 0)
      .sort((left, right) => left.localeCompare(right));
    if (discovered.length > 0) {
      shardNames = discovered;
    }
  } catch (error) {
    if (!isErrnoException(error) || error.code !== "ENOENT") {
      throw error;
    }
  }

  for (const shardName of shardNames) {
    const coveragePath = path.join(coverageShardDir, shardName, "coverage-final.json");
    const shardTmpDir = path.join(coverageShardDir, shardName, ".tmp");
    const rawFragments: Record<string, any>[] = [];
    const includedFiles = new Set<string>();
    try {
      const fragmentNames = (await readdirFn(shardTmpDir))
        .filter((entry) => /^coverage-\d+\.json$/u.test(entry))
        .sort((left, right) => left.localeCompare(right, undefined, { numeric: true }));
      for (const fragmentName of fragmentNames) {
        const raw = JSON.parse(await readFileFn(path.join(shardTmpDir, fragmentName), "utf8"));
        rawFragments.push(raw);
        for (const filename of Object.keys(raw)) includedFiles.add(filename);
      }
    } catch (error) {
      if (!isErrnoException(error) || error.code !== "ENOENT") {
        throw error;
      }
    }

    try {
      const completedShard = JSON.parse(await readFileFn(coveragePath, "utf8")) as Record<string, any>;
      const selectedFiles = Object.entries(completedShard).filter(([filename]) => (
        includedFiles.size === 0 || includedFiles.has(filename)
      ));
      if (selectedFiles.length === 0) {
        throw new Error(`coverage shard ${shardName} did not retain any test-observed source files`);
      }
      for (const [filename, fileCoverage] of selectedFiles) {
        mergeCoverageArtifactsByLocation(rawCoverage, { [filename]: fileCoverage }, mergeStates);
      }
      continue;
    } catch (error) {
      if (!isErrnoException(error) || error.code !== "ENOENT") throw error;
      if (rawFragments.length > 0) {
        for (const fragment of rawFragments) {
          mergeCoverageArtifactsByLocation(rawCoverage, fragment, mergeStates);
        }
        continue;
      }
    }

    throw new Error(`missing shard fragments and merged coverage artifact for ${shardName}`);
  }

  const coverageMap = libCoverage.createCoverageMap(rawCoverage);
  const rawSummary = coverageMap.getCoverageSummary().toJSON();
  await writeFileFn(
    path.join(coverageDir, "coverage-raw-final.json"),
    JSON.stringify(rawCoverage, null, 2),
  );
  await writeFileFn(
    path.join(coverageDir, "coverage-raw-summary.json"),
    JSON.stringify({ total: rawSummary }, null, 2),
  );

  await writeFileFn(
    path.join(coverageDir, "coverage-final.json"),
    JSON.stringify(rawCoverage, null, 2),
  );

  const context = libReport.createContext({
    dir: coverageDir,
    coverageMap,
  });
  reports.create("text").execute(context);
  reports.create("json-summary").execute(context);
  reports.create("lcovonly").execute(context);
}

export async function runCoverage({
  env = process.env,
  mkdirFn = mkdir,
  processExit = process.exit,
  readFileFn = readFile,
  readdirFn = readdir,
  rmFn = rm,
  spawnFn = spawn,
  writeFileFn = writeFile,
}: CoverageRuntimeDeps = {}): Promise<void> {
  await resetCoverageDir(rmFn, mkdirFn);
  let exitCode = 0;
  let coverageDatabase: DisposableCoverageDatabase | undefined;
  try {
    const testEnv = { ...env };
    if (testEnv.API_LAYER_COVERAGE_SKIP_POSTGRES !== "true") {
      const configuredDatabase = testEnv.API_LAYER_FUNDING_TEST_DB_URL
        ?? testEnv.API_LAYER_INDEXER_TEST_DB_URL
        ?? testEnv.API_LAYER_TX_REQUEST_TEST_DB_URL;
      if (configuredDatabase) {
        testEnv.API_LAYER_FUNDING_TEST_DB_URL ??= configuredDatabase;
        testEnv.API_LAYER_INDEXER_TEST_DB_URL ??= configuredDatabase;
        testEnv.API_LAYER_TX_REQUEST_TEST_DB_URL ??= configuredDatabase;
      } else {
        coverageDatabase = await startDisposableCoverageDatabase();
        testEnv.API_LAYER_FUNDING_TEST_DB_URL = coverageDatabase.url;
        testEnv.API_LAYER_INDEXER_TEST_DB_URL = coverageDatabase.url;
        testEnv.API_LAYER_TX_REQUEST_TEST_DB_URL = coverageDatabase.url;
      }
    }
    const coverageEnv = buildCoverageEnv(testEnv);
    const shards = await discoverCoverageShards(readdirFn);
    for (const shard of shards) {
      await runCoverageShard(shard, coverageEnv, spawnFn);
    }
    await mergeCoverageReports(shards, readFileFn, readdirFn, writeFileFn);
  } catch (error) {
    console.error(error);
    exitCode = 1;
  } finally {
    await coverageDatabase?.close();
  }
  processExit(exitCode);
}

export async function main(): Promise<void> {
  await runCoverage();
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  void main();
}
