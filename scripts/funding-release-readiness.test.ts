import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import os from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {describe,it,expect,vi} from "vitest";
import type {Pool} from "pg";
import type {ReleaseDatabaseReport} from "../packages/api/src/funding/release-readiness.js";
import {createFundingReleasePool,fundingReleaseMain,inspectFundingReleaseDatabase,runFundingReleaseReadiness,fundingMigrationChecksums} from "./funding-release-readiness.js";
import {rootDir} from "./utils.js";
const fundingTables=["funding_quotes","funding_attempts","funding_webhook_inbox","funding_subscription_health","funding_settlements","funding_purchase_requests"] as const;
type MockTable={exists?:boolean;rls?:boolean;browserGrants?:string[];serviceSelect?:boolean;uniqueColumns?:string[][]};
function mockReleaseDb(options:{readOnly?:boolean;history?:boolean;migrations?:Record<string,string>;tables?:Partial<Record<typeof fundingTables[number],MockTable>>}={}) {
 const query=vi.fn(async(sql:string,values:unknown[]=[]):Promise<{rows:Array<Record<string,unknown>>;rowCount:number}>=>{
  if(sql.startsWith("SELECT current_setting"))return {rows:[{value:options.readOnly===false?"off":"on"}],rowCount:1};
  if(sql.includes("api_layer_schema_migrations")&&sql.includes("IS NOT NULL"))return {rows:[{present:options.history!==false}],rowCount:1};
  if(sql.startsWith("SELECT name,sha256"))return {rows:Object.entries(options.migrations??{}).map(([name,sha256])=>({name,sha256})),rowCount:Object.keys(options.migrations??{}).length};
  if(sql.includes("SELECT relrowsecurity")){
   const table=String(values[0]).replace("public.","");const state=options.tables?.[table as typeof fundingTables[number]];
   return state?.exists===false?{rows:[],rowCount:0}:{rows:[{relrowsecurity:state?.rls!==false}],rowCount:1};
  }
  if(sql.includes("has_table_privilege($1")){
   const table=String(values[1]).replace("public.","");const role=String(values[0]);
   return {rows:[{value:options.tables?.[table as typeof fundingTables[number]]?.browserGrants?.includes(role)??false}],rowCount:1};
  }
  if(sql.includes("has_table_privilege('service_role'")){
   const table=String(values[0]).replace("public.","");
   return {rows:[{value:options.tables?.[table as typeof fundingTables[number]]?.serviceSelect!==false}],rowCount:1};
  }
  if(sql.startsWith("SELECT array_agg")){
   const table=String(values[0]).replace("public.","");
   return {rows:(options.tables?.[table as typeof fundingTables[number]]?.uniqueColumns??[]).map(columns=>({columns})),rowCount:(options.tables?.[table as typeof fundingTables[number]]?.uniqueColumns??[]).length};
  }
  return {rows:[],rowCount:0};
 });
 const release=vi.fn();const client={query,release};
 const pool={connect:vi.fn().mockResolvedValue(client)};
 return {pool,query,release};
}
describe("funding database rollout inspection",()=>{
 it("creates a one-connection pool with bounded query and connect timeouts",async()=>{
  const pool=createFundingReleasePool("postgresql://127.0.0.1:5432/unused");
  expect(pool.options).toMatchObject({max:1,connectionTimeoutMillis:5000,statement_timeout:5000});
  await pool.end();
 });
 it("reports unconfigured without interpreting deployment flags as launch acceptance or leaking secrets",async()=>{
  const result=await runFundingReleaseReadiness({CDP_API_KEY_ID:"private-id",CDP_API_KEY_SECRET:"private-secret",API_LAYER_FUNDING_WEBHOOK_SECRET:"private-hook",API_LAYER_FUNDING_ENABLED:"true",API_LAYER_FUNDING_CHECKOUT_ENABLED:"true"});
  expect(result).toMatchObject({database:{status:"unconfigured"},configured:{cdpServerCredentials:true,webhookSecret:true},productionReleaseAccepted:false,productionWrites:0});expect(JSON.stringify(result)).not.toMatch(/private-id|private-secret|private-hook/);
 });
 it("defaults to the current process environment when readiness is called without arguments",async()=>{
  await expect(runFundingReleaseReadiness()).resolves.toMatchObject({
   database:{status:"unconfigured"},productionReleaseAccepted:false,productionWrites:0,
  });
 });
 it("fails closed when the configured release database is unreachable without exposing its connection string",async()=>{
  const result=await runFundingReleaseReadiness({
   API_LAYER_FUNDING_RELEASE_DB_URL:"postgres://private-user:private-password@127.0.0.1:1/private-db?connect_timeout=1",
   CDP_API_KEY_ID:"private-id",API_LAYER_FUNDING_WEBHOOK_SUBSCRIPTION_ID:"private-subscription",
   API_LAYER_FUNDING_ENABLED:"false",API_LAYER_FUNDING_CHECKOUT_ENABLED:"true",
  });
  expect(result).toMatchObject({
   database:{status:"unavailable",readOnly:false},
   configured:{cdpServerCredentials:false,webhookSubscriptionId:true,webhookSecret:false,fundingEnabled:false,checkoutEnabled:true},
   productionReleaseAccepted:false,productionWrites:0,
  });
  expect(JSON.stringify(result)).not.toMatch(/private-user|private-password|private-db|private-id/);
 });
 it("keeps a verified database report separate from provider and production release acceptance",async()=>{
  const verified:ReleaseDatabaseReport={status:"verified",readOnly:true,missingMigrations:[],checksumMismatches:[],missingTables:[],unsafeBrowserGrants:[],missingServiceGrants:[],rlsDisabled:[],missingUniqueIdentities:[]};
  const pool={end:vi.fn().mockResolvedValue(undefined)};
  const createPool=vi.fn().mockReturnValue(pool);
  const inspectDatabase=vi.fn().mockResolvedValue(verified);
  const migrationChecksums=vi.fn().mockResolvedValue({"0012_funding.sql":"checksum"});
  const result=await runFundingReleaseReadiness({API_LAYER_FUNDING_RELEASE_DB_URL:"postgresql://release-db"},{
   createPool:createPool as unknown as typeof createFundingReleasePool,
   inspectDatabase:inspectDatabase as unknown as typeof inspectFundingReleaseDatabase,
   migrationChecksums,
  });
  expect(result).toMatchObject({database:verified,productionReleaseAccepted:false,productionWrites:0});
  expect(createPool).toHaveBeenCalledWith("postgresql://release-db");
  expect(inspectDatabase).toHaveBeenCalledWith(pool,{"0012_funding.sql":"checksum"});
  expect(migrationChecksums).toHaveBeenCalledOnce();
  expect(pool.end).toHaveBeenCalledOnce();
 });
 it("writes a verified database report without accepting production release",async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),"funding-release-readiness-verified-"));
  const output=path.join(directory,"output/coinbase-usdc/funding-release-readiness.json"),previousCwd=process.cwd(),previousExitCode=process.exitCode;
  const verified:ReleaseDatabaseReport={status:"verified",readOnly:true,missingMigrations:[],checksumMismatches:[],missingTables:[],unsafeBrowserGrants:[],missingServiceGrants:[],rlsDisabled:[],missingUniqueIdentities:[]};
  const pool={end:vi.fn().mockResolvedValue(undefined)};
  try{
   process.chdir(directory);
   process.exitCode=undefined;
   await fundingReleaseMain({API_LAYER_FUNDING_RELEASE_DB_URL:"postgresql://release-db"},null,{
    createPool:vi.fn().mockReturnValue(pool) as unknown as typeof createFundingReleasePool,
    inspectDatabase:vi.fn().mockResolvedValue(verified) as unknown as typeof inspectFundingReleaseDatabase,
    migrationChecksums:vi.fn().mockResolvedValue({"0012_funding.sql":"checksum"}),
   });
   const report=JSON.parse(await readFile(output,"utf8"));
   expect(report).toMatchObject({database:verified,productionReleaseAccepted:false,productionWrites:0});
   expect(process.exitCode).toBeUndefined();
   expect(pool.end).toHaveBeenCalledOnce();
  }finally{
   process.chdir(previousCwd);
   process.exitCode=previousExitCode;
   await rm(directory,{recursive:true,force:true});
  }
 });
 it("uses the actual checked-in migration bytes and fixed migration names",async()=>{const hashes=await fundingMigrationChecksums();expect(Object.keys(hashes)).toContain("0012_funding_purchase_requests.sql");expect(Object.values(hashes).every(value=>/^[a-f0-9]{64}$/.test(value))).toBe(true);});
 it("loads an env file, lets process settings override it and writes a non-accepting report",async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),"funding-release-readiness-"));
  const envFile=path.join(directory,"release.env"),output=path.join(directory,"report.json");
  await writeFile(envFile,"CDP_API_KEY_ID=file-id\nCDP_API_KEY_SECRET=file-secret\nAPI_LAYER_FUNDING_ENABLED=true\nAPI_LAYER_FUNDING_WEBHOOK_SUBSCRIPTION_ID=file-subscription\n");
  const names=["API_LAYER_FUNDING_RELEASE_ENV_FILE","API_LAYER_FUNDING_ENABLED","API_LAYER_FUNDING_CHECKOUT_ENABLED"] as const;
  const previous=Object.fromEntries(names.map(name=>[name,process.env[name]]));
  const previousArg=process.argv[2],previousExitCode=process.exitCode;
  try{
   process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE=envFile;
   process.env.API_LAYER_FUNDING_ENABLED="false";
   process.env.API_LAYER_FUNDING_CHECKOUT_ENABLED="true";
   process.argv[2]=output;
   process.exitCode=undefined;
   await fundingReleaseMain();
   const report=JSON.parse(await readFile(output,"utf8"));
   expect(report).toMatchObject({database:{status:"unconfigured"},configured:{cdpServerCredentials:true,webhookSubscriptionId:true,fundingEnabled:false,checkoutEnabled:true},productionReleaseAccepted:false,productionWrites:0});
   expect(await readFile(output,"utf8")).not.toMatch(/file-secret|file-id|file-subscription/);
   expect(process.exitCode).toBe(2);
  }finally{
   for(const name of names){const value=previous[name];if(value===undefined)delete process.env[name];else process.env[name]=value;}
   if(previousArg===undefined)delete process.argv[2];else process.argv[2]=previousArg;
   process.exitCode=previousExitCode;
   await rm(directory,{recursive:true,force:true});
  }
 });
 it("uses the supplied process environment when no env file is configured",async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),"funding-release-readiness-process-env-"));
  const output=path.join(directory,"report.json"),previousExitCode=process.exitCode;
  try{
   process.exitCode=undefined;
   await fundingReleaseMain({API_LAYER_FUNDING_ENABLED:"true",API_LAYER_FUNDING_CHECKOUT_ENABLED:"false"},output);
   const report=JSON.parse(await readFile(output,"utf8"));
   expect(report).toMatchObject({database:{status:"unconfigured"},configured:{fundingEnabled:true,checkoutEnabled:false},productionReleaseAccepted:false,productionWrites:0});
   expect(process.exitCode).toBe(2);
  }finally{
   process.exitCode=previousExitCode;
   await rm(directory,{recursive:true,force:true});
  }
 });
 it("uses the process defaults when no CLI arguments are passed to the exported main",async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),"funding-release-readiness-defaults-"));
  const output=path.join(directory,"report.json"),previousArg=process.argv[2],previousExitCode=process.exitCode;
  const previousEnvFile=process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE;
  try{
   delete process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE;
   process.argv[2]=output;
   process.exitCode=undefined;
   await fundingReleaseMain();
   const report=JSON.parse(await readFile(output,"utf8"));
   expect(report).toMatchObject({database:{status:"unconfigured"},productionReleaseAccepted:false,productionWrites:0});
   expect(process.exitCode).toBe(2);
  }finally{
   if(previousArg===undefined)delete process.argv[2];else process.argv[2]=previousArg;
   if(previousEnvFile===undefined)delete process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE;else process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE=previousEnvFile;
   process.exitCode=previousExitCode;
   await rm(directory,{recursive:true,force:true});
  }
 });
 it("runs the CLI entrypoint and fails with sanitized output when its env file is unavailable",async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),"funding-release-readiness-cli-"));
  const output=path.join(directory,"report.json");
  try{
   const result=spawnSync(process.execPath,[
    path.join(rootDir,"node_modules/tsx/dist/cli.mjs"),
    path.join(rootDir,"scripts/funding-release-readiness.ts"),
    output,
   ],{
    cwd:rootDir,
    encoding:"utf8",
    env:{...process.env,API_LAYER_FUNDING_RELEASE_ENV_FILE:path.join(directory,"private-secret.env")},
   });
   expect(result.status).toBe(1);
   expect(result.stderr).toContain("Funding release inspection failed; inspect private configuration");
   expect(result.stderr).not.toContain(directory);
   expect(result.stdout).toBe("");
   await expect(readFile(output,"utf8")).rejects.toThrow();
  }finally{
   await rm(directory,{recursive:true,force:true});
  }
 });
 it("executes the instrumented CLI guard and sanitizes asynchronous entrypoint failures",async()=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),"funding-release-readiness-entrypoint-"));
  const scriptPath=path.join(rootDir,"scripts/funding-release-readiness.ts");
  const previousArg=process.argv[1],previousOutputArg=process.argv[2],previousExitCode=process.exitCode;
  const previousEnvFile=process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE;
  const stderr=vi.spyOn(process.stderr,"write").mockImplementation((()=>true) as typeof process.stderr.write);
  try{
   process.argv[1]=scriptPath;
   process.argv[2]=path.join(directory,"report.json");
   process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE=path.join(directory,"private-secret.env");
   process.exitCode=undefined;
   await vi.resetModules();
   await import("./funding-release-readiness.js");
   await vi.waitFor(()=>expect(process.exitCode).toBe(1));
   expect(stderr).toHaveBeenCalledWith("Funding release inspection failed; inspect private configuration\n");
   expect(stderr.mock.calls.flat().join(" ")).not.toContain(directory);
  }finally{
   if(previousArg===undefined)delete process.argv[1];else process.argv[1]=previousArg;
   if(previousOutputArg===undefined)delete process.argv[2];else process.argv[2]=previousOutputArg;
   if(previousEnvFile===undefined)delete process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE;else process.env.API_LAYER_FUNDING_RELEASE_ENV_FILE=previousEnvFile;
   process.exitCode=previousExitCode;
   stderr.mockRestore();
   await rm(directory,{recursive:true,force:true});
  }
 });
 it("starts an explicit read-only transaction, rolls back errors and sanitizes diagnostics",async()=>{
  const query=vi.fn(async(sql:string)=>{if(sql.startsWith("SELECT")||sql==="ROLLBACK")throw new Error("postgres://private-key@private-host secret");return {rows:[],rowCount:0};}),release=vi.fn();
  const pool={connect:async()=>({query,release})};await expect(inspectFundingReleaseDatabase(pool as unknown as Pool,{one:"checksum"})).rejects.toThrow("Funding database release inspection unavailable");
  expect(query.mock.calls.map(call=>call[0])).toEqual(["BEGIN READ ONLY","SET LOCAL statement_timeout='5000ms'","SELECT current_setting('transaction_read_only') AS value","ROLLBACK"]);expect(release).toHaveBeenCalledOnce();
 });
 it("accepts a fully verified read-only database with matching migrations, grants and indexes",async()=>{
  const expected={"0001_schema.sql":"abc","0002_funding.sql":"def"};
  const tables=Object.fromEntries(fundingTables.map(name=>[name,{}])) as Record<string,MockTable>;
  tables.funding_settlements={uniqueColumns:[["chain_id","tx_hash","log_index"]]};
  tables.funding_purchase_requests={uniqueColumns:[["chain_id","tx_hash"]]};
  const fake=mockReleaseDb({history:true,migrations:expected,tables});
  await expect(inspectFundingReleaseDatabase(fake.pool as unknown as Pool,expected)).resolves.toMatchObject({
   status:"verified",readOnly:true,missingMigrations:[],checksumMismatches:[],missingTables:[],unsafeBrowserGrants:[],missingServiceGrants:[],rlsDisabled:[],missingUniqueIdentities:[],
  });
  expect(fake.query).toHaveBeenCalledWith("BEGIN READ ONLY");expect(fake.query).toHaveBeenCalledWith("COMMIT");expect(fake.release).toHaveBeenCalledOnce();
 });
 it("reports missing migrations, tables, RLS, unsafe grants and identities without treating them as accepted",async()=>{
  const expected={"present.sql":"expected","missing.sql":"checksum"};
  const tables:Record<string,MockTable>={
   funding_quotes:{rls:false},funding_attempts:{browserGrants:["anon"]},funding_webhook_inbox:{exists:false},
   funding_subscription_health:{serviceSelect:false},funding_settlements:{uniqueColumns:[]},funding_purchase_requests:{exists:false},
  };
  const fake=mockReleaseDb({history:true,migrations:{"present.sql":"different"},tables});
  await expect(inspectFundingReleaseDatabase(fake.pool as unknown as Pool,expected)).resolves.toMatchObject({
   status:"incomplete",readOnly:true,missingMigrations:["missing.sql"],checksumMismatches:["present.sql"],
   missingTables:["funding_webhook_inbox","funding_purchase_requests"],unsafeBrowserGrants:["anon:funding_attempts"],
   missingServiceGrants:["funding_subscription_health"],rlsDisabled:["funding_quotes"],missingUniqueIdentities:["funding_settlements","funding_purchase_requests"],
  });
 });
 it("reports an absent migration registry and a non-read-only transaction as incomplete",async()=>{
  const fake=mockReleaseDb({history:false,readOnly:false});
  await expect(inspectFundingReleaseDatabase(fake.pool as unknown as Pool,{"required.sql":"checksum"})).resolves.toMatchObject({
   status:"incomplete",readOnly:false,missingMigrations:["required.sql"],missingTables:[],missingUniqueIdentities:["funding_settlements","funding_purchase_requests"],
  });
 });
});
