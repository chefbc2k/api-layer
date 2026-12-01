import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {describe,it,expect,vi} from "vitest";
import type {Pool} from "pg";
import {fundingReleaseMain,inspectFundingReleaseDatabase,runFundingReleaseReadiness,fundingMigrationChecksums} from "./funding-release-readiness.js";
describe("funding database rollout inspection",()=>{
 it("reports unconfigured without interpreting deployment flags as launch acceptance or leaking secrets",async()=>{
  const result=await runFundingReleaseReadiness({CDP_API_KEY_ID:"private-id",CDP_API_KEY_SECRET:"private-secret",API_LAYER_FUNDING_WEBHOOK_SECRET:"private-hook",API_LAYER_FUNDING_ENABLED:"true",API_LAYER_FUNDING_CHECKOUT_ENABLED:"true"});
  expect(result).toMatchObject({database:{status:"unconfigured"},configured:{cdpServerCredentials:true,webhookSecret:true},productionReleaseAccepted:false,productionWrites:0});expect(JSON.stringify(result)).not.toMatch(/private-id|private-secret|private-hook/);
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
 it("starts an explicit read-only transaction, rolls back errors and sanitizes diagnostics",async()=>{
  const query=vi.fn(async(sql:string)=>{if(sql.startsWith("SELECT"))throw new Error("postgres://private-key@private-host secret");return {rows:[],rowCount:0};}),release=vi.fn();
  const pool={connect:async()=>({query,release})};await expect(inspectFundingReleaseDatabase(pool as unknown as Pool,{one:"checksum"})).rejects.toThrow("Funding database release inspection unavailable");
  expect(query.mock.calls.map(call=>call[0])).toEqual(["BEGIN READ ONLY","SET LOCAL statement_timeout='5000ms'","SELECT current_setting('transaction_read_only') AS value","ROLLBACK"]);expect(release).toHaveBeenCalledOnce();
 });
});
